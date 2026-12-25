import type { Sharp } from 'sharp';

export class EmbedderBusyError extends Error {
  constructor() {
    super('Too many images are being embedded right now');
    this.name = 'EmbedderBusyError';
  }
}

export interface Embedder {
  readonly modelId: string;
  readonly confidentScore: number;
  embed(image: Buffer): Promise<Float32Array>;
  /** Clones the pipeline, so the caller opens the file once. */
  embedDecoded?(source: Sharp): Promise<Float32Array>;
  isBusy?(): boolean;
}

export interface PlantVector {
  plantId: number;
  imageId: number;
  vector: Float32Array;
}

export interface PlantMatch {
  plantId: number;
  score: number;
}

export interface MissingImage {
  imageId: number;
  imageUrl: string;
}

export interface EmbeddingRepository {
  save(imageId: number, model: string, vector: Float32Array): Promise<void>;
  vectorsForUser(userId: number, model: string): Promise<PlantVector[]>;
  plantImagesMissing(model: string, limit?: number, afterId?: number): Promise<MissingImage[]>;
  anyMissing(model: string): Promise<boolean>;
  countMissing(model: string): Promise<number>;
}

export interface PendingSnapshot {
  userId: number;
  path: string;
  vector: Float32Array;
  expiresAt: number;
}

export interface SnapshotStore {
  put(userId: number, webp: Buffer, vector: Float32Array): Promise<string>;
  take(id: string, userId: number): PendingSnapshot | null;
}

export interface RecognitionLogger {
  warn(msg: string): void;
  warn(obj: object, msg: string): void;
  info(obj: object, msg: string): void;
}

export interface EmbedQueueStats {
  queued: number;
  pending: number;
  deferred: number;
}
