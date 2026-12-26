/**
 * A link to the wrong species is worse than no link: genus and species must both appear in a title,
 * and a hybrid or an accessory is not the plant.
 */

import { toWords, type PlantName } from './plantName';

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

export const matchesPlant = (name: PlantName, title: string): boolean => {
  const words = toWords(title.replace(POT_SIZE, ' '));
  // Without a species or cultivar only the genus itself is an honest answer.
  if (name.required.length === 0) return words.length === 1 && words[0] === name.genus;
  if (!words.includes(name.genus) || !name.required.every((word) => words.includes(word))) {
    return false;
  }
  if (!name.hybrid && isHybridTitle(words)) return false;
  return !words.some((word) => ACCESSORIES.has(word) && !name.cultivar.includes(word));
};

const score = (name: PlantName, title: string): number => {
  const words = toWords(title);
  const wanted = name.cultivar.filter((word) => words.includes(word)).length;
  return wanted * 100 - words.length;
};

export const findBestMatch = <T>(
  name: PlantName,
  candidates: readonly T[],
  titleOf: (candidate: T) => string,
): T | null => {
  let best: { candidate: T; score: number } | null = null;
  for (const candidate of candidates) {
    const title = titleOf(candidate);
    if (!matchesPlant(name, title)) continue;
    const value = score(name, title);
    if (!best || value > best.score) best = { candidate, score: value };
  }
  return best?.candidate ?? null;
};
