// strip-bg.mjs — make the baked-in flat background of a sprite PNG transparent.
// PixelLab's pixflux renders characters on an opaque dark square ("plain dark background" in the
// prompt); Phaser then draws that square behind the sprite. This flood-fills the background colour
// inward from the four corners and sets it to alpha 0, leaving the character (and any interior dark
// pixels like hair/shoes, which the flood can't reach) intact.
//
//   node tools/strip-bg.mjs                         # default sprite manifest
//   node tools/strip-bg.mjs assets/sprites/foo.png  # specific file(s)
//   node tools/strip-bg.mjs --tol 70 <file>         # looser colour tolerance
//
// Overwrites in place (git keeps the original). Pure-JS via pngjs — no native deps.

import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PNG } from 'pngjs'

const ROOT = resolve(import.meta.dirname, '..')
const argv = process.argv.slice(2)
const tolIdx = argv.indexOf('--tol')
const TOL = tolIdx >= 0 ? Number(argv[tolIdx + 1]) : 62
const files = argv.filter((a) => a.endsWith('.png'))
const MANIFEST = files.length ? files : ['assets/sprites/player.png', 'assets/sprites/npc_onc.png']

function strip(png, tol) {
  const { width: w, height: h, data } = png
  const at = (x, y) => (y * w + x) * 4
  // background reference = average of the four corners
  const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)]
  const bg = [0, 1, 2].map((k) => Math.round(corners.reduce((s, i) => s + data[i + k], 0) / 4))
  const near = (i) => {
    const dr = data[i] - bg[0], dg = data[i + 1] - bg[1], db = data[i + 2] - bg[2]
    return Math.sqrt(dr * dr + dg * dg + db * db) <= tol
  }
  const seen = new Uint8Array(w * h)
  const stack = []
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return
    const p = y * w + x
    if (seen[p]) return
    seen[p] = 1
    if (near(p * 4)) stack.push(p)
  }
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1) }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y) }
  let cleared = 0
  while (stack.length) {
    const p = stack.pop()
    data[p * 4 + 3] = 0 // transparent
    cleared++
    const x = p % w, y = (p / w) | 0
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1)
  }
  return cleared
}

for (const rel of MANIFEST) {
  const path = resolve(ROOT, rel)
  try {
    const png = PNG.sync.read(await readFile(path))
    const cleared = strip(png, TOL)
    await writeFile(path, PNG.sync.write(png))
    const pct = ((cleared / (png.width * png.height)) * 100).toFixed(0)
    console.log(`✓ ${rel} — cleared ${cleared}px (${pct}%) of background`)
  } catch (e) {
    console.log(`✗ ${rel} — ${e.message}`)
  }
}
