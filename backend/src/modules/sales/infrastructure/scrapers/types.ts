import type { HTMLElement } from 'node-html-parser';
import type { RawSaleItem } from '../../domain/Sale';
import type { StrategyName } from '../../../../core/scrapeHealth/SourceHealth';
import type { FetchedDocument } from '../HttpFetcher';

export type SelectorList = string | string[];

export interface ScraperSelectors {
  container: SelectorList;
  oldPrice: SelectorList;
  newPrice: SelectorList;
  link: SelectorList;
  name: SelectorList;
  img: SelectorList;
  outOfStock?: SelectorList;
  /** For shops whose sold-out badge has no stable selector. */
  outOfStockText?: RegExp;
  nameAttr?: string;
}

export interface ShopifyProductInfo {
  title: string;
  productType: string;
  tags: string[];
}

export interface ScraperConfig {
  key: string;
  seller: string;
  baseUrl: string;
  priority?: number;
  maxPages?: number;
  useChromium?: boolean;
  pagePattern?: string;
  urlTemplate?: string;
  selectors?: ScraperSelectors;
  parseFn?: (root: HTMLElement) => (RawSaleItem | null)[];
  strategies?: StrategyName[];
  shopifyCollectionUrl?: string;
  shopifyProductFilter?: (product: ShopifyProductInfo) => boolean;
  /** Keeps prices in EUR whatever the server location. */
  shopifyCountry?: string;
  /** Search page with `{{query}}`, for a shop without Shopify's structured search. */
  searchUrlPattern?: string;
  /** robots.txt disallows the shop's search, so no plant link search asks it. */
  searchForbidden?: boolean;
}

/** What a plant link search needs to know about a sale source. */
export interface ShopDefinition {
  key: string;
  seller: string;
  origin: string;
  isShopify: boolean;
  shopifyCountry?: string;
  selectors?: ScraperSelectors;
  searchUrlPattern?: string;
  searchForbidden: boolean;
}

export interface StrategyContext {
  config: ScraperConfig;
  page: number;
  pageUrl: string;
  shopifyCollectionUrl?: string;
  loadHtml(): Promise<FetchedDocument | null>;
}

export interface ExtractionStrategy {
  readonly name: StrategyName;
  /** An empty result from a successful fetch can be trusted. */
  readonly authoritative: boolean;
  isApplicable(config: ScraperConfig): boolean;
  extract(ctx: StrategyContext): Promise<RawSaleItem[]>;
}
