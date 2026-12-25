/**
 * Set by scripts/dev-up.mjs as `?devToken=`. Captured in a module main.ts imports before the router,
 * because creating the hash router rewrites the url.
 */
export const devToken: string | null = import.meta.env.DEV
  ? new URLSearchParams(window.location.search).get("devToken")
  : null;
