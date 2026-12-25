/**
 * modules/auth/presentation/authRoutes.ts
 *
 * Composition root for the auth module.
 *
 * REST compliance:
 *  - POST /auth/register      → 201 + user resource
 *  - POST /auth/login         → 200 + token
 *  - POST /auth/login/guest   → 200 + token
 *  - POST /auth/logout        → 204 No Content
 *  - POST /auth/refresh-token → 200 + new token
 *  - POST /auth/ticket        → 200 + ticket
 *  - PATCH /auth/me           → 200 (data: null, sessions invalidated, client must re-login)
 *  - PATCH /auth/:id          → 200 (admin override)
 *  - DELETE /auth/me          → 204 No Content
 */

import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { SQLiteUserRepository } from '../infrastructure/SQLiteUserRepository';
import { ValidationError } from '../../../core/errors';
import { createImageCleanup } from '../../images';
import { clearRefreshCookies, readRefreshToken, setRefreshCookie } from './refreshCookie';
import { authUseCases } from '../application/AuthUseCases';
import {
  authenticateToken,
  isAdmin,
  createLimiter,
  numericParam,
  perUserKey,
} from '../../../core/middleware';
import { AUTH, AUTH_RATE_LIMIT, USER_RATE_LIMIT, getConfig } from '../../../core/config';
import { created, data, noContent } from '../../../core/http/reply';

export const authRoutes: FastifyPluginAsync = async (app) => {
  const repo = new SQLiteUserRepository();

  const auth = authUseCases({ users: repo, accounts: repo, files: createImageCleanup() });

  const ipLimiter = createLimiter(app, {
    windowMs: AUTH_RATE_LIMIT.WINDOW_MS,
    max: AUTH_RATE_LIMIT.MAX_PER_IP,
  });
  const accountName = (request: FastifyRequest): string | undefined => {
    const body = request.body as Record<string, unknown> | null | undefined;
    return typeof body?.username === 'string' ? body.username.trim().toLowerCase() : undefined;
  };
  const accountLimiter = createLimiter(app, {
    windowMs: AUTH_RATE_LIMIT.WINDOW_MS,
    max: AUTH_RATE_LIMIT.MAX_PER_ACCOUNT,
    key: (request) => {
      const name = accountName(request);
      return name === undefined ? undefined : `account:${name}:${request.ip}`;
    },
  });
  const accountAnyIpLimiter = createLimiter(app, {
    windowMs: AUTH_RATE_LIMIT.WINDOW_MS,
    max: AUTH_RATE_LIMIT.MAX_PER_ACCOUNT_ANY_IP,
    key: (request) => {
      const name = accountName(request);
      return name === undefined ? undefined : `account-any-ip:${name}`;
    },
  });
  const credentialLimiter = createLimiter(app, {
    windowMs: AUTH_RATE_LIMIT.WINDOW_MS,
    max: AUTH_RATE_LIMIT.MAX_CREDENTIAL_CHANGES_PER_USER,
    key: (request) => (request.user ? `me-cred:${request.user.id}` : undefined),
  });
  const ticketLimiter = createLimiter(app, {
    windowMs: USER_RATE_LIMIT.WINDOW_MS,
    max: USER_RATE_LIMIT.MAX_TICKETS,
    key: perUserKey,
  });

  app.post('/register', { preHandler: [ipLimiter, accountLimiter] }, async (request, reply) => {
    const user = await auth.register(request.body);
    return created(reply, user, '/auth/me');
  });

  app.post(
    '/login',
    { preHandler: [ipLimiter, accountLimiter, accountAnyIpLimiter] },
    async (request, reply) => {
      const { accessToken, refreshToken } = await auth.login(request.body);
      setRefreshCookie(request, reply, refreshToken, getConfig().jwt.refreshTtlMs);
      return data({ accessToken });
    },
  );

  app.post('/login/guest', { preHandler: [ipLimiter] }, async (request, reply) => {
    const { accessToken, refreshToken } = await auth.guestLogin();
    setRefreshCookie(request, reply, refreshToken, AUTH.GUEST_REFRESH_COOKIE_MAX_AGE_MS);
    return data({ accessToken });
  });

  app.post('/refresh-token', async (request) => {
    const accessToken = auth.refresh(readRefreshToken(request));
    return data({ accessToken });
  });

  app.post(
    '/ticket',
    { onRequest: authenticateToken, preHandler: [ticketLimiter] },
    async (request) => {
      const ticket = auth.requestTicket(request.user!.id);
      return data({ ticket });
    },
  );

  app.post('/logout', async (request, reply) => {
    // The cookie is scoped to /auth, so it arrives here and the session
    // can actually be invalidated server-side.
    auth.logout(readRefreshToken(request));
    clearRefreshCookies(request, reply);
    return noContent(reply);
  });

  app.patch(
    '/me',
    { onRequest: authenticateToken, preHandler: [credentialLimiter] },
    async (request) => {
      await auth.updateOwnProfile(request.user!.id, request.body);
      // Sessions are invalidated after a profile change; data: null signals
      // "log out cleanly".
      return data(null);
    },
  );

  app.patch('/:id', { onRequest: [authenticateToken, isAdmin] }, async (request) => {
    const targetId = numericParam(request, 'id');
    if (targetId === request.user!.id) {
      throw new ValidationError('Change your own account through /auth/me');
    }
    await auth.updateProfile(targetId, request.body);
    return data(null);
  });

  app.delete(
    '/me',
    { onRequest: authenticateToken, preHandler: [credentialLimiter] },
    async (request, reply) => {
      await auth.deleteOwnProfile(request.user!.id, request.body);
      return noContent(reply);
    },
  );
};
