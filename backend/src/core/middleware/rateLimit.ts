/** Use these limiters in `preHandler`, so keys can use the authenticated user and the parsed body. */

import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { isGuestRole } from '../auth';
import { TooManyRequestsError } from '../errors';
import type { Hook } from './types';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  key?: (request: FastifyRequest) => string | undefined;
}

export const registerRateLimit = async (app: FastifyInstance): Promise<void> => {
  await app.register(rateLimit, { global: false });
};

export const createLimiter = (app: FastifyInstance, options: RateLimitOptions): Hook => {
  const check = app.createRateLimit({
    max: options.max,
    timeWindow: options.windowMs,
    keyGenerator: (request) => options.key?.(request) ?? request.ip,
  });
  return async (request) => {
    const result = await check(request);
    if (!result.isAllowed && result.isExceeded) throw new TooManyRequestsError();
  };
};

/** All guests share one account, so they are keyed by IP. */
export const perUserKey = (request: FastifyRequest): string | undefined =>
  request.user && !isGuestRole(request.user.role) ? `user:${request.user.id}` : undefined;
