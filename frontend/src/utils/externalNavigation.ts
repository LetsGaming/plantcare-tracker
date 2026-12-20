/**
 * A hash typed into the address bar or opened from a bookmark reaches the app as a popstate
 * without router state. The Ionic outlet reads that as "back" and keeps the old page on screen,
 * so the app starts again on the new address.
 */
export const reloadOnExternalHashChange = (
  target: Pick<Window, "addEventListener"> = window,
  reload: () => void = () => window.location.reload(),
): void => {
  target.addEventListener("popstate", (event) => {
    if ((event as PopStateEvent).state === null) reload();
  });
};
