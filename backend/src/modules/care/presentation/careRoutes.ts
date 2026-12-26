import type { FastifyPluginAsync } from 'fastify';
import { isGuestRole } from '../../../core/auth';
import { USER_RATE_LIMIT } from '../../../core/config';
import { data as envelope } from '../../../core/http/reply';
import { authenticateToken, createLimiter, perUserKey } from '../../../core/middleware';
import { SourceHealthTracker, SQLiteSourceHealthRepository } from '../../../core/scrapeHealth';
import { SQLiteSalesRepository } from '../../sales/infrastructure/SQLiteSalesRepository';
import { FindCareLinks } from '../application/findCareLinks';
import { getCareProfile } from '../application/getCareProfile';
import { resolvePlant } from '../application/resolvePlantIdentity';
import type { CareDataSource } from '../domain/careData';
import type { LinkSource } from '../domain/links';
import { CareDataFiles } from '../infrastructure/CareDataFiles';
import { createLinkSources } from '../infrastructure/links/linkSources';
import { SQLitePlantLinkRepository } from '../infrastructure/SQLitePlantLinkRepository';
import { parseLinksQuery, parseProfileQuery } from './careQuery';

export interface CareRouterDeps {
  data?: CareDataSource;
  linkSources?: LinkSource[];
}

export const careRoutes =
  (deps: CareRouterDeps = {}): FastifyPluginAsync =>
  async (app) => {
    const careData = deps.data ?? new CareDataFiles();
    const sources =
      deps.linkSources ??
      createLinkSources(new SourceHealthTracker(new SQLiteSourceHealthRepository()));
    const links = new FindCareLinks(
      sources,
      new SQLitePlantLinkRepository(),
      new SQLiteSalesRepository(),
    );
    // A lookup can start requests to other hosts.
    const linkLimiter = createLimiter(app, {
      windowMs: USER_RATE_LIMIT.WINDOW_MS,
      max: USER_RATE_LIMIT.MAX_CARE_LINKS,
      key: perUserKey,
    });

    app.get('/', { onRequest: authenticateToken }, async (request) => {
      const { language, ...input } = parseProfileQuery(
        request.query,
        request.headers['accept-language'],
      );
      return envelope(getCareProfile(careData, resolvePlant(careData, input), language));
    });

    app.get(
      '/links',
      { onRequest: authenticateToken, preHandler: [linkLimiter] },
      async (request) => {
        const plant = resolvePlant(careData, parseLinksQuery(request.query));
        // Anyone can be the guest, so a guest sees what is stored and starts no search.
        const live = !isGuestRole(request.user?.role);
        return envelope({ links: await links.execute(plant, { live }) });
      },
    );
  };
