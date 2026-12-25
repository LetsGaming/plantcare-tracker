import type { CacheService } from '../../../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../../../core/scrapeHealth/SourceHealth';
import { BaseScraper } from '../BaseScraper';

export class FoliageFactoryScraper extends BaseScraper {
  constructor(cache: CacheService, health?: SourceHealthReporter) {
    super(
      {
        key: 'foliageFactory',
        seller: 'Foliage Factory',
        baseUrl: 'https://foliage-factory.com/collections/sale?filter.v.availability=1',
        shopifyCollectionUrl: 'https://foliage-factory.com/collections/sale',
        // The product type is a shop internal code, only the tags tell plants from planters
        shopifyProductFilter: ({ tags }) => tags.includes('Houseplants'),
        pagePattern: '&page={{page}}',
        maxPages: 1,
        selectors: {
          container: 'product-card',
          oldPrice: 'compare-at-price',
          newPrice: 'sale-price',
          outOfStockText: /ausverkauft|sold out/i,
          link: 'a.product-title',
          name: 'a.product-title',
          img: '.product-card__image--primary',
        },
      },
      cache,
      health,
    );
  }
}
