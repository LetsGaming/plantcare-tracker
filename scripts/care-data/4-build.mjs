import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { GENERA, getJson, OUT_DIR, pool, readJson, ROOT, work } from './lib.mjs'

const taxa = readJson(work('taxa.json'))
const { points, datasets, retrieved } = readJson(work('points.json'))
const months = (variable) =>
  Array.from({ length: 12 }, (_, i) =>
    readJson(work('samples', `${variable}-${String(i + 1).padStart(2, '0')}.json`)).values,
  )
const tas = months('tas')
const hurs = months('hurs')

const series = new Map()
let index = 0
for (const [name, list] of Object.entries(points)) {
  const entry = { records: 0, temp: [], humidity: [] }
  for (let i = 0; i < list.length; i++, index++) {
    if (tas.some((m) => m[index] === null) || hurs.some((m) => m[index] === null)) continue
    entry.records++
    for (let m = 0; m < 12; m++) {
      entry.temp.push(tas[m][index])
      entry.humidity.push(hurs[m][index])
    }
  }
  if (entry.records >= 10) series.set(name, entry)
}

/** 10th and 90th percentile of [value, weight] pairs, rounded to whole units. */
function range(pairs) {
  pairs.sort((a, b) => a[0] - b[0])
  const total = pairs.reduce((sum, [, w]) => sum + w, 0)
  return [0.1, 0.9].map((q) => {
    let seen = 0
    for (const [value, weight] of pairs) {
      seen += weight
      if (seen >= q * total) return Math.round(value)
    }
    return Math.round(pairs.at(-1)[0])
  })
}
const even = (values) => values.map((v) => [v, 1])
const nature = (s) =>
  s ? { records: s.records, tempC: range(even(s.temp)), humidity: range(even(s.humidity)) } : null

const sources = {
  wcvp: { date: taxa.wcvpDate, license: 'CC BY 4.0' },
  gbif: { retrieved, license: 'CC0 1.0 and CC BY 4.0 records' },
  chelsa: { version: '2.1', period: '1981-2010', license: 'CC0 1.0' },
}

mkdirSync(OUT_DIR, { recursive: true })
for (const file of readdirSync(OUT_DIR)) rmSync(join(OUT_DIR, file))
for (const genus of GENERA) {
  const species = {}
  const temp = []
  const humidity = []
  let withNature = 0
  let records = 0
  for (const entry of taxa.species.filter((s) => s.genus === genus)) {
    const s = series.get(entry.name)
    species[entry.name] = {
      family: entry.family,
      lifeform: entry.lifeform,
      climate: entry.climate,
      native: entry.native,
      synonyms: entry.synonyms,
      nature: nature(s),
    }
    if (!s) continue
    withNature++
    records += s.records
    // Every species weighs the same, however often it was recorded.
    for (const v of s.temp) temp.push([v, 1 / s.temp.length])
    for (const v of s.humidity) humidity.push([v, 1 / s.humidity.length])
  }
  const genusNature = withNature
    ? { species: withNature, records, tempC: range(temp), humidity: range(humidity) }
    : null
  writeFileSync(
    join(OUT_DIR, `${genus.toLowerCase()}.json`),
    JSON.stringify({ genus, sources, species, genusNature }),
  )
}
const areas = Object.fromEntries(Object.entries(taxa.areas).sort())
writeFileSync(join(OUT_DIR, 'areas.json'), JSON.stringify(areas))

const used = []
await pool(Object.keys(datasets), 4, async (key) => {
  const d = await getJson(`https://api.gbif.org/v1/dataset/${key}`)
  used.push({ key, title: d.title, doi: d.doi, license: d.license, points: datasets[key] })
})
used.sort((a, b) => b.points - a.points || a.key.localeCompare(b.key))
writeFileSync(
  join(ROOT, 'gbif-datasets.json'),
  `${JSON.stringify({ retrieved, datasets: used }, null, 1)}\n`,
)

const files = readdirSync(OUT_DIR)
const bytes = files.reduce((sum, f) => sum + statSync(join(OUT_DIR, f)).size, 0)
console.log(`${files.length} files, ${bytes} bytes`)
console.log(`${taxa.species.length} species, ${series.size} with climate, ${used.length} datasets`)
