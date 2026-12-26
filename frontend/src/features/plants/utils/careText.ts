/** "rhs.org.uk, growing-guide": the site and the page, short enough for a phone. */
export const sourceLabel = (url: string): string => {
  try {
    const { hostname, pathname } = new URL(url);
    const page = pathname.split("/").filter(Boolean).pop();
    const site = hostname.replace(/^www\./, "");
    return page ? `${site}, ${page}` : site;
  } catch {
    return url;
  }
};
