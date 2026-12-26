import type { FastifyPluginAsync } from 'fastify';
import { SQLitePlantRepository } from '../infrastructure/SQLitePlantRepository';
import { SQLiteSpeciesCatalog, createSpeciesCache } from '../infrastructure/SQLiteSpeciesCatalog';
import { SpeciesResolver } from '../domain/SpeciesResolver';
import { createPlantsController } from './plantsController';
import { createImageCleanup } from '../../images';
import { invalidateVectors } from '../../recognition';
import { authenticateToken, optionalAuthenticateToken } from '../../../core/middleware';

export const plantsRoutes: FastifyPluginAsync = async (app) => {
  const speciesCache = createSpeciesCache();
  const repo = new SQLitePlantRepository(
    (db) => new SpeciesResolver(new SQLiteSpeciesCatalog(db, speciesCache)),
  );
  const ctrl = createPlantsController(repo, createImageCleanup(), invalidateVectors);

  app.get('/', { onRequest: optionalAuthenticateToken }, ctrl.getAllPlants);
  app.get('/:id', { onRequest: optionalAuthenticateToken }, ctrl.getPlant);
  app.post('/', { onRequest: authenticateToken }, ctrl.addPlant);
  app.patch('/:id', { onRequest: authenticateToken }, ctrl.editPlant);
  app.delete('/:id', { onRequest: authenticateToken }, ctrl.deletePlant);
};
