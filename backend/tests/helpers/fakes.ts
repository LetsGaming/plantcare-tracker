import type { BaseScraper } from '../../src/modules/sales/infrastructure/scrapers/BaseScraper';
import type { ScraperConfig } from '../../src/modules/sales/infrastructure/scrapers/types';

/** A stand-in for a large interface: the members given are type checked, the rest are absent. */
export const fakeOf = <T>(members: Partial<T>): T => members as T;

/** For values that deliberately do not match the type the code under test expects. */
export const asType = <T>(value: unknown): T => value as T;

/** The private shop config of a scraper. */
export const scraperConfig = (scraper: BaseScraper): ScraperConfig =>
  Reflect.get(scraper, 'config') as ScraperConfig;
