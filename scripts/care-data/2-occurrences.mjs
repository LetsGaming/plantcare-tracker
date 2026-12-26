import { existsSync } from 'node:fs'
import { download, GENERA, getJson, pool, readJson, work, writeJson } from './lib.mjs'

const API = 'https://api.gbif.org/v1'
// TDWG World Geographical Scheme for Recording Plant Distributions, level 3 polygons.
const AREAS_URL = 'https://raw.githubusercontent.com/tdwg/wgsrpd/master/geojson/level3.geojson'
const LICENSES = 'license=CC0_1_0&license=CC_BY_4_0'
const FILTER = `${LICENSES}&hasCoordinate=true&hasGeospatialIssue=false&occurrenceStatus=PRESENT`
const WILD_BASIS = new Set([
  'HUMAN_OBSERVATION', 'OBSERVATION', 'OCCURRENCE', 'PRESERVED_SPECIMEN', 'MATERIAL_SAMPLE',
  'MATERIAL_CITATION',
])
const CULTIVATED = /cultivat|cultiva[dt]|garden|jard[ií]n|jardim|greenhouse|glasshouse|nursery|arboretum|vivero|kebun raya/i
const MIN_RECORDS = 10
const MAX_POINTS = 60
const PAGE = 300
const MAX_KEYS = 40
const THIN_DEGREES = 0.05
const CONCURRENCY = 2

const taxa = readJson(work('taxa.json'))
const byName = new Map()
for (const entry of taxa.species) {
  for (const name of [entry.name, ...entry.synonyms]) byName.set(plain(name), entry)
}
function plain(name) {
  return name.replace(/× ?/g, '')
}

