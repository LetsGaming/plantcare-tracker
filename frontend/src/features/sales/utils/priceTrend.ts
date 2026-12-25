import { formatPrice } from "@/features/sales/utils/formatPrice";

/** The change from the oldest to the newest price, as one sentence; empty without history. */
export const priceTrendLabel = (
  history: readonly SalePricePoint[],
  t: (key: string) => string,
): string => {
  if (history.length === 0) return "";
  const sorted = [...history].sort((a, b) => a.observedAt - b.observedAt);
  const [first, last] = sorted;
  const diff = last.price - first.price;
  const diffAbs = formatPrice(Math.abs(diff));
  const diffPct = ((diff / first.price) * 100).toFixed(2);
  if (diff < 0) {
    return `${t("sales.price_dropped")} -${diffAbs} (${diffPct}%)`;
  }
  if (diff > 0) {
    return `${t("sales.price_increased")} +${diffAbs} (${diffPct}%)`;
  }
  return `${t("sales.price_unchanged")} ${diffAbs} (0.00%)`;
};
