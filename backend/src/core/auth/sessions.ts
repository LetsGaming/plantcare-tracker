/**
 * Both tokens of a login carry one random `sid`, so ending a session revokes exactly that login.
 * Times are epoch milliseconds.
 */

import crypto from 'crypto';
import { sql } from 'kysely';
import { AUTH, getConfig } from '../config';
import { getKysely } from '../database/db';

export interface SessionPolicy {
  maxSessions: number;
  ttlMs: number;
}

export const USER_SESSION_POLICY: SessionPolicy = {
  maxSessions: AUTH.MAX_SESSIONS_PER_USER,
  get ttlMs() {
    return getConfig().jwt.refreshTtlMs;
  },
};

/** The guest account is shared, so many visitors hold sessions on one user id. */
export const GUEST_SESSION_POLICY: SessionPolicy = {
  maxSessions: AUTH.MAX_GUEST_SESSIONS,
  ttlMs: AUTH.GUEST_REFRESH_COOKIE_MAX_AGE_MS,
};

const PRUNE_BATCH = 200;

const rowid = sql<number>`rowid`;

export const sessionStore = {
  create(userId: number, policy: SessionPolicy = USER_SESSION_POLICY): Promise<string> {
    return getKysely()
      .transaction()
      .execute(async (trx) => {
        const now = Date.now();
        await trx
          .deleteFrom('sessions')
          .where(rowid, 'in', (eb) =>
            eb
              .selectFrom('sessions')
              .select(rowid.as('rowid'))
              .where('expires_at', '<=', now)
              .limit(PRUNE_BATCH),
          )
          .execute();
        // Expired rows that are not pruned yet count toward the cap. They are the oldest and go first.
        await trx
          .deleteFrom('sessions')
          .where(rowid, 'in', (eb) =>
            eb
              .selectFrom('sessions')
              .select(rowid.as('rowid'))
              .where('user_id', '=', userId)
              .orderBy('created_at', 'desc')
              .orderBy(rowid, 'desc')
              .limit(-1)
              .offset(Math.max(policy.maxSessions - 1, 0)),
          )
          .execute();
        const sid = crypto.randomUUID();
        await trx
          .insertInto('sessions')
          .values({ sid, user_id: userId, expires_at: now + policy.ttlMs, created_at: now })
          .execute();
        return sid;
      });
  },
  async has(userId: number, sid: string): Promise<boolean> {
    const row = await getKysely()
      .selectFrom('sessions')
      .select('sid')
      .where('sid', '=', sid)
      .where('user_id', '=', userId)
      .where('expires_at', '>', Date.now())
      .executeTakeFirst();
    return row !== undefined;
  },
  async count(userId: number): Promise<number> {
    const row = await getKysely()
      .selectFrom('sessions')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('user_id', '=', userId)
      .where('expires_at', '>', Date.now())
      .executeTakeFirstOrThrow();
    return Number(row.n);
  },
  async end(userId: number, sid: string): Promise<void> {
    await getKysely()
      .deleteFrom('sessions')
      .where('sid', '=', sid)
      .where('user_id', '=', userId)
      .execute();
  },
  async deleteAll(userId: number): Promise<void> {
    await getKysely().deleteFrom('sessions').where('user_id', '=', userId).execute();
  },
};

export const sweepSessions = async (): Promise<number> => {
  const result = await getKysely()
    .deleteFrom('sessions')
    .where('expires_at', '<=', Date.now())
    .executeTakeFirst();
  return Number(result.numDeletedRows);
};

const tickets = new Map<string, { userId: number; expires: number }>();

/** All tickets share one TTL, so insertion order is expiry order: stop at the first live ticket. */
const pruneExpiredTickets = (now: number): number => {
  let removed = 0;
  for (const [ticket, data] of tickets) {
    if (data.expires >= now) break;
    tickets.delete(ticket);
    removed++;
  }
  return removed;
};

export const ticketStore = {
  create(userId: number): string {
    const now = Date.now();
    pruneExpiredTickets(now);
    const ticket = crypto.randomBytes(32).toString('hex');
    tickets.set(ticket, { userId, expires: now + AUTH.SSE_TICKET_TTL_MS });
    return ticket;
  },
  validateAndBurn(ticket: string): number | null {
    const data = tickets.get(ticket);
    if (!data) return null;
    tickets.delete(ticket);
    if (Date.now() > data.expires) return null;
    return data.userId;
  },
};

export const sweepTickets = (): number => {
  const now = Date.now();
  let removed = 0;
  for (const [ticket, data] of tickets) {
    if (data.expires < now) {
      tickets.delete(ticket);
      removed++;
    }
  }
  return removed;
};
