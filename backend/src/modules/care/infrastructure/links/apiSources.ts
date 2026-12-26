/** The reference sources that are not shops: Wikipedia, GBIF and RHS. */

import type { SourceHealthReporter } from '../../../../core/scrapeHealth';
import { createModuleLogger } from '../../../../core/logging';
import { findBestMatch } from '../../domain/linkMatching';
import type { FoundLink, LinkSource } from '../../domain/links';
import type { PlantIdentity } from '../../domain/plantIdentity';
import { fetchJson } from './http';
import { errorMessage, reportSearch } from './health';

const log = createModuleLogger('CareLinks');

interface ApiSource {
  key: string;
  name: string;
  list: (plant: PlantIdentity) => Promise<FoundLink[]>;
}

/** Reference works list species, not trade varieties. */
const referenceTerm = (plant: PlantIdentity): string =>
  plant.species ? `${plant.genus} ${plant.species}` : plant.searchTerm;

const searchTerm = (plant: PlantIdentity): string => encodeURIComponent(referenceTerm(plant));

const wikipedia: ApiSource = {
  key: 'wikipedia',
  name: 'Wikipedia',
  list: async (plant) => {
    const data = (await fetchJson(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${searchTerm(plant)}&format=json`,
    )) as { query?: { search?: { title: string }[] } };
    return (data.query?.search ?? []).map(({ title }) => ({
      title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
    }));
  },
};

const gbif: ApiSource = {
  key: 'gbif',
  name: 'GBIF',
  list: async (plant) => {
    const data = (await fetchJson(
      `https://api.gbif.org/v1/species/search?q=${searchTerm(plant)}&limit=5`,
    )) as { results?: { species?: string; nubKey?: number }[] };
    return (data.results ?? []).flatMap(({ species, nubKey }) =>
      species && nubKey ? [{ title: species, url: `https://www.gbif.org/species/${nubKey}` }] : [],
    );
  },
};

const rhs: ApiSource = {
  key: 'rhs',
  name: 'RHS',
  list: async (plant) => {
    const data = (await fetchJson(
      'https://lwapp-uks-prod-psearch-01.azurewebsites.net/api/v1/plants/search/advanced',
      {
        method: 'POST',
        data: {
          startFrom: 0,
          pageSize: 20,
          keywords: referenceTerm(plant),
          includeAggregation: true,
        },
      },
    )) as { hits?: { id: string; botanicalName: string }[] };
    return (data.hits ?? []).map(({ id, botanicalName }) => {
      const title = botanicalName.replace(/<[^>]+>/g, '').trim();
      const slug = encodeURIComponent(title.replace(/ /g, '-').toLowerCase());
      return { title, url: `https://www.rhs.org.uk/plants/${id}/${slug}/details` };
    });
  },
};

const toLinkSource = (api: ApiSource, health?: SourceHealthReporter): LinkSource => ({
  key: api.key,
  name: api.name,
  find: async (plant) => {
    try {
      const results = await api.list(plant);
      reportSearch(health, api, { strategy: 'api', itemCount: results.length });
      return findBestMatch(plant, results, (result) => result.title);
    } catch (err: unknown) {
      log.warn(`[${api.key}] search failed`, { err });
      reportSearch(health, api, { strategy: null, error: errorMessage(err) });
      throw err;
    }
  },
});

export const createApiSources = (health?: SourceHealthReporter): LinkSource[] =>
  [wikipedia, gbif, rhs].map((api) => toLinkSource(api, health));
