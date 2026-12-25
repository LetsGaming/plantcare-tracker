import { describe, it, expect } from 'vitest';

import { sourcesForHost, type SalesSource } from '../../../src/modules/sales/domain/SalesSource';

const source = (key: string, useChromium: boolean): SalesSource => ({
  key,
  seller: key,
  priority: 1,
  maxPages: 1,
  useChromium,
  fetchPage: async () => [],
});

describe('sourcesForHost', () => {
  const sources = [source('plain', false), source('browser', true)];

  it('keeps every source on a normal host', () => {
    expect(sourcesForHost(sources, false)).toEqual(sources);
  });

  it('drops the sources that need a browser on a low-memory host', () => {
    expect(sourcesForHost(sources, true).map((s) => s.key)).toEqual(['plain']);
  });
});
