/** Required by the licences of the data behind "where it grows in nature". */

export interface Attribution {
  name: string;
  citation: string;
  url: string;
  license: string;
}

const DATASETS_URL =
  'https://github.com/LetsGaming/plantcare-tracker/blob/main/scripts/care-data/gbif-datasets.json';

export const natureAttribution = (retrieved: string): Attribution[] => [
  {
    name: 'World Checklist of Vascular Plants',
    citation:
      'Royal Botanic Gardens, Kew. Govaerts, R., Nic Lughadha, E. et al. (2021). The World Checklist of Vascular Plants, a continuously updated resource for exploring global plant diversity. Sci Data 8, 215. Data was filtered and reshaped.',
    url: 'https://doi.org/10.1038/s41597-021-00997-6',
    license: 'CC BY 4.0',
  },
  {
    name: 'GBIF',
    citation: `Occurrence data retrieved from GBIF.org through the occurrence search API, ${retrieved}. Datasets: ${DATASETS_URL}`,
    url: 'https://www.gbif.org',
    license: 'CC0 1.0 and CC BY 4.0 records',
  },
  {
    name: 'CHELSA 2.1',
    citation:
      "Karger, D.N. et al. (2017). Climatologies at high resolution for the earth's land surface areas. Sci Data 4, 170122.",
    url: 'https://doi.org/10.1038/sdata.2017.122',
    license: 'CC0 1.0',
  },
];
