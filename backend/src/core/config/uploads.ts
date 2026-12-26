/**
 * The database keeps origin-free paths ("/uploads/plant/a.webp"), so the host can change
 * without rewriting rows.
 */

import { getConfig } from './env';
import { requestContext } from '../logging/logger';
import { signUploadPath } from '../auth/signedUrl';

export const STATIC_UPLOADS_ROUTE = '/uploads';

export function getUploadsDirectory(): string {
  return getConfig().uploadsDir;
}

/** Cached shop photos: public, and no part of the user uploads. */
export const SALES_PHOTO_DIR = 'sales';
export const SALES_PHOTO_FILE = /^[a-f0-9]{64}\.webp$/;

export const toStoredImagePath = (entityType: string, filename: string): string =>
  `${STATIC_UPLOADS_ROUTE}/${entityType}/${filename}`;

const ABSOLUTE_URL = /^https?:\/\//i;

/** Absolute values come from rows that predate relative storage. */
export const toPublicImageUrl = (stored: string): string => {
  if (ABSOLUTE_URL.test(stored)) return stored;
  const { publicBaseUrl, port } = getConfig();
  const origin = publicBaseUrl ?? requestContext.getStore()?.origin ?? `http://localhost:${port}`;
  return `${origin}${stored.startsWith('/') ? stored : `/${stored}`}`;
};

export const IMAGE_WIDTHS = { small: 160, medium: 480, main: 1024 } as const;

export const GENERATED_VARIANT_WIDTHS = [IMAGE_WIDTHS.small, IMAGE_WIDTHS.medium] as const;

export const VARIANT_SUFFIX = new RegExp(
  `-(?:${GENERATED_VARIANT_WIDTHS.join('|')})(\\.[A-Za-z0-9]+)$`,
);

export const variantName = (pathOrUrl: string, width: number): string =>
  pathOrUrl.replace(/\.webp$/i, `-${width}.webp`);

export const variantUrl = variantName;

const UPLOAD_URL = /^((?:https?:\/\/[^/?#]+)?)(\/uploads\/[^?#]*)$/i;

export const signImageUrl = (url: string): string => {
  const viewerId = requestContext.getStore()?.viewerId;
  if (viewerId === undefined) return url;
  const match = UPLOAD_URL.exec(url);
  if (!match) return url;
  return `${url}?${signUploadPath(match[2], viewerId)}`;
};
