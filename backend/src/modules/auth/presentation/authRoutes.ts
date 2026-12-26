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
    const accessToken = await auth.refresh(readRefreshToken(request));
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
    await auth.logout(readRefreshToken(request));
    clearRefreshCookies(request, reply);
    return noContent(reply);
  });

  app.patch(
    '/me',
    { onRequest: authenticateToken, preHandler: [credentialLimiter] },
    async (request) => {
      await auth.updateOwnProfile(request.user!.id, request.body);
      // `data: null` tells the client to sign out: its sessions are gone.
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
