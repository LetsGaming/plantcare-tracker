import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { SalesPhotoCache } from '../../../src/modules/sales/infrastructure/SalesPhotoCache';
import { sweepOrphanUploads } from '../../../src/modules/images/application/OrphanUploadSweep';

let root: string;
let photo: Buffer;

const URL_A = 'https://shop.example/a.jpg';
const URL_B = 'https://shop.example/b.jpg';

const log = () => ({ warn: vi.fn() });

const cacheWith = (download: (url: string) => Promise<Buffer>, logger = log()) =>
  new SalesPhotoCache({ uploadsDir: root, download, maxPixels: 40_000_000, log: logger });

const files = () => fs.readdir(path.join(root, 'sales')).catch(() => []);

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'sales-photos-'));
  photo = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#2a8a4a' } })
    .jpeg()
    .toBuffer();
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true, maxRetries: 3 });
});

describe('SalesPhotoCache', () => {
  it('stores a webp of at most 480 px under a hash of the source url', async () => {
    const cache = cacheWith(async () => photo);
    expect(cache.storedPath(URL_A)).toBeNull();

    cache.enqueue([URL_A]);
    await cache.settle();

    const stored = cache.storedPath(URL_A)!;
    expect(stored).toMatch(/^\/uploads\/sales\/[a-f0-9]{64}\.webp$/);
    const meta = await sharp(
      await fs.readFile(path.join(root, 'sales', path.basename(stored))),
    ).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: 480, height: 320 });
    expect(await files()).toHaveLength(1);
  });

  it('returns before anything is downloaded', () => {
    const download = vi.fn(() => new Promise<Buffer>(() => {}));
    expect(cacheWith(download).enqueue([URL_A])).toBeUndefined();
  });

  it('downloads each photo once and skips values that are no web address', async () => {
    const download = vi.fn(async () => photo);
    const cache = cacheWith(download);

    cache.enqueue([URL_A, URL_A, null, 'data:image/png;base64,AA==']);
    cache.enqueue([URL_A]);
    await cache.settle();
    cache.enqueue([URL_A]);
    await cache.settle();

    expect(download).toHaveBeenCalledExactlyOnceWith(URL_A);
  });

  it('runs a bounded number of downloads at a time', async () => {
    let running = 0;
    let most = 0;
    const cache = cacheWith(async () => {
      most = Math.max(most, ++running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      return photo;
    });

    cache.enqueue(Array.from({ length: 8 }, (_, i) => `https://shop.example/${i}.jpg`));
    await cache.settle();

    expect(most).toBe(2);
    expect(await files()).toHaveLength(8);
  });

  it('logs a failing photo once and retries it on a later call', async () => {
    const logger = log();
    const download = vi
      .fn<(url: string) => Promise<Buffer>>()
      .mockRejectedValueOnce(new Error('404'))
      .mockRejectedValueOnce(new Error('404'))
      .mockResolvedValue(photo);
    const cache = cacheWith(download, logger);

    for (let i = 0; i < 3; i++) {
      cache.enqueue([URL_A]);
      await cache.settle();
    }

    expect(download).toHaveBeenCalledTimes(3);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(cache.storedPath(URL_A)).not.toBeNull();
  });

  it('stores nothing for content that is not a photo', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>');
    const cache = cacheWith(async () => svg);
    cache.enqueue([URL_A]);
    await cache.settle();
    expect(await files()).toEqual([]);
  });

  it('starts no queued download after it was stopped', async () => {
    const download = vi.fn(async () => photo);
    const cache = cacheWith(download);
    cache.enqueue([URL_A]);
    cache.stop();
    await cache.settle();
    expect(download).not.toHaveBeenCalled();
  });

  it('deletes the files that no stored sale refers to', async () => {
    const cache = cacheWith(async () => photo);
    cache.enqueue([URL_A, URL_B]);
    await cache.settle();

    await cache.removeUnreferenced([URL_B]);

    expect(cache.storedPath(URL_A)).toBeNull();
    expect(cache.storedPath(URL_B)).not.toBeNull();
  });

  it('has nothing to delete before the first download', async () => {
    await expect(cacheWith(async () => photo).removeUnreferenced([])).resolves.toBeUndefined();
  });

  it('keeps its files out of reach of the orphan upload sweep', async () => {
    const cache = cacheWith(async () => photo);
    cache.enqueue([URL_A]);
    await cache.settle();

    await sweepOrphanUploads({ uploadsDir: root, minAgeMs: -1000, referencedUrls: () => [] });

    expect(await files()).toHaveLength(1);
  });
});
