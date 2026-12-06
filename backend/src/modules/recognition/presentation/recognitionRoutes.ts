import os from 'node:os';
import multipart from '@fastify/multipart';
import type { FastifyPluginAsync } from 'fastify';
import { USER_RATE_LIMIT, getConfig, getUploadsDirectory } from '../../../core/config';
import {
  authenticateToken,
  createLimiter,
  globalErrorHandler,
  perUserKey,
} from '../../../core/middleware';
import {
  createVariantsFromFile,
  runInUploadSlot,
} from '../../images/infrastructure/LocalImageStorage';
import { SQLiteImageRepository } from '../../images/infrastructure/SQLiteImageRepository';
import { MULTIPART_LIMITS, translateUploadError } from '../../images/presentation/uploadErrors';
import { CreateWateringRecordUseCase } from '../../watering/application/WateringUseCases';
import { SQLiteWateringRepository } from '../../watering/infrastructure/SQLiteWateringRepository';
import { ConfirmSnapshotUseCase } from '../application/ConfirmSnapshot';
import { MatchSnapshotUseCase } from '../application/MatchSnapshot';
import type { Embedder } from '../domain/Recognition';
import type { RecognitionContext } from '../index';
import { TempSnapshotStore } from '../infrastructure/TempSnapshotStore';
import { recognitionLogger } from '../infrastructure/recognitionLogger';
import { createRecognitionController } from './recognitionController';

export const recognitionRoutes =
  (ctx: RecognitionContext): FastifyPluginAsync =>
  async (app) => {
    const snapshots = new TempSnapshotStore(os.tmpdir());
    await snapshots.init();
    app.addHook('onClose', async () => {
      ctx.embedImages?.stop();
      await snapshots.stop();
    });
    app.addHook('onReady', async () => {
      ctx.embedImages
        ?.backfill()
        .catch((err) => recognitionLogger.warn({ err }, 'embedding backfill failed'));
    });

    let built: {
      embedder: Embedder;
      match: MatchSnapshotUseCase;
      confirm: ConfirmSnapshotUseCase;
    } | null = null;
    const uploadsDir = getUploadsDirectory();
    const useCases = (): NonNullable<typeof built> | null => {
      const { embedder } = ctx;
      if (!embedder) return null;
      if (built?.embedder !== embedder) {
        built = {
          embedder,
          match: new MatchSnapshotUseCase(
            embedder,
            ctx.embeddings,
            snapshots,
            getConfig().uploadMaxPixels,
            runInUploadSlot,
          ),
          confirm: new ConfirmSnapshotUseCase(
            new CreateWateringRecordUseCase(new SQLiteWateringRepository()),
            new SQLiteImageRepository(),
            ctx.embeddings,
            snapshots,
            embedder.modelId,
            uploadsDir,
            recognitionLogger,
            () => ctx.embedImages?.scheduleRescan(),
            async (filename) => ({
              ...(await createVariantsFromFile('plant', filename, { rootDir: uploadsDir })),
              variants: 1,
            }),
          ),
        };
      }
      return built;
    };
    const ctrl = createRecognitionController(
      () => useCases()?.match ?? null,
      () => useCases()?.confirm ?? null,
      () => ctx.embedImages?.stats() ?? null,
    );

    await app.register(multipart, {
      attachFieldsToBody: true,
      limits: MULTIPART_LIMITS,
    });
    app.setErrorHandler((error, request, reply) =>
      globalErrorHandler(translateUploadError(error), request, reply),
    );

    app.get('/status', { onRequest: authenticateToken }, ctrl.status);
    const limiter = () =>
      createLimiter(app, {
        windowMs: USER_RATE_LIMIT.WINDOW_MS,
        max: USER_RATE_LIMIT.MAX_RECOGNITION,
        key: perUserKey,
      });
    app.post('/match', { onRequest: [authenticateToken, limiter()] }, ctrl.match);
    app.post('/snapshots/:id/confirm', { onRequest: [authenticateToken, limiter()] }, ctrl.confirm);
  };
