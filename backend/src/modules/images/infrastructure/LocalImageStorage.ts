/**
 * modules/images/infrastructure/LocalImageStorage.ts
 *
 * Local-disk implementation of the ImageStorage port.
 *
 * Everything filesystem/Sharp/EXIF related that used to sit at the top
 * of imageRoutes.ts lives here now: capture-date extraction, filename
 * anonymisation, variant generation and deletion. The application layer
 * sees only the port.
 *
 * An upload is buffered once by the multipart layer; sharp decodes that
 * buffer a single time into a raw intermediate (at most 1024 px wide) and
 * the 160, 480 and 1024 px webp outputs are encoded from it. A module-level
 * semaphore bounds concurrent encodes.
 */

import crypto from 'crypto';
import path from 'path';
import fs from 'fs/promises';
import sharp from 'sharp';
import ExifParser from 'exif-parser';
import type { ImageStorage, ProcessedUpload, UploadedFile, EntityType } from '../domain/Image';
import { ACCEPTED_IMAGE_FORMATS } from '../domain/Image';
import { ValidationError } from '../../../core/errors';
import { toEpochMillis } from '../../../core/utils/time';
import { getConfig, getUploadsDirectory } from '../../../core/config';
import { createModuleLogger } from '../../../core/logging';
import { createSemaphore } from './semaphore';

const log = createModuleLogger('LocalImageStorage');

// ── Processing constants ──────────────────────────────────────────────────────

/** Widths of the generated variants; the largest one is the stored image_url. */
const VARIANT_WIDTHS = { small: 160, medium: 480, main: 1024 } as const;
/** webp quality for all variants. */
const WEBP_QUALITY = 78;
/** Uploads processed at the same time; further uploads queue. */
const MAX_CONCURRENT_UPLOADS = 2;
/** Upper bound for decoding one source image. */
const SOURCE_TIMEOUT_SECONDS = 30;
/** libvips worker threads per operation. */
const SHARP_CONCURRENCY = 2;
/** Filename tokens that leak device or account context and are dropped. */
const PII_REDLIST = ['admin', 'user', 'owner', 'desktop', 'download', 'iphone', 'android', 'tmp'];
/** Maximum length of the descriptive part of a generated filename. */
const FILENAME_BASE_MAX_LENGTH = 25;
/** EXIF dates before this year are treated as camera-clock garbage. */
const MIN_PLAUSIBLE_EXIF_YEAR = 1990;
/** Tolerated clock skew for "date in the future" EXIF values. */
const FUTURE_SKEW_TOLERANCE_MS = 60_000;

// ── EXIF date extraction ──────────────────────────────────────────────────────

const parseExifDate = (value: unknown): Date | null => {
  if (!value) return null;
  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'number') {
    const ms = toEpochMillis(value);
    if (ms === null) return null;
    date = new Date(ms);
  } else if (typeof value === 'string') {
    // EXIF uses "YYYY:MM:DD hh:mm:ss" — colons in the date part must
    // become dashes before Date can parse it.
    date = new Date(value.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3'));
  } else {
    return null;
  }
  if (isNaN(date.getTime())) return null;
  if (
    date.getFullYear() < MIN_PLAUSIBLE_EXIF_YEAR ||
    date.getTime() > Date.now() + FUTURE_SKEW_TOLERANCE_MS
  ) {
    return null;
  }
  return date;
};

const extractImageDate = (buffer: Buffer): Date => {
  try {
    const result = ExifParser.create(buffer).parse();
    const tags = result?.tags ?? {};
    for (const key of ['DateTimeOriginal', 'CreateDate', 'ModifyDate', 'GPSDateStamp']) {
      const parsed = parseExifDate(tags[key as keyof typeof tags]);
      if (parsed) return parsed;
    }
  } catch (err) {
    log.warn('EXIF extraction failed', { reason: (err as Error).message });
  }
  return new Date();
};

// ── Filename anonymiser ───────────────────────────────────────────────────────

/**
 * Turns an arbitrary client filename into a short, PII-free base name.
 * Context keywords (e.g. the entity type) survive the redlist filter.
 */
