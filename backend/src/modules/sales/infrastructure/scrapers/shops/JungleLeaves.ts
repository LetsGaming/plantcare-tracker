import type { CacheService } from '../../../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../../../core/scrapeHealth/SourceHealth';
import { BaseScraper } from '../BaseScraper';

export class JungleLeavesScraper extends BaseScraper {
  constructor(cache: CacheService, health?: SourceHealthReporter) {
    super(
      {
        key: 'jungleLeaves',
        seller: 'Jungle Leaves',
        baseUrl: 'https://www.jungle-leaves.de/collections/sale',
        shopifyCollectionUrl: 'https://www.jungle-leaves.de/collections/sale',
        pagePattern: '?page={{page}}',
        maxPages: 2,
        selectors: {
          container: 'product-card',
          oldPrice: '.price del',
          newPrice: '.price ins',
          outOfStockText: /ausverkauft|sold out/i,
          link: 'a.product-card-title',
          name: 'a.product-card-title',
          img: '.product-primary-image',
        },
      },
      cache,
      health,
    );
  }
}
