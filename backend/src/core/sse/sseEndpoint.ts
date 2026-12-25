/**
 * `prepare` runs before the stream opens, so what it throws is answered as a normal JSON error.
 * After that the 200 is on the wire and failures can only be sent as an `error` event.
 */

import type { OutgoingHttpHeaders } from 'node:http';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { SseManager } from './SseManager';
import { createModuleLogger } from '../logging';

const log = createModuleLogger('SseEndpoint');

export interface SseContext {
  sse: SseManager;
  isAborted: () => boolean;
  request: FastifyRequest;
  reply: FastifyReply;
}

export interface SseEndpointOptions<TPrepared = void> {
  name: string;
  errorMessage: string;
  doneMessage?: () => Record<string, unknown>;
  prepare?: (request: FastifyRequest) => TPrepared;
  run: (ctx: SseContext, prepared: TPrepared) => Promise<void>;
}

export const createSseEndpoint =
  <TPrepared = void>(options: SseEndpointOptions<TPrepared>) =>
  async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const prepared = options.prepare ? options.prepare(request) : (undefined as TPrepared);

    // The response is written by hand from here, so headers set by hooks are carried over.
    const inherited = reply.getHeaders() as OutgoingHttpHeaders;
    reply.hijack();
    const raw = reply.raw;

    let aborted = false;
    const sse = new SseManager(raw, inherited);
    raw.on('close', () => {
      if (!raw.writableFinished) aborted = true;
      sse.untrack();
    });

    try {
      await options.run({ sse, isAborted: () => aborted, request, reply }, prepared);

      if (!aborted) {
        await sse.end(options.doneMessage?.());
      } else {
        sse.dispose();
      }
    } catch (err: unknown) {
      log.error(`${options.name} SSE stream error`, { err });
      sse.fail(options.errorMessage);
    }
  };
