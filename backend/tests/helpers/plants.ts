import { resolvePlant } from '../../src/modules/care/application/resolvePlantIdentity';
import type { PlantIdentity } from '../../src/modules/care/domain/plantIdentity';
import { careSource } from './careSource';

const source = careSource();

export const plant = (species: string, name = ''): PlantIdentity =>
  resolvePlant(source, { species, name })!;
