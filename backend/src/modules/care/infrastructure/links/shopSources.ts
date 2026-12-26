/** One search per sale source, built from that source's definition. */

import { parse } from 'node-html-parser';
import type { SourceHealthReporter, StrategyName } from '../../../../core/scrapeHealth';
import { createModuleLogger } from '../../../../core/logging';
import { resolveLink } from '../../../sales/infrastructure/scrapeHelpers';
import type { ShopDefinition } from '../../../sales/infrastructure/scrapers/types';
import { findBestMatch } from '../../domain/linkMatching';
import type { FoundLink, LinkSource } from '../../domain/links';
import type { PlantIdentity } from '../../domain/plantIdentity';
import { fetchHtml, fetchJson } from './http';
import { errorMessage, reportSearch } from './health';

const log = createModuleLogger('CareLinks');

interface Candidate extends FoundLink {
  available: boolean;
}

interface Listing {
  candidates: Candidate[];
  strategy: StrategyName;
  /** Why the preferred search was not used. */
  fallbackReason?: string;
}

interface SuggestResponse {
  resources?: {
    results?: { products?: { handle: string; title: string; available?: boolean }[] };
  };
}

const UNEXPECTED = 'unexpected response structure';

const listHtml = async (shop: ShopDefinition, url: string): Promise<Candidate[]> => {
  const root = parse(await fetchHtml(url));
  const selector = [shop.selectors?.link ?? []]
    .flat()
    .find((candidate) => root.querySelector(candidate));
  if (!selector) return [];
  return root.querySelectorAll(selector).flatMap((element) => {
    const link = resolveLink(element.getAttribute('href'), shop.origin);
    const title = (element.getAttribute(shop.selectors?.nameAttr ?? 'title') || element.text)
      .replace(/\s+/g, ' ')
      .trim();
    return link && title ? [{ url: link, title, available: true }] : [];
  });
};

const suggestUrl = (shop: ShopDefinition, term: string): string => {
  const market = shop.shopifyCountry ? `&country=${shop.shopifyCountry}` : '';
  return `${shop.origin}/search/suggest.json?q=${term}&resources[type]=product&resources[limit]=10${market}`;
};

/** A request that fails is not retried another way: a throttling shop gets one request. */
const list = async (shop: ShopDefinition, term: string): Promise<Listing> => {
  if (shop.searchUrlPattern) {
    const url = shop.searchUrlPattern.replace('{{query}}', term);
    return { candidates: await listHtml(shop, url), strategy: 'selector' };
  }
  const data = (await fetchJson(suggestUrl(shop, term))) as SuggestResponse | null;
  const products = data?.resources?.results?.products;
  if (Array.isArray(products)) {
    const candidates = products.map((product) => ({
      url: `${shop.origin}/products/${product.handle}`,
      title: product.title,
      available: product.available !== false,
    }));
    return { candidates, strategy: 'shopifyJson' };
  }
  if (!shop.selectors) throw new Error(UNEXPECTED);
  const candidates = await listHtml(shop, `${shop.origin}/search?type=product&q=${term}`);
  return { candidates, strategy: 'selector', fallbackReason: `shopifyJson: ${UNEXPECTED}` };
};

const best = (plant: PlantIdentity, candidates: Candidate[]): FoundLink | null => {
  const titleOf = (candidate: Candidate) => candidate.title;
  const match =
    findBestMatch(
      plant,
      candidates.filter((candidate) => candidate.available),
      titleOf,
    ) ?? findBestMatch(plant, candidates, titleOf);
  return match && { url: match.url, title: match.title };
};

const toLinkSource = (shop: ShopDefinition, health?: SourceHealthReporter): LinkSource => {
  const identity = { key: shop.key, name: shop.seller };
  return {
    ...identity,
    find: async (plant) => {
      try {
        const listing = await list(shop, encodeURIComponent(plant.searchTerm));
        // An empty HTML page is not reported: a broken selector and a missing plant look the same.
        if (listing.candidates.length > 0 || listing.strategy === 'shopifyJson') {
          reportSearch(health, identity, {
            strategy: listing.strategy,
            itemCount: listing.candidates.length,
            usedFallback: listing.fallbackReason !== undefined,
            error: listing.fallbackReason,
          });
        }
        return best(plant, listing.candidates);
      } catch (err: unknown) {
        log.warn(`[${shop.key}] search failed`, { err });
        reportSearch(health, identity, { strategy: null, error: errorMessage(err) });
        throw err;
      }
    },
  };
};

const canSearch = (shop: ShopDefinition): boolean =>
  !shop.searchForbidden && (shop.searchUrlPattern ? shop.selectors !== undefined : shop.isShopify);

export const createShopSources = (
  shops: readonly ShopDefinition[],
  health?: SourceHealthReporter,
): LinkSource[] => shops.filter(canSearch).map((shop) => toLinkSource(shop, health));
