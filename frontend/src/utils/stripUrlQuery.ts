/** An image url without its query string, so a changing signature does not change its identity. */
export const stripUrlQuery = (url: string | null | undefined): string | undefined => {
  if (!url) return undefined;
  const end = url.search(/[?#]/);
  return end === -1 ? url : url.slice(0, end);
};
