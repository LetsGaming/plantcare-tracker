/**
 * modules/components/presentation/componentController.ts
 *
 * Thin controller: parse request → call use case → send response.
 */

import type { FastifyReply, FastifyRequest } from 'fastify';
import { numericParam } from '../../../core/middleware';
import { componentUseCases } from '../application/ComponentUseCases';
import type { ComponentRepository } from '../domain/Component';
import { parseListQuery, toEnvelope, privateRevalidate } from '../../../core/pagination';
import type { EntityImageCleanup } from '../../images/domain/Image';
import { created, data, noContent } from '../../../core/http/reply';

const FINENESS_MAX_AGE_SECONDS = 3600;

export const createComponentController = (
  repo: ComponentRepository,
  imageCleanup: EntityImageCleanup,
) => {
  const components = componentUseCases(repo, imageCleanup);

  return {
    getAllComponents: async (req: FastifyRequest, reply: FastifyReply) => {
      const query = parseListQuery(req.query, {
        sorts: { name: { direction: 'asc', valueType: 'string', idType: 'number' } },
        defaultSort: 'name',
      });
      const { page, total } = await components.list(
        { limit: query.limit, cursor: query.cursor, q: query.q },
        query.sort,
      );
      privateRevalidate(reply);
      return toEnvelope(page, total);
    },

    getFinenessLevels: async (_req: FastifyRequest, reply: FastifyReply) => {
      const levels = await components.finenessLevels();
      reply.header('Cache-Control', `private, max-age=${FINENESS_MAX_AGE_SECONDS}`);
      return data(levels);
    },

    getComponent: async (req: FastifyRequest, reply: FastifyReply) => {
      const component = await components.get(numericParam(req, 'id'));
      privateRevalidate(reply);
      return data(component);
    },

    getComponentUsage: async (req: FastifyRequest, reply: FastifyReply) => {
      const usage = await components.usage(numericParam(req, 'id'));
      reply.header('Cache-Control', 'no-store');
      return data(usage);
    },

    addComponent: async (req: FastifyRequest, reply: FastifyReply) => {
      const component = await components.create(req.body);
      return created(reply, component, `/components/${component.id}`);
    },

    editComponent: async (req: FastifyRequest) =>
      data(await components.update(numericParam(req, 'id'), req.body)),

    deleteComponent: async (req: FastifyRequest, reply: FastifyReply) => {
      await components.remove(numericParam(req, 'id'));
      return noContent(reply);
    },
  };
};
