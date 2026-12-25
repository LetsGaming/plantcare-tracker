import type { CacheService } from '../../../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../../../core/scrapeHealth/SourceHealth';
import { BaseScraper } from '../BaseScraper';

const PTP_EXCLUDED_TYPE = /pre-?order|accessor|pest|pot|gift/i;
const PTP_EXCLUDED_TAG = /pre-?order|bundle/i;
const PTP_EXCLUDED_TITLE = /pre-?order|mystery|subscription|bundle|starter kit|\bbox\b/i;

export class PlantThatPlantScraper extends BaseScraper {
  constructor(cache: CacheService, health?: SourceHealthReporter) {
    super(
      {
        key: 'plantThatPlant',
        seller: 'PlantThatPlant',
        // No sale collection exists, so the plant catalogue is read for compare-at prices.
        // The shop prices in SEK unless the market is pinned.
        baseUrl:
          'https://www.plantthatplant.com/collections/all-plants-1?filter.v.availability=1&country=DE',
        shopifyCollectionUrl: 'https://www.plantthatplant.com/collections/all-plants-1',
        shopifyCountry: 'DE',
        shopifyProductFilter: ({ title, productType, tags }) =>
          !PTP_EXCLUDED_TYPE.test(productType) &&
          !tags.some((tag) => PTP_EXCLUDED_TAG.test(tag)) &&
          !PTP_EXCLUDED_TITLE.test(title),
        pagePattern: '&page={{page}}',
        maxPages: 2,
        selectors: {
          container: '.card-wrapper',
          oldPrice: '.price__sale s.price-item--regular',
          newPrice: '.price__sale .price-item--sale',
          link: '.card__heading a',
          name: '.card__heading a',
          img: '.card__media img',
        },
      },
      cache,
      health,
    );
  }
}
