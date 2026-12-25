/** Sharp decodes each upload once into a raw intermediate that all three webp sizes come from. */

import path from 'path';
import fs from 'fs/promises';
import sharp from 'sharp';
import type { ImageStorage, ProcessedUpload, UploadedFile, EntityType } from '../domain/Image';
import { ACCEPTED_IMAGE_FORMATS } from '../domain/Image';
import { ValidationError } from '../../../core/errors';
import {
  GENERATED_VARIANT_WIDTHS,
  IMAGE_WIDTHS,
  getConfig,
  getUploadsDirectory,
  variantName,
} from '../../../core/config';
import { createModuleLogger } from '../../../core/logging';
import { createSemaphore } from './semaphore';
import { extractImageDate } from './exifDate';
import { anonymizeImageName } from './uploadFileName';

const log = createModuleLogger('LocalImageStorage');

const WEBP_QUALITY = 78;
const MAX_CONCURRENT_UPLOADS = 2;
/** Seconds. */
const SOURCE_TIMEOUT_SECONDS = 30;
const SHARP_CONCURRENCY = 2;

const uploadSlots = createSemaphore(MAX_CONCURRENT_UPLOADS);

export const runInUploadSlot = <T>(task: () => Promise<T>): Promise<T> => uploadSlots.run(task);

const toHex = (channel: number): string => channel.toString(16).padStart(2, '0');

export const variantFilename = variantName;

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
      writeVariant(data, info, IMAGE_WIDTHS.small, variantName(mainPath, IMAGE_WIDTHS.small)),
      writeVariant(data, info, IMAGE_WIDTHS.medium, variantName(mainPath, IMAGE_WIDTHS.medium)),
    ]);
    return { width: info.width, height: info.height, placeholder: await dominantColour(small) };
  });

export interface LocalImageStorageOptions {
  rootDir?: string;
  maxInputPixels?: number;
}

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
    for (const width of GENERATED_VARIANT_WIDTHS) {
      await this.unlink(variantName(main, width));
    }
  }

  private async encode(file: UploadedFile, entityType: EntityType): Promise<ProcessedUpload> {
    const uploadPath = path.join(this.rootDir, entityType);
    await fs.mkdir(uploadPath, { recursive: true });

    const baseName = anonymizeImageName(file.originalName, [entityType]).replace(/\.[^/.]+$/, '');
    const filename = `${Date.now()}-${baseName}.webp`;
    const mainPath = path.join(uploadPath, filename);
    const smallPath = variantName(mainPath, IMAGE_WIDTHS.small);
    const mediumPath = variantName(mainPath, IMAGE_WIDTHS.medium);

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
        .resize({ width: IMAGE_WIDTHS.main, withoutEnlargement: true })
        .raw()
        .toBuffer({ resolveWithObject: true });

      const settled = await Promise.allSettled([
        writeVariant(data, info, IMAGE_WIDTHS.small, smallPath).then(dominantColour),
        writeVariant(data, info, IMAGE_WIDTHS.medium, mediumPath),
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
      // A missing file already is the goal state.
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        log.warn(`Unlink failed: ${path.basename(localPath)}`, { reason: (err as Error).message });
      }
    }
  }

  private resolveLocalPath(entityType: string, imageUrl: string): string {
    // Stored values may be absolute URLs; only the basename maps to the directory layout.
    const filename = path.basename(imageUrl);
    return path.join(this.rootDir, entityType, filename);
  }
}
