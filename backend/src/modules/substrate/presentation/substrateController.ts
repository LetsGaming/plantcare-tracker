/**
 * modules/substrate/presentation/substrateController.ts
 *
 * Thin controller: parse request → call use case → send response.
 */

import type { FastifyReply, FastifyRequest } from 'fastify';
import { numericParam, viewerOf } from '../../../core/middleware';
import { substrateUseCases } from '../application/SubstrateUseCases';
import type { SubstrateRepository } from '../domain/Substrate';
import { toEnvelope, privateRevalidate } from '../../../core/pagination';
import type { EntityImageCleanup } from '../../images/domain/Image';
import { created, data, noContent } from '../../../core/http/reply';

export const createSubstrateController = (
  repo: SubstrateRepository,
  imageCleanup: EntityImageCleanup,
) => {
  const substrates = substrateUseCases(repo, imageCleanup);

  return {
    listSubstrates: async (req: FastifyRequest, reply: FastifyReply) => {
      const page = await substrates.list(req.query, viewerOf(req)!);
      privateRevalidate(reply);
      return toEnvelope(page, page.total);
    },

    getSubstrate: async (req: FastifyRequest, reply: FastifyReply) => {
      const substrate = await substrates.get(numericParam(req, 'id'), req.user?.id ?? null);
      privateRevalidate(reply);
      return data(substrate);
    },

    addSubstrate: async (req: FastifyRequest, reply: FastifyReply) => {
      const substrate = await substrates.create(req.body, req.user!.id);
      return created(reply, substrate, `/substrates/${substrate.substrate_id}`);
    },

    editSubstrate: async (req: FastifyRequest) =>
      data(await substrates.update(numericParam(req, 'id'), req.user!.id, req.body)),

    deleteSubstrate: async (req: FastifyRequest, reply: FastifyReply) => {
      await substrates.remove(numericParam(req, 'id'), req.user!.id);
      return noContent(reply);
    },
  };
};
