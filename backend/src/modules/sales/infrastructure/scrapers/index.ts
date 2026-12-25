/**
 * One class per shop in shops/. Each only provides site-specific config; extraction
 * and fallback handling live in BaseScraper and the strategies.
 *
 * Shopify shops set `shopifyCollectionUrl` so their products.json feed is
 * tried before the theme markup. The selectors stay as the fallback.
 */

import type { CacheService } from '../../../../core/cache/CacheService';
import type { SourceHealthReporter } from '../../../../core/scrapeHealth/SourceHealth';
import type { BaseScraper } from './BaseScraper';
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
