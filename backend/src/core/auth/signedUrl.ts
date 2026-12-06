/**
 * core/auth/signedUrl.ts
 *
 * HMAC-signed upload urls. Images load through <img>, which cannot send a
 * bearer token, so a private image url carries the viewer it was issued to
 * and an expiry. The signature covers the path, the expiry and the viewer.
 * Expiry is quantized to the UTC day so the same url is emitted all day and
 * browser and service worker caches stay warm.
 */

import { createHmac, timingSafeEqual } from 'crypto';
import { getConfig } from '../config/env';

const KEY_DOMAIN = 'plantcare:signed-upload-url:v1';
const DAY_SECONDS = 86_400;

let cachedKey: { secret: string; key: Buffer } | null = null;

const signingKey = (): Buffer => {
  const { secret } = getConfig().jwt;
  if (cachedKey?.secret !== secret) {
    cachedKey = { secret, key: createHmac('sha256', secret).update(KEY_DOMAIN).digest() };
  }
  return cachedKey.key;
};

const signaturePayload = (pathname: string, exp: number, viewerId: number): string =>
  `${pathname}\n${exp}\n${viewerId}`;

const computeSignature = (pathname: string, exp: number, viewerId: number): Buffer =>
  createHmac('sha256', signingKey())
    .update(signaturePayload(pathname, exp, viewerId))
    .digest();

/** End of the next UTC day, in unix seconds. */
export const quantizedExpiry = (nowMs: number = Date.now()): number =>
  (Math.floor(nowMs / 1000 / DAY_SECONDS) + 2) * DAY_SECONDS;

/** Query string (without "?") that authorizes `viewerId` to read `pathname`. */
export const signUploadPath = (
  pathname: string,
  viewerId: number,
  nowMs: number = Date.now(),
): string => {
  const exp = quantizedExpiry(nowMs);
  const sig = computeSignature(pathname, exp, viewerId).toString('hex');
  return `exp=${exp}&v=${viewerId}&sig=${sig}`;
};

export interface UploadSignatureParams {
  exp?: unknown;
  v?: unknown;
  sig?: unknown;
}

const POSITIVE_INTEGER = /^[1-9]\d{0,15}$/;
const HEX_SIGNATURE = /^[0-9a-f]{64}$/;

/** The viewer id the signature was issued to, or null when invalid or expired. */
export const verifyUploadSignature = (
  pathname: string,
  params: UploadSignatureParams,
  nowMs: number = Date.now(),
): number | null => {
  const { exp, v, sig } = params;
  if (typeof exp !== 'string' || typeof v !== 'string' || typeof sig !== 'string') return null;
  if (!POSITIVE_INTEGER.test(exp) || !POSITIVE_INTEGER.test(v) || !HEX_SIGNATURE.test(sig)) {
    return null;
  }
  const expiry = Number(exp);
  if (expiry * 1000 <= nowMs) return null;
  const viewerId = Number(v);
  const expected = computeSignature(pathname, expiry, viewerId);
  const given = Buffer.from(sig, 'hex');
  return timingSafeEqual(expected, given) ? viewerId : null;
};
