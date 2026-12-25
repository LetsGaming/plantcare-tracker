import type { CacheService } from '../../../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../../../core/scrapeHealth/SourceHealth';
import { BaseScraper } from '../BaseScraper';

export class BlattmanufakturScraper extends BaseScraper {
  constructor(cache: CacheService, health?: SourceHealthReporter) {
    super(
      {
        key: 'blattmanufaktur',
        seller: 'Blattmanufaktur',
        baseUrl:
          'https://www.blattmanufaktur.de/collections/sale-automatisch?filter.v.availability=1',
        shopifyCollectionUrl: 'https://www.blattmanufaktur.de/collections/sale-automatisch',
        // The product type is empty, only the tags tell pots, substrate and cards from plants
        shopifyProductFilter: ({ tags }) =>
          !tags.some((tag) => /^(töpfe|substrate|karte|botanic)/i.test(tag)),
        pagePattern: '&page={{page}}',
        maxPages: 1,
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
