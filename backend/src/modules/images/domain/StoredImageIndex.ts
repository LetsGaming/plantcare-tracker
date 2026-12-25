import type { EntityType } from './Image';

export interface StoredImageOwner {
  entityType: EntityType;
  entityId: number;
}

export interface StoredImageIndex {
  findByPath(storedPath: string): Promise<StoredImageOwner | null>;
}
