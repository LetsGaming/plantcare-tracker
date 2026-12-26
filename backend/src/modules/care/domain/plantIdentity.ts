/** Which plant a user means, from the name they gave it and its species field. */

import { readParts, type Knowledge, type NameParts } from './nameParts';
import { parsePlantName, toWords, type PlantName } from './plantName';

export type Language = 'en' | 'de';

export interface PlantIdentity {
  genus: string;
  /** The species epithet. */
  species: string | null;
  variety: string | null;
  variegation: string[];
  hybrid: boolean;
  /** The word lists a title may name the variety by. Empty without a variety. */
  aliases: string[][];
  /** Genus with the variety or else the species, for a shop search. */
  searchTerm: string;
  /** Everything that sets the plant apart: the key of stored search results. */
  key: string;
  label: (language?: Language) => string;
  variegationLabels: (language?: Language) => string[];
  knowledge: Knowledge;
}

/** Keeps results stored before identities were read from names from being reused. */
const KEY_VERSION = 'v2';
const SMALL_WORDS = new Set(['of', 'the', 'and', 'de', 'von']);

const capitalize = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

const titleCase = (words: string[]): string =>
  words.map((word, i) => (i > 0 && SMALL_WORDS.has(word) ? word : capitalize(word))).join(' ');

const varietyOf = (name: PlantName, parts: NameParts): string | null => {
  if (parts.listed) return parts.listed.variety;
  const words = name.quoted.length > 0 ? name.quoted : parts.rest;
  return words.length > 0 ? titleCase(words) : null;
};

const toIdentity = (name: PlantName, knowledge: Knowledge): PlantIdentity => {
  const parts = readParts(name.words, knowledge, { hybridName: name.hybridName });
  const variety = varietyOf(name, parts);
  const { genus, hybrid } = name;
  const { species, variegation } = parts;
  const aliases = variety ? [variety, ...(parts.listed?.match ?? [])].map(toWords) : [];
  const variegationLabels = (language: Language = 'en'): string[] =>
    variegation.map(
      (key) => knowledge.variegation.find((type) => type.key === key)?.label[language] ?? key,
    );

  return {
    genus,
    species,
    variety,
    variegation,
    hybrid,
    aliases,
    searchTerm: [genus, variety ? toWords(variety).join(' ') : species].filter(Boolean).join(' '),
    key: [KEY_VERSION, genus, species, variety && toWords(variety).join(' '), variegation.join('+')]
      .map((part) => part ?? '')
      .join('|'),
    label: (language = 'en') => {
      const plant = [capitalize(genus), species, variety && `'${variety}'`]
        .filter(Boolean)
        .join(' ');
      return [plant, ...variegationLabels(language)].join(', ');
    },
    variegationLabels,
    knowledge,
  };
};

const saysMoreThanGenus = (plant: PlantIdentity): boolean =>
  plant.species !== null || plant.variety !== null || plant.variegation.length > 0;

/**
 * A species field that holds more than the genus wins. Otherwise the name counts when it starts
 * with that genus, or with a known genus when the field is empty.
 */
export const identifyPlant = (
  input: { species: string; name: string },
  knowledgeOf: (genus: string) => Knowledge,
  isKnownGenus: (genus: string) => boolean,
): PlantIdentity | null => {
  const field = parsePlantName(input.species);
  const fromField = field && toIdentity(field, knowledgeOf(field.genus));
  if (fromField && saysMoreThanGenus(fromField)) return fromField;

  const name = parsePlantName(input.name);
  const counts = name && (field ? name.genus === field.genus : isKnownGenus(name.genus));
  return counts ? toIdentity(name, knowledgeOf(name.genus)) : fromField;
};
