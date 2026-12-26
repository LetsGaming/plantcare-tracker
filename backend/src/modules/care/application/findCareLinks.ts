/**
 * Offers already stored by the sale refresher cost no request and carry the current price, so a shop
 * is searched only when it has no exact one. Search results are kept without a price, which would go
 * stale.
 */

import type { SaleRow } from '../../sales/domain/Sale';
import type { SalesRepository } from '../../sales/domain/SalesRepository';
import { matchPlant, type MatchLevel } from '../domain/linkMatching';
import type { FoundLink, LinkSource, LinkStore, PlantLink } from '../domain/links';
import type { PlantIdentity } from '../domain/plantIdentity';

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

interface Offer {
  row: SaleRow;
  match: MatchLevel;
}

const exactFirst = (a: { match: MatchLevel }, b: { match: MatchLevel }): number =>
  Number(b.match === 'exact') - Number(a.match === 'exact');

/** An exact hit first, then a reduced offer, then the cheaper one. */
const offerOrder = (a: Offer, b: Offer): number =>
  exactFirst(a, b) ||
  Number(isOnSale(b.row)) - Number(isOnSale(a.row)) ||
  a.row.new_price - b.row.new_price;

const toOfferLink = ({ row, match }: Offer): PlantLink => ({
  source: row.source_key,
  sourceName: row.seller,
  match,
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
  async execute(plant: PlantIdentity | null, { live }: { live: boolean }): Promise<PlantLink[]> {
    if (!plant) return [];
    const stored = await this.storedOffers(plant);
    const offered = new Set(
      stored.filter((link) => link.match === 'exact').map((link) => link.source),
    );
    // allSettled: one failing source must not hide the others, and its failure is not stored.
    const searched = await Promise.allSettled(
      this.sources
        .filter((source) => !offered.has(source.key))
        .map((source) => withDeadline(this.search(source, plant, live))),
    );
    const found = searched.flatMap((result) =>
      result.status === 'fulfilled' && result.value ? [result.value] : [],
    );
    // One link per source: a searched exact hit replaces a related offer.
    const better = new Set(
      found.filter((link) => link.match === 'exact').map((link) => link.source),
    );
    const offers = stored.filter((link) => !better.has(link.source));
    const listed = new Set(offers.map((link) => link.source));
    return [...offers, ...found.filter((link) => !listed.has(link.source))].sort(exactFirst);
  }

  private async storedOffers(plant: PlantIdentity): Promise<PlantLink[]> {
    const rows = await this.offers.findActiveByName(plant.genus);
    const matching = rows.flatMap((row) => {
      const match = matchPlant(plant, row.name);
      return match ? [{ row, match }] : [];
    });
    const best = new Map<string, Offer>();
    for (const offer of matching.sort(offerOrder)) {
      if (!best.has(offer.row.source_key)) best.set(offer.row.source_key, offer);
    }
    return [...best.values()].map(toOfferLink);
  }

  private async search(
    source: LinkSource,
    plant: PlantIdentity,
    live: boolean,
  ): Promise<PlantLink | null> {
    const since = this.now() - LINK_TTL_MS;
    let link = await this.store.get(plant.key, source.key, since);
    if (link === undefined) link = live ? await this.lookUp(source, plant) : null;
    const match = link && matchPlant(plant, link.title);
    return link && match ? { source: source.key, sourceName: source.name, match, ...link } : null;
  }

  private lookUp(source: LinkSource, plant: PlantIdentity): Promise<FoundLink | null> {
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
