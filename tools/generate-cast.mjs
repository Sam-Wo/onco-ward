// generate-cast.mjs — REDESIGNED, 4-DIRECTIONAL walking cast via PixelLab's purpose-built endpoints.
//
// Fixes the two long-standing sprite problems in one pass:
//   1. "characters can't turn" — the old cast had exactly ONE drawn facing (front), so flipX barely
//      read and there was no up/back view. Here every character is generated in all 4 cardinal
//      directions (south/west/east/north) by /v2/create-character-with-4-directions.
//   2. "clunky walk" — each of the 4 facings gets its OWN walk cycle from /v1/animate-with-text, so
//      the side walk is a real side gait, not a front march. No more procedural foot-shuffle.
//
// Cohesion comes for free: the whole cast is generated from one recipe (same view, proportions system,
// palette cues), instead of the old mix of pixflux stills + animate-with-text + procedural shuffle.
//
//   node tools/generate-cast.mjs --only player          # just the doctor (prototype)
//   node tools/generate-cast.mjs --only player --frames 6
//   node tools/generate-cast.mjs                         # whole cast
//
// Output per character:
//   assets/sprites/<key>_dir.png       4-row spritesheet, 64x64 cells, cols = frame count.
//                                        row0=south(down) row1=west(left) row2=east(right) row3=north(up)
//   assets/sprites/_preview_<key>.png  upscaled contact sheet (for eyeballing; not shipped)
//
// Wire it in Boot (DIR_SHEETS) + Hub facing state machine. PIXELLAB_SECRET comes from .env.

import { resolve } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { createRequire } from 'module'
const require = createRequire(resolve(import.meta.dirname, '..') + '/')
const sharp = require('sharp')

const ROOT = resolve(import.meta.dirname, '..')
try { process.loadEnvFile(resolve(ROOT, '.env')) } catch {}
const KEY = process.env.PIXELLAB_SECRET
if (!KEY) { console.error('PIXELLAB_SECRET not set in .env'); process.exit(1) }
const V1 = 'https://api.pixellab.ai/v1'
const V2 = 'https://api.pixellab.ai/v2'

const argOnly = (() => { const i = process.argv.indexOf('--only'); return i >= 0 ? process.argv[i + 1] : null })()
const N_FRAMES = (() => { const i = process.argv.indexOf('--frames'); return i >= 0 ? Number(process.argv[i + 1]) : 4 })()
const CELL = 64

