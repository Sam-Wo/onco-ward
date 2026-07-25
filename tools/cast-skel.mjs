// cast-skel.mjs — 4-direction skeleton walks for the SUPPORTING CAST, same pipeline as the doctor:
// create-character-with-4-directions -> estimate-skeleton -> animate-with-skeleton (authored poses, on-
// model, no glitch). Additive: writes assets/sprites/<key>_dir.png; the old <key>.png / <key>_walk.png
// stay put, so removing a _dir.png reverts that character to the old sprite.
//
//   node tools/cast-skel.mjs                 # all NPCs
//   node tools/cast-skel.mjs --only npc_onc
//
// PIXELLAB_SECRET from .env. Calm stride, seed-locked (seed 7) for reproducibility.

import { resolve } from 'node:path'
import { writeFileSync, readFileSync } from 'node:fs'
import { createRequire } from 'module'
const require = createRequire(resolve(import.meta.dirname, '..') + '/')
const sharp = require('sharp')
process.loadEnvFile(resolve(import.meta.dirname, '..', '.env'))
const KEY = process.env.PIXELLAB_SECRET
const V1 = 'https://api.pixellab.ai/v1'
const V2 = 'https://api.pixellab.ai/v2'
// Source cell size. 64 = the old chunky sprites; ~176 makes each character pixel ~= a background pixel
// (bg is 1408px shown at 960, so 0.68x; character is CHAR_H=120 on screen -> 120/0.68 ~= 176 source px).
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i >= 0 ? process.argv[i + 1] : d }
const CELL = Number(arg('size', 64))
const OUTLINE = arg('outline', 'single color black outline') // 'selective outline' / 'lineless' read softer
const SHADING = arg('shading', 'medium shading')
const DETAIL = arg('detail', 'medium detail')
const ROLLS = Number(arg('rolls', 1)) // --stills --rolls 3 -> 3 candidate looks per character to choose from
const SEED = Number(arg('seed', 7)) // animate-with-skeleton seed; reroll (--seed 11) to dodge a render artifact
const OUT = resolve(import.meta.dirname, '..', 'assets/sprites')
const SC = 'C:/Users/SamWo/AppData/Local/Temp/claude/C--Users-SamWo-Desktop-projects-clonal/9bd3f4ab-3064-4a6c-94a2-2d7cbba727b8/scratchpad'
const auth = { Authorization: `Bearer ${KEY}` }
const argOnly = (() => { const i = process.argv.indexOf('--only'); return i >= 0 ? process.argv[i + 1] : null })()
const STILLS = process.argv.includes('--stills') // stills only, no walks - for a cheap head-ratio check

