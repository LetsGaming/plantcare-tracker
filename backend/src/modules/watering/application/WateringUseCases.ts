/**
 * modules/watering/application/WateringUseCases.ts
 *
 * Use cases for watering records and fertilizer types. Writes answer with
 * what changed (the records plus the watering summaries of the affected
 * plants) so clients never re-read histories after a write.
 */

import { z } from 'zod';
import { toPage, type Cursor, type Page } from '../../../core/pagination';
import {
  toWateringItem,
  type WateringRepository,
  type WateringItem,
  type WateringSummaries,
  type FertilizerType,
} from '../domain/WateringRecord';
import { parseTzOffset, type WateringSummary } from '../domain/wateringSummary';
import { NotFoundError, ValidationError } from '../../../core/errors';
import { TzOffsetField, parseOrThrow } from '../../../core/validation';
import { toEpochSeconds } from '../../../core/utils/time';

// ── Input schemas (Zod) ───────────────────────────────────────────────────────

export const BATCH_MAX = 200;

export const CreateWateringSchema = z.object({
  date: z.union([z.string(), z.number()]).optional(),
  usedFertilizer: z.boolean().default(false),
  fertilizerTypeId: z.number().int().nullable().optional(),
  tz_offset: TzOffsetField,
});

export const CreateWateringBatchSchema = z.object({
  date: z.union([z.string(), z.number()]).optional(),
  tz_offset: TzOffsetField,
  entries: z
    .array(
      z.object({
        plantId: z.number().int().positive(),
        usedFertilizer: z.boolean().default(false),
        fertilizerTypeId: z.number().int().nullable().optional(),
      }),
    )
    .min(1)
    .max(BATCH_MAX)
    .refine((list) => new Set(list.map((e) => e.plantId)).size === list.length, {
      message: 'Each plant may appear only once',
    }),
});

export const DeleteWateringBatchSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(BATCH_MAX),
  tz_offset: TzOffsetField,
});

export const UpdateWateringSchema = z
  .object({
    date: z.union([z.string(), z.number()]).optional(),
    usedFertilizer: z.boolean().optional(),
    fertilizerTypeId: z.number().int().nullable().optional(),
    tz_offset: TzOffsetField,
  })
  .refine(
    (d) =>
      d.date !== undefined || d.usedFertilizer !== undefined || d.fertilizerTypeId !== undefined,
    { message: 'At least one field must be provided for update' },
  );

// ── Date normalisation (business rule) ────────────────────────────────────────

const MIN_WATERING_SEC = Date.UTC(2000, 0, 1) / 1000;
const MAX_FUTURE_SEC = 24 * 60 * 60;

/** Shared guard: normalise or throw the field-scoped ValidationError. */
const requireEpochSeconds = (date: string | number, nowSec = Date.now() / 1000): number => {
  const seconds = toEpochSeconds(date);
  if (seconds === null) {
    throw new ValidationError('Invalid date value', {
      date: 'date must be a valid ISO string or Unix timestamp',
    });
  }
  if (seconds < MIN_WATERING_SEC || seconds > nowSec + MAX_FUTURE_SEC) {
    throw new ValidationError('Invalid date value', {
      date: 'date must be between 2000-01-01 and tomorrow',
    });
  }
  return seconds;
};

const summaryOf = async (
  repo: WateringRepository,
  plantId: number,
  tzMinutes: number,
): Promise<WateringSummary> => {
  const summary = (await repo.summariesFor([plantId], tzMinutes)).get(plantId);
  if (!summary) throw new NotFoundError('Plant');
  return summary;
};

// ── Results ───────────────────────────────────────────────────────────────────

export interface WateringWriteResult {
  record: WateringItem;
  summary: WateringSummary;
}

export interface WateringBatchResult {
  records: WateringItem[];
  summaries: WateringSummaries;
}

export interface WateringHistoryPage extends Page<WateringItem> {
  total?: number;
}

// ── Use Cases ─────────────────────────────────────────────────────────────────

