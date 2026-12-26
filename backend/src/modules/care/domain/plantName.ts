/** Reads the free text a user typed as species into the parts that identify the plant. */

export interface PlantName {
  genus: string;
  /** Null for "sp.", a genus alone or a quoted cultivar. */
  epithet: string | null;
  hybrid: boolean;
  /** Every further word, quoted cultivar names included. */
  cultivar: string[];
  /** The words a title must contain besides the genus. */
  required: string[];
  /** Lower case, stable across spellings: the cache key and the search term. */
  key: string;
}

const UNNAMED = new Set(['sp', 'spec', 'species', 'spp']);
const HYBRID_MARKS = new Set(['x', '×']);
const QUOTED = /(?:^|\s)['"‘’“”„‚]([^'"‘’“”„‚]+)['"‘’“”„‚](?=\s|$)/g;
const PARENTHESES = /\([^)]*\)/g;
const CAPITALIZED = /^\p{Lu}\p{Ll}+$/u;

export const toWords = (text: string): string[] =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/×/g, ' × ')
    .split(/[^a-z0-9×]+/)
    .filter(Boolean);

export const parsePlantName = (raw: string): PlantName | null => {
  const quoted: string[] = [];
  const bare = raw.replace(PARENTHESES, ' ').replace(QUOTED, (_match, cultivar: string) => {
    quoted.push(...toWords(cultivar));
    return ' ';
  });
  const originals = bare.split(/[\s,;]+/).filter((token) => toWords(token).length > 0);

  let hybrid = false;
  const skipHybridMark = (): void => {
    while (originals.length > 0 && HYBRID_MARKS.has(originals[0].toLowerCase())) {
      originals.shift();
      hybrid = true;
    }
  };

  skipHybridMark();
  const genus = toWords(originals.shift() ?? '')[0];
  if (!genus || !/^[a-z]{2,}$/.test(genus)) return null;
  skipHybridMark();

  let epithet: string | null = null;
  const second = originals[0];
  const [word] = toWords(second ?? '');
  if (word && UNNAMED.has(word)) originals.shift();
  else if (word && /^[a-z]{3,}$/.test(word)) {
    epithet = word;
    originals.shift();
  }

  // "Pink Princess" without quotes: two capitalized words name one trade variety.
  const tradeName =
    epithet !== null && CAPITALIZED.test(second) && CAPITALIZED.test(originals[0] ?? '');
  const rest = originals.flatMap(toWords);
  const cultivar = [...rest, ...quoted];
  const required =
    epithet === null ? cultivar : [epithet, ...(tradeName ? toWords(originals[0]) : [])];

  return {
    genus,
    epithet,
    hybrid,
    cultivar,
    required,
    key: [genus, epithet, ...cultivar].filter(Boolean).join(' '),
  };
};
