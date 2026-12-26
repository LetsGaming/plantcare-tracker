import type { CacheService } from '../../../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../../../core/scrapeHealth/SourceHealth';
import { BaseScraper } from '../BaseScraper';

export class PalmenmannScraper extends BaseScraper {
  constructor(cache: CacheService, health?: SourceHealthReporter) {
    super(
      {
        key: 'palmenmann',
        seller: 'Palmenmann',
        baseUrl: 'https://www.palmenmann.de/angebote/',
        pagePattern: '?p={{page}}',
        maxPages: 1,
        searchUrlPattern: 'https://www.palmenmann.de/search?sSearch={{query}}',
        selectors: {
          container: '.product--box',
          oldPrice: '.price--discount',
          newPrice: '.price--default.is--discount',
          outOfStock: '.badge--not-instock',
          link: 'a.product--title',
          name: 'a.product--title',
          img: '.product--image img',
        },
      },
      cache,
      health,
    );
  }
}
