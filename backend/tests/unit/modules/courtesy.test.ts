import { describe, expect, it, vi } from 'vitest';
import { COOLDOWN_MS, oneAtATime } from '../../../src/modules/care/infrastructure/links/courtesy';
import type { LinkSource } from '../../../src/modules/care/domain/links';
import { parsePlantName } from '../../../src/modules/care/domain/plantName';

const name = parsePlantName('Monstera deliciosa')!;
const gated = () => {
  const open: (() => void)[] = [];
  const find = vi.fn(() => new Promise<null>((resolve) => open.push(() => resolve(null))));
  const inner: LinkSource = { key: 'shop', name: 'Shop', find };
  return { inner, find, release: () => open.shift()?.() };
};
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('oneAtATime', () => {
  it('has at most one outstanding request and refuses a long queue', async () => {
    const { inner, find, release } = gated();
    const polite = oneAtATime(inner);

    const first = polite.find(name);
    const second = polite.find(name);
    const third = polite.find(name);
    await expect(polite.find(name)).rejects.toThrow('busy');
    await tick();
    expect(find).toHaveBeenCalledTimes(1);

    for (const search of [first, second, third]) {
      await tick();
      release();
      await search;
    }
    expect(find).toHaveBeenCalledTimes(3);
  });

  it('leaves a shop alone for a while after it answered 429', async () => {
    let now = 0;
    const find = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('Too Many'), { response: { status: 429 } }))
      .mockResolvedValue(null);
    const polite = oneAtATime({ key: 'shop', name: 'Shop', find }, () => now);

    await expect(polite.find(name)).rejects.toThrow('Too Many');
    await expect(polite.find(name)).rejects.toThrow('throttled');
    expect(find).toHaveBeenCalledTimes(1);

    now += COOLDOWN_MS;
    await expect(polite.find(name)).resolves.toBeNull();
  });
});
