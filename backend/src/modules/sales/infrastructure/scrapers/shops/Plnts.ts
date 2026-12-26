import type { CacheService } from '../../../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../../../core/scrapeHealth/SourceHealth';
import { BaseScraper } from '../BaseScraper';

export class PlntsScraper extends BaseScraper {
  constructor(cache: CacheService, health?: SourceHealthReporter) {
    super(
      {
        key: 'plnts',
        seller: 'PLNTS',
        baseUrl: 'https://plnts.com/de/shop/sale',
        pagePattern: '?page={{page}}',
        maxPages: 4,
        searchForbidden: true,
        selectors: {
          // Tailwind's "group/name" class cannot be written as a class selector
          container: '[class~="group/product-card"]',
          oldPrice: 'span.line-through',
          newPrice: 'span.text-accent',
          outOfStockText: /ausverkauft/i,
          link: 'a[href^="/de/product"]',
          name: 'a[title]',
          nameAttr: 'title',
          img: 'img',
        },
      },
      cache,
      health,
    );
  }
}
