import type { FastifyReply } from 'fastify';
import { HTTP_STATUS } from '../config';

export const data = <T>(value: T): { data: T } => ({ data: value });

export const created = (reply: FastifyReply, value: unknown, location?: string): FastifyReply => {
  if (location) reply.header('Location', location);
  return reply.code(HTTP_STATUS.CREATED).send(data(value));
};

export const noContent = (reply: FastifyReply): FastifyReply =>
  reply.code(HTTP_STATUS.NO_CONTENT).send();
