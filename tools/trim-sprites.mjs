// trim-sprites.mjs — crop the fully-transparent margins off a sprite PNG so its bounding box tightly
// fits the visible content. The cold-open props (PixelLab, noBg) carry transparent padding; because the
// ride anchors every prop at origin (0.5, 1), that bottom padding placed the "ground" well below the
// visible base, so trees/houses looked like they floated above their shadow. Trimming makes
// origin-bottom == the visible base, so the shadow sits flush.
//
//   node tools/trim-sprites.mjs assets/sprites/cx_tree_a.png ...   # specific files
//   node tools/trim-sprites.mjs --cx                               # all cold-open cx_* props
//
// Overwrites in place. Pure-JS via pngjs.

import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PNG } from 'pngjs'

const ROOT = resolve(import.meta.dirname, '..')
const ALPHA_MIN = 8

const CX = ['cx_tree_a', 'cx_tree_b', 'cx_lamp', 'cx_house', 'cx_house_b', 'cx_house_c', 'cx_shop', 'cx_bench', 'cx_bush', 'cx_flowers', 'cx_mtn_a', 'cx_mtn_b', 'cx_dog'].map(
  (k) => `assets/sprites/${k}.png`,
)

const argv = process.argv.slice(2)
const files = argv.includes('--cx') ? CX : argv.filter((a) => a.endsWith('.png'))

function trim(png) {
  const { width: w, height: h, data } = png
  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > ALPHA_MIN) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return null // fully transparent
  const nw = maxX - minX + 1
  const nh = maxY - minY + 1
  if (nw === w && nh === h) return { png, cropped: false }
  const out = new PNG({ width: nw, height: nh })
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const si = ((y + minY) * w + (x + minX)) * 4
      const di = (y * nw + x) * 4
      out.data[di] = data[si]
      out.data[di + 1] = data[si + 1]
      out.data[di + 2] = data[si + 2]
      out.data[di + 3] = data[si + 3]
    }
  }
  return { png: out, cropped: true, w: nw, h: nh, ow: w, oh: h }
}

for (const rel of files) {
  const path = resolve(ROOT, rel)
  try {
    const png = PNG.sync.read(await readFile(path))
    const r = trim(png)
    if (!r) {
      console.log(`· ${rel} — fully transparent, skipped`)
      continue
    }
    if (!r.cropped) {
      console.log(`· ${rel} — already tight`)
      continue
    }
    await writeFile(path, PNG.sync.write(r.png))
    console.log(`✓ ${rel} — ${r.ow}x${r.oh} → ${r.w}x${r.h}`)
  } catch (e) {
    console.log(`✗ ${rel} — ${e.message}`)
  }
}
