import type { HTMLElement } from 'node-html-parser';
import type { CacheService } from '../../../../../core/cache/CacheService';
import type { RawSaleItem } from '../../../domain/Sale';
import type { SourceHealthReporter } from '../../../../../core/scrapeHealth/SourceHealth';
import { BaseScraper } from '../BaseScraper';
import { extractImageUrl, getText, parsePrice, resolveLink } from '../../scrapeHelpers';

export class FoliageDreamsScraper extends BaseScraper {
  constructor(cache: CacheService, health?: SourceHealthReporter) {
    super(
      {
        key: 'foliageDreams',
        seller: 'Foliage Dreams',
        baseUrl: 'https://foliagedreams.com/collections/alle-pflanzen?filter.v.availability=1',
        shopifyCollectionUrl: 'https://foliagedreams.com/collections/alle-pflanzen',
        pagePattern: '&page={{page}}',
        maxPages: 3,
        priority: 1,
        parseFn: (root: HTMLElement): (RawSaleItem | null)[] => {
          return root.querySelectorAll('.grid-product__content').map((item) => {
            const originalPriceElem = item.querySelector('.grid-product__price--original');
            if (!originalPriceElem) return null;

            const oldPrice = parsePrice(originalPriceElem);
            const fullPriceText = item.querySelector('.grid-product__price')?.text ?? '';
            const remainingText = fullPriceText.replace(originalPriceElem.text, '').trim();
            const priceMatch = remainingText.match(/[\d.,]+/);
            const newPrice = priceMatch ? parsePrice(priceMatch[0]) : null;

            if (!newPrice || !oldPrice || newPrice >= oldPrice) return null;

            const imgElem = item.querySelector('.grid-product__image-mask img');
            const linkElem = item.querySelector('.grid-product__link');

            const img = extractImageUrl(imgElem, 'https://foliagedreams.com');

            return {
              name: getText(item, '.grid-product__title'),
              link: resolveLink(linkElem?.getAttribute('href'), 'https://foliagedreams.com'),
              img,
              oldPrice,
              newPrice,
            };
          });
        },
      },
      cache,
      health,
    );
  }
}
