/**
 * The directory comes from the entity type whitelist and the file from path.basename,
 * so user input never reaches another path.
 */

import fs from 'fs';
import path from 'path';
import type { FastifyPluginAsync } from 'fastify';
import {
  SALES_PHOTO_DIR,
  SALES_PHOTO_FILE,
  STATIC_UPLOADS_ROUTE,
  getUploadsDirectory,
} from '../../../core/config';
import { createLimiter } from '../../../core/middleware';
import { isEntityType } from '../domain/Image';
import { UploadAccess } from '../application/UploadAccess';
import { SQLiteImageEntityLookup } from '../infrastructure/SQLiteImageEntityLookup';
import { SQLiteStoredImageIndex } from '../infrastructure/SQLiteStoredImageIndex';

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_PER_IP = 1500;
const PUBLIC_CACHE_CONTROL = 'public, max-age=86400';
const PRIVATE_CACHE_CONTROL = 'private, max-age=3600';

const SAFE_FILENAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const CONTENT_TYPES: Record<string, string> = {
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
};

export const uploadRoutes: FastifyPluginAsync = async (app) => {
  const limiter = createLimiter(app, {
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: RATE_LIMIT_MAX_PER_IP,
  });
  const access = new UploadAccess(new SQLiteStoredImageIndex(), new SQLiteImageEntityLookup());

  app.get(
    `${STATIC_UPLOADS_ROUTE}/:entityType/:file`,
    { preHandler: limiter },
    async (request, reply) => {
      const { entityType, file } = request.params as { entityType: string; file: string };
      const filename = path.basename(file);
      const contentType = CONTENT_TYPES[path.extname(filename).toLowerCase()];
      const isSalesPhoto = entityType === SALES_PHOTO_DIR && SALES_PHOTO_FILE.test(filename);
      if (
        !(isEntityType(entityType) || isSalesPhoto) ||
        filename !== file ||
        !SAFE_FILENAME.test(filename) ||
        filename.includes('..') ||
        !contentType
      ) {
        return reply.callNotFound();
      }

      const decision = isEntityType(entityType)
        ? await access.resolve(entityType, filename, request.query as Record<string, unknown>)
        : 'public';
      if (decision === 'denied') return reply.callNotFound();

      const localPath = path.join(getUploadsDirectory(), entityType, filename);
      let stat: fs.Stats;
      try {
        stat = await fs.promises.stat(localPath);
      } catch {
        return reply.callNotFound();
      }
      if (!stat.isFile()) return reply.callNotFound();

      const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
      void reply
        .header(
          'Cache-Control',
          decision === 'public' ? PUBLIC_CACHE_CONTROL : PRIVATE_CACHE_CONTROL,
        )
        .header('ETag', etag)
        .header('Last-Modified', stat.mtime.toUTCString());
      if (request.headers['if-none-match'] === etag) return reply.code(304).send();

      return reply
        .type(contentType)
        .header('Content-Length', stat.size)
        .send(fs.createReadStream(localPath));
    },
  );
};
