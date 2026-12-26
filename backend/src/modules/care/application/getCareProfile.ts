/** The genus profile decides whether there is advice; species data and notes only add to it. */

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
import type { CatalogueNotes, NoteKind } from '../domain/catalogue';
import { comparableName } from '../domain/comparableName';
import type { Language, PlantIdentity } from '../domain/plantIdentity';
import { natureAttribution, type Attribution } from './attribution';
import { profileOfGenus } from './resolvePlantIdentity';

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

export interface CareNote {
  section: CareFieldKey;
  text: string;
  kind: NoteKind;
  /** The name of the narrower group, as shown to the user. */
  appliesTo: string;
  sources: string[];
}

export interface CareProfile {
  identity: {
    genus: string;
    species: string | null;
    variety: string | null;
    variegation: string[];
    label: string;
  };
  notes: CareNote[];
  genus: string;
  /** The accepted name the species facts belong to. */
  species: string | null;
  fields: Record<CareFieldKey, CareField>;
  nature: CareNature | null;
  attribution: Attribution[];
}

type SpeciesMatch = [name: string, facts: SpeciesFacts];

const findSpecies = (data: GenusSpecies | null, plant: PlantIdentity): SpeciesMatch | null => {
  if (!data || !plant.species) return null;
  const wanted = `${plant.genus} ${plant.species}`;
  const entries = Object.entries(data.species);
  return (
    entries.find(([accepted]) => comparableName(accepted) === wanted) ??
    entries.find(([, facts]) =>
      facts.synonyms.some((synonym) => comparableName(synonym) === wanted),
    ) ??
    null
  );
};

const findGenus = (source: CareDataSource, plant: PlantIdentity): GenusProfile | null =>
  profileOfGenus(source, plant.genus) ??
  // A species that moved to another genus, such as Calathea orbifolia.
  source.profiles().find((profile) => findSpecies(source.speciesOf(profile.genus), plant)) ??
  null;

const toNotes = (
  source: CareDataSource,
  genus: string,
  plant: PlantIdentity,
  match: SpeciesMatch | null,
  language: Language,
): CareNote[] => {
  const catalogue = source.catalogueOf(genus);
  // The catalogue may use the typed epithet or the accepted one.
  const epithets = [plant.species, match && comparableName(match[0]).split(' ')[1]];
  const species = epithets.map((name) => name && catalogue?.species[name]).find(Boolean);
  const variety = catalogue?.varieties.find((entry) => entry.variety === plant.variety);
  const from = (appliesTo: string, notes: CatalogueNotes | undefined): CareNote[] =>
    CARE_FIELD_KEYS.flatMap((section) => {
      const note = notes?.[section];
      return note
        ? [{ section, text: note[language], kind: note.kind, appliesTo, sources: note.sources }]
        : [];
    });
  return [
    ...from(match?.[0] ?? `${genus} ${plant.species}`, species ? species.notes : undefined),
    ...from(plant.variety ?? '', variety?.notes),
    ...source
      .variegationTypes()
      .filter((type) => plant.variegation.includes(type.key))
      .flatMap((type) => from(type.label[language], type.notes)),
  ];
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
  plant: PlantIdentity | null,
  requested: string,
): CareProfile | null => {
  if (!plant) return null;
  const profile = findGenus(source, plant);
  if (!profile) return null;

  const language: Language = requested.toLowerCase().startsWith('de') ? 'de' : 'en';
  const data = source.speciesOf(profile.genus);
  const match = findSpecies(data, plant);
  return {
    identity: {
      genus: plant.genus.charAt(0).toUpperCase() + plant.genus.slice(1),
      species: plant.species,
      variety: plant.variety,
      variegation: plant.variegationLabels(language),
      label: plant.label(language),
    },
    notes: toNotes(source, profile.genus, plant, match, language),
    genus: profile.genus,
    species: match?.[0] ?? null,
    fields: toFields(profile, language),
    nature: data ? toNature(source, data, match) : null,
    attribution: data ? natureAttribution(data.sources.gbif.retrieved) : [],
  };
};
