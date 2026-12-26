/**
 * A link to the wrong plant is worse than no link: another species or variety is rejected, and a
 * hybrid or an accessory is not the plant.
 */

import { indexOfPhrase, readParts, without } from './nameParts';
import type { PlantIdentity } from './plantIdentity';
import { quotedWords, toWords } from './plantName';

/** 'related' is the same variety in another variegation, or the same species. */
export type MatchLevel = 'exact' | 'related';

const ACCESSORIES = new Set([
  'pole',
  'moss',
  'moosstab',
  'rankstab',
  'substrate',
  'substrat',
  'soil',
  'erde',
  'dünger',
  'dunger',
  'fertilizer',
  'fertiliser',
  'seeds',
  'samen',
  'poster',
  'print',
  'karte',
  'card',
  'sticker',
  'pot',
  'topf',
  'übertopf',
  'ubertopf',
  'planter',
]);

/** "12 cm pot" describes the plant's container, not a pot on sale. */
const POT_SIZE = /\d+(?:[.,]\d+)?\s*cm\s*(?:pot|topf)\b/gi;

const HYBRID_MARKS = new Set(['x', '×']);

const isHybridTitle = (words: string[]): boolean =>
  words.some(
    (word, i) =>
      HYBRID_MARKS.has(word) &&
      /^[a-z]/.test(words[i + 1] ?? '') &&
      !/^\d/.test(words[i - 1] ?? ''),
  );

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i]);

export const matchPlant = (plant: PlantIdentity, title: string): MatchLevel | null => {
  const text = title.replace(POT_SIZE, ' ');
  const words = toWords(text);
  // Without a species or variety only the genus itself is an honest answer.
  if (!plant.species && !plant.variety && plant.variegation.length === 0) {
    return words.length === 1 && words[0] === plant.genus ? 'exact' : null;
  }
  if (!words.includes(plant.genus) || (!plant.hybrid && isHybridTitle(words))) return null;

  const alias = plant.aliases.find((phrase) => indexOfPhrase(words, phrase) >= 0);
  const others = without(alias ? without(words, alias) : words, [plant.genus]);
  if (others.some((word) => ACCESSORIES.has(word))) return null;

  const parts = readParts(others, plant.knowledge, { varietyKnown: alias !== undefined });
  if (parts.species && plant.species && parts.species !== plant.species) return null;
  const sameVariegation = sameList(parts.variegation, plant.variegation);

  if (alias) return sameVariegation ? 'exact' : 'related';
  const namesVariety = parts.listed !== null || quotedWords(text).length > 0;
  // A hybrid's name is in no species list, so the plant's own word counts wherever it stands.
  const sameSpecies =
    plant.species !== null && (parts.species === plant.species || others.includes(plant.species));
  if (plant.variety) return sameSpecies && !namesVariety ? 'related' : null;
  if (plant.species) {
    if (!sameSpecies) return null;
    return sameVariegation && !namesVariety ? 'exact' : 'related';
  }
  // Only the variegation is known beyond the genus.
  return sameVariegation ? 'exact' : null;
};

/** Higher is better: an exact hit, then the shortest title. */
const score = (level: MatchLevel, title: string): number =>
  (level === 'exact' ? 1000 : 0) - toWords(title).length;

export const findBestMatch = <T>(
  plant: PlantIdentity,
  candidates: readonly T[],
  titleOf: (candidate: T) => string,
): T | null => {
  let best: { candidate: T; score: number } | null = null;
  for (const candidate of candidates) {
    const title = titleOf(candidate);
    const level = matchPlant(plant, title);
    if (!level) continue;
    const value = score(level, title);
    if (!best || value > best.score) best = { candidate, score: value };
  }
  return best?.candidate ?? null;
};
