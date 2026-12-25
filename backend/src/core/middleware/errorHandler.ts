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
      // 401s are routine (expired tokens), so they log at debug.
      const level = err.statusCode === 401 ? 'debug' : 'info';
      logger.log(level, `[${err.name}] ${err.message}`, logCtx);
    } else {
      logger.error(`[${err.name}] ${err.message}`, {
        ...logCtx,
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

    if (isDev) {
      (body['error'] as Record<string, unknown>)['stack'] = err.stack;
    }

    void reply.code(err.statusCode).send(body);
    return;
  }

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
