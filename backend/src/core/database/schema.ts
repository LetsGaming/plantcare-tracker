/** Mirrors the DDL in migrations/. Columns with a database default are `Generated`. */

import type { Generated } from 'kysely';
import type { HealthKind, HealthStatus, ReportedStrategy } from '../scrapeHealth/SourceHealth';

export interface RolesTable {
  id: Generated<number>;
  name: string;
}

export interface UsersTable {
  id: Generated<number>;
  username: string;
  password: string;
  role_id: Generated<number>;
  created_at: Generated<number>;
}

export interface SpeciesTable {
  id: Generated<number>;
  name: string;
}

export interface FinenessLevelsTable {
  id: Generated<number>;
  name: string;
}

export interface ComponentsTable {
  id: Generated<number>;
  name: string;
  fineness_id: number;
}

export interface SubstratesTable {
  id: Generated<number>;
  name: string;
  user_id: number;
  is_public: Generated<number>;
  created_at: Generated<number>;
  /** The public substrate this private copy was made from; null when not a copy or the source was deleted. */
  source_substrate_id: Generated<number | null>;
}

export interface PlantsTable {
  id: Generated<number>;
  name: string;
  species_id: number | null;
  substrate_id: number | null;
  user_id: number;
  is_public: Generated<number>;
  created_at: Generated<number>;
}

export interface ImagesTable {
  id: Generated<number>;
  image_url: string;
  entity_type: 'plant' | 'substrate' | 'component';
  entity_id: number;
  upload_date: Generated<number>;
  width: number | null;
  height: number | null;
  placeholder: string | null;
  variants: Generated<number>;
}

export interface ImageEmbeddingsTable {
  image_id: number;
  model: string;
  vector: Buffer;
}

export interface FertilizerTypesTable {
  id: Generated<number>;
  name: string;
}

export interface WateringRecordsTable {
  id: Generated<number>;
  plant_id: number;
  date: Generated<number>;
  used_fertilizer: Generated<number>;
  fertilizer_type_id: number | null;
}

export interface SubstrateComponentsTable {
  substrate_id: number;
  component_id: number;
  parts: number;
}

export interface SalesItemsTable {
  sale_id: string;
  source_key: string;
  seller: string;
  name: string;
  link: string;
  image_url: string | null;
  old_price: number | null;
  new_price: number;
  discount_pct: number | null;
  first_seen_at: number;
  last_seen_at: number;
  scraped_at: number;
  active: Generated<number>;
}

export interface SalesPricePointsTable {
  sale_id: string;
  observed_at: number;
  price: number;
}

export interface SalesSourceStateTable {
  source_key: string;
  last_attempt_at: number | null;
  last_success_at: number | null;
  consecutive_failures: Generated<number>;
  next_due_at: number | null;
}

export interface PlantLinksTable {
  species_key: string;
  source: string;
  url: string | null;
  title: string | null;
  fetched_at: number;
}

export interface SessionsTable {
  sid: string;
  user_id: number;
  expires_at: number;
  created_at: number;
}

export interface ScrapeSourceHealthTable {
  source_key: string;
  kind: HealthKind;
  seller: string;
  status: HealthStatus;
  active_strategy: ReportedStrategy | null;
  last_item_count: number | null;
  consecutive_failures: number;
  last_success_at: string | null;
  last_failure_at: string | null;
  last_error: string | null;
  issues: string;
  updated_at: string;
}

export interface Database {
  scrape_source_health: ScrapeSourceHealthTable;
  roles: RolesTable;
  users: UsersTable;
  species: SpeciesTable;
  fineness_levels: FinenessLevelsTable;
  components: ComponentsTable;
  substrates: SubstratesTable;
  plants: PlantsTable;
  images: ImagesTable;
  image_embeddings: ImageEmbeddingsTable;
  fertilizer_types: FertilizerTypesTable;
  watering_records: WateringRecordsTable;
  substrate_components: SubstrateComponentsTable;
  sales_items: SalesItemsTable;
  sales_price_points: SalesPricePointsTable;
  sales_source_state: SalesSourceStateTable;
  plant_links: PlantLinksTable;
  sessions: SessionsTable;
}
