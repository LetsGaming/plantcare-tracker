import type { CacheService } from '../../../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../../../core/scrapeHealth/SourceHealth';
import { BaseScraper } from '../BaseScraper';

export class WhiteLeafPlantsScraper extends BaseScraper {
  constructor(cache: CacheService, health?: SourceHealthReporter) {
    super(
      {
        key: 'whiteleafplants',
        seller: 'White Leaf Plants',
        baseUrl:
          'https://whiteleafplants.com/collections/alle-sort?filter.v.availability=1&sort_by=manual',
        shopifyCollectionUrl: 'https://whiteleafplants.com/collections/alle-sort',
        pagePattern: '&page={{page}}',
        maxPages: 5,
        priority: 2,
        selectors: {
          container: '.product-item',
          oldPrice: '.price__sale s.price-item--regular',
          newPrice: '.price__sale .price-item--sale',
          link: '.card-title',
          name: '.card-title',
          img: '.card-media img',
        },
      },
      cache,
      health,
    );
  }
}
