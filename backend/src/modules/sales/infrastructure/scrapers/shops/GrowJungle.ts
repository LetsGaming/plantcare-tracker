import type { CacheService } from '../../../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../../../core/scrapeHealth/SourceHealth';
import { BaseScraper } from '../BaseScraper';

export class GrowJungleScraper extends BaseScraper {
  constructor(cache: CacheService, health?: SourceHealthReporter) {
    super(
      {
        key: 'growJungle',
        seller: 'Grow Jungle',
        baseUrl: 'https://www.growjungle.com/collections/sale-2?filter.v.availability=1',
        shopifyCollectionUrl: 'https://www.growjungle.com/collections/sale-2',
        shopifyProductFilter: ({ title, productType }) =>
          !/care|accessor|gift/i.test(productType) && !/pre-?order/i.test(title),
        pagePattern: '&page={{page}}',
        maxPages: 1,
        selectors: {
          container: '.m-product-card',
          oldPrice: '.m-price__sale s.m-price-item--regular',
          newPrice: '.m-price__sale .m-price-item--sale',
          outOfStock: '.m-product-tag--soldout:not([style*="display: none"])',
          link: 'a.m-product-card__name',
          name: 'a.m-product-card__name',
          img: '.m-product-card__main-image img',
        },
      },
      cache,
      health,
    );
  }
}
