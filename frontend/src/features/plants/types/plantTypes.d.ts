/** Responses carry only the id and name, not the full substrate. */
interface PlantSubstrateRef {
  id: number;
  name: string;
}

interface AddPlant {
  name: string;
  species?: string;
  substrateId: number | null;
  isPublic?: boolean;
  image?: File;
}

/** Payload for updating a plant; an empty or null species and a null substrateId clear the field */
interface EditPlant {
  name?: string;
  species?: string | null;
  substrateId?: number | null;
  isPublic?: boolean;
}

/** One item of GET /plants (envelope); `created_at` in epoch ms. */
interface APIPlantListItem {
  plant_id: number;
  plant_name: string;
  user_id: number;
  is_public: boolean;
  created_at: number;
  species_name: string | null;
  substrate: APISubstrateRef | null;
  cover: APIImageDTO | null;
  image_count: number;
  watering: APIWateringSummary | null;
}

interface APIPlantDetail extends APIPlantListItem {
  images: APIImageDTO[];
}

interface PlantView {
  readonly id: number;
  readonly name: string;
  readonly userId: number;
  readonly isPublic: boolean;
  readonly createdAt: number;
  readonly speciesName: string | null;
  readonly substrate: Readonly<PlantSubstrateRef> | null;
  readonly cover: ImageView | null;
  readonly imageCount: number;
  readonly watering: WateringSummary | null;
  readonly images?: readonly ImageView[];
  readonly searchText: string;
}
