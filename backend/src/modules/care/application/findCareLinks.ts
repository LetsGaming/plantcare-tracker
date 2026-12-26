/**
 * Offers already stored by the sale refresher cost no request and carry the current price, so a shop
 * is searched only when it has none. Search results are kept without a price, which would go stale.
 */

import type { SaleRow } from '../../sales/domain/Sale';
import type { SalesRepository } from '../../sales/domain/SalesRepository';
import { matchesPlant } from '../domain/linkMatching';
import type { FoundLink, LinkSource, LinkStore, PlantLink } from '../domain/links';
import { parsePlantName, toWords, type PlantName } from '../domain/plantName';

export const LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Below the client's request timeout. A later answer is still stored. */
export const LINK_DEADLINE_MS = 12_000;

const withDeadline = <T>(work: Promise<T>): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('link search deadline')), LINK_DEADLINE_MS);
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
};

const isOnSale = (row: SaleRow): boolean => row.old_price !== null && row.old_price > row.new_price;

/** The asked cultivar first, then a reduced offer, then the cheaper one. */
const offerOrder =
  (plant: PlantName) =>
  (a: SaleRow, b: SaleRow): number => {
    const wanted = (row: SaleRow) =>
      toWords(row.name).filter((word) => plant.cultivar.includes(word)).length;
    return (
      wanted(b) - wanted(a) ||
      Number(isOnSale(b)) - Number(isOnSale(a)) ||
      a.new_price - b.new_price
    );
  };

const toOfferLink = (row: SaleRow): PlantLink => ({
  source: row.source_key,
  sourceName: row.seller,
  url: row.link,
  title: row.name,
  price: row.new_price,
  onSale: isOnSale(row),
});

export class FindCareLinks {
  private readonly inflight = new Map<string, Promise<FoundLink | null>>();

  constructor(
    private readonly sources: readonly LinkSource[],
    private readonly store: LinkStore,
    private readonly offers: Pick<SalesRepository, 'findActiveByName'>,
    private readonly now: () => number = Date.now,
  ) {}

  /** `live: false` answers from storage alone and sends no request to another host. */
  async execute(species: string, { live }: { live: boolean }): Promise<PlantLink[]> {
    const plant = parsePlantName(species);
    if (!plant) return [];
    const stored = await this.storedOffers(plant);
    const offered = new Set(stored.map((link) => link.source));
    // allSettled: one failing source must not hide the others, and its failure is not stored.
    const searched = await Promise.allSettled(
      this.sources
        .filter((source) => !offered.has(source.key))
        .map((source) => withDeadline(this.search(source, plant, live))),
    );
    const found = searched.flatMap((result) =>
      result.status === 'fulfilled' && result.value ? [result.value] : [],
    );
    return [...stored, ...found];
  }

  private async storedOffers(plant: PlantName): Promise<PlantLink[]> {
    const rows = await this.offers.findActiveByName(plant.genus);
    const best = new Map<string, SaleRow>();
    for (const row of rows.filter((r) => matchesPlant(plant, r.name)).sort(offerOrder(plant))) {
      if (!best.has(row.source_key)) best.set(row.source_key, row);
    }
    return [...best.values()].map(toOfferLink);
  }

  private async search(
    source: LinkSource,
    plant: PlantName,
    live: boolean,
  ): Promise<PlantLink | null> {
    const since = this.now() - LINK_TTL_MS;
    let link = await this.store.get(plant.key, source.key, since);
    if (link === undefined) link = live ? await this.lookUp(source, plant) : null;
    return link && { source: source.key, sourceName: source.name, ...link };
  }

  private lookUp(source: LinkSource, plant: PlantName): Promise<FoundLink | null> {
    const key = `${source.key}|${plant.key}`;
    let pending = this.inflight.get(key);
    if (!pending) {
      pending = source
        .find(plant)
        .then(async (link) => {
          await this.store.save(plant.key, source.key, link, this.now());
          return link;
        })
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, pending);
    }
    return pending;
  }
}
