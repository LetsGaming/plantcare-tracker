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
import { parseTimeZone } from '../../watering/domain/wateringSummary';
import type { TimeZoneRef } from '../../../core/utils/timeZone';
import type { EntityImageCleanup } from '../../images/domain/Image';
import { created, data, noContent } from '../../../core/http/reply';

const PLANT_SCOPES: readonly PlantScope[] = ['mine', 'public'];

/** The query wins over the body; an empty value counts as absent. */
const tzField = (req: FastifyRequest, name: string): unknown => {
  const fromQuery = (req.query as Record<string, unknown> | undefined)?.[name];
  if (fromQuery !== undefined && fromQuery !== '') return fromQuery;
  const body = req.body;
  return body !== null && typeof body === 'object'
    ? (body as Record<string, unknown>)[name]
    : undefined;
};

const tzOf = (req: FastifyRequest): TimeZoneRef =>
  parseTimeZone(tzField(req, 'tz_offset'), tzField(req, 'tz_name'));

export const createPlantsController = (
  repo: PlantRepository,
  imageCleanup: EntityImageCleanup,
  onPlantDeleted?: (ownerUserId: number) => void,
) => {
  const plants = plantUseCases(repo, imageCleanup, onPlantDeleted);

  return {
    getAllPlants: async (req: FastifyRequest, reply: FastifyReply) => {
      // Guests own no plants: scope=mine is an empty page, not an error.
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
