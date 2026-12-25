interface Sale {
  readonly id: string;
  readonly name: string;
  readonly nameFull: string;
  readonly seller: string;
  readonly price: number;
  readonly oldPrice: number | null;
  readonly discountPct: number | null;
  readonly link: string;
  readonly imageUrl?: string;
  readonly firstSeenAt: number;
  readonly scrapedAt: number;
  readonly searchKey: string;
}

interface APISale {
  sale_id: string;
  sale_name: string;
  sale_seller: string;
  sale_link: string;
  sale_image_url: string | null;
  sale_old_price: number | null;
  sale_new_price: number;
  sale_discount_pct: number | null;
  sale_first_seen_at: number;
  sale_scraped_at: number;
}

interface APISalePricePoint {
  price: number;
  observed_at: number;
}

interface APISaleDetail extends APISale {
  history: APISalePricePoint[];
}

interface APISalesSummary {
  total: number;
  new_since: number;
  refreshed_at: number | null;
  latest_first_seen_at: number | null;
}

interface SalePricePoint {
  readonly price: number;
  readonly observedAt: number;
}

interface SalesDonePayload {
  total: number;
}
