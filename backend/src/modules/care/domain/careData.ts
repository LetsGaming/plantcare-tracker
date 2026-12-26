import type { GenusCatalogue, VariegationType } from './catalogue';

export const CARE_FIELD_KEYS = [
  'light',
  'water',
  'humidity',
  'temperature',
  'substrate',
  'fertilizer',
  'toxicity',
  'problems',
] as const;

export type CareFieldKey = (typeof CARE_FIELD_KEYS)[number];

export type ToxicityLevel = 'toxic' | 'nontoxic' | 'unknown';

export interface SourcedText {
  en: string | null;
  de: string | null;
  sources: string[];
}

export interface GenusProfile {
  genus: string;
  synonyms: string[];
  fields: Record<Exclude<CareFieldKey, 'temperature' | 'toxicity'>, SourcedText> & {
    temperature: SourcedText & { minC: number | null; maxC: number | null };
    toxicity: SourcedText & { level: ToxicityLevel };
  };
}

export type Range = [number, number];

export interface NatureRange {
  records: number;
  tempC: Range;
  humidity: Range;
}

export interface SpeciesFacts {
  family: string;
  lifeform: string | null;
  climate: string | null;
  /** WGSRPD level 3 codes. */
  native: string[];
  synonyms: string[];
  nature: NatureRange | null;
}

export interface GenusSpecies {
  genus: string;
  sources: { gbif: { retrieved: string } };
  species: Record<string, SpeciesFacts>;
  genusNature: (NatureRange & { species: number }) | null;
}

export interface CareDataSource {
  profiles(): GenusProfile[];
  speciesOf(genus: string): GenusSpecies | null;
  areaName(code: string): string;
  catalogueOf(genus: string): GenusCatalogue | null;
  variegationTypes(): VariegationType[];
}
