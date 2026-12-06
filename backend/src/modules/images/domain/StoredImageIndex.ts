import type { EntityType } from './Image';

export interface StoredImageOwner {
  entityType: EntityType;
  entityId: number;
}

/** Finds the image row behind a stored upload path. */
export interface StoredImageIndex {
  findByPath(storedPath: string): Promise<StoredImageOwner | null>;
}
