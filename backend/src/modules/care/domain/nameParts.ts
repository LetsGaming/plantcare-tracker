/**
 * Reads the words after a genus. A listed trade name is taken first, so "Pink Princess" stays one
 * variety and its "pink" says nothing about variegation.
 */

import type { Variety, VariegationType } from './catalogue';
import { toWords } from './plantName';

export const GENERIC_VARIEGATION = 'variegated';
/** Shop spellings that say "variegated" without naming a colour. */
const GENERIC_WORDS = [
  'variegata',
  'variegated',
  'varigata',
  'variegation',
  'variegiert',
  'panaschiert',
  'bunt',
];
/** Also common in variety names, so alone they do not prove variegation. */
const COLOURS = new Set(['white', 'pink', 'yellow', 'mint', 'cream', 'silver', 'green', 'gold']);

/** What is known about one genus. */
export interface Knowledge {
  isSpecies: (epithet: string) => boolean;
  varieties: readonly Variety[];
  variegation: readonly VariegationType[];
}

export interface NameParts {
  species: string | null;
  listed: Variety | null;
  /** Sorted keys. */
  variegation: string[];
  /** The words that are neither species, listed variety nor variegation. */
  rest: string[];
}

/** Start of `phrase` as a run inside `words`, or -1. */
export const indexOfPhrase = (words: readonly string[], phrase: readonly string[]): number =>
  phrase.length === 0
    ? -1
    : words.findIndex((_, start) => phrase.every((word, i) => words[start + i] === word));

export const without = (words: readonly string[], phrase: readonly string[]): string[] => {
  const at = indexOfPhrase(words, phrase);
  return at < 0 ? [...words] : [...words.slice(0, at), ...words.slice(at + phrase.length)];
};

const findListed = (words: string[], varieties: readonly Variety[]) => {
  let best: { variety: Variety; phrase: string[] } | null = null;
  for (const variety of varieties) {
    for (const phrase of variety.match.map(toWords)) {
      if (indexOfPhrase(words, phrase) >= 0 && phrase.length > (best?.phrase.length ?? 0)) {
        best = { variety, phrase };
      }
    }
  }
  return best;
};

const variegationKeys = (types: readonly VariegationType[]): Map<string, string> =>
  new Map([
    ...GENERIC_WORDS.map((word) => [word, GENERIC_VARIEGATION] as const),
    ...types.flatMap((type) =>
      type.match.flatMap(toWords).map((word) => [word, type.key] as const),
    ),
  ]);

/**
 * A run of variegation words counts when one of them is unambiguous, or when it closes a name whose
 * plant is already identified, as in "deliciosa Mint".
 */
const takeVariegation = (
  words: string[],
  keys: ReadonlyMap<string, string>,
  identified: boolean,
) => {
  const found = new Set<string>();
  const rest: string[] = [];
  let run: string[] = [];
  const close = (atEnd: boolean): void => {
    if (run.some((word) => !COLOURS.has(word)) || (atEnd && identified)) {
      for (const word of run) found.add(keys.get(word)!);
    } else rest.push(...run);
    run = [];
  };
  for (const word of words) {
    if (keys.has(word)) run.push(word);
    else {
      close(false);
      rest.push(word);
    }
  }
  close(true);
  if (found.size > 1) found.delete(GENERIC_VARIEGATION);
  return { variegation: [...found].sort(), rest };
};

export const readParts = (
  words: string[],
  knowledge: Knowledge,
  { hybridName = null as string | null, varietyKnown = false } = {},
): NameParts => {
  const listed = findListed(words, knowledge.varieties);
  const unlisted = listed ? without(words, listed.phrase) : words;
  const keys = variegationKeys(knowledge.variegation);
  // "alba" or "aurea" further back describe the leaves, not the species.
  const epithet =
    hybridName ??
    unlisted.find((word) => (word === words[0] || !keys.has(word)) && knowledge.isSpecies(word)) ??
    null;
  const remaining = epithet ? without(unlisted, [epithet]) : unlisted;
  const { variegation, rest } = takeVariegation(
    remaining,
    keys,
    varietyKnown || Boolean(epithet || listed),
  );
  return {
    species: epithet ?? listed?.variety.species ?? null,
    listed: listed?.variety ?? null,
    variegation,
    rest,
  };
};
