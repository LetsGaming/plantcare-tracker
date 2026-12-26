import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ get: vi.fn(), isSafe: vi.fn() }));

vi.mock('axios', () => ({ default: { get: mocks.get } }));
vi.mock('../../../src/modules/sales/infrastructure/publicUrl', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isSafePublicUrl: mocks.isSafe,
}));

import { OUTBOUND_LIMITS } from '../../../src/core/http/outbound';
import { downloadPhoto } from '../../../src/modules/sales/infrastructure/HttpFetcher';
import { publicOnlyLookup } from '../../../src/modules/sales/infrastructure/publicUrl';

const URL_ = 'https://shop.test/a.jpg';
const answer = (status: number, location?: string) => ({
  status,
  headers: location ? { location } : {},
  data: Buffer.from('bytes'),
});

beforeEach(() => {
  mocks.get.mockReset();
  mocks.isSafe.mockReset().mockResolvedValue(true);
});

describe('downloadPhoto', () => {
  it('returns the bytes and applies the outbound limits without following redirects itself', async () => {
    mocks.get.mockResolvedValue(answer(200));

    expect((await downloadPhoto(URL_)).toString()).toBe('bytes');
    expect(mocks.get).toHaveBeenCalledWith(
      URL_,
      expect.objectContaining({
        maxContentLength: OUTBOUND_LIMITS.maxContentLength,
        maxRedirects: 0,
        timeout: 15_000,
        responseType: 'arraybuffer',
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it('requests nothing from a target that is not public', async () => {
    mocks.isSafe.mockResolvedValue(false);
    await expect(downloadPhoto(URL_)).rejects.toThrow(/public/);
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it('checks every redirect target before requesting it', async () => {
    mocks.get.mockResolvedValueOnce(answer(302, 'http://169.254.169.254/latest'));
    mocks.isSafe.mockImplementation(async (url: string) => url === URL_);

    await expect(downloadPhoto(URL_)).rejects.toThrow(/public/);
    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it('follows a relative redirect', async () => {
    mocks.get.mockResolvedValueOnce(answer(301, '/b.jpg')).mockResolvedValueOnce(answer(200));

    await downloadPhoto(URL_);
    expect(mocks.get).toHaveBeenLastCalledWith('https://shop.test/b.jpg', expect.anything());
  });

  it('gives up after the redirect limit', async () => {
    mocks.get.mockResolvedValue(answer(302, '/again.jpg'));

    await expect(downloadPhoto(URL_)).rejects.toThrow(/redirect/i);
    expect(mocks.get).toHaveBeenCalledTimes(OUTBOUND_LIMITS.maxRedirects + 1);
  });
});

describe('publicOnlyLookup', () => {
  it('refuses a name that resolves to a private address', async () => {
    const error = await new Promise<Error | null>((resolve) =>
      publicOnlyLookup('localhost', { all: true }, (err) => resolve(err)),
    );
    expect(error?.message).toMatch(/public/);
  });
});
