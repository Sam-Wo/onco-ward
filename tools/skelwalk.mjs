// skelwalk.mjs — walk cycles via PixelLab /estimate-skeleton + /animate-with-skeleton.
// We anchor to the character's REAL joints (estimate) then offset legs/arms into a 3-key walk
// (contact - pass - contact). Poses are ours, so frames can't tear/glitch like animate-with-text did.
//
//   node tools/skelwalk.mjs --test right calm      # one direction, view a strip
//   node tools/skelwalk.mjs --build               # full: down/right/up x {calm,lively}, left=mirror(right)
//
// Reads scratchpad/_stills/realistic_female_<dir>.png. PIXELLAB_SECRET from .env.

import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRequire } from 'module'
const require = createRequire(resolve(import.meta.dirname, '..') + '/')
const sharp = require('sharp')
process.loadEnvFile(resolve(import.meta.dirname, '..', '.env'))
const KEY = process.env.PIXELLAB_SECRET
const V1 = 'https://api.pixellab.ai/v1'
const CELL = 64
const SC = 'C:/Users/SamWo/AppData/Local/Temp/claude/C--Users-SamWo-Desktop-projects-clonal/9bd3f4ab-3064-4a6c-94a2-2d7cbba727b8/scratchpad'
const auth = { Authorization: `Bearer ${KEY}` }

