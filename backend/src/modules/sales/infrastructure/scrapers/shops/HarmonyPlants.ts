import type { HTMLElement } from 'node-html-parser';
import type { CacheService } from '../../../../../core/cache/CacheService';
import type { RawSaleItem } from '../../../domain/Sale';
import type { SourceHealthReporter } from '../../../../../core/scrapeHealth/SourceHealth';
import { BaseScraper } from '../BaseScraper';
import { extractImageUrl, getText, parsePrice, resolveLink } from '../../scrapeHelpers';

export class HarmonyPlantsScraper extends BaseScraper {
  constructor(cache: CacheService, health?: SourceHealthReporter) {
    super(
      {
        key: 'harmonyPlants',
        seller: 'Harmony Plants',
        baseUrl:
          'https://www.harmony-plants.com/collections/sale?filter.v.availability=1&sort_by=manual',
        shopifyCollectionUrl: 'https://www.harmony-plants.com/collections/sale',
        pagePattern: '&page={{page}}',
        maxPages: 2,
        parseFn: (root: HTMLElement): (RawSaleItem | null)[] => {
          return root.querySelectorAll('.grid__item').map((item) => {
            const priceElem = item.querySelector('.price--on-sale');
            if (!priceElem) return null;

            const extract = (sel: string): number | null => {
              const bdi = priceElem.querySelector(sel);
              const text = bdi?.childNodes.find((n) => n.nodeType === 3)?.text?.trim() ?? '';
              const sup = bdi?.querySelector('sup')?.text?.trim() ?? '';
              return parsePrice(`${text}${sup}`);
            };

            const linkElem = item.querySelector('a');
            return {
              link: resolveLink(linkElem?.getAttribute('href'), 'https://www.harmony-plants.com'),
              name: getText(linkElem ?? undefined, 'span') ?? 'Unnamed Plant',
              img: extractImageUrl(item.querySelector('img'), 'https://www.harmony-plants.com'),
              oldPrice: extract('.price__sale s.price-item--regular bdi'),
              newPrice: extract('.price-item--sale bdi'),
            };
          });
        },
      },
      cache,
      health,
    );
  }
}
