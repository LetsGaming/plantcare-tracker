import type { FastifyRequest } from 'fastify';
import { requestContext } from '../logging/logger';
import { UnauthorizedError, ForbiddenError } from '../errors';
import {
  ticketStore,
  isGuestRole,
  isAdminRole,
  ROLE,
  type Viewer,
  isValidAccessToken,
  readAccessSession,
} from '../auth';
import type { Hook } from './types';

const bearerToken = (request: FastifyRequest): string | null => {
  const header = request.headers['authorization'];
  return header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;
};

export const authenticateToken: Hook = async (request) => {
  const token = bearerToken(request);
  if (!token) throw new UnauthorizedError('Missing authentication token');
  if (!isValidAccessToken(token)) throw new UnauthorizedError('Invalid or expired token');

  const session = await readAccessSession(token);
  if (!session) throw new UnauthorizedError('Invalid session. Please log in again.');

  request.user = session;
  const context = requestContext.getStore();
  if (context) context.viewerId = session.id;
};

export const optionalAuthenticateToken: Hook = async (request) => {
  try {
    await authenticateToken(request);
  } catch {
    request.user = undefined;
    const context = requestContext.getStore();
    if (context) context.viewerId = undefined;
  }
};

// EventSource cannot send an Authorization header, so SSE uses a one-time ticket in the query.

export interface SseAuthOptions {
  /** Without this, request.user carries only the id (empty username, role "user"). */
  loadUserFromDb?: boolean;
}

export const makeAuthenticateSSE =
  ({ loadUserFromDb = false }: SseAuthOptions = {}): Hook =>
  async (request) => {
    const { ticket } = request.query as { ticket?: string };

    if (!ticket) throw new UnauthorizedError('No authentication ticket provided');

    const userId = ticketStore.validateAndBurn(ticket);
    if (userId === null) throw new UnauthorizedError('Invalid or expired ticket');

    if (!loadUserFromDb) {
      request.user = { id: userId, username: '', role: ROLE.USER };
      return;
    }

    // Lazy import: unit tests run this path without loading the native db binding.
    const { getKysely } = await import('../database/db');
    const user = await getKysely()
      .selectFrom('users')
      .leftJoin('roles', 'users.role_id', 'roles.id')
      .select(['users.id', 'users.username', 'roles.name as role'])
      .where('users.id', '=', userId)
      .executeTakeFirst();
    if (!user) throw new UnauthorizedError('User not found');

    request.user = { id: user.id, username: user.username, role: user.role ?? '' };
  };

export const viewerOf = (request: FastifyRequest): Viewer | null =>
  request.user ? { id: request.user.id, isGuest: isGuestRole(request.user.role) } : null;

export const isAdmin: Hook = async (request) => {
  if (!isAdminRole(request.user?.role)) {
    throw new ForbiddenError('Admin access required');
  }
};

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const GUEST_WRITE_ALLOWLIST = new Set([
  '/auth/register',
  '/auth/login',
  '/auth/login/guest',
  '/auth/refresh-token',
  '/auth/logout',
  '/auth/ticket',
]);

/** Default deny: registered once for the whole API prefix, so a new route cannot forget the check. */
export const makeGuestReadOnly =
  (basePath: string): Hook =>
  async (request) => {
    if (SAFE_METHODS.has(request.method)) return;
    const pathname = request.url.split('?')[0];
    const relative = pathname.startsWith(basePath) ? pathname.slice(basePath.length) : pathname;
    if (GUEST_WRITE_ALLOWLIST.has(relative.replace(/\/+$/, ''))) return;
    const token = bearerToken(request);
    const session = token ? await readAccessSession(token) : null;
    if (session && isGuestRole(session.role)) {
      throw new ForbiddenError('Guests are not allowed to perform this action');
    }
  };
