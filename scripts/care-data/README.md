# Care data: species facts and native climate

Builds `backend/care/species/<genus>.json` and `areas.json` for the genera listed in `lib.mjs`.

## Rebuild

Needs Node 22 or newer, `unzip` or a `tar` that reads zip files, about 7 GB of free disk and no account.

```bash
cd scripts/care-data
npm install --no-package-lock
CARE_DATA_DIR=/path/outside/the/repo npm run all
```

`CARE_DATA_DIR` defaults to `<system temp>/care-data`. Every download and API answer is cached there,
so an interrupted run resumes. Delete the folder to fetch fresh data. The CHELSA rasters are removed
after sampling; `node 3-climate.mjs --keep` keeps them.

| Step | Script | Result |
|------|--------|--------|
| 1 | `1-taxa.mjs` | accepted species, synonyms and native areas from WCVP |
| 2 | `2-occurrences.mjs` | native occurrence points from the GBIF search API |
| 3 | `3-climate.mjs` | monthly CHELSA temperature and relative humidity at those points |
| 4 | `4-build.mjs` | the shipped JSON and `gbif-datasets.json` |

## Output

`nature` holds `records` (points used), `tempC` and `humidity`: the 10th and 90th percentile of the
monthly means at those points. It is `null` below 10 points. `genusNature` pools the genus, every
species with the same weight, and adds `species` (how many contributed). `native` holds WGSRPD level 3
codes, named in `areas.json`.

## Method

- Species: WCVP accepted names of rank species. Synonyms are species-rank synonyms and spelling
  variants that point to exactly one accepted species.
- Records: GBIF records licensed CC0 or CC BY from datasets that are CC0 or CC BY as a whole (this
  leaves out iNaturalist, whose dataset is CC BY-NC), with coordinates and no geospatial issue, matched to
  WCVP by name or synonym. Species with fewer than 10 such records are not queried. At most 300
  records per GBIF name and 5 names per species; a name with 300 or more is searched inside a box
  around the native areas only.
- Dropped: living specimens, fossils and machine records, records marked or described as cultivated,
  uncertainty above 10 km, whole-degree coordinates, country mismatches and points outside the
  species' native areas.
- Thinning: one point per 0.05 degree cell, at most 60 per species.

## Limits

- The values describe the weather where the plant was recorded, not what it needs or tolerates.
- Climatologies are 1981 to 2010 means for open terrain. Forest understorey, epiphyte sites, caves and
  stream banks are more humid and less extreme than the raster says. Monthly means hide day and night
  swings.
- Records cluster near roads, towns and well studied countries. Identification errors and unmarked
  cultivated plants remain.
- Areas are filtered with the generalised WGSRPD level 3 polygons, so some coastal and small-island
  points are lost.
- Hybrids without native areas and most rare species have no climate.

## Sources and attribution

Show these wherever the data is displayed.

- **World Checklist of Vascular Plants** (Royal Botanic Gardens, Kew), CC BY 4.0 as registered at
  <https://doi.org/10.48580/d4nz>; the `eml.xml` of Kew's Darwin Core archive still names CC BY 3.0.
  "Govaerts, R., Nic Lughadha, E. et al. (2021). The World Checklist of Vascular Plants, a
  continuously updated resource for exploring global plant diversity. Sci Data 8, 215.
  https://doi.org/10.1038/s41597-021-00997-6". Data was filtered and reshaped.
- **GBIF** occurrence data, records under CC0 1.0 or CC BY 4.0. "Occurrence data retrieved from GBIF.org
  through the occurrence search API" with the retrieval date, and the datasets in
  `gbif-datasets.json`. The search API issues no download DOI.
- **CHELSA 2.1** climatologies, CC0 1.0 (<https://doi.org/10.16904/envidat.228>). Citation requested:
  "Karger, D.N. et al. (2017). Climatologies at high resolution for the earth's land surface areas.
  Sci Data 4, 170122. https://doi.org/10.1038/sdata.2017.122".
- **WGSRPD** level 3 polygons (TDWG, <https://github.com/tdwg/wgsrpd>) are used only to filter points
  while building and are not shipped. The repository carries no licence file.
