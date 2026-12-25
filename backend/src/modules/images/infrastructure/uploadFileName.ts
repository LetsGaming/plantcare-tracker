import crypto from 'crypto';

/** Filename tokens that leak device or account context and are dropped. */
const PII_REDLIST = ['admin', 'user', 'owner', 'desktop', 'download', 'iphone', 'android', 'tmp'];
/** Maximum length of the descriptive part of a generated filename. */
const FILENAME_BASE_MAX_LENGTH = 25;

/**
 * Turns an arbitrary client filename into a short, PII-free base name.
 * Context keywords (e.g. the entity type) survive the redlist filter.
 */
export const anonymizeImageName = (fileName: string, contextKeywords: string[] = []): string => {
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
