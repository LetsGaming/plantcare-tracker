import { describe, expect, it } from 'vitest';
import { findBestMatch, matchPlant } from '../../../src/modules/care/domain/linkMatching';
import { plant } from '../../helpers/plants';

const named = (name: string) => plant(name.split(' ')[0]!, name);

describe('matchPlant', () => {
  it.each([
    ['Monstera deliciosa', 'Monstera deliciosa'],
    ['Monstera deliciosa Albo', 'Monstera deliciosa albo variegata 12 cm pot'],
    ['Alocasia x amazonica', 'Alocasia amazonica'],
    ['Philodendron Pink Princess', 'Philodendron erubescens Pink Princess'],
    ['Philodendron Pink Congo', 'Philodendron Pink Congo'],
    ['Alocasia Black Velvet', 'Alocasia `Black Velvet´'],
    [
      'Alocasia Black Velvet Pink Variegata',
      "Seltene Baby-Alocasia 'Black Velvet' Pink (variegiert)",
    ],
    ['Alocasia Dragon Scale', "Alocasia Baginda 'Dragon Scale'"],
    ['Monstera Deliciosa Mint Variegata', 'Monstera deliciosa Mint'],
    ['Hoya', 'Hoya'],
  ])('finds %s exactly in %s', (query, title) => {
    expect(matchPlant(named(query), title)).toBe('exact');
  });

  it.each([
    ['Monstera deliciosa', "Monstera deliciosa 'Bulbasaur' 12 cm"],
    ['Monstera deliciosa', 'MONSTERA DELICIOSA VARIEGATA'],
    ['Alocasia x amazonica', 'Alocasia x amazonica Polly'],
    ['Monstera deliciosa', 'Monstera Thai Constellation'],
    ['Alocasia Black Velvet', "Seltene Baby-Alocasia 'Black Velvet' Pink Albo (variegiert)"],
    ['Alocasia Black Velvet Pink Variegata', 'Alocasia Black Velvet'],
    ['Alocasia Black Velvet', 'Alocasia reginula'],
    ['Alocasia Dragon Scale', "Alocasia Baginda 'Dragon Scale' Albo Bunt"],
    ["Anthurium Crystallinum 'Silver Blush'", 'Anthurium crystallinum'],
  ])('finds %s related to %s', (query, title) => {
    expect(matchPlant(named(query), title)).toBe('related');
  });

  it.each([
    ['Monstera deliciosa', 'Monstera adansonii'],
    ['Monstera deliciosa', 'Monstera'],
    ['Monstera deliciosa', 'Rhaphidophora deliciosa'],
    ['Monstera deliciosa', 'Moss pole for Monstera deliciosa'],
    ['Monstera deliciosa', 'Monstera deliciosa seeds'],
    ['Anthurium crystallinum', 'Anthurium magnificum x crystallinum'],
    ['Philodendron Pink Princess', 'Philodendron Pink Congo'],
    ['Philodendron Pink Princess', 'Philodendron White Princess'],
    ['Alocasia Black Velvet', 'Alocasia Pink Dragon'],
    ['Alocasia Black Velvet', 'Alocasia Frydek Varigata - Tissue Culture (TC)'],
    ['Alocasia Black Velvet', 'Alocasia Jacklyn Baby'],
    ['Alocasia Black Velvet', "Alocasia cuprea 'Black Velvet'"],
    ["Alocasia Cuprea 'Red Secret'", "Alocasia cuprea 'Blue'"],
    ['Alocasia Dragon Scale', 'Alocasia Pink Dragon'],
    ['Monstera sp.', 'Monstera adansonii'],
    ['Hoya', 'Hoya kerrii'],
  ])('rejects %s for %s', (query, title) => {
    expect(matchPlant(named(query), title)).toBeNull();
  });
});

describe('findBestMatch', () => {
  const titles = [
    'Monstera deliciosa Variegata Cutting XL',
    'Monstera adansonii',
    'Monstera deliciosa',
    'Monstera deliciosa Albo',
  ];
  const best = (query: string) => findBestMatch(named(query), titles, (t) => t);

  it('prefers the plain species over its forms', () => {
    expect(best('Monstera deliciosa')).toBe('Monstera deliciosa');
  });

  it('prefers the asked variegation', () => {
    expect(best('Monstera deliciosa Albo')).toBe('Monstera deliciosa Albo');
  });

  it('answers null when nothing matches', () => {
    expect(best('Ficus lyrata')).toBeNull();
  });
});
