import type { WateringTone } from "@/shared/utils/wateringStats";

/** Server image of an item; `url` is the 1024 variant, `srcset` lists the smaller ones. */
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
  /** Preferred over `imageUrl` when present. */
  image?: OverviewImage | null;
  description?: string;
  isNew?: boolean;
  /** Watering state shown in the tag body; sortRank orders ascending ahead of unranked items. */
  statusLine?: string;
  statusTone?: WateringTone;
  statusLabel?: string;
  sortRank?: number;
  /** Key of the headed group the list places this item in; items of one group are adjacent. */
  group?: string;
  /** Formatted prices of a sale card, shown between the name and the shop line. */
  priceText?: string;
  oldPriceText?: string;
  discountText?: string;
  /** Lowercase text the search matches; without it the search matches name and description. */
  searchText?: string;
}
