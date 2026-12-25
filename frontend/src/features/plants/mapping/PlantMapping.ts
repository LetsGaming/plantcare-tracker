/** A plant carries only a substrate reference; load the full substrate when needed. */
import { toCoverView, toImageViews } from "@/shared/mapping/ImageMapping";
import WateringMapper from "@/features/watering/mapping/WateringMapping";

const toPlantView = (plant: APIPlantListItem, images?: readonly APIImageDTO[]): PlantView => {
  const view: PlantView = {
    id: plant.plant_id,
    name: plant.plant_name,
    userId: plant.user_id,
    isPublic: plant.is_public,
    createdAt: plant.created_at,
    speciesName: plant.species_name ?? null,
    substrate: plant.substrate
      ? Object.freeze({ id: plant.substrate.substrate_id, name: plant.substrate.substrate_name })
      : null,
    cover: toCoverView(plant.cover),
    imageCount: plant.image_count ?? 0,
    watering: plant.watering ? WateringMapper.mapSummary(plant.watering) : null,
    searchText: PlantMapper.searchTextOf(plant.plant_name, plant.species_name),
    ...(images ? { images: toImageViews(images) } : {}),
  };
  return Object.freeze(view);
};

export default class PlantMapper {
  /** What a plant search matches: name and species; a newline keeps a match from spanning both. */
  static searchTextOf(name: string, speciesName: string | null): string {
    return (speciesName ? `${name}\n${speciesName}` : name).toLowerCase();
  }

  static mapListItem(plant: APIPlantListItem): PlantView {
    return toPlantView(plant);
  }

  static mapDetail(plant: APIPlantDetail): PlantView {
    return toPlantView(plant, plant.images ?? []);
  }

  static withWatering(plant: PlantView, watering: WateringSummary | null): PlantView {
    return Object.freeze({ ...plant, watering });
  }
}
