import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../src/modules/sales/infrastructure/HttpFetcher', () => ({
  fetchJson: vi.fn(),
  fetchDocument: vi.fn(),
  probeImage: vi.fn(async () => true),
}));

import { fetchDocument, fetchJson } from '../../../src/modules/sales/infrastructure/HttpFetcher';
import {
  FoliageDreamsScraper,
  HarmonyPlantsScraper,
} from '../../../src/modules/sales/infrastructure/scrapers';
import { NodeCacheAdapter } from '../../../src/core/cache';

const serve = (html: string) =>
  vi.mocked(fetchDocument).mockResolvedValue({ html, finalUrl: 'https://shop.example/sale' });

/** The JSON feed is down, so the shop's own HTML parser has to deliver. */
beforeEach(() => {
  vi.mocked(fetchJson).mockReset().mockResolvedValue(null);
  vi.mocked(fetchDocument).mockReset();
});

const foliageItem = (title: string, price: string) => `
  <div class="grid-product__content">
    <a class="grid-product__link" href="/products/${title.toLowerCase()}">
      <div class="grid-product__image-mask"><img src="//cdn.example/${title}.jpg"></div>
      <div class="grid-product__title">${title}</div>
      <div class="grid-product__price">${price}</div>
    </a>
  </div>`;

const onSale = (oldPrice: string, newPrice: string) =>
  `<span class="grid-product__price--original">${oldPrice}</span> ${newPrice}`;

describe('Foliage Dreams HTML parser', () => {
  it('reads discounted cards and leaves out regular and dearer ones', async () => {
    serve(
      foliageItem('Monstera', onSale('€20,00', '€12,50')) +
        foliageItem('Hoya', '€9,00') +
        foliageItem('Pilea', onSale('€10,00', '€11,00')) +
        foliageItem('Aloe', onSale('€10,00', 'sold out')),
    );

    const items = await new FoliageDreamsScraper(new NodeCacheAdapter()).fetchPage(1);

    expect(items).toEqual([
      {
        name: 'Monstera',
        link: 'https://foliagedreams.com/products/monstera',
        img: 'https://cdn.example/Monstera.jpg',
        oldPrice: 20,
        newPrice: 12.5,
      },
    ]);
  });
});

describe('Harmony Plants HTML parser', () => {
  it('joins the cents from the superscript and skips cards without a sale price', async () => {
    serve(`
      <ul>
        <li class="grid__item">
          <a href="/products/anthurium"><span>Anthurium</span></a>
          <img src="//cdn.example/a.jpg">
          <div class="price price--on-sale">
            <div class="price__sale">
              <s class="price-item--regular"><bdi>€30,<sup>00</sup></bdi></s>
              <span class="price-item--sale"><bdi>€19,<sup>95</sup></bdi></span>
            </div>
          </div>
        </li>
        <li class="grid__item"><a href="/products/full"><span>Full price</span></a></li>
      </ul>`);

    const items = await new HarmonyPlantsScraper(new NodeCacheAdapter()).fetchPage(1);

    expect(items).toEqual([
      {
        name: 'Anthurium',
        link: 'https://www.harmony-plants.com/products/anthurium',
        img: 'https://cdn.example/a.jpg',
        oldPrice: 30,
        newPrice: 19.95,
      },
    ]);
  });
});