// ONE explicit head_size for the WHOLE cast -> identical head-to-body ratio across characters (cohesion).
// Tune with --head 0.85. Descriptions match each character's bedside portrait so the sprite reads as the
// same person. Okafor's hair is pinned to plain "grey" (the old "greying black" rendered white in one
// frame, dark in others).
const HEAD = (() => { const i = process.argv.indexOf('--head'); return i >= 0 ? Number(process.argv[i + 1]) : 0.85 })()
const prop = { type: 'custom', head_size: HEAD }
const CAST = [
  { key: 'player', proportions: prop,
    desc: 'a woman oncologist doctor in an open white lab coat over teal scrubs, a stethoscope around her neck, a neat short chin-length dark brown bob, warm healthy skin with a natural rosy tone, a warm friendly smile, arms resting at her sides, natural adult body proportions' },
  { key: 'npc_onc', proportions: prop,
    desc: 'a senior attending oncologist, a Black man with deep dark brown skin, short neat grey hair, a short neat grey beard, thin rectangular glasses, an open white lab coat over slate-blue scrubs, a stethoscope, arms resting at his sides, natural adult body proportions' },
  { key: 'npc_nurse', proportions: prop,
    desc: 'a senior charge nurse woman in her fifties, navy-blue nurse scrubs with a lanyard, silver-streaked dark hair tied back in a neat bun, arms resting at her sides, natural adult body proportions' },
  { key: 'npc_mum', proportions: prop,
    desc: 'a woman in her late thirties, a soft tan casual cardigan over a plain white top and jeans, longer light-brown hair falling past her shoulders, a caring worried mother, arms resting at her sides, natural adult body proportions' },
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function post(url, body, tries = 4) {
  for (let a = 1; a <= tries; a++) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth }, body: JSON.stringify(body) })
    if (res.ok) return res.json()
    const txt = (await res.text()).slice(0, 300)
    if (res.status >= 500 && a < tries) { await sleep(2500); continue } // transient PixelLab 5xx -> retry
    throw new Error(`${url.split('/').pop()} ${res.status}: ${txt}`)
  }
}
async function get(url) { const r = await fetch(url, { headers: auth }); if (!r.ok) throw new Error(`GET ${r.status}`); return r.json() }
async function pollJob(id, tries = 80) {
  for (let i = 0; i < tries; i++) {
    const j = await get(`${V2}/background-jobs/${id}`)
    if (j.status === 'completed' || j.status === 'success') return
    if (j.status === 'failed' || j.last_response?.type === 'error') throw new Error(j.last_response?.error || 'job failed')
    await sleep(3000)
  }
  throw new Error('job timed out')
}
async function normUrl(url, flop = false) {
  const res = await fetch(url); if (!res.ok) throw new Error('img ' + res.status)
  let img = sharp(Buffer.from(await res.arrayBuffer())).ensureAlpha()
  if (flop) img = sharp(await img.flop().png().toBuffer()).ensureAlpha()
  return (await img.resize(CELL, CELL, { fit: 'contain', position: 'bottom', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()).toString('base64')
}

// 4-direction stills (down=south, right=east, up=north; left = mirror of right).
async function fourDir(desc, proportions) {
  const start = await post(`${V2}/create-character-with-4-directions`, {
    description: desc, image_size: { width: CELL, height: CELL }, view: 'low top-down',
    proportions, outline: OUTLINE, shading: SHADING, detail: DETAIL,
  })
  await pollJob(start.background_job_id)
  const u = (await get(`${V2}/characters/${start.character_id}`)).rotation_urls
  return { down: await normUrl(u.south), right: await normUrl(u.east), up: await normUrl(u.north) }
}

async function restPose(b64) {
  const j = await post(`${V1}/estimate-skeleton`, { image: { type: 'base64', base64: b64 } })
  const m = {}
  for (const k of j.keypoints) m[k.label] = { x: +k.x, y: +k.y, z_index: Math.round(k.z_index ?? 0) }
  return m
}
function walkFrames(rest, { axis, amp, armAmp }) {
  const labels = Object.keys(rest)
  const clone = (bodyDy, per) => labels.map((L) => { const p = rest[L], d = per[L] || {}; return { label: L, x: p.x + (d.dx || 0), y: p.y + (d.dy || 0) + bodyDy, z_index: p.z_index } })
  if (axis === 'x') {
    const A = amp, K = amp * 0.5, AR = armAmp, EL = armAmp * 0.5
    const contact = (s) => ({ 'RIGHT LEG': { dx: s * A }, 'RIGHT KNEE': { dx: s * K }, 'LEFT LEG': { dx: -s * A }, 'LEFT KNEE': { dx: -s * K }, 'RIGHT ARM': { dx: -s * AR }, 'RIGHT ELBOW': { dx: -s * EL }, 'LEFT ARM': { dx: s * AR }, 'LEFT ELBOW': { dx: s * EL } })
    return [clone(0.01, contact(1)), clone(-0.02, {}), clone(0.01, contact(-1))]
  }
  const L = amp * 0.7
  const step = (w) => w > 0 ? { 'RIGHT LEG': { dy: -L }, 'RIGHT KNEE': { dy: -L * 0.5 }, 'LEFT ARM': { dy: -armAmp * 0.35 } } : { 'LEFT LEG': { dy: -L }, 'LEFT KNEE': { dy: -L * 0.5 }, 'RIGHT ARM': { dy: -armAmp * 0.35 } }
  return [clone(0.008, step(1)), clone(-0.012, {}), clone(0.008, step(-1))]
}
async function animate(refB64, direction, frames) {
  const j = await post(`${V1}/animate-with-skeleton`, {
    view: 'low top-down', direction, image_size: { width: CELL, height: CELL },
    reference_image: { type: 'base64', base64: refB64 }, skeleton_keypoints: frames, guidance_scale: 4.0, seed: SEED,
  })
  return j.images.map((im) => Buffer.from((im.base64 ?? im).replace(/^data:image\/\w+;base64,/, ''), 'base64'))
}
async function despeckle(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width: W, height: H } = info
  const out = Buffer.from(data)
  const light = (i) => data[i + 3] > 40 && data[i] > 222 && data[i + 1] > 222 && data[i + 2] > 222
  const clear = (i) => data[i + 3] <= 40
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4
    if (!light(i)) continue
    let n = 0, edge = false
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue
      const xx = x + dx, yy = y + dy
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) { edge = true; continue }
      const j = (yy * W + xx) * 4
      if (light(j)) n++; else if (clear(j)) edge = true
    }
    if (edge && n <= 2) out[i + 3] = 0
  }
  return sharp(out, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer()
}
const norm = async (buf, flop = false) => {
  const resized = await (flop ? sharp(buf).flop() : sharp(buf)).ensureAlpha().resize(CELL, CELL, { fit: 'contain', position: 'bottom', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
  return despeckle(resized)
}

const PRESET = { amp: 0.10, armAmp: 0.06 }
const LOOP = [0, 1, 2, 1]

// reuse the approved stills a prior --stills run saved, so the walk build renders the SAME faces the user
// signed off on (create-4-directions is non-deterministic). --stills always regenerates fresh.
function loadStills(key) {
  try {
    return { down: readFileSync(`${SC}/still_${key}_down.png`).toString('base64'), right: readFileSync(`${SC}/still_${key}_right.png`).toString('base64'), up: readFileSync(`${SC}/still_${key}_up.png`).toString('base64') }
  } catch { return null }
}

async function buildOne(c) {
  process.stdout.write(`\n=== ${c.key} ===\n`)
  let dirs = STILLS ? null : loadStills(c.key)
  if (dirs) console.log('… using saved stills')
  else { process.stdout.write('… 4 directions '); dirs = await fourDir(c.desc, c.proportions); console.log('ok') }
  if (STILLS) {
    for (let r = 1; r <= ROLLS; r++) {
      let d = dirs
      if (r > 1) { process.stdout.write(`… roll ${r} `); d = await fourDir(c.desc, c.proportions); console.log('ok') }
      const suffix = ROLLS > 1 ? `_r${r}` : ''
      for (const [dir, b] of Object.entries(d)) writeFileSync(`${SC}/still_${c.key}${suffix}_${dir}.png`, Buffer.from(b, 'base64'))
    }
    console.log(`${ROLLS} roll(s) saved (head_size ${HEAD})`)
    return
  }
  const cyc = {}
  for (const [d, compass] of [['down', 'south'], ['right', 'east'], ['up', 'north']]) {
    process.stdout.write(`… walk ${d.padEnd(5)} `)
    const rest = await restPose(dirs[d])
    const frames = walkFrames(rest, { axis: d === 'right' ? 'x' : 'front', ...PRESET })
    const imgs = await animate(dirs[d], compass, frames)
    cyc[d] = await Promise.all(imgs.map((b) => norm(b)))
    console.log('ok')
  }
  const rightCells = LOOP.map((i) => cyc.right[i])
  const leftCells = await Promise.all(rightCells.map((b) => sharp(b).flop().png().toBuffer()))
  const rowStrip = async (cells) => sharp({ create: { width: CELL * 4, height: CELL, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(cells.map((input, i) => ({ input, left: i * CELL, top: 0 }))).png().toBuffer()
  const rows = [LOOP.map((i) => cyc.down[i]), leftCells, rightCells, LOOP.map((i) => cyc.up[i])]
  const rowBufs = await Promise.all(rows.map(rowStrip))
  const sheet = await sharp({ create: { width: CELL * 4, height: CELL * 4, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(rowBufs.map((input, i) => ({ input, top: i * CELL, left: 0 }))).png().toBuffer()
  writeFileSync(`${OUT}/${c.key}_dir.png`, sheet)
  writeFileSync(`${SC}/${c.key}_dir.png`, sheet) // copy for the preview
  console.log(`saved ${c.key}_dir.png`)
}

for (const c of CAST) { if (argOnly && c.key !== argOnly) continue; try { await buildOne(c) } catch (e) { console.log(`✗ ${c.key}: ${e.message}`) } }
console.log('\ndone.')