const anonymizeImageName = (fileName: string, contextKeywords: string[] = []): string => {
  if (!fileName) return 'img.jpg';
  const lastDot = fileName.lastIndexOf('.');
  const ext = lastDot !== -1 ? fileName.slice(lastDot).toLowerCase() : '.jpg';
  const namePart = lastDot !== -1 ? fileName.slice(0, lastDot) : fileName;

  const tokens = namePart
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .toLowerCase()
    .split(/\s+/)
    .filter(
      (t) =>
        (t.length >= 2 && !PII_REDLIST.includes(t) && !/^\d+$/.test(t)) ||
        contextKeywords.includes(t),
    );

  const base = tokens.length > 0 ? tokens.join('-') : 'image';
  const hash = crypto.randomBytes(6).toString('hex');
  return `${base.substring(0, FILENAME_BASE_MAX_LENGTH)}-${hash}${ext}`;
};

const uploadSlots = createSemaphore(MAX_CONCURRENT_UPLOADS);

/** Runs image decoding work inside the shared upload concurrency limit. */
export const runInUploadSlot = <T>(task: () => Promise<T>): Promise<T> => uploadSlots.run(task);

const toHex = (channel: number): string => channel.toString(16).padStart(2, '0');

export const variantFilename = (filename: string, width: number): string =>
  filename.replace(/\.webp$/i, `-${width}.webp`);

const writeVariant = async (
  raw: Buffer,
  rawInfo: sharp.OutputInfo,
  width: number | null,
  target: string,
): Promise<Buffer> => {
  let pipeline = sharp(raw, {
    raw: { width: rawInfo.width, height: rawInfo.height, channels: rawInfo.channels },
  });
  if (width !== null) pipeline = pipeline.resize({ width, withoutEnlargement: true });
  const encoded = await pipeline.webp({ quality: WEBP_QUALITY }).toBuffer();
  await fs.writeFile(target, encoded);
  return encoded;
};

const dominantColour = async (encoded: Buffer): Promise<string> => {
  const { dominant } = await sharp(encoded).stats();
  return `#${toHex(dominant.r)}${toHex(dominant.g)}${toHex(dominant.b)}`;
};

const hasErrnoCode = (err: unknown): boolean =>
  typeof (err as NodeJS.ErrnoException | null)?.code === 'string';

const isPixelLimitError = (err: unknown): boolean =>
  err instanceof Error && /pixel limit/i.test(err.message);

sharp.concurrency(SHARP_CONCURRENCY);
sharp.cache(false);

export interface VariantsFromFile {
  width: number;
  height: number;
  placeholder: string;
}

/**
 * Writes the 160 and 480 px variants next to an already stored webp and
 * leaves the stored file untouched. Existing variant files are overwritten.
 */
export const createVariantsFromFile = (
  entityType: string,
  filename: string,
  options: { rootDir?: string } = {},
): Promise<VariantsFromFile> =>
  uploadSlots.run(async () => {
    const mainPath = path.join(options.rootDir ?? getUploadsDirectory(), entityType, filename);
    const { data, info } = await sharp(await fs.readFile(mainPath), {
      failOn: 'error',
      limitInputPixels: getConfig().uploadMaxPixels,
    })
      .timeout({ seconds: SOURCE_TIMEOUT_SECONDS })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const [small] = await Promise.all([
      writeVariant(
        data,
        info,
        VARIANT_WIDTHS.small,
        variantFilename(mainPath, VARIANT_WIDTHS.small),
      ),
      writeVariant(
        data,
        info,
        VARIANT_WIDTHS.medium,
        variantFilename(mainPath, VARIANT_WIDTHS.medium),
      ),
    ]);
    return { width: info.width, height: info.height, placeholder: await dominantColour(small) };
  });

export interface LocalImageStorageOptions {
  rootDir?: string;
  maxInputPixels?: number;
}

// ── Adapter ───────────────────────────────────────────────────────────────────

export class LocalImageStorage implements ImageStorage {
  private readonly rootDir: string;
  private readonly maxInputPixels: number | undefined;

