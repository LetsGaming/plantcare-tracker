/** Exact and near matches reuse a species, so typos do not create duplicates. */

export interface SpeciesEntry {
  id: number;
  name: string;
}

export interface SpeciesCatalog {
  all(): Promise<SpeciesEntry[]>;
  add(name: string): Promise<number>;
}

interface IndexedSpecies extends SpeciesEntry {
  lower: string;
  normalised: string;
}

export const normaliseSpecies = (name: string): string =>
  name.toLowerCase().replace(/\.\s*/g, ' ').replace(/\s+/g, ' ').trim();

export const levenshtein = (a: string, b: string): number => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
};

/** Allowed edit distance grows with length, so short names such as "Aloe" need an exact match. */
export const fuzzyThreshold = (normalised: string): number => {
  const len = normalised.length;
  if (len <= 4) return 0;
  if (len <= 8) return 1;
  if (len <= 14) return 2;
  return 3;
};

export class SpeciesResolver {
  private index: IndexedSpecies[] | null = null;

  constructor(private readonly catalog: SpeciesCatalog) {}

  async resolve(name: string | null | undefined): Promise<number | null> {
    const trimmed = name?.trim();
    if (!trimmed) return null;

    const index = await this.load();
    const lower = trimmed.toLowerCase();
    const exact = index.find((entry) => entry.lower === lower);
    if (exact) return exact.id;

    const normalised = normaliseSpecies(trimmed);
    const threshold = fuzzyThreshold(normalised);
    if (threshold > 0) {
      let bestId: number | null = null;
      let bestDistance = Infinity;
      for (const entry of index) {
        const distance = levenshtein(normalised, entry.normalised);
        if (distance <= threshold && distance < bestDistance) {
          bestDistance = distance;
          bestId = entry.id;
          if (distance === 0) break;
        }
      }
      if (bestId !== null) return bestId;
    }

    const id = await this.catalog.add(trimmed);
    this.index = null;
    return id;
  }

  private async load(): Promise<IndexedSpecies[]> {
    this.index ??= (await this.catalog.all()).map((entry) => ({
      ...entry,
      lower: entry.name.toLowerCase(),
      normalised: normaliseSpecies(entry.name),
    }));
    return this.index;
  }
}
