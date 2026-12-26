import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getCareProfile } from '../../../src/modules/care/application/getCareProfile';
import { CareDataFiles } from '../../../src/modules/care/infrastructure/CareDataFiles';

const data = new CareDataFiles(path.join(__dirname, '../../fixtures/care'));
const profile = (species: string, language = 'en') => getCareProfile(data, species, language);

describe('getCareProfile', () => {
  it('answers the genus profile with the species facts', () => {
    const result = profile('Goeppertia orbifolia')!;
    expect(result.genus).toBe('Goeppertia');
    expect(result.species).toBe('Goeppertia orbifolia');
    expect(result.fields.light).toEqual({ text: 'Light', sources: ['https://example.org/light'] });
    expect(result.fields.temperature).toMatchObject({ minC: 16, maxC: null });
    expect(result.fields.toxicity).toMatchObject({ level: 'nontoxic', text: 'Toxicity' });
    expect(result.fields.fertilizer).toEqual({ text: null, sources: [] });
    expect(result.nature).toEqual({
      scope: 'species',
      family: 'Marantaceae',
      lifeform: 'rhizomatous geophyte',
      climate: 'wet tropical',
      areas: ['Bolivia', 'ZZZ'],
      records: 12,
      speciesCount: null,
      tempC: [20, 27],
      humidity: [70, 88],
    });
    expect(result.attribution.map((a) => a.name)).toEqual([
      'World Checklist of Vascular Plants',
      'GBIF',
      'CHELSA 2.1',
    ]);
  });

  it('writes the texts in German on request', () => {
    expect(profile('Goeppertia orbifolia', 'de-DE')!.fields.light.text).toBe('de Light');
    expect(profile('Goeppertia orbifolia', 'fr')!.fields.light.text).toBe('Light');
  });

  it('applies genus and species synonyms', () => {
    expect(profile("Calathea orbifolia 'Silver'")!.species).toBe('Goeppertia orbifolia');
    expect(profile('Calathea')!.genus).toBe('Goeppertia');
  });

  it('falls back to the genus range when the species has no records', () => {
    expect(profile('Goeppertia rara')!.nature).toMatchObject({
      scope: 'genus',
      speciesCount: 1,
      tempC: [19, 28],
      areas: ['Bolivia'],
    });
  });

  it.each(['Goeppertia ficta', 'Goeppertia sp.', "Goeppertia 'Jungle'"])(
    'gives %s the genus profile without species facts',
    (species) => {
      const result = profile(species)!;
      expect(result.species).toBeNull();
      expect(result.nature).toMatchObject({
        scope: 'genus',
        family: 'Marantaceae',
        areas: null,
        lifeform: null,
      });
    },
  );

  it.each(['Ficus lyrata', 'Unknownia', '???'])('has no profile for %s', (species) => {
    expect(profile(species)).toBeNull();
  });

  it('serves the profile without species data or nature attribution', () => {
    const bare = new CareDataFiles(path.join(__dirname, '../../fixtures/care-genera-only'));
    const result = getCareProfile(bare, 'Ficus lyrata', 'en')!;
    expect(result.nature).toBeNull();
    expect(result.attribution).toEqual([]);
  });
});
