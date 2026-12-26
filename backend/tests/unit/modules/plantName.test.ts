import { describe, expect, it } from 'vitest';
import { parsePlantName } from '../../../src/modules/care/domain/plantName';

const parsed = (raw: string) => {
  const name = parsePlantName(raw);
  return name && { genus: name.genus, epithet: name.epithet, cultivar: name.cultivar };
};

describe('parsePlantName', () => {
  it.each([
    ['Monstera deliciosa', 'monstera', 'deliciosa', []],
    ['  monstera   DELICIOSA ', 'monstera', 'deliciosa', []],
    ["Monstera deliciosa 'Thai Constellation'", 'monstera', 'deliciosa', ['thai', 'constellation']],
    ['Monstera deliciosa Albo variegata', 'monstera', 'deliciosa', ['albo', 'variegata']],
    ["Philodendron 'Pink Princess'", 'philodendron', null, ['pink', 'princess']],
    ['Philodendron ‘Pink Princess’', 'philodendron', null, ['pink', 'princess']],
    ['Philodendron Pink Princess', 'philodendron', 'pink', ['princess']],
    ['Monstera sp.', 'monstera', null, []],
    ['Hoya spec. Borneo', 'hoya', null, ['borneo']],
    ['Ficus lyrata (Fiddle leaf)', 'ficus', 'lyrata', []],
    ['Alocasia x amazonica', 'alocasia', 'amazonica', []],
    ['Anthurium × ferrierense', 'anthurium', 'ferrierense', []],
    ['× Alocasia', 'alocasia', null, []],
  ])('reads %s', (raw, genus, epithet, cultivar) => {
    expect(parsed(raw)).toEqual({ genus, epithet, cultivar });
  });

  it('marks hybrids', () => {
    expect(parsePlantName('Alocasia x amazonica')?.hybrid).toBe(true);
    expect(parsePlantName('Alocasia amazonica')?.hybrid).toBe(false);
  });

  it.each(['', '   ', '???', "'Pink Princess'", '123'])('has no genus in %j', (raw) => {
    expect(parsePlantName(raw)).toBeNull();
  });
});
