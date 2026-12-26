import { createHash } from 'node:crypto'
import { existsSync, rmSync } from 'node:fs'
import { fromFile } from 'geotiff'
import { download, readJson, work, writeJson } from './lib.mjs'

const BASE = 'https://os.zhdk.cloud.switch.ch/chelsav2/GLOBAL/climatologies/1981-2010'
const VARIABLES = ['tas', 'hurs']
const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))
const KEEP = process.argv.includes('--keep')

const { points } = readJson(work('points.json'))
const flat = Object.values(points).flat()
const hash = createHash('sha1').update(JSON.stringify(flat)).digest('hex').slice(0, 12)

// The rasters are stored as one strip per pixel row, so points are grouped by row and each
// needed strip is decoded once.
async function sample(path) {
  const tiff = await fromFile(path)
  const image = await tiff.getImage()
  const [left, , , top] = image.getBoundingBox()
  const [dx, dy] = image.getResolution()
  const meta = image.getGDALMetadata(0)
  const scale = Number(meta.SCALE)
  const offset = Number(meta.OFFSET)
  const noData = image.getGDALNoData()
  const rows = new Map()
  flat.forEach(([x, y], index) => {
    const row = Math.floor((y - top) / dy)
    const column = Math.floor((x - left) / dx)
    if (row < 0 || row >= image.getHeight() || column < 0 || column >= image.getWidth()) return
    if (!rows.has(row)) rows.set(row, [])
    rows.get(row).push([column, index])
  })
  const values = new Array(flat.length).fill(null)
  for (const [row, wanted] of [...rows].sort((a, b) => a[0] - b[0])) {
    const [data] = await image.readRasters({ window: [0, row, image.getWidth(), row + 1] })
    for (const [column, index] of wanted) {
      const raw = data[column]
      if (raw !== noData) values[index] = Math.round((raw * scale + offset) * 10) / 10
    }
  }
  await tiff.close()
  return values
}

for (const variable of VARIABLES) {
  for (const month of MONTHS) {
    const out = work('samples', `${variable}-${month}.json`)
    if (existsSync(out) && readJson(out).points === hash) continue
    const name = `CHELSA_${variable}_${month}_1981-2010_V.2.1.tif`
    const path = await download(`${BASE}/${variable}/${name}`, work('chelsa', name))
    writeJson(out, { points: hash, values: await sample(path) })
    if (!KEEP) rmSync(path)
    console.log(`${variable} ${month}`)
  }
}
