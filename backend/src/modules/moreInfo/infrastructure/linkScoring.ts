export const LINK_CACHE_TTL_S = 86_400;

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .trim()
    .split(/\s+/);

const safeDecode = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const score = (query: string, url: string): number => {
  const qWords = normalize(query);
  const decoded = safeDecode(url);
  const uWords = normalize(decoded);
  const matches = qWords.filter((w) => uWords.includes(w)).length;
  return (
    Math.round((matches / qWords.length) * 100) +
    (decoded.includes(query.toLowerCase()) ? 20 : 0) +
    (uWords.indexOf(qWords[0]) === 0 ? 10 : 0) +
    Math.max(0, 10 - uWords.length)
  );
};

export const findBestMatch = (query: string, links: string[]): string | null =>
  links.reduce<{ link: string | null; score: number }>(
    (best, link) => {
      const s = score(query, link);
      return s > best.score ? { link, score: s } : best;
    },
    { link: null, score: 0 },
  ).link;

export const linkCacheKey = (prefix: string, plantName: string): string =>
  `${prefix}_${plantName.toLowerCase().replace(/\s+/g, '_')}`;
