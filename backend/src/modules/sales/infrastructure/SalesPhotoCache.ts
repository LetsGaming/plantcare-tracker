import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { IMAGE_WIDTHS, SALES_PHOTO_DIR, STATIC_UPLOADS_ROUTE } from '../../../core/config';
import { createModuleLogger } from '../../../core/logging';
import { createLimiter } from '../application/limiter';
import type { SalesPhotos } from '../domain/SalesPhotos';

const DOWNLOAD_CONCURRENCY = 2;
const WEBP_QUALITY = 78;
const DECODE_TIMEOUT_SECONDS = 30;
const WEB_URL = /^https?:\/\//i;
/** Sharp also reads vector and document formats, which a shop has no reason to send. */
const PHOTO_FORMATS: readonly string[] = ['jpeg', 'png', 'webp', 'gif', 'heif'];

export interface SalesPhotoCacheOptions {
  uploadsDir: string;
  download: (url: string) => Promise<Buffer>;
  maxPixels: number;
  log?: { warn: (message: string, meta?: object) => unknown };
}

const fileNameFor = (url: string): string =>
  `${crypto.createHash('sha256').update(url).digest('hex')}.webp`;

export class SalesPhotoCache implements SalesPhotos {
  private readonly dir: string;
  private readonly limit = createLimiter(DOWNLOAD_CONCURRENCY);
  private readonly pending = new Map<string, Promise<void>>();
  private readonly reported = new Set<string>();
  private readonly log: NonNullable<SalesPhotoCacheOptions['log']>;
  private stopped = false;

  constructor(private readonly options: SalesPhotoCacheOptions) {
    this.dir = path.join(options.uploadsDir, SALES_PHOTO_DIR);
    this.log = options.log ?? createModuleLogger('SalesPhotoCache');
  }

  enqueue(urls: readonly (string | null)[]): void {
    for (const url of urls) {
      if (!url || !WEB_URL.test(url) || this.pending.has(url) || this.storedPath(url)) continue;
      const task = this.limit(() => this.store(url)).finally(() => this.pending.delete(url));
      this.pending.set(url, task);
    }
  }

  storedPath(url: string | null): string | null {
    if (!url) return null;
    const name = fileNameFor(url);
    return fs.existsSync(path.join(this.dir, name))
      ? `${STATIC_UPLOADS_ROUTE}/${SALES_PHOTO_DIR}/${name}`
      : null;
  }

  async removeUnreferenced(urls: readonly string[]): Promise<void> {
    const keep = new Set([...urls, ...this.pending.keys()].map(fileNameFor));
    let names: string[];
    try {
      names = await fs.promises.readdir(this.dir);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw err;
    }
    for (const name of names) {
      if (keep.has(name.replace(/\.tmp$/, ''))) continue;
      await fs.promises.rm(path.join(this.dir, name), { force: true });
    }
  }

  stop(): void {
    this.stopped = true;
  }

  async settle(): Promise<void> {
    await Promise.all(this.pending.values());
  }

  /** Never rejects: a later refresh queues a failed photo again. */
  private async store(url: string): Promise<void> {
    if (this.stopped) return;
    const target = path.join(this.dir, fileNameFor(url));
    const partial = `${target}.tmp`;
    try {
      const source = sharp(await this.options.download(url), {
        limitInputPixels: this.options.maxPixels,
      });
      const { format } = await source.metadata();
      if (!format || !PHOTO_FORMATS.includes(format)) throw new Error('Not a photo');
      const encoded = await source
        .timeout({ seconds: DECODE_TIMEOUT_SECONDS })
        .rotate()
        .resize({ width: IMAGE_WIDTHS.medium, withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY })
        .toBuffer();
      await fs.promises.mkdir(this.dir, { recursive: true });
      // Renamed into place, so an existing file is always a complete one.
      await fs.promises.writeFile(partial, encoded);
      await fs.promises.rename(partial, target);
      this.reported.delete(url);
    } catch (err: unknown) {
      await fs.promises.rm(partial, { force: true }).catch(() => {});
      if (this.reported.has(url)) return;
      this.reported.add(url);
      this.log.warn('Could not cache a shop photo', { url, reason: (err as Error).message });
    }
  }
}
