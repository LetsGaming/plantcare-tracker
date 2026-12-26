import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CARE_DATA_DIR,
  CareDataFiles,
} from '../../../src/modules/care/infrastructure/CareDataFiles';
import {
  genusCatalogueSchema,
  variegationSchema,
} from '../../../src/modules/care/infrastructure/careSchemas';
import { CATALOGUE_FIXTURES } from '../../helpers/careSource';

const catalogueFiles = (
  folder: string,
): [string, typeof genusCatalogueSchema | typeof variegationSchema][] => {
  const varieties = path.join(folder, 'varieties');
  const variegation = path.join(folder, 'variegation.json');
  return [
    ...(fs.existsSync(varieties) ? fs.readdirSync(varieties) : []).map(
      (file) =>
        [path.join(varieties, file), genusCatalogueSchema] as [string, typeof genusCatalogueSchema],
    ),
    ...(fs.existsSync(variegation)
      ? [[variegation, variegationSchema] as [string, typeof variegationSchema]]
      : []),
  ];
};

const files = [...catalogueFiles(CATALOGUE_FIXTURES), ...catalogueFiles(CARE_DATA_DIR)];

describe('catalogue files', () => {
  it.each(files)('%s has the expected shape', (file, schema) => {
    const result = schema.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')));
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it('rejects a note that tries to set a toxicity level', () => {
    const note = { en: 'a', de: 'b', kind: 'grower', sources: ['https://example.org'] };
    const types = [{ key: 'white', match: ['albo'], label: { en: 'w', de: 'w' } }];
    const parse = (notes: object) =>
      variegationSchema.safeParse({ types: types.map((type) => ({ ...type, notes })) }).success;
    expect(parse({ toxicity: note })).toBe(true);
    expect(parse({ toxicity: { ...note, level: 'nontoxic' } })).toBe(false);
  });

  it('leaves the catalogue out when there is none', () => {
    const bare = new CareDataFiles(path.join(__dirname, '../../fixtures/care-genera-only'));
    expect(bare.variegationTypes()).toEqual([]);
    expect(bare.catalogueOf('Alocasia')).toBeNull();
  });
});
