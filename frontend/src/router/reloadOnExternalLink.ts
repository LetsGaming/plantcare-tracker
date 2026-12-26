/**
 * A typed or bookmarked hash arrives as a popstate without router state. Ionic reads it as "back" and
 * keeps the old page, so reload instead.
 */
export const reloadOnExternalHashChange = (
  target: Pick<Window, "addEventListener"> = window,
  reload: () => void = () => window.location.reload(),
): void => {
  target.addEventListener("popstate", (event) => {
    if ((event as PopStateEvent).state === null) reload();
  });
};
