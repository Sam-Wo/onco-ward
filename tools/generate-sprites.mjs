// generate-sprites.mjs — pixel-art sprites/tiles via the PixelLab API (pixflux text-to-pixel-art).
// Sprites are pixel art (not photographic), so this routes to PixelLab, unlike histology (Imagen).
// Output PNGs land in assets/tiles|sprites/ and auto-swap into the game by key (see Boot ART_MAP).
//
//   node tools/generate-sprites.mjs --list
//   node tools/generate-sprites.mjs --only tile_floor --force
//   node tools/generate-sprites.mjs                 # all missing
//
// PIXELLAB_SECRET comes from .env (pixellab.ai account; billed per image).

import { mkdir, writeFile, access } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
try { process.loadEnvFile(resolve(ROOT, '.env')) } catch {}

const args = { only: null, force: process.argv.includes('--force'), list: process.argv.includes('--list') }
const onlyIdx = process.argv.indexOf('--only')
if (onlyIdx >= 0) args.only = process.argv[onlyIdx + 1].split(',').map((s) => s.trim())

// Shared style so every asset reads as one game: top-down 2.5D, clean clinical palette.
const STYLE = 'top-down 2.5D pixel art, clean clinical hospital, cohesive limited palette, crisp readable, dark background'

const ASSETS = [
  {
    key: 'tile_floor',
    path: 'assets/tiles/tile_floor.png',
    size: { width: 32, height: 32 },
    prompt: 'seamless hospital floor tile, pale teal-grey polished vinyl flooring with a faint square seam',
  },
  {
    key: 'tile_wall',
    path: 'assets/tiles/tile_wall.png',
    size: { width: 32, height: 32 },
    prompt: 'hospital wall block tile, light clinical grey-blue wall panel with a subtle top highlight bevel',
  },
  {
    key: 'player',
    path: 'assets/sprites/player.png',
    size: { width: 48, height: 48 },
    prompt: 'a single oncologist doctor character in a white coat over teal scrubs, short brown hair, seen from a top-down 3/4 view, standing, centered, plain dark background',
  },
  {
    key: 'npc_onc',
    path: 'assets/sprites/npc_onc.png',
    size: { width: 48, height: 48 },
    prompt: 'a single nurse character in blue scrubs, seen from a top-down 3/4 view, standing, centered, plain dark background',
  },
]

async function exists(p) { try { await access(p); return true } catch { return false } }

async function pixellab(prompt, size) {
  const key = process.env.PIXELLAB_SECRET
  if (!key) throw new Error('PIXELLAB_SECRET not set in .env')
  const res = await fetch('https://api.pixellab.ai/v1/generate-image-pixflux', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ description: `${prompt}. ${STYLE}`, image_size: size }),
  })
  if (!res.ok) throw new Error(`PixelLab ${res.status}: ${(await res.text()).slice(0, 500)}`)
  const json = await res.json()
  const b64 = json?.image?.base64 ?? json?.images?.[0]?.base64 ?? json?.image
  if (!b64 || typeof b64 !== 'string') throw new Error('PixelLab: no image in response — ' + JSON.stringify(json).slice(0, 400))
  return Buffer.from(b64, 'base64')
}

let list = ASSETS
if (args.only) list = list.filter((a) => args.only.includes(a.key))
if (args.list) { for (const a of list) console.log(`  ${a.key.padEnd(12)} ${a.size.width}x${a.size.height}  -> ${a.path}`); process.exit(0) }

let ok = 0, skipped = 0, failed = 0
for (const a of list) {
  const out = resolve(ROOT, a.path)
  if (!args.force && (await exists(out))) { console.log(`· skip ${a.key}`); skipped++; continue }
  try {
    process.stdout.write(`… pixellab ${a.key} `)
    const png = await pixellab(a.prompt, a.size)
    await mkdir(dirname(out), { recursive: true })
    await writeFile(out, png)
    console.log(`✓ (${(png.length / 1024).toFixed(0)} KB) ${a.path}`)
    ok++
  } catch (e) { console.log(`✗ ${e.message}`); failed++ }
}
console.log(`\nDone: ${ok} generated, ${skipped} skipped, ${failed} failed.`)
