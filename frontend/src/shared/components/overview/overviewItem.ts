import type { WateringTone } from "@/shared/utils/wateringStats";

export interface OverviewImage {
  url: string;
  srcset?: string | null;
  width?: number | null;
  height?: number | null;
  placeholder?: string | null;
}

export interface OverviewItem {
  id: string | number;
  name: string;
  imageUrl?: string;
  image?: OverviewImage | null;
  description?: string;
  isNew?: boolean;
  statusLine?: string;
  statusTone?: WateringTone;
  statusLabel?: string;
  sortRank?: number;
  /** Key of the headed group the list places this item in; items of one group are adjacent. */
  group?: string;
  priceText?: string;
  oldPriceText?: string;
  discountText?: string;
  /** Lowercase text the search matches; without it the search matches name and description. */
  searchText?: string;
}
