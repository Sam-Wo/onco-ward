import { createRequire } from 'module'
const require = createRequire('C:/Users/SamWo/Desktop/projects/clonal/')
const sharp = require('sharp')
const fs = require('fs')
const BASE = 'C:/Users/SamWo/Desktop/projects/clonal/assets/sprites/'

const CELL = 64, SW = 48, SH = 56, X = (CELL - SW) / 2, BASE_Y = 8

// per-character leg-top (row where the shuffle split begins; set below the garment hem so coats don't detach)
const CHARS = [
  { name: 'npc_nurse', legTop: 40, lift: 2 },
  { name: 'npc_onc',   legTop: 42, lift: 2 },
  { name: 'npc_mum',   legTop: 40, lift: 2 },
]

// find the horizontal centre of the opaque feet band (bottom 8 rows) to split L/R legs
async function feetCentre(src) {
  const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const W = info.width, H = info.height
  let l = W, r = 0
  for (let y = H - 8; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] > 40) { if (x < l) l = x; if (x > r) r = x }
  return Math.round((l + r) / 2)
}

async function frame(src, legTop, split, { lLift = 0, rLift = 0 }) {
  const upper = await sharp(src).ensureAlpha().extract({ left: 0, top: 0, width: SW, height: legTop }).png().toBuffer()
  const legL = await sharp(src).ensureAlpha().extract({ left: 0, top: legTop, width: split, height: SH - legTop }).png().toBuffer()
  const legR = await sharp(src).ensureAlpha().extract({ left: split, top: legTop, width: SW - split, height: SH - legTop }).png().toBuffer()
  return sharp({ create: { width: CELL, height: CELL, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([
      { input: legL, left: X, top: BASE_Y + legTop - lLift },
      { input: legR, left: X + split, top: BASE_Y + legTop - rLift },
      { input: upper, left: X, top: BASE_Y },
    ]).png().toBuffer()
}

async function strip(name, legTop, lift) {
  const src = BASE + name + '.png'
  const split = await feetCentre(src)
  const fr = [
    await frame(src, legTop, split, {}),
    await frame(src, legTop, split, { rLift: lift }),
    await frame(src, legTop, split, {}),
    await frame(src, legTop, split, { lLift: lift }),
  ]
  const buf = await sharp({ create: { width: CELL * 4, height: CELL, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(fr.map((input, i) => ({ input, left: i * CELL, top: 0 }))).png().toBuffer()
  fs.writeFileSync(`${name}_walk_shuffle.png`, buf)
  console.log('built', name, 'split=' + split, 'legTop=' + legTop)
  return buf
}

// build all + a stacked upscaled preview (one row per character)
const rows = []
for (const c of CHARS) rows.push({ name: c.name, buf: await strip(c.name, c.legTop, c.lift) })
const Z = 5, rowW = CELL * 4 * Z, rowH = CELL * Z, pad = 20
const canvas = sharp({ create: { width: rowW + pad * 2, height: rows.length * (rowH + pad) + pad, channels: 4, background: { r: 38, g: 42, b: 50, alpha: 1 } } })
  .composite(await Promise.all(rows.map(async (r, i) => ({
    input: await sharp(r.buf).resize(rowW, rowH, { kernel: 'nearest' }).png().toBuffer(),
    left: pad, top: pad + i * (rowH + pad),
  }))))
fs.writeFileSync('shuffle_all_preview.png', await canvas.png().toBuffer())
console.log('wrote shuffle_all_preview.png (rows: nurse, onc, mum)')
