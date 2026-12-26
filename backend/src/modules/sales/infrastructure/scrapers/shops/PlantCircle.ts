import type { CacheService } from '../../../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../../../core/scrapeHealth/SourceHealth';
import { BaseScraper } from '../BaseScraper';

export class PlantCircleScraper extends BaseScraper {
  constructor(cache: CacheService, health?: SourceHealthReporter) {
    super(
      {
        key: 'plantcircle',
        seller: 'Plant Circle',
        baseUrl:
          'https://plantcircle.com/de/collections/houseplant-sale?sort_by=best-selling&filter.v.availability=1',
        shopifyCollectionUrl: 'https://plantcircle.com/de/collections/houseplant-sale',
        pagePattern: '&page={{page}}',
        maxPages: 2,
        searchForbidden: true,
        selectors: {
          container: '.card--product',
          oldPrice: '.price-item--regular span',
          newPrice: '.price-item--sale span',
          outOfStock: '.card__badge--out-of-stock',
          link: 'a[href*="/products/"]',
          name: '.card__title',
          img: '.card__image img',
        },
      },
      cache,
      health,
    );
  }
}
