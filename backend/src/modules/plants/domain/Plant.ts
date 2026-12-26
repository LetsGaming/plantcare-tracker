import type { Cursor } from '../../../core/pagination';
import type { ImageDTO } from '../../images/domain/imageDto';
import type { WateringSummary } from '../../watering/domain/wateringSummary';
import type { TimeZoneRef } from '../../../core/utils/timeZone';

export type PlantSort = 'created' | 'name';
export type PlantScope = 'mine' | 'public';

export interface SubstrateRef {
  substrate_id: number;
  substrate_name: string;
}

/** `created_at` is epoch milliseconds. */
export interface PlantListItem {
  plant_id: number;
  plant_name: string;
  user_id: number;
  is_public: boolean;
  created_at: number;
  species_name: string | null;
  substrate: SubstrateRef | null;
  cover: ImageDTO | null;
  image_count: number;
  /** Null for public items. */
  watering: WateringSummary | null;
}

export interface PlantData extends PlantListItem {
  /** Oldest first. */
  images: ImageDTO[];
}

export class Plant {
  public readonly id: number;
  public readonly userId: number;
  public readonly name: string;
  public readonly species: string | null;
  public readonly isPublic: boolean;
  public readonly createdAt: number;
  public readonly substrate: SubstrateRef | null;
  public readonly cover: ImageDTO | null;
  public readonly imageCount: number;
  public readonly watering: WateringSummary | null;
  public readonly images: ImageDTO[];

  constructor(data: PlantData) {
    this.id = data.plant_id;
    this.userId = data.user_id;
    this.name = data.plant_name;
    this.species = data.species_name;
    this.isPublic = Boolean(data.is_public);
    this.createdAt = data.created_at;
    this.substrate = data.substrate;
    this.cover = data.cover;
    this.imageCount = data.image_count;
    this.watering = data.watering;
    this.images = data.images;
  }

  isVisibleTo(userId: number | null): boolean {
    return this.isPublic || (userId !== null && this.userId === userId);
  }

  toJSON(): PlantData {
    return {
      plant_id: this.id,
      plant_name: this.name,
      user_id: this.userId,
      is_public: this.isPublic,
      created_at: this.createdAt,
      species_name: this.species,
      substrate: this.substrate,
      cover: this.cover,
      image_count: this.imageCount,
      watering: this.watering,
      images: this.images,
    };
  }
}

export interface CreatePlantDTO {
  name: string;
  species?: string | null;
  substrateId?: number | null;
  isPublic: boolean;
  userId: number;
}

export interface UpdatePlantDTO {
  name?: string;
  species?: string | null;
  substrateId?: number | null;
  isPublic?: boolean;
}

export interface PlantListQuery {
  limit: number;
  cursor: Cursor | null;
  q: string | null;
  sort: PlantSort;
}

export interface PlantListPage {
  items: PlantListItem[];
  nextCursor: string | null;
  total?: number;
}

export interface PlantOwnership {
  userId: number;
  substrateId: number | null;
}

export interface PlantRepository {
  listMine(userId: number, query: PlantListQuery, tz: TimeZoneRef): Promise<PlantListPage>;
  listPublic(query: PlantListQuery): Promise<PlantListPage>;
  findById(id: number, viewerId: number | null, tz: TimeZoneRef): Promise<Plant | null>;
  findOwnership(id: number): Promise<PlantOwnership | null>;
  /**
   * Another user's substrate is replaced by the owner's private copy in the same transaction;
   * an unusable one throws NotFoundError.
   */
  create(dto: CreatePlantDTO): Promise<number>;
  update(id: number, userId: number, dto: UpdatePlantDTO): Promise<boolean>;
  delete(id: number, userId: number): Promise<boolean>;
}
