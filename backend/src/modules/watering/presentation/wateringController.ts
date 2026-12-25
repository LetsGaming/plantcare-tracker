/**
 * modules/watering/presentation/wateringController.ts
 *
 * Thin controller: parse request → call use case → send response. Deletes answer 200 with
 * the summaries of the affected plants.
 */

import type { FastifyReply, FastifyRequest } from 'fastify';
import { numericParam } from '../../../core/middleware';
import { parseListQuery, privateRevalidate, toEnvelope } from '../../../core/pagination';
import { wateringUseCases } from '../application/WateringUseCases';
import type { WateringRepository } from '../domain/WateringRecord';
import { created, data } from '../../../core/http/reply';

const HISTORY_DEFAULT_LIMIT = 50;
const HISTORY_SORTS = { date: { valueType: 'number', idType: 'number' } } as const;
const FERTILIZER_TYPES_MAX_AGE_SECONDS = 3600;

export const createWateringController = (repo: WateringRepository) => {
  const watering = wateringUseCases(repo);

  return {
    getFertilizerTypes: async (_req: FastifyRequest, reply: FastifyReply) => {
      const types = await watering.fertilizerTypes();
      reply.header('Cache-Control', `private, max-age=${FERTILIZER_TYPES_MAX_AGE_SECONDS}`);
      return data(types);
    },

    getRecordsForPlant: async (req: FastifyRequest, reply: FastifyReply) => {
      const { limit, cursor } = parseListQuery(req.query, {
        sorts: HISTORY_SORTS,
        defaultSort: 'date',
        cursorParam: 'before',
        defaultLimit: HISTORY_DEFAULT_LIMIT,
      });
      const page = await watering.history(numericParam(req, 'plantId'), req.user!.id, {
        limit,
        cursor,
      });
      privateRevalidate(reply);
      return toEnvelope(page, page.total);
    },

    getRecord: async (req: FastifyRequest) =>
      data(await watering.get(numericParam(req, 'id'), req.user!.id)),

    addRecord: async (req: FastifyRequest, reply: FastifyReply) => {
      const result = await watering.create(numericParam(req, 'plantId'), req.user!.id, req.body);
      return created(reply, result, `/watering/${result.record.id}`);
    },

    editRecord: async (req: FastifyRequest) =>
      data(await watering.update(numericParam(req, 'id'), req.user!.id, req.body)),

    deleteRecord: async (req: FastifyRequest) => {
      const tz = (req.query as Record<string, unknown> | undefined)?.tz_offset;
      return data(await watering.remove(numericParam(req, 'id'), req.user!.id, tz));
    },

    addBatch: async (req: FastifyRequest, reply: FastifyReply) =>
      created(reply, await watering.createBatch(req.user!.id, req.body)),

    deleteBatch: async (req: FastifyRequest) =>
      data(await watering.removeBatch(req.user!.id, req.body)),
  };
};
