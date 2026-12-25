import { beforeEach, describe, expect, it, vi } from 'vitest';
import sharp, { type Sharp } from 'sharp';

const factory = vi.hoisted(() => ({ calls: [] as unknown[][] }));

vi.mock('sharp', async (importOriginal) => {
  const actual = await importOriginal<typeof import('sharp')>();
  const wrapped = (...args: unknown[]) => {
    factory.calls.push(args);
    const original = Reflect.get(actual, 'default') as (...a: unknown[]) => unknown;
    return original(...args);
  };
  return { ...actual, default: wrapped };
});

import { ValidationError } from '../../../src/core/errors';
import { MatchSnapshotUseCase } from '../../../src/modules/recognition/application/MatchSnapshot';
import { EmbedderBusyError } from '../../../src/modules/recognition/infrastructure/OnnxEmbedder';
import type { Embedder, SnapshotStore } from '../../../src/modules/recognition/domain/Recognition';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const snapshots = (): SnapshotStore => ({ put: async () => 'snap', take: () => null });
const embeddings = { vectorsForUser: async () => [] } as never;

beforeEach(() => {
  factory.calls.length = 0;
});

describe('MatchSnapshotUseCase', () => {
  it('opens the upload once and clones it for the tensor input and the snapshot webp', async () => {
    const embedDecoded = vi.fn(async (source: Sharp) => {
      await source.clone().resize(2).raw().toBuffer();
      return Float32Array.of(1);
    });
    const embed = vi.fn(async () => Float32Array.of(1));
    const embedder: Embedder = { modelId: 'm', confidentScore: 0.5, embed, embedDecoded };
    const useCase = new MatchSnapshotUseCase(embedder, embeddings, snapshots(), 1234);
    const result = await useCase.execute(1, { buffer: PNG } as never);
    expect(result.snapshotId).toBe('snap');
    expect(factory.calls).toHaveLength(1);
    expect(factory.calls[0][1]).toEqual({ limitInputPixels: 1234 });
    expect(embedDecoded).toHaveBeenCalledTimes(1);
    expect(embed).not.toHaveBeenCalled();
  });

  it('still opens the upload once when the embedder only takes encoded bytes', async () => {
    const embed = vi.fn(async () => Float32Array.of(1));
    const embedder: Embedder = { modelId: 'm', confidentScore: 0.5, embed };
    const useCase = new MatchSnapshotUseCase(embedder, embeddings, snapshots(), 1234);
    await useCase.execute(1, { buffer: PNG } as never);
    expect(factory.calls).toHaveLength(1);
    expect(embed).toHaveBeenCalledTimes(1);
  });

  it('rejects a decoded format outside jpeg, png and webp before embedding', async () => {
    const gif = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#336699' } })
      .gif()
      .toBuffer();
    const embed = vi.fn(async () => Float32Array.of(1));
    const embedder: Embedder = { modelId: 'm', confidentScore: 0.5, embed };
    const useCase = new MatchSnapshotUseCase(embedder, embeddings, snapshots(), 1234);
    await expect(useCase.execute(1, { buffer: gif } as never)).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(embed).not.toHaveBeenCalled();
  });

  it('refuses early without decoding when the embed queue is full', async () => {
    const embed = vi.fn(async () => Float32Array.of(1));
    const embedder: Embedder = { modelId: 'm', confidentScore: 0.5, embed, isBusy: () => true };
    const useCase = new MatchSnapshotUseCase(embedder, embeddings, snapshots(), 1234);
    await expect(useCase.execute(1, { buffer: PNG } as never)).rejects.toBeInstanceOf(
      EmbedderBusyError,
    );
    expect(factory.calls).toHaveLength(0);
    expect(embed).not.toHaveBeenCalled();
  });

  it('refuses matches that would queue behind a full upload slot and frees the count afterwards', async () => {
    const embed = vi.fn(async () => Float32Array.of(1));
    const embedder: Embedder = { modelId: 'm', confidentScore: 0.5, embed };
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const runInSlot = async <T>(task: () => Promise<T>): Promise<T> => {
      await gate;
      return task();
    };
    const useCase = new MatchSnapshotUseCase(embedder, embeddings, snapshots(), 1234, runInSlot);
    const queued = Array.from({ length: 8 }, () => useCase.execute(1, { buffer: PNG } as never));
    await expect(useCase.execute(1, { buffer: PNG } as never)).rejects.toBeInstanceOf(
      EmbedderBusyError,
    );
    release();
    await Promise.all(queued);
    await expect(useCase.execute(1, { buffer: PNG } as never)).resolves.toBeDefined();
  });

  it('rejects an unreadable upload as a validation error', async () => {
    const embedder: Embedder = {
      modelId: 'm',
      confidentScore: 0.5,
      embed: async () => Float32Array.of(1),
    };
    const useCase = new MatchSnapshotUseCase(embedder, embeddings, snapshots(), 1234);
    await expect(
      useCase.execute(1, { buffer: Buffer.from('nope') } as never),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
