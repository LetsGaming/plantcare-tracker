import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

export const GENERA = [
  'Monstera', 'Alocasia', 'Anthurium', 'Philodendron', 'Begonia', 'Syngonium', 'Aglaonema', 'Hoya',
  'Rhaphidophora', 'Ficus', 'Epipremnum', 'Cissus', 'Dracaena', 'Scindapsus', 'Pilea',
  'Aeschynanthus', 'Musa', 'Maranta', 'Goeppertia', 'Strelitzia', 'Schefflera', 'Platycerium',
  'Homalomena', 'Phlebodium', 'Spathiphyllum', 'Peperomia', 'Dieffenbachia', 'Thaumatophyllum',
  'Nephrolepis', 'Echeveria', 'Phalaenopsis', 'Crassula', 'Chlorophytum', 'Zamioculcas',
]

export const ROOT = dirname(fileURLToPath(import.meta.url))
export const OUT_DIR = resolve(ROOT, '../../backend/care/species')
export const WORK_DIR = process.env.CARE_DATA_DIR ?? join(tmpdir(), 'care-data')

export function work(...parts) {
  const path = join(WORK_DIR, ...parts)
  mkdirSync(dirname(path), { recursive: true })
  return path
}

export const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

export function writeJson(path, value) {
  writeFileSync(`${path}.part`, JSON.stringify(value))
  renameSync(`${path}.part`, path)
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

// GBIF answers 429 to unpaced searches, so their starts are spaced out.
const SEARCH_INTERVAL = 1200
let nextSearch = 0
async function pace(url) {
  if (!url.includes('/occurrence/search')) return
  const start = Math.max(Date.now(), nextSearch)
  nextSearch = start + SEARCH_INTERVAL
  await sleep(Math.max(0, start - Date.now()))
}

async function request(url, attempts = 10) {
  for (let attempt = 1; ; attempt++) {
    await pace(url)
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(900_000) })
      if (response.ok) return response
      if (response.status < 500 && response.status !== 429) {
        throw Object.assign(new Error(`${response.status} for ${url}`), { fatal: true })
      }
      if (response.status === 429) {
        const wait = (Number(response.headers.get('retry-after')) || 10) * 1000
        nextSearch = Math.max(nextSearch, Date.now() + wait)
      }
      throw new Error(`${response.status} for ${url}`)
    } catch (error) {
      if (error.fatal || attempt >= attempts) throw error
      await sleep(Math.min(2000 * 2 ** attempt, 120_000))
    }
  }
}

export async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await (await request(url)).json()
    } catch (error) {
      if (error.fatal || attempt >= 4) throw error
      await sleep(5000 * attempt)
    }
  }
}

export async function download(url, path) {
  if (existsSync(path)) return path
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await request(url)
      await pipeline(Readable.fromWeb(response.body), createWriteStream(`${path}.part`))
      renameSync(`${path}.part`, path)
      return path
    } catch (error) {
      if (error.fatal || attempt >= 4) throw error
      await sleep(5000 * attempt)
    }
  }
}

export async function pool(items, size, worker) {
  let next = 0
  const run = async () => {
    while (next < items.length) {
      const index = next++
      await worker(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: size }, run))
}
