// optimize-assets.mjs — emit a .webp beside every large PNG so first-load is a fraction of the size.
// The big art (backgrounds, histology, radiology) is what bloats the build; WebP cuts it ~60–75%
// with no visible loss. The PNGs stay as the source of truth (the art tools regenerate PNG), and the
// Boot loader prefers the .webp sibling automatically — so this is a safe, re-runnable optimisation.
//
//   node tools/optimize-assets.mjs          # convert backgrounds/histology/imaging PNGs → .webp
//   node tools/optimize-assets.mjs --all     # also convert sprites/tiles/props (lossless, alpha-safe)
//
// Re-run after regenerating any art (e.g. after tools/generate-backgrounds.mjs). Requires `sharp`.

import { readdir, stat } from 'node:fs/promises'
import { resolve, join, extname } from 'node:path'
import sharp from 'sharp'

const ROOT = resolve(import.meta.dirname, '..')
const all = process.argv.includes('--all')

// dirs of large, non-transparent art → lossy WebP (high quality). Sprites/tiles/props have hard-edged
// alpha, so only touch them with --all, and there use near-lossless to protect the pixel edges.
const LOSSY = ['assets/backgrounds', 'assets/histology', 'assets/imaging']
const ALPHA = ['assets/sprites', 'assets/tiles', 'assets/props']

async function pngsIn(rel) {
  const dir = resolve(ROOT, rel)
  try {
    return (await readdir(dir)).filter((f) => extname(f).toLowerCase() === '.png').map((f) => join(dir, f))
  } catch {
    return []
  }
}

async function convert(file, opts) {
  const out = file.replace(/\.png$/i, '.webp')
  const before = (await stat(file)).size
  await sharp(file).webp(opts).toFile(out)
  const after = (await stat(out)).size
  return { name: file.split(/[\\/]/).pop(), before, after }
}

let pngBytes = 0
let webpBytes = 0
const rows = []
for (const dir of LOSSY) for (const f of await pngsIn(dir)) rows.push(await convert(f, { quality: 85, effort: 6 }))
if (all) for (const dir of ALPHA) for (const f of await pngsIn(dir)) rows.push(await convert(f, { nearLossless: true, effort: 6 }))

for (const r of rows) {
  pngBytes += r.before
  webpBytes += r.after
  console.log(`  ${r.name.padEnd(26)} ${(r.before / 1024).toFixed(0).padStart(6)} KB → ${(r.after / 1024).toFixed(0).padStart(6)} KB  (${Math.round((1 - r.after / r.before) * 100)}% smaller)`)
}
console.log(`\n${rows.length} images:  ${(pngBytes / 1e6).toFixed(1)} MB PNG → ${(webpBytes / 1e6).toFixed(1)} MB WebP  (saved ${(((pngBytes - webpBytes) / pngBytes) * 100).toFixed(0)}%)`)
