import type { FastifyPluginAsync } from 'fastify';
import { data as envelope } from '../../../core/http/reply';
import { authenticateToken } from '../../../core/middleware';
import { getCareProfile } from '../application/getCareProfile';
import type { CareDataSource } from '../domain/careData';
import { CareDataFiles } from '../infrastructure/CareDataFiles';
import { parseProfileQuery } from './careQuery';

export interface CareRouterDeps {
  data?: CareDataSource;
}

export const careRoutes =
  (deps: CareRouterDeps = {}): FastifyPluginAsync =>
  async (app) => {
    const careData = deps.data ?? new CareDataFiles();

    app.get('/', { onRequest: authenticateToken }, async (request) => {
      const { species, language } = parseProfileQuery(
        request.query,
        request.headers['accept-language'],
      );
      return envelope(getCareProfile(careData, species, language));
    });
  };
