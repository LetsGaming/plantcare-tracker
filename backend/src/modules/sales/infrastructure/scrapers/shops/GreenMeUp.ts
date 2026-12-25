import type { CacheService } from '../../../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../../../core/scrapeHealth/SourceHealth';
import { BaseScraper } from '../BaseScraper';

export class GreenMeUpScraper extends BaseScraper {
  constructor(cache: CacheService, health?: SourceHealthReporter) {
    super(
      {
        key: 'greenMeUp',
        seller: 'Green Me Up',
        baseUrl: 'https://greenmeup.de/collections/sale',
        shopifyCollectionUrl: 'https://greenmeup.de/collections/sale',
        pagePattern: '?page={{page}}',
        maxPages: 2,
        useChromium: true,
        selectors: {
          container: '.ed-card-product',
          oldPrice: 's.price-item--regular',
          newPrice: '.price-item--sale',
          outOfStock: '.color-inverse',
          link: 'h3.card__heading.h5 a',
          name: 'h3.card__heading.h5 a',
          img: '.card__media img',
        },
      },
      cache,
      health,
    );
  }
}
