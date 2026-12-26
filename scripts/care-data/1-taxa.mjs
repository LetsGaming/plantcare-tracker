import { execFileSync } from 'node:child_process'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import { createInterface } from 'node:readline'
import { download, GENERA, work, writeJson } from './lib.mjs'

const WCVP_URL = 'https://sftp.kew.org/pub/data-repositories/WCVP/wcvp.zip'
const SYNONYM_STATUSES = new Set(['Synonym', 'Orthographic'])

async function* rows(path) {
  let header
  for await (const line of createInterface({ input: createReadStream(path), crlfDelay: Infinity })) {
    const cells = line.split('|')
    if (!header) header = cells
    else yield Object.fromEntries(header.map((name, i) => [name, cells[i] ?? '']))
  }
}

const zip = await download(WCVP_URL, work('wcvp', 'wcvp.zip'))
const names = work('wcvp', 'wcvp_names.csv')
const distribution = work('wcvp', 'wcvp_distribution.csv')
if (!existsSync(names) || !existsSync(distribution)) {
  try {
    execFileSync('unzip', ['-o', zip, '-d', dirname(zip)], { stdio: 'ignore' })
  } catch {
    execFileSync('tar', ['-xf', zip, '-C', dirname(zip)])
  }
}

const genera = new Set(GENERA)
const species = new Map()
const synonymRows = []
for await (const row of rows(names)) {
  const isSpecies = row.taxon_rank === 'Species'
  if (isSpecies && row.taxon_status === 'Accepted' && genera.has(row.genus)) {
    species.set(row.plant_name_id, {
      genus: row.genus,
      name: row.taxon_name,
      family: row.family,
      lifeform: row.lifeform_description,
      climate: row.climate_description,
      native: new Set(),
      synonyms: new Set(),
    })
  } else if (row.accepted_plant_name_id && row.accepted_plant_name_id !== row.plant_name_id) {
    if (SYNONYM_STATUSES.has(row.taxon_status)) {
      synonymRows.push([row.accepted_plant_name_id, row.taxon_name, isSpecies])
    }
  }
}

const accepted = new Set([...species.values()].map((entry) => entry.name))
const owners = new Map()
for (const [id, name, isSpecies] of synonymRows) {
  if (!isSpecies || !species.has(id) || accepted.has(name)) continue
  if (!owners.has(name)) owners.set(name, new Set())
  owners.get(name).add(id)
}
// A name that points to two accepted species cannot identify either, so it is dropped.
for (const [name, ids] of owners) {
  if (ids.size === 1) species.get([...ids][0]).synonyms.add(name)
}

const areas = {}
for await (const row of rows(distribution)) {
  const entry = species.get(row.plant_name_id)
  if (!entry || row.introduced !== '0' || row.extinct !== '0' || row.location_doubtful !== '0') continue
  if (!row.area_code_l3) continue
  const code = row.area_code_l3.toUpperCase()
  entry.native.add(code)
  areas[code] = row.area
}

writeJson(work('taxa.json'), {
  wcvpDate: statSync(names).mtime.toISOString().slice(0, 10),
  areas,
  species: [...species.values()]
    .map((entry) => ({
      ...entry,
      native: [...entry.native].sort(),
      synonyms: [...entry.synonyms].sort(),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en')),
})
console.log(`${species.size} accepted species, ${Object.keys(areas).length} areas`)
