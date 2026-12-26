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

/** What the plant is looked up by. The species may be empty: the name can start with a genus. */
export interface CareSubject {
  species: string;
  name: string;
}

export interface CareField {
  /** Null means there is no reliable source. */
  text: string | null;
  sources: string[];
  minC?: number | null;
  maxC?: number | null;
  level?: "toxic" | "nontoxic" | "unknown";
}

/** What the server read from species and name. */
export interface CareIdentity {
  genus: string;
  species: string | null;
  variety: string | null;
  variegation: string[];
  label: string;
}

/** Advice for a narrower group than the genus the sections describe. */
export interface CareNote {
  section: CareFieldKey;
  text: string;
  kind: "science" | "grower";
  appliesTo: string;
  sources: string[];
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
  identity?: CareIdentity | null;
  notes?: CareNote[];
}

export interface CareLink {
  source: string;
  sourceName: string;
  url: string;
  title: string;
  /** Absent in older answers, which only held exact hits. */
  match?: "exact" | "related";
  price?: number;
  onSale?: boolean;
}
