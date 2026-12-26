import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../src/modules/moreInfo/infrastructure/linkHttp', () => ({ fetchJson: vi.fn() }));

import { fetchJson } from '../../../src/modules/moreInfo/infrastructure/linkHttp';
import { rhsSearcher } from '../../../src/modules/moreInfo/infrastructure/apiSearchers';
import { NodeCacheAdapter } from '../../../src/core/cache';

beforeEach(() => {
  vi.mocked(fetchJson).mockReset();
});

describe('rhsSearcher', () => {
  it('links the matching plant without the markup of its botanical name', async () => {
    vi.mocked(fetchJson).mockResolvedValue({
      hits: [{ id: '42', botanicalName: '<em>Monstera deliciosa</em>' }],
    });
    const health = { record: vi.fn() };
    const search = rhsSearcher(new NodeCacheAdapter(), health);

    const link = 'https://www.rhs.org.uk/plants/42/monstera-deliciosa/details';
    await expect(search('Monstera deliciosa')).resolves.toBe(link);
    await expect(search('Monstera deliciosa')).resolves.toBe(link);

    expect(fetchJson).toHaveBeenCalledTimes(1);
    expect(health.record).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ key: 'search:rhs', strategy: 'api', itemCount: 1 }),
    );
  });

  it('answers no link without hits and remembers that', async () => {
    vi.mocked(fetchJson).mockResolvedValue({});
    const search = rhsSearcher(new NodeCacheAdapter());

    await expect(search('Nothing')).resolves.toBeNull();
    await expect(search('Nothing')).resolves.toBeFalsy();
    expect(fetchJson).toHaveBeenCalledTimes(1);
  });
});
