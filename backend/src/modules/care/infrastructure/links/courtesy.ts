/** The shops throttle: each gets one request at a time, and a pause after it says 429. */

import type { LinkSource } from '../../domain/links';

export const COOLDOWN_MS = 15 * 60 * 1000;
const MAX_WAITING = 2;

const isThrottled = (err: unknown): boolean =>
  (err as { response?: { status?: number } } | null)?.response?.status === 429;

export const oneAtATime = (source: LinkSource, now: () => number = Date.now): LinkSource => {
  let tail: Promise<unknown> = Promise.resolve();
  let pending = 0;
  let pausedUntil = 0;

  return {
    key: source.key,
    name: source.name,
    find: async (plant) => {
      // A rejection is never stored as "no link", so a later request asks again.
      if (pending > MAX_WAITING) throw new Error(`${source.name} is busy`);
      pending++;
      const turn = tail.then(async () => {
        if (now() < pausedUntil) throw new Error(`${source.name} is throttled`);
        try {
          return await source.find(plant);
        } catch (err: unknown) {
          if (isThrottled(err)) pausedUntil = now() + COOLDOWN_MS;
          throw err;
        }
      });
      tail = turn.catch(() => undefined);
      try {
        return await turn;
      } finally {
        pending--;
      }
    },
  };
};
