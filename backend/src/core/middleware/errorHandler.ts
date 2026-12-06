/**
 * core/middleware/errorHandler.ts
 *
 * Single, centralized error-handling middleware.
 *
 * Logging design:
 *  - Operational AppErrors (4xx) → logger.info (401 at debug): expected
 *      domain errors, route context only, no stack. These are the client's
 *      problem.
 *  - Non-operational AppErrors (5xx) → logger.error with the Error object
 *      so format.errors() can extract the full stack into error.log.
 *  - Unknown / programming errors → logger.error with full serialized
 *      context: message, stack, SQLite code/offset, method+path.
 *      Request body values are never logged, only its keys.
 *
 * Client response design:
 *  - default (production, test, unset NODE_ENV): minimal — type, message,
 *      statusCode only. No internals leak.
 *  - NODE_ENV=development: adds detail, sqliteCode, stack for local debugging.
 *
 * Why serializeError() instead of passing the Error directly?
 *   Winston's format.errors() extracts stacks from Errors passed as the
 *   first argument, but better-sqlite3 errors carry extra fields (code,
 *   offset) that need explicit extraction. serializeError() handles both.
 */

import type { FastifyReply, FastifyRequest } from 'fastify';
import { isAppError, ValidationError } from '../errors';
import { translateError } from '../errors/translateError';
import { logger } from '../logging/logger';
import { serializeError } from '../logging/serializeError';
import { isDevelopmentEnv } from '../config';

const isDev = isDevelopmentEnv();

const bodyKeys = (body: unknown): string[] | undefined =>
  typeof body === 'object' && body !== null ? Object.keys(body) : undefined;

const pathOf = (request: FastifyRequest): string => request.url.split('?')[0];

export const globalErrorHandler = (
  err: unknown,
  request: FastifyRequest,
  reply: FastifyReply,
): void => {
  // If the response already started, we can't answer — just log and bail
  if (reply.sent) {
    const errData = serializeError(err);
    logger.error('Error after headers already sent', {
      ...errData,
      method: request.method,
      path: pathOf(request),
    });
    return;
  }

  const known = translateError(err);
  if (known) err = known;

  if (isAppError(err)) {
    const logCtx = {
      statusCode: err.statusCode,
      method: request.method,
      path: pathOf(request),
    };

    if (err.isOperational) {
      // Expected domain errors (4xx) are the client's fault: no stack, and
      // never above info. Expired tokens (401) are routine, so debug.
      const level = err.statusCode === 401 ? 'debug' : 'info';
      logger.log(level, `[${err.name}] ${err.message}`, logCtx);
    } else {
      // Non-operational AppErrors (5xx) — full error with stack
      logger.error(`[${err.name}] ${err.message}`, {
        ...logCtx,
        // Pass stack explicitly so it reaches error.log via serializeError
        ...serializeError(err),
      });
    }

    const body: Record<string, unknown> = {
      error: {
        type: err.name,
        message: err.message,
        statusCode: err.statusCode,
      },
    };

    if (err instanceof ValidationError && err.fields) {
      body['error'] = { ...(body['error'] as object), fields: err.fields };
    }

    // Stack only exposed in dev — never leak internals to prod clients
    if (isDev) {
      (body['error'] as Record<string, unknown>)['stack'] = err.stack;
    }

    void reply.code(err.statusCode).send(body);
    return;
  }

  // ── Unknown / programming errors ────────────────────────────────────────────
  const errData = serializeError(err);

  logger.error(`Unhandled error on ${request.method} ${pathOf(request)}`, {
    ...errData,
    method: request.method,
    path: pathOf(request),
    // Keys only: the values can contain passwords, tokens, or PII.
    bodyKeys: bodyKeys(request.body),
  });

  void reply.code(500).send({
    error: {
      type: 'InternalServerError',
      message: 'An unexpected error occurred',
      statusCode: 500,
      // In dev, expose internals for faster debugging.
      // In prod, the client gets nothing actionable — check error.log instead.
      ...(isDev && {
        detail: errData['message'],
        sqliteCode: errData['sqliteCode'],
        stack: errData['stack'],
      }),
    },
  });
};

export const notFoundHandler = (request: FastifyRequest, reply: FastifyReply): void => {
  void reply.code(404).send({
    error: {
      type: 'NotFoundError',
      message: `Route ${request.method} ${request.url} not found`,
      statusCode: 404,
    },
  });
};
