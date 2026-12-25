/**
 * modules/images/presentation/imageController.ts
 *
 * Thin controller for the images module: extract HTTP inputs (params,
 * query, multipart parts), call the use case, shape the response. All
 * rules (validation, deletion ordering, URL building) live in the
 * application layer.
 */

import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  imageUseCases,
  type ImageRemovedListener,
  type ImageStoredListener,
} from '../application/ImageUseCases';
import type { ImageAccessPolicy } from '../application/ImageAccessPolicy';
import { ImageCleanupService } from '../application/ImageCleanupService';
import type {
  ImageActor,
  ImageRepository,
  ImageStorage,
  ImageRecord,
  EntityType,
} from '../domain/Image';
import { numericParam } from '../../../core/middleware';
import { created, data, noContent } from '../../../core/http/reply';
import { ValidationError } from '../../../core/errors';
import { formatToDBDate } from '../../../core/utils';
import { readUpload } from './multipartUpload';
import { toImageDto } from '../domain/imageDto';

const toWire = (record: ImageRecord) => ({
  ...toImageDto(record),
  entityType: record.entityType,
});

// ── HTTP input helpers ────────────────────────────────────────────────────────

const entityTypeParam = (req: FastifyRequest): EntityType =>
  (req.params as { entityType: string }).entityType as EntityType; // validated by the entity type hook

const actorOf = (req: FastifyRequest): ImageActor => ({ id: req.user!.id, role: req.user!.role });

export const createImageController = (
  repo: ImageRepository,
  storage: ImageStorage,
  access: ImageAccessPolicy,
  onStored?: ImageStoredListener,
  onRemoved?: ImageRemovedListener,
) => {
  const images = imageUseCases({
    repo,
    storage,
    access,
    purger: new ImageCleanupService(repo, storage),
    onStored,
    onRemoved,
  });

  return {
    uploadImage: async (req: FastifyRequest, reply: FastifyReply) => {
      const entityType = entityTypeParam(req);
      const entityId = numericParam(req, 'entityId');
      const { file, fields } = await readUpload(req);
      if (!file) throw new ValidationError('No image file provided.');

      const { url, capturedAt } = await images.upload({
        actor: actorOf(req),
        entityType,
        entityId,
        file,
        date: fields['date'],
      });

      return created(
        reply,
        { path: url, date: formatToDBDate(capturedAt.getTime()) },
        `/images/${entityType}?entityId=${entityId}`,
      );
    },

    listEntityImages: async (req: FastifyRequest) => {
      const records = await images.list(
        entityTypeParam(req),
        Number((req.query as { entityId?: string }).entityId),
        actorOf(req),
      );
      return data(records.map(toWire));
    },

    updateImage: async (req: FastifyRequest) => {
      const { file, fields } = await readUpload(req);
      const record = await images.update({
        actor: actorOf(req),
        imageId: numericParam(req, 'id'),
        file,
        date: fields['date'],
      });
      return data(toWire(record));
    },

    deleteImage: async (req: FastifyRequest, reply: FastifyReply) => {
      await images.remove(numericParam(req, 'id'), actorOf(req));
      return noContent(reply);
    },

    deleteEntityImages: async (req: FastifyRequest, reply: FastifyReply) => {
      await images.removeForEntity(
        entityTypeParam(req),
        numericParam(req, 'entityId'),
        actorOf(req),
      );
      return noContent(reply);
    },
  };
};
