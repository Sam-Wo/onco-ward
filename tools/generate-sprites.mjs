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

// Side-view style for the Day-1 cold-open ride props (trees, cars, lamps, houses). Warm dawn palette
// to sit against the peach sky; used with noBg so they come out on clean alpha.
const SIDE = 'clean side-view pixel art, full side profile, cohesive warm palette (cream, teal, honey wood, sage green, soft dawn tones), crisp readable rounded pixel shapes, gentle shading'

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
  // The walkable doctor - a WOMAN with a short dark-brown bob, kept coherent with the intro cyclist
  // (white coat over teal scrubs, short dark bob). Regenerated with explicit tall-realistic-proportion
  // cues (small head, long legs, fills the frame) after an earlier pass came out chibi/big-headed and a
  // male pass broke coherence with the cyclist. Candidate picked from a batch; reroll with --force.
  {
    key: 'player',
    path: 'assets/sprites/player.png',
    size: { width: 48, height: 56 },
    noBg: true,
    style: 'top-down 2.5D pixel art character for a hospital game, cohesive clean palette, crisp readable, full body head to toe, tall realistic adult body proportions, small head',
    prompt:
      'a single friendly woman oncologist doctor, tall slender realistic adult proportions with a small head and long legs filling the frame head to toe, a neat short chin-length dark brown bob, fair skin, a crisp open white coat over teal scrubs, a stethoscope around the neck, a warm confident look, seen from a top-down 3/4 view, standing straight and centered with a little headroom',
  },
  // Dr. Okafor - the senior ward colleague (a distinct character from the player doctor). Same recipe as
  // the doctor/Bea so the cast reads as one game; a Black senior oncologist to fit the name + broaden the
  // cast. Regenerated with the same tall-proportion cues (his first pass had a big-head/short-body ratio).
  {
    key: 'npc_onc',
    path: 'assets/sprites/npc_onc.png',
    size: { width: 48, height: 56 },
    noBg: true,
    style: 'top-down 2.5D pixel art character for a hospital game, cohesive clean palette, crisp readable, full body head to toe, tall realistic adult body proportions, small head',
    prompt:
      'a friendly senior oncologist doctor with warm dark brown skin and short black hair, tall slender realistic adult proportions with a small head and long legs filling the frame head to toe, a crisp open white coat over slate-blue scrubs, a stethoscope around the neck, a calm reassuring look, seen from a top-down 3/4 view, standing straight and centered with a little headroom',
  },
  // Charge nurse (Nurse Bea) — the lobby greeter you can walk up to. Distinct from npc_onc so she
  // reads as her own character; top-down 3/4 to match the walkable sprites.
  {
    key: 'npc_nurse',
    path: 'assets/sprites/npc_nurse.png',
    size: { width: 48, height: 56 },
    noBg: true, // clean alpha (strip-bg was eating her dark hair → "half bald")
    style: 'top-down 2.5D pixel art character for a hospital game, cohesive clean palette, crisp readable, full body head to toe, clear space above the head',
    prompt:
      'a single friendly senior charge nurse woman in navy-blue scrubs with a lanyard, neat tied-back dark hair with the whole head fully visible, a warm reassuring look, seen from a top-down 3/4 view, standing full body and centered with headroom',
  },
  // Arun — the febrile-neutropenic patient lying FULL-LENGTH in the sepsis-room bed. Trick: prompt the
  // sage-green blanket to FILL the whole frame (so PixelLab can't add its own bed frame) with only his
  // head + oxygen mask emerging at the top edge; composited over the painted bed the green blends and it
  // reads as a whole patient, not a floating torso. noBg for clean alpha; in-scene it gets only a SUBTLE
  // warm face-flush tint (a strong tint would turn the blanket red). Reroll with --force.
  // Matched to portrait_arun (medium-brown skin, greying hair, salt-and-pepper beard); no mask, since a
  // mask hid his signature beard - oxygen is the player's intervention anyway.
  // NOTE: the SHIPPED assets/sprites/arun_bed.png was post-processed by hand after generation - its cream
  // pillow was erased (so his head rests on the bed's own painted pillow) and the bottom ~16 rows were
  // FEATHERED to transparent so the blanket dissolves into the painted bed with no hard seam. A fresh
  // --force run reproduces the raw sprite WITH a pillow and a hard foot edge; redo both if you reroll.
  {
    key: 'arun_bed',
    path: 'assets/sprites/arun_bed.png',
    size: { width: 76, height: 104 },
    noBg: true,
    style: 'top-down 2.5D pixel art, clean clinical hospital, cohesive limited palette, soft shading, crisp readable',
    prompt:
      "a top-down bird's-eye view of a patient lying under a hospital blanket. a sage-green hospital blanket FILLS THE ENTIRE FRAME edge to edge, covering his whole body and legs. only at the very top edge his head and shoulders emerge resting back. he matches his portrait: a 58-year-old man with medium-brown skin, short black hair greying at the temples, and a full salt-and-pepper beard, feverish, no oxygen mask, eyes half-closed. ABSOLUTELY no bed, no bed frame, no headboard, no pillow - nothing but the green blanket and his head, plain dark background",
  },
  // Day-1 cold-open cyclist — a SIDE-VIEW sprite (the ride is a side-scroll), on clean alpha. (Chosen
  // from a batch of candidates; re-run with --force to reroll.)
  {
    key: 'cyclist',
    path: 'assets/sprites/cyclist.png',
    size: { width: 128, height: 96 },
    noBg: true,
    style: 'clean side-view pixel art, cohesive warm palette (cream, teal, honey wood, sage), crisp readable pixel shapes, full side profile',
    prompt:
      'a friendly oncologist doctor in a flowing white coat over teal scrubs with short brown hair, riding a city bicycle toward the right, seen in full side profile, legs mid-pedal, a small satchel on the rear rack',
  },
  // Drawn mountain-range segments for the cold-open backdrop (overlapped into a range). noBg.
  {
    key: 'cx_mtn_a',
    path: 'assets/sprites/cx_mtn_a.png',
    size: { width: 256, height: 148 },
    noBg: true,
    style: SIDE,
    prompt: 'a distant mountain range segment with several tall snow-capped rocky peaks, soft blue-and-purple dawn haze, layered ridges, side view landscape backdrop, flat base',
  },
  {
    key: 'cx_mtn_b',
    path: 'assets/sprites/cx_mtn_b.png',
    size: { width: 256, height: 138 },
    noBg: true,
    style: SIDE,
    prompt: 'a distant mountain range segment with a couple of broad snow-dusted peaks and lower foothills, muted lavender and slate dawn haze, side view landscape backdrop, flat base',
  },
  // A little dog trotting along — the user loves dogs. Placed roadside in the ride (and the ward).
  {
    key: 'cx_dog',
    path: 'assets/sprites/cx_dog.png',
    size: { width: 64, height: 48 },
    noBg: true,
    style: SIDE,
    prompt: 'a small happy golden-brown dog standing in full side profile facing right, perky ears and a wagging tail, cute and friendly',
  },
  // Cold-open ride scenery — drawn side-view props scattered + scrolled through the parallax. All noBg.
  {
    key: 'cx_tree_a',
    path: 'assets/sprites/cx_tree_a.png',
    size: { width: 112, height: 144 },
    noBg: true,
    style: SIDE,
    prompt: 'a lush full round-canopy deciduous tree with a sturdy honey-brown trunk and layered sage-and-green leafy foliage, side view, standing on the ground',
  },
  {
    key: 'cx_tree_b',
    path: 'assets/sprites/cx_tree_b.png',
    size: { width: 96, height: 152 },
    noBg: true,
    style: SIDE,
    prompt: 'a tall slender poplar-style tree with a narrow rounded leafy top in warm green, a thin brown trunk, side view, standing on the ground',
  },
  {
    key: 'cx_car_a',
    path: 'assets/sprites/cx_car_a.png',
    size: { width: 128, height: 72 },
    noBg: true,
    style: SIDE,
    prompt: 'a small cute rounded compact city car in warm cherry red with clean windows and round headlights, seen straight from the side, facing right',
  },
  {
    key: 'cx_car_b',
    path: 'assets/sprites/cx_car_b.png',
    size: { width: 132, height: 72 },
    noBg: true,
    style: SIDE,
    prompt: 'a small cute rounded hatchback city car in soft teal blue with clean windows, seen straight from the side, facing right',
  },
  {
    key: 'cx_lamp',
    path: 'assets/sprites/cx_lamp.png',
    size: { width: 56, height: 152 },
    noBg: true,
    style: SIDE,
    prompt: 'a single classic curved street lamp post in dark iron with a warm glowing amber lantern at the top, side view, tall and thin',
  },
  {
    key: 'cx_house',
    path: 'assets/sprites/cx_house.png',
    size: { width: 176, height: 140 },
    noBg: true,
    style: SIDE,
    prompt: 'a cozy small two-storey suburban house with a warm pitched roof, cream and honey-wood walls, a few softly-lit windows and a little chimney, side view',
  },
  {
    key: 'cx_bush',
    path: 'assets/sprites/cx_bush.png',
    size: { width: 104, height: 60 },
    noBg: true,
    style: SIDE,
    prompt: 'a low rounded leafy green roadside hedge bush, side view, sitting on the ground',
  },
  // More town variety (houses shouldn't all look the same) + street furniture for the background.
  {
    key: 'cx_house_b',
    path: 'assets/sprites/cx_house_b.png',
    size: { width: 168, height: 140 },
    noBg: true,
    style: SIDE,
    prompt: 'a cozy small cottage with sage-green walls, a warm red-tiled pitched roof, a little porch and softly-lit windows, side view',
  },
  {
    key: 'cx_house_c',
    path: 'assets/sprites/cx_house_c.png',
    size: { width: 148, height: 152 },
    noBg: true,
    style: SIDE,
    prompt: 'a narrow tall two-storey townhouse with warm brick-red walls, a grey slate roof, a chimney and small shuttered windows, side view',
  },
  {
    key: 'cx_shop',
    path: 'assets/sprites/cx_shop.png',
    size: { width: 164, height: 140 },
    noBg: true,
    style: SIDE,
    prompt: 'a small corner bakery shop with a red-and-cream striped awning, a big glowing display window and a little hanging sign, side view',
  },
  {
    key: 'cx_bench',
    path: 'assets/sprites/cx_bench.png',
    size: { width: 96, height: 56 },
    noBg: true,
    style: SIDE,
    prompt: 'an empty wooden park bench with dark iron armrests and legs, side view, sitting on the ground',
  },
  {
    key: 'cx_flowers',
    path: 'assets/sprites/cx_flowers.png',
    size: { width: 80, height: 52 },
    noBg: true,
    style: SIDE,
    prompt: 'a small low cluster of colourful garden flowers, red yellow and pink blooms with green leaves, side view, sitting on the ground',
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

async function pixellab(prompt, size, opts = {}) {
  const key = process.env.PIXELLAB_SECRET
  if (!key) throw new Error('PIXELLAB_SECRET not set in .env')
  const body = { description: `${prompt}. ${opts.style ?? STYLE}`, image_size: size }
  if (opts.noBg) body.no_background = true // clean alpha straight out — skips the strip-bg step
  const res = await fetch('https://api.pixellab.ai/v1/generate-image-pixflux', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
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
    const png = await pixellab(a.prompt, a.size, { style: a.style, noBg: a.noBg })
    await mkdir(dirname(out), { recursive: true })
    await writeFile(out, png)
    console.log(`✓ (${(png.length / 1024).toFixed(0)} KB) ${a.path}`)
    ok++
  } catch (e) { console.log(`✗ ${e.message}`); failed++ }
}
console.log(`\nDone: ${ok} generated, ${skipped} skipped, ${failed} failed.`)
