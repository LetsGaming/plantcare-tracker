/** Reads the care files once. A missing or broken file leaves that part out; it is not an error. */

import fs from 'node:fs';
import path from 'node:path';
import type { z } from 'zod';
import { createModuleLogger } from '../../../core/logging';
import type { CareDataSource, GenusProfile, GenusSpecies } from '../domain/careData';
import { areasSchema, genusProfileSchema, genusSpeciesSchema } from './careSchemas';

const log = createModuleLogger('CareData');

/** Beside `src` when run from source, copied into `dist` by the build. */
export const CARE_DATA_DIR = path.resolve(__dirname, '../../../../care');

export class CareDataFiles implements CareDataSource {
  private genusProfiles: GenusProfile[] | null = null;
  private areas: Record<string, string> | null = null;
  private readonly species = new Map<string, GenusSpecies | null>();

  constructor(private readonly folder: string = CARE_DATA_DIR) {}

  profiles(): GenusProfile[] {
    this.genusProfiles ??= this.genusFiles()
      .map((file) => this.read(path.join('genera', file), genusProfileSchema))
      .filter((profile): profile is GenusProfile => profile !== null);
    return this.genusProfiles;
  }

  speciesOf(genus: string): GenusSpecies | null {
    const file = genus.toLowerCase();
    let data = this.species.get(file);
    if (data === undefined) {
      data = this.read(path.join('species', `${file}.json`), genusSpeciesSchema);
      this.species.set(file, data);
    }
    return data;
  }

  areaName(code: string): string {
    this.areas ??= this.read(path.join('species', 'areas.json'), areasSchema) ?? {};
    return this.areas[code] ?? code;
  }

  private genusFiles(): string[] {
    const folder = path.join(this.folder, 'genera');
    if (!fs.existsSync(folder)) {
      log.error('No care profiles found', { folder });
      return [];
    }
    return fs.readdirSync(folder).filter((file) => file.endsWith('.json'));
  }

  private read<S extends z.ZodType>(file: string, schema: S): z.output<S> | null {
    const full = path.join(this.folder, file);
    if (!fs.existsSync(full)) return null;
    try {
      return schema.parse(JSON.parse(fs.readFileSync(full, 'utf8')));
    } catch (err: unknown) {
      log.error('Care file is not readable', { file, err });
      return null;
    }
  }
}
