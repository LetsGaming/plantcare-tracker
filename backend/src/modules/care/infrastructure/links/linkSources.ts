import type { SourceHealthReporter } from '../../../../core/scrapeHealth';
import { listShops } from '../../../sales/infrastructure/scrapers';
import type { LinkSource } from '../../domain/links';
import { createApiSources } from './apiSources';
import { oneAtATime } from './courtesy';
import { createShopSources } from './shopSources';

export const createLinkSources = (health?: SourceHealthReporter): LinkSource[] =>
  [...createShopSources(listShops(), health), ...createApiSources(health)].map((source) =>
    oneAtATime(source),
  );
