import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../src/modules/care/infrastructure/links/http', () => ({ fetchJson: vi.fn() }));

import { fetchJson } from '../../../src/modules/care/infrastructure/links/http';
import { createApiSources } from '../../../src/modules/care/infrastructure/links/apiSources';
import { parsePlantName } from '../../../src/modules/care/domain/plantName';

const monstera = parsePlantName('Monstera deliciosa')!;
const health = { record: vi.fn() };
const [wikipedia, gbif, rhs] = createApiSources(health);

beforeEach(() => {
  vi.mocked(fetchJson).mockReset();
  health.record.mockReset();
});

describe('reference sources', () => {
  it('links the matching Wikipedia article', async () => {
    vi.mocked(fetchJson).mockResolvedValue({
      query: { search: [{ title: 'Monstera' }, { title: 'Monstera deliciosa' }] },
    });
    await expect(wikipedia.find(monstera)).resolves.toEqual({
      url: 'https://en.wikipedia.org/wiki/Monstera_deliciosa',
      title: 'Monstera deliciosa',
    });
    expect(health.record).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ key: 'search:wikipedia', strategy: 'api', itemCount: 2 }),
    );
  });

  it('links the GBIF species page, never a neighbouring species', async () => {
    vi.mocked(fetchJson).mockResolvedValue({
      results: [
        { species: 'Monstera adansonii', nubKey: 1 },
        { species: 'Monstera deliciosa', nubKey: 42 },
        {},
      ],
    });
    await expect(gbif.find(monstera)).resolves.toMatchObject({
      url: 'https://www.gbif.org/species/42',
    });
    await expect(gbif.find(parsePlantName('Monstera obliqua')!)).resolves.toBeNull();
  });

  it('links the RHS plant without the markup of its botanical name', async () => {
    vi.mocked(fetchJson).mockResolvedValue({
      hits: [{ id: '42', botanicalName: '<em>Monstera deliciosa</em>' }],
    });
    await expect(rhs.find(monstera)).resolves.toEqual({
      url: 'https://www.rhs.org.uk/plants/42/monstera-deliciosa/details',
      title: 'Monstera deliciosa',
    });
  });

  it('answers no link without hits', async () => {
    vi.mocked(fetchJson).mockResolvedValue({});
    for (const source of [wikipedia, gbif, rhs]) {
      await expect(source.find(monstera)).resolves.toBeNull();
    }
  });

  it('reports a failing request and rejects instead of passing as "no link"', async () => {
    vi.mocked(fetchJson).mockRejectedValue(new Error('503'));
    await expect(wikipedia.find(monstera)).rejects.toThrow('503');
    expect(health.record).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ key: 'search:wikipedia', strategy: null, error: '503' }),
    );
  });
});
