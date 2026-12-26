import type { Cursor } from '../../../core/pagination';
import type { WateringSummary } from './wateringSummary';
import type { TimeZoneRef } from '../../../core/utils/timeZone';

/** `date` is epoch seconds, as stored. */
export interface WateringRecordRow {
  id: number;
  plant_id: number;
  date: number;
  used_fertilizer: boolean;
  fertilizer_type_id: number | null;
}

/** `date` is epoch milliseconds. */
export interface WateringItem {
  id: number;
  plant_id: number;
  date: number;
  used_fertilizer: boolean;
  fertilizer_type_id: number | null;
}

export const toWateringItem = (row: WateringRecordRow): WateringItem => ({
  id: row.id,
  plant_id: row.plant_id,
  date: row.date * 1000,
  used_fertilizer: row.used_fertilizer,
  fertilizer_type_id: row.fertilizer_type_id,
});

export interface FertilizerType {
  fertilizer_id: number;
  fertilizer_name: string;
}

export interface CreateWateringDTO {
  plantId: number;
  date: number; // Unix epoch seconds
  usedFertilizer: boolean;
  fertilizerTypeId: number | null;
}

export interface UpdateWateringDTO {
  date?: number | null; // Unix epoch seconds
  usedFertilizer?: boolean;
  fertilizerTypeId?: number | null;
}

export interface NewWateringEntry {
  plantId: number;
  usedFertilizer: boolean;
  fertilizerTypeId?: number | null;
}

export type WateringSummaries = Record<number, WateringSummary>;

export interface WateringBatchRows {
  records: WateringRecordRow[];
  summaries: Map<number, WateringSummary>;
}

export interface WateringHistoryQuery {
  limit: number;
  cursor: Cursor | null;
  withTotal: boolean;
}

export interface WateringHistoryRows {
  rows: WateringRecordRow[];
  total?: number;
}

export interface WateringRepository {
  findHistory(
    plantId: number,
    userId: number,
    query: WateringHistoryQuery,
  ): Promise<WateringHistoryRows | null>;
  findById(recordId: number, userId: number): Promise<WateringRecordRow | null>;
  findFertilizerTypes(): Promise<FertilizerType[]>;
  create(dto: CreateWateringDTO, userId: number): Promise<WateringRecordRow | null>;
  update(
    recordId: number,
    userId: number,
    dto: UpdateWateringDTO,
  ): Promise<WateringRecordRow | null>;
  delete(recordId: number, userId: number): Promise<number | null>;
  /** All or nothing: null unless every plant is the user's. Records keep the entry order. */
  createMany(
    userId: number,
    entries: NewWateringEntry[],
    date: number,
    tz: TimeZoneRef,
  ): Promise<WateringBatchRows | null>;
  deleteMany(
    userId: number,
    ids: number[],
    tz: TimeZoneRef,
  ): Promise<Map<number, WateringSummary> | null>;
  summariesFor(plantIds: readonly number[], tz: TimeZoneRef): Promise<Map<number, WateringSummary>>;
}
