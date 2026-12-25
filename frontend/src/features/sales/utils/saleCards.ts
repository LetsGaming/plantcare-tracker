import type { OverviewItem } from "@/shared/components/overview/ItemsOverview.vue";
import { discountPercent, formatDiscount, formatPrice } from "@/features/sales/utils/formatPrice";

type CardText = Pick<OverviewItem, "priceText" | "oldPriceText" | "discountText">;

const cardText = (sale: Sale, locale: string): CardText => ({
  priceText: sale.price ? formatPrice(sale.price, locale) : undefined,
  oldPriceText:
    sale.oldPrice !== null && discountPercent(sale.price, sale.oldPrice)
      ? formatPrice(sale.oldPrice, locale)
      : undefined,
  discountText:
    sale.oldPrice !== null
      ? formatDiscount(sale.price, sale.oldPrice, locale) || undefined
      : undefined,
});

/** Card texts of the last rendered list, by id, prices and locale. */
let cardTexts = new Map<string, CardText>();
let lastCards: OverviewItem[] = [];

export const lastSaleCards = (): OverviewItem[] => lastCards;

export const toSaleCards = (
  sales: readonly Sale[],
  locale: string,
  isNew: (id: string) => boolean,
): OverviewItem[] => {
  const texts = new Map<string, CardText>();
  const items = sales.map((sale) => {
    const key = `${sale.id}|${sale.price}|${sale.oldPrice}|${locale}`;
    const text = cardTexts.get(key) ?? cardText(sale, locale);
    texts.set(key, text);
    return Object.freeze({
      id: sale.id,
      name: sale.name,
      imageUrl: sale.imageUrl,
      description: sale.seller,
      searchText: sale.searchKey,
      isNew: isNew(sale.id),
      ...text,
    });
  });
  cardTexts = texts;
  lastCards = items;
  return items;
};
