/**
 * Species rows are shared by all users. A typo must not create a second row, but two species with
 * similar spellings must never be merged, so only one slip in one long word counts as a typo.
 */

export interface SpeciesEntry {
  id: number;
  name: string;
}

export interface SpeciesCatalog {
  all(): Promise<SpeciesEntry[]>;
  add(name: string): Promise<number>;
}

interface Word {
  text: string;
  /** Part of a quoted variety name, which must be spelled exactly. */
  isQuoted: boolean;
}

interface IndexedSpecies extends SpeciesEntry {
  lower: string;
  words: Word[];
  normalised: string;
}

const MIN_LETTERS_FOR_SLIP = 6;
const QUOTE_CHARS = '"\'`´‘’‚‛“”„‟′″«»‹›';
const QUOTE = new RegExp(`[${QUOTE_CHARS}]`, 'g');
const OPENS_QUOTE = new RegExp(`^[${QUOTE_CHARS}]`);
const CLOSES_QUOTE = new RegExp(`[${QUOTE_CHARS}]$`);
const LETTER = /\p{L}/u;

/** Accents are dropped from Latin letters only: elsewhere a mark makes a different letter. */
const foldAccents = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
    .normalize('NFC');

const toWords = (name: string): Word[] => {
  const tokens = foldAccents(name.toLowerCase())
    .replace(/\p{P}/gu, (mark) => (QUOTE_CHARS.includes(mark) ? mark : ' '))
    .split(/\s+/)
    .filter(Boolean);
  // One span from the first opening to the last closing quote, so an apostrophe cannot end it early.
  const start = tokens.findIndex((token) => OPENS_QUOTE.test(token));
  const lastClosing = tokens.reduce((last, token, i) => (CLOSES_QUOTE.test(token) ? i : last), -1);
  const end = lastClosing < start ? tokens.length - 1 : lastClosing;
  return tokens
    .map((token, i) => ({
      text: token.replace(QUOTE, ''),
      isQuoted: start >= 0 && i >= start && i <= end,
    }))
    .filter((word) => word.text !== '');
};

const joinWords = (words: Word[]): string => words.map((word) => word.text).join(' ');

export const normaliseSpecies = (name: string): string => joinWords(toWords(name));

const letterCount = (chars: string[]): number => chars.filter((char) => LETTER.test(char)).length;

/** One missing or extra letter, or two swapped neighbours. A replaced letter is not a slip. */
const isOneSlip = (left: string, right: string): boolean => {
  const [short, long] = [[...left], [...right]].sort((a, b) => a.length - b.length);
  if (letterCount(short) < MIN_LETTERS_FOR_SLIP) return false;

  let at = 0;
  while (at < short.length && short[at] === long[at]) at++;
  const restEquals = (shortFrom: number, longFrom: number): boolean =>
    short.slice(shortFrom).join('') === long.slice(longFrom).join('');

  if (long.length === short.length + 1) return LETTER.test(long[at]) && restEquals(at, at + 1);
  return (
    long.length === short.length &&
    short[at] === long[at + 1] &&
    short[at + 1] === long[at] &&
    LETTER.test(long[at]) &&
    LETTER.test(long[at + 1]) &&
    restEquals(at + 2, at + 2)
  );
};

const isTypoOf = (entered: Word[], stored: Word[]): boolean => {
  if (entered.length !== stored.length) return false;
  const differing = entered.flatMap((word, i) => (word.text === stored[i].text ? [] : [i]));
  if (differing.length !== 1) return false;
  const [at] = differing;
  if (entered[at].isQuoted || stored[at].isQuoted) return false;
  return isOneSlip(entered[at].text, stored[at].text);
};

export class SpeciesResolver {
  private index: IndexedSpecies[] | null = null;

  constructor(private readonly catalog: SpeciesCatalog) {}

  async resolve(name: string | null | undefined): Promise<number | null> {
    const trimmed = name?.trim();
    if (!trimmed) return null;

    const index = await this.load();
    const lower = trimmed.toLowerCase();
    const words = toWords(trimmed);
    const normalised = joinWords(words);
    const same =
      index.find((entry) => entry.lower === lower) ??
      (normalised ? index.find((entry) => entry.normalised === normalised) : undefined);
    if (same) return same.id;

    // Rows that differ only in punctuation or case are one species, not competing candidates.
    const typoOf = index.filter((entry) => isTypoOf(words, entry.words));
    if (new Set(typoOf.map((entry) => entry.normalised)).size === 1) return typoOf[0].id;

    const id = await this.catalog.add(trimmed);
    this.index = null;
    return id;
  }

  private async load(): Promise<IndexedSpecies[]> {
    this.index ??= (await this.catalog.all()).map((entry) => {
      const words = toWords(entry.name);
      return { ...entry, lower: entry.name.toLowerCase(), words, normalised: joinWords(words) };
    });
    return this.index;
  }
}
