/** A hostile or broken third-party host must not cause unbounded downloads or a scheme switch. */

import type { AxiosRequestConfig } from 'axios';

const MEGABYTE = 1024 * 1024;
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

export const OUTBOUND_LIMITS = {
  maxContentLength: 5 * MEGABYTE,
  maxBodyLength: MEGABYTE,
  maxRedirects: 3,
  beforeRedirect: (options) => {
    const protocol = String((options as { protocol?: unknown }).protocol ?? '');
    if (!ALLOWED_PROTOCOLS.has(protocol)) {
      throw new Error(`Redirect to ${protocol || 'an unknown scheme'} refused`);
    }
  },
} satisfies Pick<
  AxiosRequestConfig,
  'maxContentLength' | 'maxBodyLength' | 'maxRedirects' | 'beforeRedirect'
>;
