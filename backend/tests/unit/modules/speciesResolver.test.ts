import { describe, it, expect } from 'vitest';
import {
  SpeciesResolver,
  normaliseSpecies,
  type SpeciesCatalog,
  type SpeciesEntry,
} from '../../../src/modules/plants/domain/SpeciesResolver';

const makeCatalog = (names: string[]) => {
  const entries: SpeciesEntry[] = names.map((name, i) => ({ id: i + 1, name }));
  let reads = 0;
  const catalog: SpeciesCatalog = {
    all: async () => {
      reads += 1;
      return [...entries];
    },
    add: async (name) => {
      const id = entries.length + 1;
      entries.push({ id, name });
      return id;
    },
  };
  return { catalog, entries, reads: () => reads };
};

const resolveAgainst = async (stored: string[], entered: string) => {
  const { catalog, entries } = makeCatalog(stored);
  const id = await new SpeciesResolver(catalog).resolve(entered);
  return { id, added: entries.length - stored.length };
};

describe('normaliseSpecies', () => {
  it('ignores case, spacing, punctuation, quote style and accents', () => {
    expect(normaliseSpecies('  Ficus   sp.lyrata ')).toBe('ficus sp lyrata');
    expect(normaliseSpecies('Black-Eyed ‘Susan’')).toBe('black eyed susan');
    expect(normaliseSpecies('Calathea Ornáta')).toBe('calathea ornata');
  });

  it('keeps the marks that change a letter outside the Latin script', () => {
    expect(normaliseSpecies('が')).not.toBe(normaliseSpecies('か'));
  });
});

describe('SpeciesResolver keeps different names apart', () => {
  it.each([
    ['Hoya kerrii', 'Hoya keysii'],
    ['Hoya kerrii', 'Hoya keri'],
    ['Aloe alba', 'Aloe alta'],
    ["Syngonium 'Pixie'", "Syngonium 'Dixie'"],
    ['Hoya lata', 'Hoya lanata'],
    ['Philodendron Pink Princess', 'Philodendron White Princess'],
    ['Aloe', 'Alo'],
    ['Philodendron gloriosum', 'Philodendron gloriosun'],
    ['Monstera deliciosa', 'Monstera delicios a'],
    ['Monstera deliciosa', 'Monstra delicosa'],
    ['Monstera deliciosa', 'Monstera deliiocsa'],
    ["Philodendron 'Florida Beauty'", "Philodendron 'Florida Beuty'"],
    ['Philodendron "Splendid"', 'Philodendron Splendidd'],
    ['Alocasia clone123456', 'Alocasia clone12345'],
  ])('%s and %s', async (stored, entered) => {
    expect(await resolveAgainst([stored], entered)).toEqual({ id: 2, added: 1 });
  });
});

describe('SpeciesResolver reuses the stored species', () => {
  it.each([
    ['Monstera deliciosa', 'Monstera delicosa'],
    ['Monstera deliciosa', 'Monstera deliciiosa'],
    ['Philodendron gloriosum', 'Philodendron gloriosmu'],
    ['Monstera deliciosa', 'monstera  Deliciosa.'],
    ["Syngonium 'Pixie'", 'syngonium “pixie”'],
    ["Anthurium crystallinum 'Silver'", "Anthurium crystalinum 'Silver'"],
    ["Hoya 'Queen's Delight'", 'Hoya Queens Delight'],
  ])('%s for %s', async (stored, entered) => {
    expect(await resolveAgainst([stored], entered)).toEqual({ id: 1, added: 0 });
  });

  it('creates a new species when several qualify', async () => {
    const stored = ['Hoya australis', 'Hoya austrails'];
    expect(await resolveAgainst(stored, 'Hoya australs')).toEqual({ id: 3, added: 1 });
  });

  it('still reuses the species when duplicate rows of one name qualify', async () => {
    const stored = ['Monstera deliciosa', 'monstera deliciosa.'];
    expect(await resolveAgainst(stored, 'Monstera delicosa')).toEqual({ id: 1, added: 0 });
  });
});

describe('SpeciesResolver', () => {
  it('returns null for blank names', async () => {
    const { catalog } = makeCatalog([]);
    const resolver = new SpeciesResolver(catalog);
    expect(await resolver.resolve(undefined)).toBeNull();
    expect(await resolver.resolve('   ')).toBeNull();
  });

  it('inserts a trimmed new species and sees it on the next call', async () => {
    const { catalog, entries, reads } = makeCatalog(['Pilea peperomioides']);
    const resolver = new SpeciesResolver(catalog);
    const id = await resolver.resolve('  Hoya carnosa ');
    expect(entries.at(-1)).toEqual({ id, name: 'Hoya carnosa' });
    expect(await resolver.resolve('hoya carnosa')).toBe(id);
    expect(reads()).toBe(2);
  });

  it('reads the catalogue once while nothing is inserted', async () => {
    const { catalog, reads } = makeCatalog(['Pilea peperomioides']);
    const resolver = new SpeciesResolver(catalog);
    await resolver.resolve('Pilea peperomioides');
    await resolver.resolve('pilea peperomioides');
    expect(reads()).toBe(1);
  });
});
