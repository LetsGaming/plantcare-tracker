import { describe, expect, it } from 'vitest';
import { resolvePlant } from '../../../src/modules/care/application/resolvePlantIdentity';
import { careSource } from '../../helpers/careSource';

const source = careSource();

const resolve = (name: string, species = name.split(' ')[0]!) => {
  const found = resolvePlant(source, { name, species });
  return found && [found.genus, found.species, found.variety, found.variegation.join('+')];
};

describe('resolvePlant: names from production, genus-only species field', () => {
  it.each([
    ['Anthurium Crystallinum', 'anthurium', 'crystallinum', null, ''],
    ["Anthurium Crystallinum 'Silver Blush'", 'anthurium', 'crystallinum', 'Silver Blush', ''],
    ['Anthurium Luxurians', 'anthurium', 'luxurians', null, ''],
    ['Monstera Deliciosa Mint Variegata', 'monstera', 'deliciosa', null, 'mint'],
    ['Alocasia Black Velvet', 'alocasia', 'reginula', 'Black Velvet', ''],
    ["Alocasia Cuprea 'Red Secret'", 'alocasia', 'cuprea', 'Red Secret', ''],
    ['Monstera Thai Constellation', 'monstera', 'deliciosa', 'Thai Constellation', ''],
    ['Monstera Deliciosa Albo Variegata', 'monstera', 'deliciosa', null, 'white'],
    ['Monstera Deliciosa', 'monstera', 'deliciosa', null, ''],
    ['Alocasia Dragon Scale', 'alocasia', 'baginda', 'Dragon Scale', ''],
    ['Alocasia Polly', 'alocasia', null, 'Polly', ''],
    ['Philodendron Ring of Fire', 'philodendron', null, 'Ring of Fire', ''],
    ['Anthurium Clarinervium', 'anthurium', 'clarinervium', null, ''],
    ['Philodendron Pink Princess', 'philodendron', 'erubescens', 'Pink Princess', ''],
    ['Philodendron White Princess', 'philodendron', null, 'White Princess', ''],
    ['Alocasia Black Velvet Pink Variegata', 'alocasia', 'reginula', 'Black Velvet', 'pink'],
    ['Monstera Adansonii Aurea Variegata', 'monstera', 'adansonii', null, 'yellow'],
  ])('reads %s', (name, genus, species, variety, variegation) => {
    expect(resolve(name)).toEqual([genus, species, variety, variegation]);
  });
});

describe('resolvePlant: which text counts', () => {
  it('lets a species field with more than the genus win over the name', () => {
    expect(resolve('Alocasia Black Velvet', 'Alocasia cuprea')).toEqual([
      'alocasia',
      'cuprea',
      null,
      '',
    ]);
  });

  it('ignores a name that does not start with the genus', () => {
    expect(resolve('Monty the Monstera', 'Monstera')).toEqual(['monstera', null, null, '']);
    expect(resolve('Alocasia Polly', 'Monstera')).toEqual(['monstera', null, null, '']);
  });

  it('reads the name for an empty species field, but only with a known genus', () => {
    expect(resolve('Alocasia Polly', '')).toEqual(['alocasia', null, 'Polly', '']);
    expect(resolve('Monty', '')).toBeNull();
    expect(resolve('', '')).toBeNull();
  });

  it('keeps a colour that belongs to an unlisted variety name', () => {
    expect(resolve('Philodendron Pink Congo')).toEqual(['philodendron', null, 'Pink Congo', '']);
  });

  it('reads a moved species through its synonym', () => {
    expect(resolve('', 'Calathea orbifolia')).toEqual(['calathea', 'orbifolia', null, '']);
  });

  it('takes the word after a hybrid mark as the species', () => {
    expect(resolve('', 'Alocasia x amazonica')).toEqual(['alocasia', 'amazonica', null, '']);
  });

  it('guesses a Latin ending only for a genus without any species list', () => {
    expect(resolve('', 'Echinocactus grusonii')).toEqual(['echinocactus', 'grusonii', null, '']);
    expect(resolve('', 'Echinocactus Golden Ball')).toEqual([
      'echinocactus',
      null,
      'Golden Ball',
      '',
    ]);
  });

  it('labels the identity and keys it by everything that sets it apart', () => {
    const plain = resolvePlant(source, { species: 'Alocasia', name: 'Alocasia Black Velvet' })!;
    const pink = resolvePlant(source, {
      species: 'Alocasia',
      name: 'Alocasia Black Velvet Pink Variegata',
    })!;
    expect(plain.label()).toBe("Alocasia reginula 'Black Velvet'");
    expect(pink.label('de')).toBe("Alocasia reginula 'Black Velvet', rosa panaschiert");
    expect(plain.key).not.toBe(pink.key);
    expect(plain.searchTerm).toBe('alocasia black velvet');
  });
});
