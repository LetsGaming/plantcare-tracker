/**
 * modules/images/infrastructure/SQLiteImageRepository.ts
 *
 * SQLite implementation of the ImageRepository port.
 * Single table `images`: id, image_url, entity_type, entity_id, upload_date,
 * plus the variant metadata (width, height, placeholder, variants).
 */

import { sql, type Updateable } from 'kysely';
import { getKysely } from '../../../core/database/db';
import { toPublicImageUrl } from '../../../core/config';
import type { ImagesTable } from '../../../core/database/schema';
import type {
  ImageRepository,
  ImageRecord,
  StoredImage,
  EntityType,
  UpdateImageDTO,
  ImageVariantMeta,
} from '../domain/Image';

const withPublicUrl = <T extends { url: string }>(row: T): T => ({
  ...row,
  url: toPublicImageUrl(row.url),
});

const RECORD_COLUMNS = [
  'id',
  'image_url as url',
  'upload_date as date',
  'entity_type as entityType',
  'width',
  'height',
  'placeholder',
  'variants',
] as const;

const imageRecords = () => getKysely().selectFrom('images').select(RECORD_COLUMNS);

export class SQLiteImageRepository implements ImageRepository {
  async findByEntity(entityType: EntityType, entityId: number): Promise<ImageRecord[]> {
    const rows = await imageRecords()
      .where('entity_type', '=', entityType)
      .where('entity_id', '=', entityId)
      .orderBy('upload_date', 'asc')
      .orderBy('id', 'asc')
      .execute();
    return rows.map(withPublicUrl);
  }

  async countByEntity(entityType: EntityType, entityId: number): Promise<number> {
    const row = await getKysely()
      .selectFrom('images')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('entity_type', '=', entityType)
      .where('entity_id', '=', entityId)
      .executeTakeFirstOrThrow();
    return Number(row.n);
  }

  async findById(imageId: number): Promise<StoredImage | null> {
    const row = await imageRecords()
      .select('entity_id as entityId')
      .where('id', '=', imageId)
      .executeTakeFirst();
    return row ? withPublicUrl(row) : null;
  }

  async create(
    entityType: EntityType,
    entityId: number,
    imageUrl: string,
    uploadDate?: number,
    meta?: ImageVariantMeta,
  ): Promise<number> {
    const result = await getKysely()
      .insertInto('images')
      .values({
        image_url: imageUrl,
        entity_type: entityType,
        entity_id: entityId,
        upload_date: sql<number>`COALESCE(${uploadDate ?? null}, strftime('%s','now'))`,
        ...(meta && {
          width: meta.width,
          height: meta.height,
          placeholder: meta.placeholder,
          variants: meta.variants,
        }),
      })
      .executeTakeFirstOrThrow();
    return Number(result.insertId);
  }

  async update(imageId: number, fields: UpdateImageDTO): Promise<void> {
    const changes: Updateable<ImagesTable> = {};
    if (fields.imageUrl !== undefined) changes.image_url = fields.imageUrl;
    if (fields.uploadDate !== undefined) changes.upload_date = fields.uploadDate;
    if (fields.width !== undefined) changes.width = fields.width;
    if (fields.height !== undefined) changes.height = fields.height;
    if (fields.placeholder !== undefined) changes.placeholder = fields.placeholder;
    if (fields.variants !== undefined) changes.variants = fields.variants;
    if (!Object.keys(changes).length) return;
    await getKysely()
      .transaction()
      .execute(async (trx) => {
        await trx.updateTable('images').set(changes).where('id', '=', imageId).execute();
        // The vector describes the old file; without a row the embedding backfill finds the image again.
        if (fields.imageUrl !== undefined) {
          await trx.deleteFrom('image_embeddings').where('image_id', '=', imageId).execute();
        }
      });
  }

  async delete(imageId: number): Promise<void> {
    await getKysely().deleteFrom('images').where('id', '=', imageId).execute();
  }

  /**
   * Deletes all images of an entity inside one transaction and returns
   * the deleted records so the caller can clean up the files.
   */
  async deleteByEntity(entityType: EntityType, entityId: number): Promise<ImageRecord[]> {
    return getKysely()
      .transaction()
      .execute(async (trx) => {
        const images = await trx
          .selectFrom('images')
          .select(RECORD_COLUMNS)
          .where('entity_type', '=', entityType)
          .where('entity_id', '=', entityId)
          .orderBy('upload_date', 'asc')
          .orderBy('id', 'asc')
          .execute();
        if (images.length) {
          await trx
            .deleteFrom('images')
            .where(
              'id',
              'in',
              images.map((i) => i.id),
            )
            .execute();
        }
        return images.map(withPublicUrl);
      });
  }
}
