import sharp, { type Sharp } from 'sharp';
import type { UploadedFile } from '../../images/domain/Image';
import { ACCEPTED_IMAGE_FORMATS } from '../../images/domain/Image';
import { ValidationError } from '../../../core/errors';
import {
  EmbedderBusyError,
  type Embedder,
  EmbeddingRepository,
  PlantMatch,
  SnapshotStore,
} from '../domain/Recognition';

import { rankPlants } from './rankPlants';

const SNAPSHOT_WIDTH = 1024;
const SNAPSHOT_QUALITY = 70;
const MAX_PENDING_MATCHES = 8;

export interface MatchResult {
  snapshotId: string;
  threshold: number;
  candidates: PlantMatch[];
}

export class MatchSnapshotUseCase {
  constructor(
    private readonly embedder: Embedder,
    private readonly embeddings: EmbeddingRepository,
    private readonly snapshots: SnapshotStore,
    private readonly limitInputPixels: number,
    /** Bounds concurrent image decoding; the default runs the task at once. */
    private readonly runInSlot: <T>(task: () => Promise<T>) => Promise<T> = (task) => task(),
  ) {}

  private waiting = 0;

  async execute(userId: number, file: UploadedFile): Promise<MatchResult> {
    if (this.waiting >= MAX_PENDING_MATCHES || this.embedder.isBusy?.()) {
      throw new EmbedderBusyError();
    }
    this.waiting += 1;
    let encoded: { webp: Buffer; vector: Float32Array };
    try {
      encoded = await this.runInSlot(() => this.encodeAndEmbed(file));
    } finally {
      this.waiting -= 1;
    }
    const { webp, vector } = encoded;
    const candidates = rankPlants(
      vector,
      await this.embeddings.vectorsForUser(userId, this.embedder.modelId),
    );
    const snapshotId = await this.snapshots.put(userId, webp, vector);
    return { snapshotId, threshold: this.embedder.confidentScore, candidates };
  }

  private async encodeAndEmbed(
    file: UploadedFile,
  ): Promise<{ webp: Buffer; vector: Float32Array }> {
    const unreadable = () => new ValidationError('Unreadable image', { image: 'Unreadable image' });
    let source: Sharp;
    let encoded: Promise<Buffer>;
    try {
      const input = sharp(file.buffer, { limitInputPixels: this.limitInputPixels });
      const { format } = await input.metadata();
      if (!format || !ACCEPTED_IMAGE_FORMATS.includes(format)) throw unreadable();
      source = input.rotate();
      encoded = source
        .clone()
        .resize({ width: SNAPSHOT_WIDTH, withoutEnlargement: true })
        .webp({ quality: SNAPSHOT_QUALITY })
        .toBuffer();
    } catch {
      throw unreadable();
    }
    const embedded = this.embedder.embedDecoded?.(source);
    embedded?.catch(() => undefined);
    let webp: Buffer;
    try {
      webp = await encoded;
    } catch {
      throw unreadable();
    }
    const vector = await (embedded ?? this.embedder.embed(webp));
    return { webp, vector };
  }
}
