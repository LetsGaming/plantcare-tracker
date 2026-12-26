import { describe, expect, it } from 'vitest';
import { findBestMatch, matchesPlant } from '../../../src/modules/care/domain/linkMatching';
import { parsePlantName } from '../../../src/modules/care/domain/plantName';

const name = (raw: string) => parsePlantName(raw)!;

describe('matchesPlant', () => {
  it.each([
    ['Monstera deliciosa', 'Monstera deliciosa'],
    ['Monstera deliciosa', "Monstera deliciosa 'Bulbasaur' 12 cm"],
    ['Monstera deliciosa', 'MONSTERA DELICIOSA VARIEGATA'],
    ['Alocasia x amazonica', 'Alocasia x amazonica Polly'],
    ['Alocasia x amazonica', 'Alocasia amazonica'],
    ["Philodendron 'Pink Princess'", 'Philodendron erubescens Pink Princess'],
    ['Philodendron Pink Princess', 'Philodendron Pink Princess'],
    ['Hoya', 'Hoya'],
  ])('accepts %s for %s', (query, title) => {
    expect(matchesPlant(name(query), title)).toBe(true);
  });

  it.each([
    ['Monstera deliciosa', 'Monstera adansonii'],
    ['Monstera deliciosa', 'Monstera'],
    ['Monstera deliciosa', 'Rhaphidophora deliciosa'],
    ['Monstera deliciosa', 'Moss pole for Monstera deliciosa'],
    ['Monstera deliciosa', 'Monstera deliciosa seeds'],
    ['Anthurium crystallinum', 'Anthurium magnificum x crystallinum'],
    ['Philodendron Pink Princess', 'Philodendron Pink Congo'],
    ["Philodendron 'Pink Princess'", 'Philodendron White Princess'],
    ['Monstera sp.', 'Monstera adansonii'],
    ['Hoya', 'Hoya kerrii'],
  ])('rejects %s for %s', (query, title) => {
    expect(matchesPlant(name(query), title)).toBe(false);
  });
});

describe('findBestMatch', () => {
  const titles = [
    'Monstera deliciosa Variegata Cutting XL',
    'Monstera adansonii',
    'Monstera deliciosa',
    'Monstera deliciosa Albo',
  ];

  it('prefers the plain species over its forms', () => {
    expect(findBestMatch(name('Monstera deliciosa'), titles, (t) => t)).toBe('Monstera deliciosa');
  });

  it('prefers the asked cultivar', () => {
    expect(findBestMatch(name('Monstera deliciosa Albo'), titles, (t) => t)).toBe(
      'Monstera deliciosa Albo',
    );
  });

  it('answers null when nothing matches', () => {
    expect(findBestMatch(name('Ficus lyrata'), titles, (t) => t)).toBeNull();
  });
});