// Shared art direction so the whole cast reads as one game and sits against the painted room backgrounds.
// CameraView enum uses SPACES ("low top-down"), same as v1 - the "low_top_down" the docs list is wrong.
const STYLE = {
  view: 'low top-down',
  outline: 'single color black outline',
  shading: 'medium shading',
  detail: 'medium detail',
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function get(url) {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${KEY}` } })
  if (!res.ok) throw new Error(`GET ${res.status}: ${(await res.text()).slice(0, 300)}`)
  return res.json()
}

// poll a v2 background job until it leaves "processing"; throw with the server's error on failure.
async function pollJob(jobId, { tries = 60, every = 3000 } = {}) {
  for (let i = 0; i < tries; i++) {
    const j = await get(`${V2}/background-jobs/${jobId}`)
    if (j.status === 'completed' || j.status === 'success') return j
    if (j.status === 'failed' || j.last_response?.type === 'error') {
      throw new Error(j.last_response?.error || j.last_response?.detail || 'job failed')
    }
    await sleep(every)
  }
  throw new Error('job timed out')
}

// fetch a rotation PNG and normalize it to exactly CELLxCELL, bottom-aligned on transparent - the
// animate-with-text reference must match its declared 64x64 image_size (rotations come back ~92px).
async function fetchNorm(url, size = CELL) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`fetch img ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  const png = await sharp(buf).ensureAlpha()
    .resize(size, size, { fit: 'contain', position: 'bottom', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png().toBuffer()
  return png.toString('base64')
}

// [key, proportions preset, description]. Descriptions kept consistent with each character's portrait.
const CAST = [
  ['player', 'realistic_female',
    'a woman oncologist doctor in an open white lab coat over teal scrubs, a stethoscope around her neck, a neat short chin-length dark brown bob, fair skin, sensible shoes, calm and warm'],
  ['npc_onc', 'realistic_male',
    'a senior attending oncologist, a man with warm dark brown skin and short greying black hair and a neat greying beard, thin glasses, an open white lab coat over slate-blue scrubs, a stethoscope, dignified and warm'],
  ['npc_nurse', 'realistic_female',
    'a senior charge nurse woman in her fifties, navy-blue nurse scrubs with a lanyard, silver-streaked dark hair tied back, warm and steady'],
  ['npc_mum', 'realistic_female',
    'a woman in her late thirties, an ordinary casual cardigan over a plain top and jeans, shoulder-length brown hair, a worried caring mother'],
]

async function post(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${url.split('/').pop()} ${res.status}: ${(await res.text()).slice(0, 500)}`)
  return res.json()
}

const raw = (b64) => (b64 || '').replace(/^data:image\/\w+;base64,/, '')
const toBuf = (b64) => Buffer.from(raw(b64), 'base64')

// 1) redesigned character in all 4 cardinal directions. Async: create -> poll job -> fetch rotation URLs.
async function fourDirections(description, proportions) {
  const start = await post(`${V2}/create-character-with-4-directions`, {
    description,
    image_size: { width: CELL, height: CELL },
    view: STYLE.view,
    proportions: { type: 'preset', name: proportions },
    outline: STYLE.outline,
    shading: STYLE.shading,
    detail: STYLE.detail,
  })
  if (!start.background_job_id || !start.character_id) throw new Error('4-dir: no job/character id: ' + JSON.stringify(start).slice(0, 200))
  await pollJob(start.background_job_id)
  const char = await get(`${V2}/characters/${start.character_id}`)
  const urls = char.rotation_urls || {}
  const out = {}
  for (const d of ['south', 'west', 'east', 'north']) {
    if (!urls[d]) throw new Error(`4-dir: missing ${d} url`)
    out[d] = await fetchNorm(urls[d])
  }
  return { dirs: out, usd: char.usage?.usd ?? start.usage?.usd ?? 0 }
}

// 2) a real walk cycle for one facing, on-model from that facing's still.
async function walk(description, refB64, direction) {
  const json = await post(`${V1}/animate-with-text`, {
    description,
    action: 'walking, legs stepping in a natural gait',
    image_size: { width: CELL, height: CELL },
    reference_image: { type: 'base64', base64: refB64 },
    view: 'low top-down',
    direction,
    n_frames: N_FRAMES,
    image_guidance_scale: 3.0,
    text_guidance_scale: 7,
  })
  const imgs = (json.images || []).map((im) => toBuf(im.base64 ?? im))
  if (imgs.length < 2) throw new Error(`walk ${direction}: got ${imgs.length} frames`)
  return { frames: imgs, usd: json.usage?.usd ?? 0 }
}

async function buildOne([key, proportions, description]) {
  let usd = 0
  process.stdout.write(`\n=== ${key} ===\n… 4 directions `)
  const { dirs, usd: u0 } = await fourDirections(description, proportions)
  usd += u0
  console.log('ok')

  // row order matches the Hub facing state machine: down, left, right, up
  const ROWS = [['south', 'down'], ['west', 'left'], ['east', 'right'], ['north', 'up']]
  const rowFrames = []
  for (const [compass, label] of ROWS) {
    process.stdout.write(`… walk ${label.padEnd(5)} `)
    const { frames, usd: u } = await walk(description, dirs[compass], compass)
    usd += u
    // normalize every frame to a clean CELLxCELL canvas
    const norm = await Promise.all(frames.slice(0, N_FRAMES).map((f) =>
      sharp({ create: { width: CELL, height: CELL, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite([{ input: f, left: 0, top: 0 }]).png().toBuffer()))
    rowFrames.push(norm)
    console.log(`ok (${norm.length}f)`)
  }

  // assemble: 4 rows x N cols
  const cols = N_FRAMES
  const sheet = sharp({ create: { width: CELL * cols, height: CELL * 4, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(rowFrames.flatMap((row, ri) => row.map((input, ci) => ({ input, left: ci * CELL, top: ri * CELL }))))
  const outSheet = resolve(ROOT, `assets/sprites/${key}_dir.png`)
  await writeFile(outSheet, await sheet.png().toBuffer())

  // upscaled preview so the sheet is legible at a glance
  const Z = 5
  const prev = await sharp(await sheet.png().toBuffer())
    .resize(CELL * cols * Z, CELL * 4 * Z, { kernel: 'nearest' })
    .flatten({ background: { r: 30, g: 34, b: 42 } }).png().toBuffer()
  await writeFile(resolve(ROOT, `assets/sprites/_preview_${key}.png`), prev)

  console.log(`saved ${key}_dir.png (${cols}x4)  ~$${usd.toFixed(3)}`)
  return usd
}

const targets = CAST.filter(([k]) => (argOnly ? k === argOnly : true))
if (!targets.length) { console.error(`no cast match for --only ${argOnly}`); process.exit(1) }
let total = 0
for (const c of targets) {
  try { total += await buildOne(c) } catch (e) { console.log(`✗ ${c[0]}: ${e.message}`) }
}
console.log(`\nDone. ~$${total.toFixed(3)} total (frames=${N_FRAMES}).`)
