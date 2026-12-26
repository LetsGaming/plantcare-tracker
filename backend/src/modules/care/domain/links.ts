import type { MatchLevel } from './linkMatching';
import type { PlantIdentity } from './plantIdentity';

export interface FoundLink {
  url: string;
  title: string;
}

export interface LinkSource {
  key: string;
  name: string;
  /** Null means the source has nothing for this plant. A rejection means it could not be asked. */
  find(plant: PlantIdentity): Promise<FoundLink | null>;
}

export interface LinkStore {
  /** Undefined when nothing was stored since `since`, null when "no link" was. */
  get(speciesKey: string, source: string, since: number): Promise<FoundLink | null | undefined>;
  save(speciesKey: string, source: string, link: FoundLink | null, at: number): Promise<void>;
}

export interface PlantLink extends FoundLink {
  source: string;
  sourceName: string;
  match: MatchLevel;
  price?: number;
  onSale?: boolean;
}
