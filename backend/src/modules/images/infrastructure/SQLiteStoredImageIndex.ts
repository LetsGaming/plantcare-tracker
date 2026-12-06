/**
 * modules/images/infrastructure/SQLiteStoredImageIndex.ts
 *
 * Finds the image row behind a stored upload path. Rows hold origin-free
 * paths; rows from before relative storage may hold an absolute url, which
 * the suffix match still finds.
 */

import { getKysely } from '../../../core/database/db';
import { isEntityType } from '../domain/Image';
import type { StoredImageIndex, StoredImageOwner } from '../domain/StoredImageIndex';

export class SQLiteStoredImageIndex implements StoredImageIndex {
  async findByPath(storedPath: string): Promise<StoredImageOwner | null> {
    const db = getKysely();
    const exact = await db
      .selectFrom('images')
      .select(['entity_type', 'entity_id'])
      .where('image_url', '=', storedPath)
      .executeTakeFirst();
    const row =
      exact ??
      (await db
        .selectFrom('images')
        .select(['entity_type', 'entity_id'])
        .where('image_url', 'like', 'http%')
        .where((eb) =>
          eb(eb.fn('substr', ['image_url', eb.val(-storedPath.length)]), '=', storedPath),
        )
        .executeTakeFirst());
    if (!row || !isEntityType(row.entity_type)) return null;
    return { entityType: row.entity_type, entityId: row.entity_id };
  }
}
