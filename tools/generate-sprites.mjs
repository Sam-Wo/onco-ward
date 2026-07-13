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

  // Ward furniture — top-down 3/4 props to replace the procedural placeholders (Stardew-like detail).
  // Rendered on a dark field, then background-stripped to alpha by tools/strip-bg.mjs.
  {
    key: 'prop_bed',
    path: 'assets/props/prop_bed.png',
    size: { width: 48, height: 64 },
    prompt:
      'a single hospital patient bed seen from a top-down three-quarter view, white sheets and a plump white pillow at the top, a neatly folded pale-blue blanket across the foot, chrome metal side rails and small wheels, centered, plain dark background',
  },
  {
    key: 'prop_plant',
    path: 'assets/props/prop_plant.png',
    size: { width: 32, height: 40 },
    prompt:
      'a single leafy green potted houseplant in a terracotta pot, seen from a top-down three-quarter view, lush rounded leaves, centered, plain dark background',
  },
  {
    key: 'prop_desk',
    path: 'assets/props/prop_desk.png',
    size: { width: 48, height: 44 },
    prompt:
      'a single wooden office desk seen from a top-down three-quarter view, with a small computer monitor and keyboard on top and a paper chart, centered, plain dark background',
  },
  {
    key: 'prop_chair',
    path: 'assets/props/prop_chair.png',
    size: { width: 32, height: 36 },
    prompt: 'a single blue clinic waiting-room chair seen from a top-down three-quarter view, centered, plain dark background',
  },
  {
    key: 'prop_bench',
    path: 'assets/props/prop_bench.png',
    size: { width: 56, height: 32 },
    prompt: 'a single wooden waiting-room bench with a backrest seen from a top-down three-quarter view, long and low, centered, plain dark background',
  },

  // Thematic room furniture — so the offices read as DIFFERENT rooms (library vs pharmacy vs board).
  {
    key: 'prop_bookshelf',
    path: 'assets/props/prop_bookshelf.png',
    size: { width: 48, height: 64 },
    prompt:
      'a tall wooden bookshelf fully stocked with rows of colourful books and a few folders, seen from a top-down three-quarter view, centered, plain dark background',
  },
  {
    key: 'prop_pharmacy_shelf',
    path: 'assets/props/prop_pharmacy_shelf.png',
    size: { width: 48, height: 64 },
    prompt:
      'a white pharmacy shelving unit stocked with neat rows of medicine bottles, pill boxes and vials in green and white, seen from a top-down three-quarter view, centered, plain dark background',
  },
  {
    key: 'prop_conf_table',
    path: 'assets/props/prop_conf_table.png',
    size: { width: 80, height: 56 },
    prompt:
      'a long oval conference meeting table with a dark polished wood surface and a few papers and coffee cups on it, seen from a top-down three-quarter view, centered, plain dark background',
  },
  {
    key: 'prop_lightbox',
    path: 'assets/props/prop_lightbox.png',
    size: { width: 48, height: 40 },
    prompt:
      'a wall-mounted medical lightbox viewing panel showing a glowing greyscale x-ray of a chest, bright backlit, seen straight from the front, centered, plain dark background',
  },
  {
    key: 'prop_reception',
    path: 'assets/props/prop_reception.png',
    size: { width: 80, height: 48 },
    prompt:
      'a curved hospital reception desk counter in light wood with a computer monitor and a small sign, seen from a top-down three-quarter view, centered, plain dark background',
  },
  {
    key: 'prop_cabinet',
    path: 'assets/props/prop_cabinet.png',
    size: { width: 40, height: 48 },
    prompt:
      'a white medical supply cabinet with drawers, a glass upper door and a small red cross, seen from a top-down three-quarter view, centered, plain dark background',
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