  constructor(options: LocalImageStorageOptions = {}) {
    this.rootDir = options.rootDir ?? getUploadsDirectory();
    this.maxInputPixels = options.maxInputPixels;
  }

  processUpload(file: UploadedFile, entityType: EntityType): Promise<ProcessedUpload> {
    return uploadSlots.run(() => this.encode(file, entityType));
  }

  read(entityType: EntityType, imageUrl: string): Promise<Buffer> {
    return fs.readFile(this.resolveLocalPath(entityType, imageUrl));
  }

  async remove(entityType: string, imageUrl: string, variants?: number): Promise<void> {
    const main = this.resolveLocalPath(entityType, imageUrl);
    await this.unlink(main);
    if (variants === 0) return;
    for (const width of [VARIANT_WIDTHS.small, VARIANT_WIDTHS.medium]) {
      await this.unlink(variantFilename(main, width));
    }
  }

  // ── Private ────────────────────────────────────────────────────────────────

  private async encode(file: UploadedFile, entityType: EntityType): Promise<ProcessedUpload> {
    const uploadPath = path.join(this.rootDir, entityType);
    await fs.mkdir(uploadPath, { recursive: true });

    const baseName = anonymizeImageName(file.originalName, [entityType]).replace(/\.[^/.]+$/, '');
    const filename = `${Date.now()}-${baseName}.webp`;
    const mainPath = path.join(uploadPath, filename);
    const smallPath = variantFilename(mainPath, VARIANT_WIDTHS.small);
    const mediumPath = variantFilename(mainPath, VARIANT_WIDTHS.medium);

    const capturedAt = extractImageDate(file.buffer);
    const limitInputPixels = this.maxInputPixels ?? getConfig().uploadMaxPixels;

    try {
      const source = sharp(file.buffer, { failOn: 'error', limitInputPixels });
      const { format } = await source.metadata();
      if (!format || !ACCEPTED_IMAGE_FORMATS.includes(format)) {
        throw new ValidationError('The uploaded file is not a valid image.');
      }
      const { data, info } = await source
        .timeout({ seconds: SOURCE_TIMEOUT_SECONDS })
        .rotate()
        .resize({ width: VARIANT_WIDTHS.main, withoutEnlargement: true })
        .raw()
        .toBuffer({ resolveWithObject: true });

      const settled = await Promise.allSettled([
        writeVariant(data, info, VARIANT_WIDTHS.small, smallPath).then(dominantColour),
        writeVariant(data, info, VARIANT_WIDTHS.medium, mediumPath),
        writeVariant(data, info, null, mainPath),
      ]);
      const failed = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (failed) throw failed.reason;
      const placeholder = (settled[0] as PromiseFulfilledResult<string>).value;
      return {
        filename,
        capturedAt,
        width: info.width,
        height: info.height,
        placeholder,
        variants: 1,
      };
    } catch (err) {
      await Promise.all([mainPath, smallPath, mediumPath].map((p) => fs.rm(p, { force: true })));
      log.debug('Image processing failed', { reason: (err as Error)?.message });
      if (hasErrnoCode(err)) throw err;
      if (isPixelLimitError(err)) {
        throw new ValidationError(
          'The uploaded image has too many pixels. Please upload a smaller image.',
        );
      }
      throw new ValidationError('The uploaded file is not a valid image.');
    }
  }

  private async unlink(localPath: string): Promise<void> {
    try {
      await fs.unlink(localPath);
      log.debug(`Deleted image: ${path.basename(localPath)}`);
    } catch (err) {
      // Missing files are not an error for deletion: the goal state
      // (file gone) is already reached.
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        log.warn(`Unlink failed: ${path.basename(localPath)}`, { reason: (err as Error).message });
      }
    }
  }

  private resolveLocalPath(entityType: string, imageUrl: string): string {
    // Stored URLs are absolute (protocol://host/uploads/type/file.webp);
    // only the basename maps back to the local directory layout.
    const filename = path.basename(imageUrl);
    return path.join(this.rootDir, entityType, filename);
  }
}
