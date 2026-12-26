import { describe, it, expect, vi } from 'vitest';
import { logProxyTrust } from '../../../src/core/logging/startupLog';

describe('logProxyTrust', () => {
  it.each([
    [0, 'no reverse proxy is trusted'],
    [2, '2 reverse proxy hops are trusted'],
    [1, '1 reverse proxy hop is trusted'],
  ])('states the hop setting %i', (hops, text) => {
    const log = { info: vi.fn() };
    logProxyTrust(hops, log);
    expect(log.info).toHaveBeenCalledExactlyOnceWith(`TRUST_PROXY_HOPS=${hops}: ${text}`);
  });
});
