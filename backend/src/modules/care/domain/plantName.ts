/** Splits the free text a user or a shop wrote into the genus and the words after it. */

export interface PlantName {
  genus: string;
  hybrid: boolean;
  /** Every word after the genus, quoted ones included, in reading order. */
  words: string[];
  /** The words that stood in quotes, which mark a variety. */
  quoted: string[];
  /** The word that followed a hybrid mark, which names the hybrid like a species. */
  hybridName: string | null;
}

const UNNAMED = new Set(['sp', 'spec', 'species', 'spp']);
const HYBRID_MARKS = new Set(['x', '×']);
/** Some shops write accent marks for quotes. */
const QUOTE = '\'"`´‘’“”„‚';
export const QUOTED = new RegExp(
  `(?<=^|[\\s(-])[${QUOTE}]([^${QUOTE}]+)[${QUOTE}](?=[\\s),-]|$)`,
  'g',
);
const PARENTHESES = /\([^)]*\)/g;

export const toWords = (text: string): string[] =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/×/g, ' × ')
    .split(/[^a-z0-9×]+/)
    .filter(Boolean);

export const quotedWords = (text: string): string[] =>
  [...text.matchAll(QUOTED)].flatMap((match) => toWords(match[1]!));

/** A remark in parentheses is not part of a plant's name. Null when the text has no genus. */
export const parsePlantName = (raw: string): PlantName | null => {
  const bare = raw.replace(PARENTHESES, ' ');
  const tokens = toWords(bare);

  let hybrid = false;
  const skipHybridMark = (): void => {
    while (tokens.length > 0 && HYBRID_MARKS.has(tokens[0]!)) {
      tokens.shift();
      hybrid = true;
    }
  };

  const startsQuoted = new RegExp(`^\\s*[${QUOTE}]`).test(bare);
  skipHybridMark();
  const genus = tokens.shift();
  if (startsQuoted || !genus || !/^[a-z]{2,}$/.test(genus)) return null;

  let hybridName: string | null = null;
  if (tokens.length > 0 && HYBRID_MARKS.has(tokens[0]!)) {
    skipHybridMark();
    hybridName = tokens[0] ?? null;
  }

  return {
    genus,
    hybrid,
    words: tokens.filter(
      (word) => !UNNAMED.has(word) && !HYBRID_MARKS.has(word) && !/^\d+$/.test(word),
    ),
    quoted: quotedWords(bare),
    hybridName,
  };
};
