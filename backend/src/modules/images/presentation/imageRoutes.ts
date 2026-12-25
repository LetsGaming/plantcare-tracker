import multipart from '@fastify/multipart';
import type { FastifyPluginAsync } from 'fastify';
import { SQLiteImageRepository } from '../infrastructure/SQLiteImageRepository';
import { LocalImageStorage } from '../infrastructure/LocalImageStorage';
import type { ImageRemovedListener, ImageStoredListener } from '../application/ImageUseCases';
import { createImageController } from './imageController';
import { SQLiteImageEntityLookup } from '../infrastructure/SQLiteImageEntityLookup';
import { ImageAccessPolicy } from '../application/ImageAccessPolicy';
import { IMAGE_ENTITY_TYPES, isEntityType } from '../domain/Image';
import { ValidationError } from '../../../core/errors';
import {
  authenticateToken,
  createLimiter,
  globalErrorHandler,
  numericParam,
  perUserKey,
} from '../../../core/middleware';
import type { Hook } from '../../../core/middleware';
import { MULTIPART_LIMITS, translateUploadError } from './uploadErrors';

const UPLOAD_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const UPLOAD_RATE_LIMIT_MAX_PER_USER = 30;

const validateEntityType: Hook = async (request) => {
  const value = (request.params as { entityType?: string }).entityType;
  if (!value || !isEntityType(value)) {
    throw new ValidationError(`entityType must be one of: ${IMAGE_ENTITY_TYPES.join(', ')}`);
  }
};

export interface ImageRouterDeps {
  onImageStored?: ImageStoredListener;
  onImageRemoved?: ImageRemovedListener;
}

export const imageRoutes =
  (deps: ImageRouterDeps = {}): FastifyPluginAsync =>
  async (app) => {
    const uploadLimiter = createLimiter(app, {
      windowMs: UPLOAD_RATE_LIMIT_WINDOW_MS,
      max: UPLOAD_RATE_LIMIT_MAX_PER_USER,
      key: perUserKey,
    });
    const repo = new SQLiteImageRepository();
    const storage = new LocalImageStorage();
    const access = new ImageAccessPolicy(new SQLiteImageEntityLookup());
    const ctrl = createImageController(
      repo,
      storage,
      access,
      deps.onImageStored,
      deps.onImageRemoved,
    );

    // Parts are buffered in memory; the size cap bounds it per upload.
    await app.register(multipart, {
      attachFieldsToBody: true,
      limits: MULTIPART_LIMITS,
    });
    app.setErrorHandler((error, request, reply) =>
      globalErrorHandler(translateUploadError(error), request, reply),
    );

    app.post(
      '/:entityType/:entityId',
      { onRequest: [authenticateToken, validateEntityType, uploadLimiter] },
      ctrl.uploadImage,
    );

    app.get(
      '/:entityType',
      { onRequest: [authenticateToken, validateEntityType] },
      ctrl.listEntityImages,
    );

    app.patch('/:id', { onRequest: [authenticateToken, uploadLimiter] }, ctrl.updateImage);

    // Only numeric ids belong to this route.
    app.delete('/:id', { onRequest: authenticateToken }, async (request, reply) => {
      const id = numericParam(request, 'id');
      if (!Number.isInteger(id) || id <= 0) return reply.callNotFound();
      return ctrl.deleteImage(request, reply);
    });

    app.delete(
      '/:entityType/:entityId',
      { onRequest: [authenticateToken, validateEntityType] },
      ctrl.deleteEntityImages,
    );
  };
