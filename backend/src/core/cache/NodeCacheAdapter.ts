import NodeCache from 'node-cache';
import type { CacheService } from './CacheService';

export class NodeCacheAdapter implements CacheService {
  private readonly cache: NodeCache;

  constructor(defaultTtlSeconds = 86_400, checkPeriodSeconds = 3_600) {
    this.cache = new NodeCache({
      stdTTL: defaultTtlSeconds,
      checkperiod: checkPeriodSeconds,
      useClones: false, // avoid deep-cloning overhead for large scrape payloads
    });
  }

  get<T>(key: string): T | undefined {
    return this.cache.get<T>(key);
  }

  set<T>(key: string, value: T, ttlSeconds?: number): void {
    if (ttlSeconds !== undefined) {
      this.cache.set(key, value, ttlSeconds);
    } else {
      this.cache.set(key, value);
    }
  }

  delete(key: string): void {
    this.cache.del(key);
  }

  flush(): void {
    this.cache.flushAll();
  }
}
