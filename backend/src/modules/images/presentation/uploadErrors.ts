/** Separate from imageRoutes so tests can load it without the SQLite and Sharp adapters. */

import { ValidationError } from '../../../core/errors';

/** Uploads are buffered in memory, so an unbounded one is a direct OOM/DoS vector. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const MULTIPART_LIMITS = {
  fileSize: MAX_UPLOAD_BYTES,
  files: 1,
  fields: 4,
  fieldSize: 1024,
  parts: 5,
} as const;

const MULTIPART_ERROR_CODES = new Set([
  'FST_REQ_FILE_TOO_LARGE',
  'FST_FILES_LIMIT',
  'FST_PARTS_LIMIT',
  'FST_FIELDS_LIMIT',
  'FST_PROTO_VIOLATION',
  'FST_INVALID_MULTIPART_CONTENT_TYPE',
]);

export const translateUploadError = (err: unknown): unknown => {
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code !== 'string' || !MULTIPART_ERROR_CODES.has(code)) return err;
  return new ValidationError(
    code === 'FST_REQ_FILE_TOO_LARGE'
      ? `File too large. Maximum size is ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`
      : `Upload failed: ${(err as Error).message}`,
  );
};
