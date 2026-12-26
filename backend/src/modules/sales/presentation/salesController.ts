import type { FastifyRequest } from 'fastify';
import { createSseEndpoint, type SseManager } from '../../../core/sse';
import { decodeCursor, privateRevalidate, type Cursor } from '../../../core/pagination';
import { NotFoundError, ValidationError } from '../../../core/errors/AppError';
import type { Handler } from '../../../core/middleware';
import { Sale, type SaleDto } from '../domain/Sale';
import {
  SALES_CURSOR_TYPES,
  SALES_SORT,
  type PricePoint,
  type SalesRepository,
  type SalesSummary,
} from '../domain/SalesRepository';
import type { SaleRow } from '../domain/Sale';
import type { SalesPhotos } from '../domain/SalesPhotos';
import { toPublicImageUrl } from '../../../core/config';

export const REPLAY_PAGE_SIZE = 100;

export interface SalesSummaryResponse {
  data: SalesSummary;
}

export interface SaleDetailResponse {
  data: SaleDto & { history: PricePoint[] };
}

export interface ReplayContext {
  sse: Pick<SseManager, 'sendUnique'>;
  isAborted: () => boolean;
}

const yieldToLoop = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Points at the local copy of the photo once there is one. */
const toDto = (row: SaleRow, photos?: SalesPhotos): SaleDto => {
  const dto = Sale.toDto(row);
  const local = photos?.storedPath(row.image_url);
  return local ? { ...dto, sale_image_url: toPublicImageUrl(local) } : dto;
};

export const replayActiveSales = async (
  repo: SalesRepository,
  { sse, isAborted }: ReplayContext,
  photos?: SalesPhotos,
): Promise<void> => {
  let cursor: Cursor | null = null;
  while (!isAborted()) {
    const page = await repo.pageActive({ limit: REPLAY_PAGE_SIZE, cursor });
    if (isAborted()) return;
    await sse.sendUnique(
      page.items.map((row) => toDto(row, photos)),
      'sale_id',
    );
    if (page.nextCursor === null) return;
    cursor = decodeCursor(page.nextCursor, SALES_SORT, SALES_CURSOR_TYPES);
    await yieldToLoop();
  }
};

const parseSince = (request: FastifyRequest): number => {
  const { since } = request.query as { since?: unknown };
  if (since === undefined) return 0;
  const value = typeof since === 'string' && /^\d+$/.test(since) ? Number(since) : NaN;
  if (!Number.isSafeInteger(value)) {
    throw new ValidationError('since must be a non-negative integer in epoch milliseconds.', {
      since: 'invalid',
    });
  }
  return value;
};

export interface SalesController {
  stream: Handler;
  summary: Handler;
  detail: Handler;
}

export const createSalesController = (
  repo: SalesRepository,
  photos?: SalesPhotos,
): SalesController => ({
  stream: createSseEndpoint({
    name: 'Sales',
    errorMessage: 'Stream interrupted',
    // No doneMessage: the default `{ total }` is the sales contract.
    run: (ctx) => replayActiveSales(repo, ctx, photos),
  }),

  summary: async (request, reply) => {
    const since = parseSince(request);
    const body: SalesSummaryResponse = { data: await repo.summary(since) };
    privateRevalidate(reply);
    return body;
  },

  detail: async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = await repo.findById(id);
    if (!row) throw new NotFoundError('Sale');
    const body: SaleDetailResponse = {
      data: { ...toDto(row, photos), history: await repo.history(id) },
    };
    privateRevalidate(reply);
    return body;
  },
});
