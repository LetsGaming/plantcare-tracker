import type { CacheService } from '../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../core/scrapeHealth';
import { createModuleLogger } from '../../../core/logging';
import type { PlantLinkSearcher } from '../domain/PlantInfo';
import { fetchJson } from './linkHttp';
import { LINK_CACHE_TTL_S, findBestMatch, linkCacheKey } from './linkScoring';

const log = createModuleLogger('PlantLinkSearchers');

/**
 * Returns the cached link (an empty string caches "no link") or runs `load`
 * and caches its result. A rejected `load` is not cached.
 */
const cached = async (
  cache: CacheService,
  key: string,
  load: () => Promise<string | null>,
): Promise<string | null> => {
  const hit = cache.get<string>(key);
  if (hit !== undefined) return hit;
  const result = await load();
  cache.set(key, result ?? '', LINK_CACHE_TTL_S);
  return result;
};

interface ApiSearchConfig {
  key: string;
  seller: string;
  cache: CacheService;
  health?: SourceHealthReporter;
  /** Best link and how many results the API returned. */
  find: (plantName: string) => Promise<{ link: string | null; itemCount: number }>;
}

/**
 * Wraps a JSON API lookup: results are cached and reported as source health,
 * and a failing request is logged and reported instead of passing as "no link".
 */
const apiSearcher =
  (config: ApiSearchConfig): PlantLinkSearcher =>
  async (plantName) => {
    const healthKey = `search:${config.key}`;
    try {
      return await cached(config.cache, linkCacheKey(config.key, plantName), async () => {
        const { link, itemCount } = await config.find(plantName);
        config.health?.record({
          key: healthKey,
          seller: config.seller,
          kind: 'search',
          strategy: 'api',
          usedFallback: false,
          itemCount,
          error: null,
          issues: [],
        });
        return link;
      });
    } catch (err: unknown) {
      log.warn(`[${config.key}] search failed`, { err });
      config.health?.record({
        key: healthKey,
        seller: config.seller,
        kind: 'search',
        strategy: null,
        usedFallback: false,
        itemCount: 0,
        error: err instanceof Error ? err.message : String(err),
        issues: [],
      });
      return null;
    }
  };

export const wikipediaSearcher = (
  cache: CacheService,
  health?: SourceHealthReporter,
): PlantLinkSearcher =>
  apiSearcher({
    key: 'wikipedia',
    seller: 'Wikipedia',
    cache,
    health,
    find: async (plantName) => {
      const data = (await fetchJson(
        `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(plantName)}&format=json`,
      )) as { query?: { search?: { title: string }[] } };
      const links = (data.query?.search ?? []).map(
        (r) => `https://en.wikipedia.org/wiki/${r.title.replace(/ /g, '_')}`,
      );
      return { link: findBestMatch(plantName, links), itemCount: links.length };
    },
  });

export const gbifSearcher = (
  cache: CacheService,
  health?: SourceHealthReporter,
): PlantLinkSearcher =>
  apiSearcher({
    key: 'gbif',
    seller: 'GBIF',
    cache,
    health,
    find: async (plantName) => {
      const data = (await fetchJson(
        `https://api.gbif.org/v1/species/search?q=${encodeURIComponent(plantName)}&limit=5`,
      )) as { results?: { species: string; nubKey?: number }[] };
      const results = data.results ?? [];
      const bestName = findBestMatch(
        plantName,
        results.map((r) => r.species),
      );
      const match = results.find((r) => r.species === bestName);
      const link = match?.nubKey ? `https://www.gbif.org/species/${match.nubKey}` : null;
      return { link, itemCount: results.length };
    },
  });

export const rhsSearcher = (
  cache: CacheService,
  health?: SourceHealthReporter,
): PlantLinkSearcher =>
  apiSearcher({
    key: 'rhs',
    seller: 'RHS',
    cache,
    health,
    find: async (plantName) => {
      const data = (await fetchJson(
        'https://lwapp-uks-prod-psearch-01.azurewebsites.net/api/v1/plants/search/advanced',
        {
          method: 'POST',
          data: { startFrom: 0, pageSize: 20, keywords: plantName, includeAggregation: true },
        },
      )) as { hits?: { id: string; botanicalName: string }[] };
      const hits = (data.hits ?? []).map((h) => ({
        id: h.id,
        name: h.botanicalName.replace(/<[^>]+>/g, '').trim(),
      }));
      const bestName = findBestMatch(
        plantName,
        hits.map((h) => h.name),
      );
      const best = hits.find((h) => h.name === bestName);
      const link = best
        ? `https://www.rhs.org.uk/plants/${best.id}/${best.name.replace(/ /g, '-').toLowerCase()}/details`
        : null;
      return { link, itemCount: hits.length };
    },
  });
