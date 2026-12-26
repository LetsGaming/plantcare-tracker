/** With `shopifyCollectionUrl` the products.json feed is tried first; selectors are the fallback. */

import type { CacheService } from '../../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../../core/scrapeHealth/SourceHealth';
import type { BaseScraper } from './BaseScraper';
import type { ShopDefinition } from './types';
import { NodeCacheAdapter } from '../../../../core/cache';
import { FoliageDreamsScraper } from './shops/FoliageDreams';
import { WhiteLeafPlantsScraper } from './shops/WhiteLeafPlants';
import { PalmenmannScraper } from './shops/Palmenmann';
import { PlantCircleScraper } from './shops/PlantCircle';
import { PlntsScraper } from './shops/Plnts';
import { GreenMeUpScraper } from './shops/GreenMeUp';
import { JungleLeavesScraper } from './shops/JungleLeaves';
import { PotflourriScraper } from './shops/Potflourri';
import { HarmonyPlantsScraper } from './shops/HarmonyPlants';
import { FoliageFactoryScraper } from './shops/FoliageFactory';
import { PlantThatPlantScraper } from './shops/PlantThatPlant';
import { GrowJungleScraper } from './shops/GrowJungle';
import { BlattmanufakturScraper } from './shops/Blattmanufaktur';
import { MgPlantsScraper } from './shops/MgPlants';

export {
  FoliageDreamsScraper,
  WhiteLeafPlantsScraper,
  PalmenmannScraper,
  PlantCircleScraper,
  PlntsScraper,
  GreenMeUpScraper,
  JungleLeavesScraper,
  PotflourriScraper,
  HarmonyPlantsScraper,
  FoliageFactoryScraper,
  PlantThatPlantScraper,
  GrowJungleScraper,
  BlattmanufakturScraper,
  MgPlantsScraper,
};

export const createAllScrapers = (
  cache: CacheService,
  health?: SourceHealthReporter,
): BaseScraper[] => [
  new FoliageDreamsScraper(cache, health),
  new WhiteLeafPlantsScraper(cache, health),
  new PalmenmannScraper(cache, health),
  new PlantCircleScraper(cache, health),
  new PlntsScraper(cache, health),
  new GreenMeUpScraper(cache, health),
  new JungleLeavesScraper(cache, health),
  new PotflourriScraper(cache, health),
  new HarmonyPlantsScraper(cache, health),
  new FoliageFactoryScraper(cache, health),
  new PlantThatPlantScraper(cache, health),
  new GrowJungleScraper(cache, health),
  new BlattmanufakturScraper(cache, health),
  new MgPlantsScraper(cache, health),
];

/** Every sale source as a shop, so a new one brings its plant link search with it. */
export const listShops = (): ShopDefinition[] =>
  createAllScrapers(new NodeCacheAdapter()).map((scraper) => scraper.shop);
