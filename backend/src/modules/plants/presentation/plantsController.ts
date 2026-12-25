/**
 * modules/plants/presentation/plantsController.ts
 *
 * Thin controller: parses HTTP request → calls use case → sends response.
 */

import type { FastifyReply, FastifyRequest } from 'fastify';
import { numericParam, viewerOf } from '../../../core/middleware';
import {
  CREATED_OR_NAME_SORTS,
  parseListQuery,
  privateRevalidate,
  toEnvelope,
} from '../../../core/pagination';
import { plantUseCases } from '../application/PlantUseCases';
import type { PlantRepository, PlantScope, PlantSort } from '../domain/Plant';
import { parseTzOffset } from '../../watering/domain/wateringSummary';
import type { EntityImageCleanup } from '../../images/domain/Image';
import { created, data, noContent } from '../../../core/http/reply';

const PLANT_SCOPES: readonly PlantScope[] = ['mine', 'public'];

/** Query first (GET), then the JSON body the frontend sends on POST/PATCH. */
const tzOf = (req: FastifyRequest): number => {
  const fromQuery = (req.query as Record<string, unknown> | undefined)?.tz_offset;
  if (fromQuery !== undefined && fromQuery !== '') return parseTzOffset(fromQuery);
  const body = req.body;
  const fromBody =
    body !== null && typeof body === 'object'
      ? (body as Record<string, unknown>).tz_offset
      : undefined;
  return parseTzOffset(fromBody);
};

export const createPlantsController = (
  repo: PlantRepository,
  imageCleanup: EntityImageCleanup,
  onPlantDeleted?: (ownerUserId: number) => void,
) => {
  const plants = plantUseCases(repo, imageCleanup, onPlantDeleted);

  return {
    getAllPlants: async (req: FastifyRequest, reply: FastifyReply) => {
      // Guests own no plants, so their scope=mine is an empty page rather than an error.
      const viewer = viewerOf(req);
      const viewerId = viewer && !viewer.isGuest ? viewer.id : null;
      const { scope, ...query } = parseListQuery<PlantSort, PlantScope>(req.query, {
        sorts: CREATED_OR_NAME_SORTS,
        defaultSort: 'created',
        scopes: PLANT_SCOPES,
        defaultScope: viewerId === null ? 'public' : 'mine',
      });
      const page = await plants.list(scope ?? 'public', query, viewerId, tzOf(req));
      privateRevalidate(reply);
      return toEnvelope(page, page.total);
    },

    getPlant: async (req: FastifyRequest, reply: FastifyReply) => {
      const plant = await plants.get(numericParam(req, 'id'), req.user?.id ?? null, tzOf(req));
      privateRevalidate(reply);
      return data(plant.toJSON());
    },

    addPlant: async (req: FastifyRequest, reply: FastifyReply) => {
      const plant = await plants.create(req.body, req.user!.id, tzOf(req));
      return created(reply, plant.toJSON(), `/plants/${plant.id}`);
    },

    editPlant: async (req: FastifyRequest) => {
      const id = numericParam(req, 'id');
      const plant = await plants.update(id, req.user!.id, req.body, tzOf(req));
      return data(plant.toJSON());
    },

    deletePlant: async (req: FastifyRequest, reply: FastifyReply) => {
      await plants.remove(numericParam(req, 'id'), req.user!.id);
      return noContent(reply);
    },
  };
};
