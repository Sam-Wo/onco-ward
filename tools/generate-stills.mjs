// generate-stills.mjs — STILLS ONLY, several proportion variants, for picking the base body before we
// touch motion. No animation here (motion is where the glitching lived). For each variant we take the
// 4-direction character's south/east/north and derive WEST = mirror(EAST), so left/right are guaranteed
// identical-but-mirrored (the thing that was wrong before).
//
//   node tools/generate-stills.mjs
//
// Output: scratchpad/stills-options.html (labelled comparison to publish) + scratchpad/_stills/*.png.
// PIXELLAB_SECRET from .env.

import { resolve } from 'node:path'
import { writeFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'module'
const require = createRequire(resolve(import.meta.dirname, '..') + '/')
const sharp = require('sharp')

const ROOT = resolve(import.meta.dirname, '..')
try { process.loadEnvFile(resolve(ROOT, '.env')) } catch {}
const KEY = process.env.PIXELLAB_SECRET
if (!KEY) { console.error('no PIXELLAB_SECRET'); process.exit(1) }
const V2 = 'https://api.pixellab.ai/v2'
const CELL = 64
const SCRATCH = 'C:/Users/SamWo/AppData/Local/Temp/claude/C--Users-SamWo-Desktop-projects-clonal/9bd3f4ab-3064-4a6c-94a2-2d7cbba727b8/scratchpad'
mkdirSync(`${SCRATCH}/_stills`, { recursive: true })

// Body the user already chose (realistic_female); vary only the HEAD/hair to fix "something off about the
// head". Each variant overrides the hair description (and one tries a smaller custom head_size). Bad
// enums/values just drop out (per-variant try/catch), so the experimental custom one is safe to include.
const BASE = 'a woman oncologist doctor in an open white lab coat over teal scrubs, a stethoscope around her neck, fair skin, arms resting naturally at her sides, natural adult body proportions'
const VARIANTS = [
  { name: 'A_bob_current', desc: BASE + ', a neat short chin-length dark brown bob', proportions: { type: 'preset', name: 'realistic_female' } },
  { name: 'B_bob_smallhead', desc: BASE + ', a neat short chin-length dark brown bob', proportions: { type: 'custom', head_size: 0.82 } },
  { name: 'C_lowbun', desc: BASE + ', dark brown hair pulled back in a neat low bun', proportions: { type: 'preset', name: 'realistic_female' } },
  { name: 'D_pixie', desc: BASE + ', a short neat dark brown pixie cut', proportions: { type: 'preset', name: 'realistic_female' } },
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const auth = { Authorization: `Bearer ${KEY}` }

async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`${res.status}: ${(await res.text()).slice(0, 300)}`)
  return res.json()
}
async function get(url) {
  const res = await fetch(url, { headers: auth })
  if (!res.ok) throw new Error(`GET ${res.status}`)
  return res.json()
}
async function pollJob(id, tries = 80) {
  for (let i = 0; i < tries; i++) {
    const j = await get(`${V2}/background-jobs/${id}`)
    if (j.status === 'completed' || j.status === 'success') return
    if (j.status === 'failed' || j.last_response?.type === 'error') throw new Error(j.last_response?.error || 'failed')
    await sleep(3000)
  }
  throw new Error('timeout')
}
// fetch a rotation png, normalize to CELLxCELL bottom-aligned. optional flop = mirror for left.
async function norm(url, flop = false) {
  const res = await fetch(url); if (!res.ok) throw new Error('img ' + res.status)
  let img = sharp(Buffer.from(await res.arrayBuffer())).ensureAlpha()
  if (flop) img = sharp(await img.flop().png().toBuffer()).ensureAlpha()
  return img.resize(CELL, CELL, { fit: 'contain', position: 'bottom', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
}

async function variant(v) {
  process.stdout.write(`… ${v.name} `)
  const body = { description: v.desc, image_size: { width: CELL, height: CELL }, view: 'low top-down', outline: 'single color black outline', shading: 'medium shading', detail: 'medium detail' }
  if (v.proportions) body.proportions = v.proportions
  const start = await post(`${V2}/create-character-with-4-directions`, body)
  await pollJob(start.background_job_id)
  const char = await get(`${V2}/characters/${start.character_id}`)
  const u = char.rotation_urls
  const down = await norm(u.south)
  const right = await norm(u.east)
  const left = await norm(u.east, true)   // mirror of right → guaranteed symmetric
  const up = await norm(u.north)
  const dirs = { down, left, right, up }
  for (const [d, buf] of Object.entries(dirs)) writeFileSync(`${SCRATCH}/_stills/${v.name.replace(/\W+/g, '_')}_${d}.png`, buf)
  console.log('ok')
  return { name: v.name, dirs }
}

const results = []
for (const v of VARIANTS) { try { results.push(await variant(v)) } catch (e) { console.log(`✗ ${v.name}: ${e.message}`) } }

// build labelled comparison HTML (stills only)
const S = 5
const b64 = (buf) => 'data:image/png;base64,' + buf.toString('base64')
const cellImg = (buf) => `<img width="${CELL * S}" height="${CELL * S}" style="image-rendering:pixelated" src="${b64(buf)}">`
const rows = results.map((r) => `
  <div class="vrow">
    <div class="vname">${r.name}</div>
    <div class="dirs">
      ${['down', 'left', 'right', 'up'].map((d) => `<div class="fig">${cellImg(r.dirs[d])}<span>${d}</span></div>`).join('')}
    </div>
  </div>`).join('')
const html = `<title>Onco-Ward doctor stills - pick a body</title>
<style>
 body{margin:0;background:#0f131a;color:#e8edf4;font-family:ui-sans-serif,system-ui,Segoe UI,sans-serif}
 .wrap{max-width:1180px;margin:0 auto;padding:26px 20px 60px}
 h1{font-size:20px;margin:0 0 4px} .sub{color:#8b97a8;font-size:13px;margin:0 0 26px}
 .vrow{background:#161c26;border:1px solid #232c3a;border-radius:12px;padding:14px 18px;margin-bottom:18px}
 .vname{font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#5fd0c0;margin-bottom:12px;font-weight:600}
 .dirs{display:flex;gap:26px;flex-wrap:wrap}
 .fig{display:flex;flex-direction:column;align-items:center;gap:7px}
 .fig span{font-size:11px;color:#6f7c8e;letter-spacing:.5px}
 .note{color:#8b97a8;font-size:13px;line-height:1.6;border-top:1px solid #232c3a;padding-top:16px;margin-top:8px}
</style>
<div class="wrap">
 <h1>Doctor &mdash; 4-direction stills (no motion yet)</h1>
 <p class="sub">Pick the body that reads best &mdash; watch arm length + overall proportions. <b>left</b> is a mirror of <b>right</b> by construction, so they match exactly.</p>
 ${rows}
 <p class="note">Once you pick one, that still becomes the base for the walk &mdash; either PixelLab skeleton animation (defined poses, can't glitch) or engine-driven step + bob.</p>
</div>`
writeFileSync(`${SCRATCH}/stills-options.html`, html)
console.log(`\nwrote stills-options.html (${results.length} variants)`)
