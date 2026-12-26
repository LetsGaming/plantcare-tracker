/** The shipped care data: no value without a source, never "safe" by omission. */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARE_DATA_DIR } from '../../../src/modules/care/infrastructure/CareDataFiles';
import {
  areasSchema,
  genusProfileSchema,
  genusSpeciesSchema,
} from '../../../src/modules/care/infrastructure/careSchemas';

const jsonFiles = (folder: string): string[] => {
  const full = path.join(CARE_DATA_DIR, folder);
  return fs.existsSync(full) ? fs.readdirSync(full).filter((f) => f.endsWith('.json')) : [];
};

const read = (folder: string, file: string): unknown =>
  JSON.parse(fs.readFileSync(path.join(CARE_DATA_DIR, folder, file), 'utf8'));

describe('care data', () => {
  const genera = jsonFiles('genera');
  const species = jsonFiles('species');

  it('has genus profiles', () => {
    expect(genera.length).toBeGreaterThan(0);
  });

  it.each(genera)('profile %s is complete and sourced', (file) => {
    const profile = genusProfileSchema.parse(read('genera', file));
    expect(`${profile.genus.toLowerCase()}.json`).toBe(file);
  });

  it('species files, when built, are readable', () => {
    for (const file of species) {
      const schema = file === 'areas.json' ? areasSchema : genusSpeciesSchema;
      expect(schema.safeParse(read('species', file)).error, file).toBeUndefined();
    }
  });
});
