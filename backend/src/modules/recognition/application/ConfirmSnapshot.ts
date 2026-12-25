import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { ImageRepository, ImageVariantMeta } from '../../images/domain/Image';
import { MAX_IMAGES_PER_ENTITY } from '../../images/domain/Image';
import type { wateringUseCases } from '../../watering/application/WateringUseCases';
import { GENERATED_VARIANT_WIDTHS, toStoredImagePath, variantName } from '../../../core/config';
import { NotFoundError } from '../../../core/errors';
import { parseOrThrow } from '../../../core/validation';
import type {
  EmbeddingRepository,
  PendingSnapshot,
  RecognitionLogger,
  SnapshotStore,
} from '../domain/Recognition';

type CreateWatering = ReturnType<typeof wateringUseCases>['create'];

const ConfirmSchema = z.object({
  plantId: z.number().int().positive(),
  usedFertilizer: z.boolean().default(false),
  fertilizerTypeId: z.number().int().nullable().optional(),
  keepPhoto: z.boolean().default(true),
});

export interface ConfirmResult {
  recordId: number;
  imageId: number | null;
}

export class ConfirmSnapshotUseCase {
  constructor(
    private readonly createWatering: CreateWatering,
    private readonly images: ImageRepository,
    private readonly embeddings: EmbeddingRepository,
    private readonly snapshots: SnapshotStore,
    private readonly modelId: string,
    private readonly uploadsDir: string,
    private readonly log: Pick<RecognitionLogger, 'warn'>,
    private readonly rescanEmbeddings: () => void = () => undefined,
    /** Writes the resized variants of a stored plant image; without it the row stays pending. */
    private readonly createVariants?: (filename: string) => Promise<ImageVariantMeta>,
  ) {}

  async execute(userId: number, snapshotId: string, input: unknown): Promise<ConfirmResult> {
    const data = parseOrThrow(ConfirmSchema, input, 'Invalid confirmation');
    const snap = this.snapshots.take(snapshotId, userId);
    if (!snap) throw new NotFoundError('Snapshot');
    try {
      const { record } = await this.createWatering(data.plantId, userId, {
        usedFertilizer: data.usedFertilizer,
        fertilizerTypeId: data.fertilizerTypeId,
      });
      if (!data.keepPhoto) return { recordId: record.id, imageId: null };

      const imageId = await this.keepPhoto(snap, data.plantId);
      return { recordId: record.id, imageId };
    } finally {
      await rm(snap.path, { force: true });
    }
  }

  /** Without variants the row stays pending and the image is served at full size. */
  private async variantsOrNull(
    filename: string,
    target: string,
    plantId: number,
  ): Promise<ImageVariantMeta | null> {
    try {
      return this.createVariants ? await this.createVariants(filename) : null;
    } catch (err) {
      this.log.warn({ err, plantId }, 'snapshot photo variants could not be created');
      await this.removeFiles(target, false);
      return null;
    }
  }

  private async removeFiles(target: string, includeMain = true): Promise<void> {
    const files = GENERATED_VARIANT_WIDTHS.map((width) => variantName(target, width));
    if (includeMain) files.push(target);
    await Promise.all(files.map((file) => rm(file, { force: true })));
  }

  /** Best effort: the watering record already exists, so a photo failure never fails the request. */
  private async keepPhoto(snap: PendingSnapshot, plantId: number): Promise<number | null> {
    const filename = `${Date.now()}-${randomUUID()}-snapshot.webp`;
    const target = path.join(this.uploadsDir, 'plant', filename);
    let imageId: number;
    try {
      if ((await this.images.countByEntity('plant', plantId)) >= MAX_IMAGES_PER_ENTITY) {
        this.log.warn(
          { plantId },
          'snapshot photo skipped: the plant has the maximum number of photos',
        );
        return null;
      }
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(snap.path, target, constants.COPYFILE_EXCL);
      const meta = await this.variantsOrNull(filename, target, plantId);
      imageId = await this.images.create(
        'plant',
        plantId,
        toStoredImagePath('plant', filename),
        Math.floor(Date.now() / 1000),
        meta ?? undefined,
      );
    } catch (err) {
      this.log.warn({ err, plantId }, 'snapshot photo could not be stored');
      await this.removeFiles(target);
      return null;
    }
    try {
      await this.embeddings.save(imageId, this.modelId, snap.vector);
    } catch (err) {
      this.log.warn({ err, imageId }, 'snapshot photo embedding failed');
      this.rescanEmbeddings();
    }
    return imageId;
  }
}
