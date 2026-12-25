import { describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import { recognitionRoutes } from '../../../src/modules/recognition';
import type { RecognitionContext } from '../../../src/modules/recognition';
import { registerRateLimit } from '../../../src/core/middleware';
import { recognitionLogger } from '../../../src/modules/recognition/infrastructure/recognitionLogger';
import { asType } from '../../helpers/fakes';

describe('recognitionRoutes startup backfill', () => {
  it('swallows and logs a failing backfill', async () => {
    const warn = vi.spyOn(recognitionLogger, 'warn').mockImplementation(() => undefined);
    const app = Fastify();
    await registerRateLimit(app);
    const backfill = vi.fn().mockRejectedValue(new Error('db closed'));
    const stop = vi.fn();
    const ctx = asType<RecognitionContext>({
      embedder: null,
      embeddings: {},
      embedImages: { backfill, stop, stats: () => ({ queued: 0, pending: 0, deferred: 0 }) },
      onImageStored: () => undefined,
    });
    await app.register(recognitionRoutes(ctx), { prefix: '/r' });
    await app.ready();
    await new Promise((r) => setTimeout(r, 20));
    expect(backfill).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.any(Error) }),
      'embedding backfill failed',
    );
    await app.close();
    warn.mockRestore();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
