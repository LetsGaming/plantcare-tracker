import { parse } from 'node-html-parser';
import type { CacheService } from '../../../core/cache/CacheService';
import type { SourceHealthReporter, StrategyName } from '../../../core/scrapeHealth';
import { createModuleLogger } from '../../../core/logging';
import { resolveLink } from '../../sales/infrastructure/scrapeHelpers';
import type { PlantLinkSearcher } from '../domain/PlantInfo';
import { fetchHtml, fetchJson } from './linkHttp';
import { LINK_CACHE_TTL_S, findBestMatch, linkCacheKey } from './linkScoring';

const log = createModuleLogger('PlantLinkSearchers');

export interface ShopSearchConfig {
  key: string;
  seller: string;
  baseUrl: string;
  searchUrl: (q: string) => string;
  selector: string;
  filter?: (href: string) => boolean;
  cache: CacheService;
  health?: SourceHealthReporter;
}

/** Candidate links from the shop's search results page. */
const htmlSearchLinks = async (config: ShopSearchConfig, plantName: string): Promise<string[]> => {
  const root = parse(await fetchHtml(config.searchUrl(encodeURIComponent(plantName))));
  const hrefs = root
    .querySelectorAll(config.selector)
    .map((a) => a.getAttribute('href'))
    .filter((href): href is string => !!href && (!config.filter || config.filter(href)));
  return [...new Set(hrefs)]
    .map((href) => resolveLink(href, config.baseUrl))
    .filter((link): link is string => link !== null);
};

interface SuggestResponse {
  resources?: { results?: { products?: { handle: string }[] } };
}

/**
 * Shopify's predictive search endpoint. Returns null when the response does
 * not have the expected shape, which is how a changed storefront shows up.
 */
const suggestSearchLinks = async (
  config: ShopSearchConfig,
  plantName: string,
): Promise<string[] | null> => {
  const origin = new URL(config.baseUrl).origin;
  const data = (await fetchJson(
    `${origin}/search/suggest.json?q=${encodeURIComponent(plantName)}&resources[type]=product&resources[limit]=10`,
  )) as SuggestResponse | null;
  const products = data?.resources?.results?.products;
  if (!Array.isArray(products)) return null;
  return products.map((p) => `${origin}/products/${p.handle}`);
};

/**
 * Tries the structured Shopify search first and the shop's HTML search page
 * second. Outcomes are reported as source health; a plain zero-result query
 * from the HTML page carries no signal (it could be a broken selector or a
 * missing plant) and is not reported.
 */
export const shopSearcher =
  (config: ShopSearchConfig): PlantLinkSearcher =>
  async (plantName) => {
    const cacheKey = linkCacheKey(config.key, plantName);
    const cached = config.cache.get<string>(cacheKey);
    if (cached !== undefined) return cached;

    const attempts: { strategy: StrategyName; find: () => Promise<string[] | null> }[] = [
      { strategy: 'shopifyJson', find: () => suggestSearchLinks(config, plantName) },
      { strategy: 'selector', find: () => htmlSearchLinks(config, plantName) },
    ];
    const healthKey = `search:${config.key}`;
    const failures: string[] = [];

    for (const [index, { strategy, find }] of attempts.entries()) {
      try {
        const links = await find();
        if (links === null) {
          failures.push(`${strategy}: unexpected response structure`);
          continue;
        }
        if (links.length === 0 && strategy !== 'shopifyJson') continue;

        const result = findBestMatch(plantName, links);
        config.cache.set(cacheKey, result ?? '', LINK_CACHE_TTL_S);
        config.health?.record({
          key: healthKey,
          seller: config.seller,
          kind: 'search',
          strategy,
          usedFallback: index > 0,
          itemCount: links.length,
          error: failures.join('; ') || null,
          issues: [],
        });
        return result;
      } catch (err: unknown) {
        failures.push(`${strategy}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (failures.length === attempts.length) {
      log.warn(`[${config.key}] search failed`, { failures });
      config.health?.record({
        key: healthKey,
        seller: config.seller,
        kind: 'search',
        strategy: null,
        usedFallback: false,
        itemCount: 0,
        error: failures.join('; '),
        issues: [],
      });
    }
    return null;
  };