async function post(path, body) {
  const res = await fetch(`${V1}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`${path} ${res.status}: ${(await res.text()).slice(0, 300)}`)
  return res.json()
}
const stillB64 = (dir) => readFileSync(`${SC}/_stills/realistic_female_${dir}.png`).toString('base64')

async function restPose(dir) {
  const j = await post('estimate-skeleton', { image: { type: 'base64', base64: stillB64(dir) } })
  const m = {}
  for (const k of j.keypoints) m[k.label] = { x: +k.x, y: +k.y, z_index: Math.round(k.z_index ?? 0) }
  return m
}

// Build the 3 walk frames from a rest pose. `axis` = which way "forward" swings the legs:
//  side view -> horizontal (x); front/back -> a small vertical foot-lift. `amp` scales the stride.
function walkFrames(rest, { axis, amp, armAmp }) {
  const labels = Object.keys(rest)
  const clone = (bodyDy = 0, per = {}) => labels.map((L) => {
    const p = rest[L], d = per[L] || {}
    return { label: L, x: p.x + (d.dx || 0), y: p.y + (d.dy || 0) + bodyDy, z_index: p.z_index }
  })
  if (axis === 'x') {
    // side stride: forward foot +x, back foot -x, arms counter-swing
    const A = amp, K = amp * 0.5, AR = armAmp, EL = armAmp * 0.5
    const contact = (s) => ({
      'RIGHT LEG': { dx: s * A }, 'RIGHT KNEE': { dx: s * K },
      'LEFT LEG': { dx: -s * A }, 'LEFT KNEE': { dx: -s * K },
      'RIGHT ARM': { dx: -s * AR }, 'RIGHT ELBOW': { dx: -s * EL },
      'LEFT ARM': { dx: s * AR }, 'LEFT ELBOW': { dx: s * EL },
    })
    return [clone(0.01, contact(1)), clone(-0.02, {}), clone(0.01, contact(-1))] // contactR, pass(up), contactL
  }
  // front/back: alternate a gentle in-place foot-lift only. NO lateral kick - the sideways splay looked
  // silly on the back view (legs swinging out to the sides).
  const L = amp * 0.7
  const step = (which) => which > 0
    ? { 'RIGHT LEG': { dy: -L }, 'RIGHT KNEE': { dy: -L * 0.5 }, 'LEFT ARM': { dy: -armAmp * 0.35 } }
    : { 'LEFT LEG': { dy: -L }, 'LEFT KNEE': { dy: -L * 0.5 }, 'RIGHT ARM': { dy: -armAmp * 0.35 } }
  return [clone(0.008, step(1)), clone(-0.012, {}), clone(0.008, step(-1))]
}

async function animate(dir, direction, frames) {
  const j = await post('animate-with-skeleton', {
    view: 'low top-down', direction, image_size: { width: CELL, height: CELL },
    reference_image: { type: 'base64', base64: stillB64(dir) },
    skeleton_keypoints: frames, guidance_scale: 4.0, seed: 7,
  })
  return j.images.map((im) => Buffer.from((im.base64 ?? im).replace(/^data:image\/\w+;base64,/, ''), 'base64'))
}

// Trim near-white render specks on hair/feet WITHOUT punching holes in the coat. A light pixel is
// removed only if it (a) borders empty space (an outer edge speck) AND (b) has few light neighbours.
// Interior coat pixels never border transparency, so they're never touched → no black holes.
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
      if (light(j)) n++
      else if (clear(j)) edge = true
    }
    if (edge && n <= 2) out[i + 3] = 0 // edge speck only; interior coat is safe
  }
  return sharp(out, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer()
}

const norm = async (buf, flop = false) => {
  let s = sharp(buf).ensureAlpha()
  const resized = await (flop ? s.flop() : s).resize(CELL, CELL, { fit: 'contain', position: 'bottom', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
  return despeckle(resized)
}

const PRESETS = { calm: { amp: 0.10, armAmp: 0.06 }, lively: { amp: 0.17, armAmp: 0.11 } }
const DIRMAP = { down: 'south', right: 'east', up: 'north' }

const args = process.argv.slice(2)
if (args[0] === '--test') {
  const dir = args[1] || 'right', preset = args[2] || 'calm'
  const rest = await restPose(dir)
  const axis = dir === 'right' ? 'x' : 'yfront'
  const frames = walkFrames(rest, { axis: dir === 'right' ? 'x' : 'front', ...PRESETS[preset] })
  const imgs = await animate(dir, DIRMAP[dir], frames)
  const cells = await Promise.all([0, 1, 2, 1].map((i) => norm(imgs[i])))  // loop order
  const strip = await sharp({ create: { width: CELL * 4, height: CELL, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(cells.map((input, i) => ({ input, left: i * CELL, top: 0 }))).png().toBuffer()
  const Z = 6
  await sharp(await sharp(strip).resize(CELL * 4 * Z, CELL * Z, { kernel: 'nearest' }).png().toBuffer())
    .flatten({ background: { r: 30, g: 34, b: 42 } }).png().toFile(`${SC}/skeltest_${dir}_${preset}.png`)
  console.log(`wrote skeltest_${dir}_${preset}.png (frames ${imgs.length})`)
  void axis
}

if (args[0] === '--build') {
  const DIRS = ['down', 'right', 'up']
  const LOOP = [0, 1, 2, 1] // contactR, pass, contactL, pass
  const rests = {}
  for (const d of DIRS) { process.stdout.write(`… estimate ${d} `); rests[d] = await restPose(d); console.log('ok') }

  const flop = (buf) => sharp(buf).flop().png().toBuffer()
  const rowStrip = async (cells) => sharp({ create: { width: CELL * 4, height: CELL, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(cells.map((input, i) => ({ input, left: i * CELL, top: 0 }))).png().toBuffer()

  const sheets = {}
  const presets = args[1] ? [args[1]] : ['calm', 'lively']
  for (const preset of presets) {
    const cyc = {}
    for (const d of DIRS) {
      process.stdout.write(`… ${preset} walk ${d} `)
      const frames = walkFrames(rests[d], { axis: d === 'right' ? 'x' : 'front', ...PRESETS[preset] })
      const imgs = await animate(d, DIRMAP[d], frames)
      cyc[d] = await Promise.all(imgs.map((b) => norm(b))) // 3 normalized frames
      console.log('ok')
    }
    // rows: down, left(=mirror right), right, up ; each a 4-frame loop
    const rightCells = LOOP.map((i) => cyc.right[i])
    const leftCells = await Promise.all(rightCells.map(flop))
    const rows = [
      LOOP.map((i) => cyc.down[i]),
      leftCells,
      rightCells,
      LOOP.map((i) => cyc.up[i]),
    ]
    const rowBufs = await Promise.all(rows.map(rowStrip))
    const sheet = await sharp({ create: { width: CELL * 4, height: CELL * 4, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(rowBufs.map((input, i) => ({ input, top: i * CELL, left: 0 }))).png().toBuffer()
    writeFileSync(`${SC}/player_dir_${preset}.png`, sheet)
    sheets[preset] = sheet
    console.log(`saved player_dir_${preset}.png`)
  }

  // animated before/after-style preview of both options
  const S = 4, C = CELL * S, SHEET = 256 * S
  const uri = (b) => 'data:image/png;base64,' + b.toString('base64')
  const cell = (u, row) => `<div class="cell" style="background-image:url(${u});background-size:${SHEET}px ${SHEET}px;background-position-y:-${row * C}px"></div>`
  const opt = (name, u) => `<div class="panel"><h2>${name}</h2><div class="stage">` +
    ['down', 'left', 'right', 'up'].map((d, i) => `<div class="fig">${cell(u, i)}<span>${d}</span></div>`).join('') + `</div></div>`
  const LABELS = { calm: 'Option A &middot; calm clinical', lively: 'Option B &middot; livelier stride' }
  const panels = presets.map((p) => opt(LABELS[p] || p, uri(sheets[p]))).join('')
  const html = `<title>Onco-Ward walk - skeleton animation</title>
<style>
 :root{--dur:.62s}
 body{margin:0;background:#0f131a;color:#e8edf4;font-family:ui-sans-serif,system-ui,Segoe UI,sans-serif}
 .wrap{max-width:1000px;margin:0 auto;padding:26px 20px 60px}
 h1{font-size:20px;margin:0 0 4px} .sub{color:#8b97a8;font-size:13px;margin:0 0 20px}
 .controls{display:flex;gap:18px;align-items:center;margin:0 0 24px;color:#8b97a8;font-size:13px}
 button{background:#243043;color:#e8edf4;border:1px solid #33415a;border-radius:8px;padding:6px 14px;cursor:pointer}
 .panel{background:#161c26;border:1px solid #25402f;border-radius:12px;padding:16px 20px;margin-bottom:20px}
 .panel h2{font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#5fd0c0;margin:0 0 14px;font-weight:600}
 .stage{display:flex;gap:26px;flex-wrap:wrap}
 .fig{display:flex;flex-direction:column;align-items:center;gap:7px}
 .fig span{font-size:11px;color:#6f7c8e}
 .cell{width:${C}px;height:${C}px;image-rendering:pixelated;background-repeat:no-repeat;animation:walk var(--dur) steps(4) infinite}
 @keyframes walk{from{background-position-x:0}to{background-position-x:-${SHEET}px}}
 .paused .cell{animation-play-state:paused}
</style>
<div class="wrap" id="root">
 <h1>Doctor walk &mdash; skeleton animation (two stride options)</h1>
 <p class="sub">Poses defined by us, rendered on the real body &mdash; on-model, no glitching. Left is mirrored from right.</p>
 <div class="controls"><button id="pause">Pause</button><label>speed <input id="spd" type="range" min="260" max="1100" value="620"></label></div>
 ${panels}
</div>
<script>
 var root=document.getElementById('root'),b=document.getElementById('pause'),s=document.getElementById('spd');
 b.onclick=function(){root.classList.toggle('paused');b.textContent=root.classList.contains('paused')?'Play':'Pause'};
 s.oninput=function(){document.documentElement.style.setProperty('--dur',(s.value/1000)+'s')};
</script>`
  writeFileSync(`${SC}/walk-options.html`, html)
  console.log('\nwrote walk-options.html')
}
