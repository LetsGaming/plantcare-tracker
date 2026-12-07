import { sql, type Kysely, type RawBuilder } from 'kysely';
import { toPublicImageUrl } from '../../../core/config';
import { getKysely } from '../../../core/database/db';
import type { Database } from '../../../core/database/schema';
import { toImageDto, type ImageDTO } from '../domain/imageDto';

/** Columns every module selects from `images` to build image DTOs. */
export const IMAGE_COLUMNS = [
  'id',
  'image_url',
  'upload_date',
  'variants',
  'width',
  'height',
  'placeholder',
] as const;

export interface ImageRow {
  id: number;
  image_url: string;
  upload_date: number;
  variants: number;
  width: number | null;
  height: number | null;
  placeholder: string | null;
}

export const imageRowToDto = (row: ImageRow): ImageDTO =>
  toImageDto({
    id: row.id,
    url: toPublicImageUrl(row.image_url),
    date: row.upload_date,
    variants: row.variants,
    width: row.width,
    height: row.height,
    placeholder: row.placeholder,
  });

export type ImageEntityType = 'plant' | 'substrate' | 'component';

/** Correlated subquery for the newest image of the entity that `outerIdRef` (such as `p.id`) names. */
export const newestImageIdSql = (
  entityType: ImageEntityType,
  outerIdRef: string,
): RawBuilder<number | null> =>
  sql<
    number | null
  >`(SELECT i.id FROM images i WHERE i.entity_type = ${sql.lit(entityType)} AND i.entity_id = ${sql.ref(outerIdRef)} ORDER BY i.upload_date DESC, i.id DESC LIMIT 1)`;

/** Loads the images with these ids in one query, keyed by image id. Null ids are skipped. */
export const loadCoverMap = async (
  coverIds: readonly (number | null)[],
  db: Kysely<Database> = getKysely(),
): Promise<Map<number, ImageDTO>> => {
  const ids = coverIds.filter((id): id is number => id !== null);
  const covers = new Map<number, ImageDTO>();
  if (ids.length === 0) return covers;
  const rows = await db
    .selectFrom('images')
    .select([...IMAGE_COLUMNS])
    .where('id', 'in', ids)
    .execute();
  for (const row of rows) covers.set(row.id, imageRowToDto(row));
  return covers;
};

/** Loads every image of the given entities in one query, oldest first, keyed by entity id. */
export const loadEntityImages = async (
  entityType: ImageEntityType,
  ids: readonly number[],
  db: Kysely<Database> = getKysely(),
): Promise<Map<number, ImageDTO[]>> => {
  const byEntity = new Map<number, ImageDTO[]>();
  if (ids.length === 0) return byEntity;
  const rows = await db
    .selectFrom('images')
    .select([...IMAGE_COLUMNS, 'entity_id'])
    .where('entity_type', '=', entityType)
    .where('entity_id', 'in', ids)
    .orderBy('upload_date')
    .orderBy('id')
    .execute();
  for (const row of rows) {
    const list = byEntity.get(row.entity_id) ?? [];
    list.push(imageRowToDto(row));
    byEntity.set(row.entity_id, list);
  }
  return byEntity;
};

/** The newest image of a list ordered oldest first, or null. */
export const coverOf = (images: readonly ImageDTO[]): ImageDTO | null =>
  images.length > 0 ? images[images.length - 1]! : null;
