import { Storage } from "@ionic/storage";

/**
 * `kv` holds the token, theme, settings and every entry that outlives a logout.
 * `cache` holds account data and is dropped as a whole on logout.
 */
export type StorageArea = "kv" | "cache";

const KV_NAME = "_ionicstorage";
const CACHE_NAME = "plantcare_cache";
const MIGRATION_FLAG = "storage_split_v2";
const PREVIOUS_MIGRATION_FLAGS = ["storage_split_v1"] as const;

const OBSOLETE_KEYS = [
  "sales_price_history",
  "sales_new",
  "watering_records_data",
  "plants_all",
  "substrates_all",
  "components_all",
  "more_info_data",
  "fertilizer_types_data",
  "components_fineness_levels",
] as const;

class StorageService {
  private kv!: Storage;
  private cache!: Storage;

  private readonly ready: Promise<void>;

  private static readonly encoder = new TextEncoder();

  constructor() {
    this.ready = this.init();
    this.ready.catch((error) => console.error("Storage failed to initialize:", error));
  }

  private async init(): Promise<void> {
    // kv keeps the name of the former single store, so tokens and settings need no move.
    [this.kv, this.cache] = await Promise.all([
      new Storage({ name: KV_NAME }).create(),
      new Storage({ name: CACHE_NAME }).create(),
    ]);
    await this.migrate();
  }

  /** Old account data is not moved: the paged stores refetch, so only the large obsolete entries go. */
  private async migrate(): Promise<void> {
    if (await this.kv.get(MIGRATION_FLAG)) return;
    await Promise.all(
      [...OBSOLETE_KEYS, ...PREVIOUS_MIGRATION_FLAGS].map((key) => this.kv.remove(key)),
    );
    await this.kv.set(MIGRATION_FLAG, true);
  }

  private area(area: StorageArea): Storage {
    return area === "cache" ? this.cache : this.kv;
  }

  async set(key: string, value: unknown, area: StorageArea = "kv"): Promise<void> {
    await this.ready;
    return this.area(area).set(key, value);
  }

  async get<T>(key: string, area: StorageArea = "kv"): Promise<T | null> {
    await this.ready;
    return this.area(area).get(key);
  }

  async remove(key: string, area: StorageArea = "kv"): Promise<void> {
    await this.ready;
    return this.area(area).remove(key);
  }

  async clear(): Promise<void> {
    await this.ready;
    return this.cache.clear();
  }

  async clearAll(): Promise<void> {
    await this.ready;
    await Promise.all([this.kv.clear(), this.cache.clear()]);
  }

  async getSizeInBytes(): Promise<number> {
    await this.ready;
    let totalSize = 0;

    for (const storage of [this.kv, this.cache]) {
      const keys = await storage.keys();
      await Promise.all(
        keys.map(async (key) => {
          const val = await storage.get(key);
          totalSize += StorageService.encoder.encode(key).length;
          totalSize += StorageService.encoder.encode(JSON.stringify(val)).length;
        }),
      );
    }
    return totalSize;
  }
}

const storageService = new StorageService();
export default storageService;
