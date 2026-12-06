import { describe, it, expect } from 'vitest';
import {
  quantizedExpiry,
  signUploadPath,
  verifyUploadSignature,
} from '../../../src/core/auth/signedUrl';

const PATH = '/uploads/plant/a.webp';
const NOW = Date.UTC(2026, 11, 6, 15, 30);

const parse = (query: string) => Object.fromEntries(new URLSearchParams(query));

describe('quantizedExpiry', () => {
  it('is the end of the next UTC day, stable across the whole day', () => {
    const startOfDay = Date.UTC(2026, 11, 6);
    const endOfDay = Date.UTC(2026, 11, 6, 23, 59, 59);
    expect(quantizedExpiry(startOfDay)).toBe(quantizedExpiry(endOfDay));
    expect(quantizedExpiry(NOW)).toBe(Date.UTC(2026, 11, 8) / 1000);
    expect(quantizedExpiry(Date.UTC(2026, 11, 7))).toBe(Date.UTC(2026, 11, 9) / 1000);
  });
});

describe('verifyUploadSignature', () => {
  it('returns the viewer for a valid signature', () => {
    const params = parse(signUploadPath(PATH, 7, NOW));
    expect(verifyUploadSignature(PATH, params, NOW)).toBe(7);
  });

  it('rejects an expired signature', () => {
    const params = parse(signUploadPath(PATH, 7, NOW));
    const later = Number(params.exp) * 1000;
    expect(verifyUploadSignature(PATH, params, later - 1)).toBe(7);
    expect(verifyUploadSignature(PATH, params, later)).toBeNull();
  });

  it('rejects a changed path', () => {
    const params = parse(signUploadPath(PATH, 7, NOW));
    expect(verifyUploadSignature('/uploads/plant/b.webp', params, NOW)).toBeNull();
    expect(verifyUploadSignature('/uploads/plant/a-160.webp', params, NOW)).toBeNull();
  });

  it('rejects a changed viewer', () => {
    const params = parse(signUploadPath(PATH, 7, NOW));
    expect(verifyUploadSignature(PATH, { ...params, v: '8' }, NOW)).toBeNull();
  });

  it('rejects a changed expiry', () => {
    const params = parse(signUploadPath(PATH, 7, NOW));
    const extended = String(Number(params.exp) + 86_400);
    expect(verifyUploadSignature(PATH, { ...params, exp: extended }, NOW)).toBeNull();
  });

  it('rejects missing, malformed and repeated parameters', () => {
    const params = parse(signUploadPath(PATH, 7, NOW));
    expect(verifyUploadSignature(PATH, {}, NOW)).toBeNull();
    expect(verifyUploadSignature(PATH, { ...params, sig: 'abcd' }, NOW)).toBeNull();
    expect(verifyUploadSignature(PATH, { ...params, sig: [params.sig] }, NOW)).toBeNull();
    expect(verifyUploadSignature(PATH, { ...params, v: '7.5' }, NOW)).toBeNull();
    expect(verifyUploadSignature(PATH, { ...params, v: '-7' }, NOW)).toBeNull();
  });
});
