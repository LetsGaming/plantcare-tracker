import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AuthUser } from '../auth';

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

export type Handler = (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

export type Hook = (request: FastifyRequest) => Promise<void>;

export const numericParam = (request: FastifyRequest, name: string): number =>
  Number((request.params as Record<string, string | undefined>)[name]);
