/** The genus profile decides whether there is advice; species data only adds facts to it. */

import {
  CARE_FIELD_KEYS,
  type CareDataSource,
  type CareFieldKey,
  type GenusProfile,
  type GenusSpecies,
  type Range,
  type SpeciesFacts,
  type ToxicityLevel,
} from '../domain/careData';
import { parsePlantName, toWords, type PlantName } from '../domain/plantName';
import { natureAttribution, type Attribution } from './attribution';

export interface CareField {
  text: string | null;
  sources: string[];
  minC?: number | null;
  maxC?: number | null;
  level?: ToxicityLevel;
}

export interface CareNature {
  /** Whose climate the ranges describe; null when there are no ranges. */
  scope: 'species' | 'genus' | null;
  family: string | null;
  lifeform: string | null;
  climate: string | null;
  areas: string[] | null;
  records: number | null;
  speciesCount: number | null;
  tempC: Range | null;
  humidity: Range | null;
}

export interface CareProfile {
  genus: string;
  /** The accepted name the species facts belong to. */
  species: string | null;
  fields: Record<CareFieldKey, CareField>;
  nature: CareNature | null;
  attribution: Attribution[];
}

type SpeciesMatch = [name: string, facts: SpeciesFacts];

const comparable = (name: string): string =>
  toWords(name)
    .filter((word) => word !== '×' && word !== 'x')
    .join(' ');

const findSpecies = (data: GenusSpecies | null, name: PlantName): SpeciesMatch | null => {
  if (!data || !name.epithet) return null;
  const wanted = `${name.genus} ${name.epithet}`;
  const entries = Object.entries(data.species);
  return (
    entries.find(([accepted]) => comparable(accepted) === wanted) ??
    entries.find(([, facts]) => facts.synonyms.some((synonym) => comparable(synonym) === wanted)) ??
    null
  );
};

const findGenus = (source: CareDataSource, name: PlantName): GenusProfile | null => {
  const profiles = source.profiles();
  const isNamed = (genus: string) => genus.toLowerCase() === name.genus;
  return (
    profiles.find((profile) => isNamed(profile.genus)) ??
    profiles.find((profile) => profile.synonyms.some(isNamed)) ??
    // A species that moved to another genus, such as Calathea orbifolia.
    profiles.find((profile) => findSpecies(source.speciesOf(profile.genus), name)) ??
    null
  );
};

const toFields = (profile: GenusProfile, language: 'en' | 'de'): CareProfile['fields'] => {
  const entries = CARE_FIELD_KEYS.map((key) => {
    const { en, de, ...rest } = profile.fields[key];
    return [key, { text: language === 'de' ? de : en, ...rest }];
  });
  return Object.fromEntries(entries) as CareProfile['fields'];
};

const toNature = (
  source: CareDataSource,
  data: GenusSpecies,
  match: SpeciesMatch | null,
): CareNature => {
  const facts = match?.[1];
  const range = facts?.nature ?? data.genusNature;
  const scope = facts?.nature ? 'species' : data.genusNature ? 'genus' : null;
  return {
    scope,
    family: facts?.family ?? Object.values(data.species)[0]?.family ?? null,
    lifeform: facts?.lifeform ?? null,
    climate: facts?.climate ?? null,
    areas: facts ? facts.native.map((code) => source.areaName(code)) : null,
    records: range?.records ?? null,
    speciesCount: scope === 'genus' ? (data.genusNature?.species ?? null) : null,
    tempC: range?.tempC ?? null,
    humidity: range?.humidity ?? null,
  };
};

export const getCareProfile = (
  source: CareDataSource,
  species: string,
  language: string,
): CareProfile | null => {
  const name = parsePlantName(species);
  if (!name) return null;
  const profile = findGenus(source, name);
  if (!profile) return null;

  const data = source.speciesOf(profile.genus);
  const match = findSpecies(data, name);
  return {
    genus: profile.genus,
    species: match?.[0] ?? null,
    fields: toFields(profile, language.toLowerCase().startsWith('de') ? 'de' : 'en'),
    nature: data ? toNature(source, data, match) : null,
    attribution: data ? natureAttribution(data.sources.gbif.retrieved) : [],
  };
};
