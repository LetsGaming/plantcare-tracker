export const stripUrlQuery = (url: string | null | undefined): string | undefined => {
  if (!url) return undefined;
  const end = url.search(/[?#]/);
  return end === -1 ? url : url.slice(0, end);
};