export const wateringUseCases = (repo: WateringRepository) => {
  let fertilizerTypeCache: FertilizerType[] | null = null;

  return {
    /** The catalogue is static seed data, so it is read once per process. */
    fertilizerTypes: async (): Promise<FertilizerType[]> => {
      if (fertilizerTypeCache) return fertilizerTypeCache;
      const types = await repo.findFertilizerTypes();
      // An empty catalogue means the seed data is missing, surfaced as
      // 404 so the client can distinguish it from "no records yet".
      if (!types.length) throw new NotFoundError('Fertilizer types');
      fertilizerTypeCache = types;
      return types;
    },

    history: async (
      plantId: number,
      userId: number,
      query: { limit: number; cursor: Cursor | null },
    ): Promise<WateringHistoryPage> => {
      const found = await repo.findHistory(plantId, userId, {
        limit: query.limit,
        cursor: query.cursor,
        withTotal: query.cursor === null,
      });
      if (!found) throw new NotFoundError('Plant');
      const page = toPage(found.rows, {
        limit: query.limit,
        sort: 'date',
        key: (row) => ({ v: row.date, id: row.id }),
      });
      return {
        items: page.items.map(toWateringItem),
        nextCursor: page.nextCursor,
        ...(found.total === undefined ? {} : { total: found.total }),
      };
    },

    get: async (recordId: number, userId: number): Promise<WateringItem> => {
      const record = await repo.findById(recordId, userId);
      if (!record) throw new NotFoundError('Watering record');
      return toWateringItem(record);
    },

    create: async (
      plantId: number,
      userId: number,
      input: unknown,
    ): Promise<WateringWriteResult> => {
      const data = parseOrThrow(CreateWateringSchema, input, 'Invalid watering data');
      const tz = parseTzOffset(data.tz_offset);
      const epochSeconds = requireEpochSeconds(data.date ?? Date.now());

      // The repository inserts via "... WHERE EXISTS (plant owned by user)";
      // no row back means the plant does not exist or is not the caller's.
      const row = await repo.create(
        {
          plantId,
          date: epochSeconds,
          usedFertilizer: data.usedFertilizer,
          fertilizerTypeId: data.fertilizerTypeId ?? null,
        },
        userId,
      );
      if (!row) throw new NotFoundError('Plant');

      return { record: toWateringItem(row), summary: await summaryOf(repo, plantId, tz) };
    },

    update: async (
      recordId: number,
      userId: number,
      input: unknown,
    ): Promise<WateringWriteResult> => {
      const data = parseOrThrow(UpdateWateringSchema, input, 'Invalid watering data');
      const tz = parseTzOffset(data.tz_offset);
      const dateSeconds = data.date !== undefined ? requireEpochSeconds(data.date) : undefined;

      const row = await repo.update(recordId, userId, {
        date: dateSeconds,
        usedFertilizer: data.usedFertilizer,
        fertilizerTypeId: data.fertilizerTypeId,
      });
      if (!row) throw new NotFoundError('Watering record');

      return { record: toWateringItem(row), summary: await summaryOf(repo, row.plant_id, tz) };
    },

    remove: async (
      recordId: number,
      userId: number,
      rawTzOffset: unknown,
    ): Promise<{ summary: WateringSummary }> => {
      const tz = parseTzOffset(rawTzOffset);
      const plantId = await repo.delete(recordId, userId);
      if (plantId === null) throw new NotFoundError('Watering record');
      return { summary: await summaryOf(repo, plantId, tz) };
    },

    createBatch: async (userId: number, input: unknown): Promise<WateringBatchResult> => {
      const data = parseOrThrow(CreateWateringBatchSchema, input, 'Invalid watering batch');
      const tz = parseTzOffset(data.tz_offset);
      const epochSeconds = requireEpochSeconds(data.date ?? Date.now());
      const created = await repo.createMany(userId, data.entries, epochSeconds, tz);
      if (!created) throw new NotFoundError('Plant');
      return {
        records: created.records.map(toWateringItem),
        summaries: Object.fromEntries(created.summaries),
      };
    },

    removeBatch: async (
      userId: number,
      input: unknown,
    ): Promise<{ summaries: WateringSummaries }> => {
      const data = parseOrThrow(DeleteWateringBatchSchema, input, 'Invalid watering batch');
      const tz = parseTzOffset(data.tz_offset);
      const summaries = await repo.deleteMany(userId, data.ids, tz);
      if (!summaries) throw new NotFoundError('Watering record');
      return { summaries: Object.fromEntries(summaries) };
    },
  };
};
