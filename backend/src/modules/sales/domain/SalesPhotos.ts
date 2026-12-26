/** Local copies of the shop photos. */
export interface SalesPhotos {
  /** Queues the missing downloads and returns at once. */
  enqueue(urls: readonly (string | null)[]): void;
  /** The stored "/uploads/..." path, or null while there is no local copy. */
  storedPath(url: string | null): string | null;
  removeUnreferenced(urls: readonly string[]): Promise<void>;
  /** Drops the queued downloads. */
  stop(): void;
  settle(): Promise<void>;
}
