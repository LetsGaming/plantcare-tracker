import path from 'node:path';
import { CareDataFiles } from '../../src/modules/care/infrastructure/CareDataFiles';

export const CATALOGUE_FIXTURES = path.join(__dirname, '../fixtures/plant-catalogue');

/** The shipped profiles and Kew data with the fixture catalogue, so catalogue edits break no test. */
export const careSource = (): CareDataFiles => new CareDataFiles(undefined, CATALOGUE_FIXTURES);
