import { ensureContrast, readableInk } from "./contrast";
import { MINERAL_CATEGORY, NO_FERTILIZER_CATEGORY, ORGANIC_CATEGORY } from "./wateringCategories";

export const DEFAULT_WATERING_TOKENS: Record<string, string> = {
  [NO_FERTILIZER_CATEGORY]: "--water",
  [ORGANIC_CATEGORY]: "--feed-organic",
  [MINERAL_CATEGORY]: "--feed-mineral",
};

export interface ResolvedCategoryColors {
  background: string;
  text: string;
}

export const contrastTextColor = (backgroundHex: string): string => readableInk(backgroundHex);

/**
 * An empty background means the role token. A user color is lifted until it stands out from page and
 * surface; a stored textColor is ignored.
 */
export const resolveCategoryColors = (
  category: Category,
  tokens: { fallback: string; page: string; surface?: string },
): ResolvedCategoryColors => {
  const lifted = category.backgroundColor
    ? ensureContrast(category.backgroundColor, tokens.page, 3)
    : undefined;
  const background = lifted
    ? tokens.surface
      ? ensureContrast(lifted, tokens.surface, 3)
      : lifted
    : tokens.fallback;
  return { background, text: contrastTextColor(background) };
};

export const categoryNameProblem = (
  name: string,
  others: readonly string[],
): "empty" | "duplicate" | null => {
  const trimmed = name.trim();
  if (!trimmed) return "empty";
  const lower = trimmed.toLowerCase();
  return others.some((other) => other.trim().toLowerCase() === lower) ? "duplicate" : null;
};
