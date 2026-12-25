import type { CacheService } from '../../../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../../../core/scrapeHealth/SourceHealth';
import { BaseScraper } from '../BaseScraper';

export class MgPlantsScraper extends BaseScraper {
  constructor(cache: CacheService, health?: SourceHealthReporter) {
    super(
      {
        key: 'mgPlants',
        seller: 'MG-Plants',
        // Only the JSON feed of the whole catalogue is usable. No selectors, so a broken feed reports
        // failing instead of degraded.
        baseUrl: 'https://mg-plants.com/collections/all?filter.v.availability=1',
        shopifyCollectionUrl: 'https://mg-plants.com/collections/all',
        shopifyProductFilter: ({ title, productType, tags }) =>
          !/^(substrat|vify gift card)$/i.test(productType) &&
          !tags.some((tag) => /^pre-?order$/i.test(tag)) &&
          !/bundel|bundle|\bset\b|dünger|gutschein|\bsoil\b|substrat/i.test(title),
        pagePattern: '&page={{page}}',
        maxPages: 4,
      },
      cache,
      health,
    );
  }
}
