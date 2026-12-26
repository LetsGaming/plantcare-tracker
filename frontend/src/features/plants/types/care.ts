export const CARE_FIELD_KEYS = [
  "light",
  "water",
  "humidity",
  "temperature",
  "substrate",
  "fertilizer",
  "toxicity",
  "problems",
] as const;

export type CareFieldKey = (typeof CARE_FIELD_KEYS)[number];

export interface CareField {
  /** Null means there is no reliable source. */
  text: string | null;
  sources: string[];
  minC?: number | null;
  maxC?: number | null;
  level?: "toxic" | "nontoxic" | "unknown";
}

export interface CareNature {
  scope: "species" | "genus" | null;
  family: string | null;
  lifeform: string | null;
  climate: string | null;
  areas: string[] | null;
  records: number | null;
  speciesCount: number | null;
  tempC: [number, number] | null;
  humidity: [number, number] | null;
}

export interface CareAttribution {
  name: string;
  citation: string;
  url: string;
  license: string;
}

export interface CareProfile {
  genus: string;
  species: string | null;
  fields: Record<CareFieldKey, CareField>;
  nature: CareNature | null;
  attribution: CareAttribution[];
}

export interface CareLink {
  source: string;
  sourceName: string;
  url: string;
  title: string;
  price?: number;
  onSale?: boolean;
}
