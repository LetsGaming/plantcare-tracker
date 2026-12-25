interface AddWateringRecord {
  date?: number;
  usedFertilizer: boolean;
  fertilizerTypeId?: number | null;
}

interface EditWateringRecord {
  date?: number;
  usedFertilizer: boolean;
  fertilizerTypeId?: number | null;
}

interface FertilizerType {
  id: number;
  name: string;
}

interface APIWateringItem {
  id: number;
  plant_id: number;
  date: number;
  used_fertilizer: boolean;
  fertilizer_type_id: number | null;
}

interface APIWateringSummary {
  last_watered_at: number | null;
  last_fertilized_at: number | null;
  avg_interval_days: number | null;
}

interface APIWateringRecordResponse {
  record: APIWateringItem;
  summary: APIWateringSummary;
}

interface APIWateringDeleteResponse {
  summary: APIWateringSummary;
}

type APIWateringSummaries = Record<string, APIWateringSummary>;

interface APIWateringBatchResponse {
  records: APIWateringItem[];
  summaries: APIWateringSummaries;
}

interface APIWateringBatchDeleteResponse {
  summaries: APIWateringSummaries;
}

interface WateringEntry {
  readonly id: number;
  readonly plantId: number;
  readonly date: number;
  readonly usedFertilizer: boolean;
  readonly fertilizerTypeId: number | null;
}

interface WateringSummary {
  readonly lastWateredAt: number | null;
  readonly lastFertilizedAt: number | null;
  readonly avgIntervalDays: number | null;
}

interface APIFertilizerType {
  fertilizer_id: number;
  fertilizer_name: string;
}