const geo = readJson(await download(AREAS_URL, work('wgsrpd-level3.geojson')))
const polygons = new Map()
for (const feature of geo.features) {
  const { type, coordinates } = feature.geometry
  const list = type === 'Polygon' ? [coordinates] : coordinates
  polygons.set(
    feature.properties.LEVEL3_COD.toUpperCase(),
    list.map((rings) => {
      const xs = rings[0].map((p) => p[0])
      const ys = rings[0].map((p) => p[1])
      return { rings, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
    }),
  )
}

function inRing(x, y, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function isNative(codes, x, y) {
  return codes.some((code) =>
    (polygons.get(code) ?? []).some(
      ({ rings, box }) =>
        x >= box[0] && y >= box[1] && x <= box[2] && y <= box[3] &&
        inRing(x, y, rings[0]) && !rings.slice(1).some((hole) => inRing(x, y, hole)),
    ),
  )
}

/** GBIF species keys with any openly licensed, georeferenced record, per genus. */
async function genusKeys(genus) {
  const file = work('gbif', 'genus', `${genus}.json`)
  if (existsSync(file)) return readJson(file)
  const match = await getJson(`${API}/species/match?name=${genus}&rank=GENUS&kingdom=Plantae&strict=true`)
  let keys = []
  if (match.usageKey) {
    const result = await getJson(
      `${API}/occurrence/search?genusKey=${match.usageKey}&${FILTER}&limit=0&facet=speciesKey&facetLimit=10000`,
    )
    keys = (result.facets[0]?.counts ?? []).map((c) => [Number(c.name), c.count])
  }
  writeJson(file, keys)
  return keys
}

async function speciesName(key) {
  const file = work('gbif', 'name', `${key}.json`)
  if (existsSync(file)) return readJson(file)
  const { canonicalName } = await getJson(`${API}/species/${key}`)
  writeJson(file, canonicalName ?? '')
  return canonicalName ?? ''
}

const occurrenceFile = (key, area = '') => work('gbif', 'occurrence', `${key}${area}.json`)

/** A counter-clockwise box around the native areas, as the GBIF geometry parameter expects. */
function nativeBox(codes) {
  const boxes = codes.flatMap((code) => (polygons.get(code) ?? []).map((p) => p.box))
  if (!boxes.length) return ''
  const [w, s] = [0, 1].map((i) => Math.max(i ? -90 : -180, Math.min(...boxes.map((b) => b[i]))))
  const [e, n] = [2, 3].map((i) => Math.min(i === 3 ? 90 : 180, Math.max(...boxes.map((b) => b[i]))))
  return `&geometry=${encodeURIComponent(`POLYGON((${w} ${s},${e} ${s},${e} ${n},${w} ${n},${w} ${s}))`)}`
}

/**
 * A species with more records than one page holds is mostly recorded outside its range when it is
 * widely cultivated, so its page is asked for inside the native box.
 */
async function fetchLargeRecords(entries) {
  let done = 0
  await pool(entries, CONCURRENCY, async ({ key, codes }) => {
    const file = occurrenceFile(key, '-native')
    if (!existsSync(file)) {
      const result = await getJson(
        `${API}/occurrence/search?speciesKey=${key}&${FILTER}&limit=${PAGE}${nativeBox(codes)}`,
      )
      writeJson(file, result.results.map(slim))
    }
    if (++done % 50 === 0) console.log(`large ${done}/${entries.length}`)
  })
}

const licences = new Map()
/** Records of datasets that are not CC0 or CC BY as a whole are left out, whatever their own licence. */
async function openDatasets(keys) {
  await pool([...keys], CONCURRENCY * 2, async (key) => {
    const file = work('gbif', 'dataset', `${key}.json`)
    if (!existsSync(file)) {
      const { license, title, doi } = await getJson(`${API}/dataset/${key}`)
      writeJson(file, { license, title, doi })
    }
    licences.set(key, readJson(file).license)
  })
}
const isOpen = (key) => /publicdomain\/zero|licenses\/by\/4/.test(licences.get(key) ?? '')

const slim = (r) => ({
  id: r.key,
  x: r.decimalLongitude,
  y: r.decimalLatitude,
  basis: r.basisOfRecord,
  uncertainty: r.coordinateUncertaintyInMeters,
  mismatch: r.issues?.includes('COUNTRY_COORDINATE_MISMATCH'),
  established: `${r.establishmentMeans ?? ''} ${r.degreeOfEstablishment ?? ''}`,
  text: [r.locality, r.verbatimLocality, r.habitat, r.occurrenceRemarks].filter(Boolean).join(' ').slice(0, 400),
  dataset: r.datasetKey,
})

/**
 * Fetches and caches the records of many GBIF species. The search API throttles by request, so
 * species whose records fit on one page together share one request.
 */
async function fetchRecords(counts) {
  const batches = []
  let open = { keys: [], total: 0 }
  for (const [key, count] of counts.filter(([key]) => !existsSync(occurrenceFile(key)))) {
    if (open.total + count > PAGE || open.keys.length === MAX_KEYS) {
      batches.push(open)
      open = { keys: [], total: 0 }
    }
    open.keys.push(key)
    open.total += count
  }
  if (open.keys.length) batches.push(open)
  console.log(`${batches.length} occurrence requests to make`)
  let done = 0
  await pool(batches, CONCURRENCY, async ({ keys }) => {
    const query = keys.map((key) => `speciesKey=${key}`).join('&')
    const result = await getJson(`${API}/occurrence/search?${query}&${FILTER}&limit=${PAGE}`)
    if (!result.endOfRecords) throw new Error(`batch overflowed: ${query}`)
    for (const key of keys) {
      writeJson(occurrenceFile(key), result.results.filter((r) => r.speciesKey === key).map(slim))
    }
    if (++done % 50 === 0) console.log(`requests ${done}/${batches.length}`)
  })
}

function usable(r, codes) {
  if (!WILD_BASIS.has(r.basis) || r.mismatch) return false
  if (r.uncertainty > 10_000) return false
  if (/cultivat|managed|introduced|captive/i.test(r.established) || CULTIVATED.test(r.text)) return false
  // Whole degrees are grid or country centroids, not collection sites.
  if (Number.isInteger(r.x) && Number.isInteger(r.y)) return false
  return isNative(codes, r.x, r.y)
}

const counts = []
for (const genus of GENERA) counts.push(...(await genusKeys(genus)))
console.log(`${counts.length} GBIF species keys`)

const keysBySpecies = new Map()
let done = 0
await pool(counts, CONCURRENCY, async ([key, count]) => {
  const entry = byName.get(plain(await speciesName(key)))
  if (++done % 500 === 0) console.log(`names ${done}/${counts.length}`)
  if (!entry) return
  if (!keysBySpecies.has(entry)) keysBySpecies.set(entry, [])
  keysBySpecies.get(entry).push([key, count])
})

const candidates = [...keysBySpecies].filter(
  ([entry, keys]) => entry.native.length && keys.reduce((sum, [, n]) => sum + n, 0) >= MIN_RECORDS,
)
console.log(`${candidates.length} species with at least ${MIN_RECORDS} records before filtering`)

const largest = (keys) => keys.sort((a, b) => b[1] - a[1]).slice(0, 5)
const all_ = candidates.flatMap(([entry, keys]) =>
  largest(keys).map(([key, count]) => ({ key, count, codes: entry.native })),
)
await fetchRecords(all_.filter((k) => k.count < PAGE).map((k) => [k.key, k.count]))
await fetchLargeRecords(all_.filter((k) => k.count >= PAGE))
const recordsOf = ([key, count]) => readJson(occurrenceFile(key, count >= PAGE ? '-native' : ''))
await openDatasets(
  new Set(candidates.flatMap(([, keys]) => largest(keys).flatMap(recordsOf).map((r) => r.dataset))),
)

const points = {}
const datasets = {}
for (const [entry, keys] of candidates) {
  const all = largest(keys).flatMap(recordsOf).filter((r) => isOpen(r.dataset))
  const cells = new Map()
  // Order by a hash of the record id so the cap is repeatable and not tied to the upload date.
  all.sort((a, b) => Math.imul(a.id, 2654435761) - Math.imul(b.id, 2654435761))
  for (const r of all) {
    if (cells.size >= MAX_POINTS) break
    const cell = `${Math.floor(r.x / THIN_DEGREES)},${Math.floor(r.y / THIN_DEGREES)}`
    if (!cells.has(cell) && usable(r, entry.native)) cells.set(cell, r)
  }
  if (cells.size < MIN_RECORDS) continue
  points[entry.name] = [...cells.values()].map((r) => [r.x, r.y])
  for (const r of cells.values()) datasets[r.dataset] = (datasets[r.dataset] ?? 0) + 1
}

writeJson(work('points.json'), { retrieved: new Date().toISOString().slice(0, 10), points, datasets })
console.log(`${Object.keys(points).length} species with usable points`)
