import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AuthUser } from '../auth';

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

export type Handler = (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

export type Hook = (request: FastifyRequest) => Promise<void>;

const DIGITS = /^\d+$/;

/** NaN for anything but plain digits. */
export const numericParam = (request: FastifyRequest, name: string): number => {
  const raw = (request.params as Record<string, string | undefined>)[name];
  return raw !== undefined && DIGITS.test(raw) ? Number(raw) : NaN;
};
