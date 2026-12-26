/**
 * Ordering: an update drops the old file only after the database points at the new one. Deleting
 * one image removes the file first, because a dangling row is worse than a dangling file.
 */

import type {
  EntityImagePurger,
  ImageActor,
  ImageRepository,
  ImageStorage,
  ImageRecord,
  ImageVariantMeta,
  ProcessedUpload,
  StoredImage,
  EntityType,
  UploadedFile,
} from '../domain/Image';
import { MAX_IMAGES_PER_ENTITY } from '../domain/Image';
import type { ImageAccessPolicy } from './ImageAccessPolicy';
import { parseCaptureDate } from './captureDate';
import { ConflictError, NotFoundError, ValidationError } from '../../../core/errors';
import { toEpochSeconds } from '../../../core/utils/time';
import { signImageUrl, toPublicImageUrl, toStoredImagePath } from '../../../core/config';

const toRecord = ({
  id,
  url,
  date,
  entityType,
  width,
  height,
  placeholder,
  variants,
}: StoredImage): ImageRecord => ({
  id,
  url,
  date,
  entityType,
  width,
  height,
  placeholder,
  variants,
});

const pickVariantMeta = ({
  width,
  height,
  placeholder,
  variants,
}: ImageVariantMeta): ImageVariantMeta => ({ width, height, placeholder, variants });

export interface UploadImageInput {
  actor: ImageActor;
  entityType: EntityType;
  entityId: number;
  file: UploadedFile;
  /** Epoch ms; wins over the EXIF date. */
  date?: string | number;
}

export interface StoredImageEvent {
  imageId: number;
  entityType: EntityType;
  imageUrl: string;
}

export type ImageStoredListener = (event: StoredImageEvent) => void;

export type ImageRemovedListener = (event: { entityType: EntityType; ownerUserId: number }) => void;

export interface UploadImageResult {
  url: string;
  capturedAt: Date;
}

export interface UpdateImageInput {
  actor: ImageActor;
  imageId: number;
  file?: UploadedFile;
  date?: string | number;
}

export interface ImageUseCaseDeps {
  repo: ImageRepository;
  storage: ImageStorage;
  access: ImageAccessPolicy;
  purger: EntityImagePurger;
  onStored?: ImageStoredListener;
  onRemoved?: ImageRemovedListener;
}

export const imageUseCases = ({
  repo,
  storage,
  access,
  purger,
  onStored,
  onRemoved,
}: ImageUseCaseDeps) => ({
  upload: async (input: UploadImageInput): Promise<UploadImageResult> => {
    await access.assertCanModify(input.entityType, input.entityId, input.actor);
    if ((await repo.countByEntity(input.entityType, input.entityId)) >= MAX_IMAGES_PER_ENTITY) {
      throw new ConflictError('This item already has the maximum number of photos');
    }

    const explicitMs = input.date === undefined ? undefined : parseCaptureDate(input.date);

    const processed = await storage.processUpload(input.file, input.entityType);
    const capturedAt = explicitMs === undefined ? processed.capturedAt : new Date(explicitMs);

    const stored = toStoredImagePath(input.entityType, processed.filename);
    let imageId: number;
    try {
      imageId = await repo.create(
        input.entityType,
        input.entityId,
        stored,
        toEpochSeconds(capturedAt) ?? undefined,
        pickVariantMeta(processed),
      );
    } catch (err) {
      await storage.remove(input.entityType, processed.filename, processed.variants);
      throw err;
    }
    onStored?.({ imageId, entityType: input.entityType, imageUrl: stored });

    return { url: signImageUrl(toPublicImageUrl(stored)), capturedAt };
  },

  list: async (
    entityType: EntityType,
    entityId: number,
    actor: ImageActor,
  ): Promise<ImageRecord[]> => {
    if (!Number.isInteger(entityId) || entityId <= 0) {
      throw new ValidationError('entityId query parameter must be a positive integer', {
        entityId: 'must be a positive integer',
      });
    }
    await access.assertCanView(entityType, entityId, actor);
    return repo.findByEntity(entityType, entityId);
  },

  update: async (input: UpdateImageInput): Promise<ImageRecord> => {
    if (!input.file && input.date === undefined) {
      throw new ValidationError('No file or date provided for update.');
    }

    const existing = await repo.findById(input.imageId);
    if (!existing) throw new NotFoundError('Image');
    await access.assertCanModify(existing.entityType, existing.entityId, input.actor);

    let uploadDate: number | undefined;
    if (input.date !== undefined) {
      uploadDate = Math.floor(parseCaptureDate(input.date) / 1000);
    }

    let newUrl: string | undefined;
    let newMeta: ImageVariantMeta | undefined;
    let processed: ProcessedUpload | undefined;
    if (input.file) {
      processed = await storage.processUpload(input.file, existing.entityType);
      newUrl = toStoredImagePath(existing.entityType, processed.filename);
      newMeta = pickVariantMeta(processed);
    }

    try {
      const applied = await repo.update(
        input.imageId,
        { imageUrl: newUrl, uploadDate, ...newMeta },
        newUrl ? existing.url : undefined,
      );
      if (!applied) throw new ConflictError('This photo was changed in the meantime');
    } catch (err) {
      if (processed) {
        await storage.remove(existing.entityType, processed.filename, processed.variants);
      }
      throw err;
    }

    if (newUrl) {
      await storage.remove(existing.entityType, existing.url, existing.variants);
      onStored?.({
        imageId: input.imageId,
        entityType: existing.entityType,
        imageUrl: newUrl,
      });
    }

    const updated = await repo.findById(input.imageId);
    if (!updated) throw new NotFoundError('Image');
    return toRecord(updated);
  },

  remove: async (imageId: number, actor: ImageActor): Promise<void> => {
    const image = await repo.findById(imageId);
    if (!image) throw new NotFoundError('Image');
    await access.assertCanModify(image.entityType, image.entityId, actor);

    await repo.delete(imageId);
    await storage.remove(image.entityType, image.url, image.variants);
    onRemoved?.({ entityType: image.entityType, ownerUserId: actor.id });
  },

  removeForEntity: async (
    entityType: EntityType,
    entityId: number,
    actor: ImageActor,
  ): Promise<void> => {
    await access.assertCanModify(entityType, entityId, actor);
    await purger.purge(entityType, entityId);
    onRemoved?.({ entityType, ownerUserId: actor.id });
  },
});
