import { describe, it, expect, vi } from 'vitest';
import { cachedLookup, LOOKUP_TTL_MS } from '../../../src/core/cache';
import { wateringUseCases } from '../../../src/modules/watering/application/WateringUseCases';
import type { WateringRepository } from '../../../src/modules/watering/domain/WateringRecord';
import { fakeOf } from '../../helpers/fakes';

describe('cachedLookup', () => {
  const setup = (load: () => Promise<number>) => {
    let time = 1000;
    const get = cachedLookup(load, 100, () => time);
    return { get, advance: (ms: number) => (time += ms) };
  };

  it('loads once within the lifetime and again after it', async () => {
    const load = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    const { get, advance } = setup(load);

    expect(await get()).toBe(1);
    advance(99);
    expect(await get()).toBe(1);
    advance(1);
    expect(await get()).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not keep a failed load', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(3);
    const { get } = setup(load);

    await expect(get()).rejects.toThrow('down');
    expect(await get()).toBe(3);
  });
});

describe('fertilizer types', () => {
  it('are read again after the lookup lifetime', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const types = [{ fertilizer_type_id: 1, fertilizer_type_name: 'organic' }];
    const findFertilizerTypes = vi.fn().mockResolvedValue(types);
    const useCases = wateringUseCases(fakeOf<WateringRepository>({ findFertilizerTypes }));

    await useCases.fertilizerTypes();
    await useCases.fertilizerTypes();
    vi.setSystemTime(Date.now() + LOOKUP_TTL_MS);
    await useCases.fertilizerTypes();

    expect(findFertilizerTypes).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
