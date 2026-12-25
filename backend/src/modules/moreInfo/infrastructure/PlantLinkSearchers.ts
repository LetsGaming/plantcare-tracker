/**
 * modules/moreInfo/infrastructure/PlantLinkSearchers.ts
 *
 * Ported from V1's plantSources.js + searchFactory.js.
 * Each searcher fetches and scores links for a given plant name.
 */

import type { CacheService } from '../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../core/scrapeHealth';
import type { PlantLinkSearcher } from '../domain/PlantInfo';
import { gbifSearcher, rhsSearcher, wikipediaSearcher } from './apiSearchers';
import { shopSearcher } from './shopSearcher';

export { LINK_CACHE_TTL_S } from './linkScoring';

/** Concurrent lookups of the same plant share one upstream request. */
export const singleFlightSearcher = (search: PlantLinkSearcher): PlantLinkSearcher => {
  const inflight = new Map<string, Promise<string | null>>();
  return (plantName) => {
    const key = plantName.toLowerCase();
    let pending = inflight.get(key);
    if (!pending) {
      pending = search(plantName).finally(() => inflight.delete(key));
      inflight.set(key, pending);
    }
    return pending;
  };
};

export const createPlantLinkSearchers = (
  cache: CacheService,
  health?: SourceHealthReporter,
): PlantLinkSearcher[] => createRawSearchers(cache, health).map(singleFlightSearcher);

const createRawSearchers = (
  cache: CacheService,
  health?: SourceHealthReporter,
): PlantLinkSearcher[] => [
  shopSearcher({
    key: 'jungleLeaves',
    seller: 'Jungle Leaves',
    baseUrl: 'https://www.jungle-leaves.de',
    cache,
    health,
    searchUrl: (q) => `https://www.jungle-leaves.de/search?type=product&q=${q}`,
    selector: 'product-card a.product-card-title',
  }),
  shopSearcher({
    key: 'harmonyPlants',
    seller: 'Harmony Plants',
    baseUrl: 'https://www.harmony-plants.com',
    cache,
    health,
    searchUrl: (q) => `https://www.harmony-plants.com/search?type=product&q=${q}`,
    selector: '.card-information__text',
  }),
  shopSearcher({
    key: 'foliageDreams',
    seller: 'Foliage Dreams',
    baseUrl: 'https://www.foliagedreams.com',
    cache,
    health,
    searchUrl: (q) => `https://www.foliagedreams.com/search?q=${q}`,
    selector: '.grid-product__link',
  }),
  shopSearcher({
    key: 'whiteLeafPlants',
    seller: 'White Leaf Plants',
    baseUrl: 'https://www.whiteleafplants.com',
    cache,
    health,
    searchUrl: (q) => `https://www.whiteleafplants.com/search?q=${q}`,
    selector: '.card-title',
    filter: (h) => !h.includes('author'),
  }),
  wikipediaSearcher(cache, health),
  gbifSearcher(cache, health),
  rhsSearcher(cache, health),
];
