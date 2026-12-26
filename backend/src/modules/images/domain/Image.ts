export const IMAGE_ENTITY_TYPES = ['plant', 'substrate', 'component'] as const;
export type EntityType = (typeof IMAGE_ENTITY_TYPES)[number];

export const isEntityType = (value: string): value is EntityType =>
  (IMAGE_ENTITY_TYPES as readonly string[]).includes(value);

export const MAX_IMAGES_PER_ENTITY = 30;

/** Checked against the decoded content, not the file name or content type. */
export const ACCEPTED_IMAGE_FORMATS: readonly string[] = ['jpeg', 'png', 'webp'];

/** variants = 1 means the 160 and 480 px files exist. */
export interface ImageVariantMeta {
  width: number | null;
  height: number | null;
  placeholder: string | null;
  variants: number;
}

export interface ImageRecord extends ImageVariantMeta {
  id: number;
  url: string;
  /** Unix epoch seconds. */
  date: number;
  entityType: EntityType;
}

export interface StoredImage extends ImageRecord {
  entityId: number;
}

export interface ImageActor {
  id: number;
  role: string;
}

export interface ImageEntityInfo {
  /** Null for entities nobody owns (the component catalogue). */
  ownerId: number | null;
  isPublic: boolean;
}

export interface ImageEntityLookup {
  find(entityType: EntityType, entityId: number): Promise<ImageEntityInfo | null>;
}

export interface EntityImageCleanup {
  /** Never throws: the entity is already gone. */
  removeAll(entityType: EntityType, entityId: number): Promise<void>;
}

export interface EntityImagePurger {
  purge(entityType: EntityType, entityId: number): Promise<void>;
}

export interface UpdateImageDTO extends Partial<ImageVariantMeta> {
  imageUrl?: string;
  /** Unix epoch seconds. */
  uploadDate?: number;
}

export interface UploadedFile {
  buffer: Buffer;
  originalName: string;
}

export interface ImageRepository {
  findByEntity(entityType: EntityType, entityId: number): Promise<ImageRecord[]>;
  findById(imageId: number): Promise<StoredImage | null>;
  countByEntity(entityType: EntityType, entityId: number): Promise<number>;
  create(
    entityType: EntityType,
    entityId: number,
    imageUrl: string,
    uploadDate?: number,
    meta?: ImageVariantMeta,
  ): Promise<number>;
  /** False when the row is gone or no longer points at `expectedUrl`. */
  update(imageId: number, fields: UpdateImageDTO, expectedUrl?: string): Promise<boolean>;
  delete(imageId: number): Promise<void>;
  deleteByEntity(entityType: EntityType, entityId: number): Promise<ImageRecord[]>;
}

export interface ProcessedUpload extends ImageVariantMeta {
  filename: string;
  capturedAt: Date;
}

export interface ImageStorage {
  processUpload(file: UploadedFile, entityType: EntityType): Promise<ProcessedUpload>;

  read(entityType: EntityType, imageUrl: string): Promise<Buffer>;

  /** With `variants` undefined, variant files are removed when they exist. Missing files are ignored. */
  remove(entityType: string, imageUrl: string, variants?: number): Promise<void>;
}
