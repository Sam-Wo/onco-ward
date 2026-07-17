// generate-walks.mjs — real frame-based WALK cycles via PixelLab /animate-with-text.
// Unlike independent text-to-image frames (which come out inconsistent — the old hand-drawn strips faced
// different ways with arms flung out), animate-with-text takes the character's OWN sprite as a reference
// and generates an on-model 4-frame walk where the legs actually step.
//
//   node tools/generate-walks.mjs            # all
//   node tools/generate-walks.mjs --only player
//
// Output: assets/sprites/<key>_walk.png — a horizontal strip of 64x64 frames (WALK_CELL in Boot). Add the
// key to Boot's WALK_SHEETS to enable it. PIXELLAB_SECRET comes from .env.
//
// Note: one of the four frames often shows a slight body turn (the model's read of a mid-stride weight
// shift); it reads fine at 8fps. Re-run to reroll (vary the seed) if a strip comes out off-model.
import { resolve, dirname } from 'node:path'
import { createRequire } from 'module'
const require = createRequire(resolve(import.meta.dirname, '..') + '/')
const sharp = require('sharp')

const ROOT = resolve(import.meta.dirname, '..')
try { process.loadEnvFile(resolve(ROOT, '.env')) } catch {}
const KEY = process.env.PIXELLAB_SECRET
const onlyIdx = process.argv.indexOf('--only')
const only = onlyIdx >= 0 ? process.argv[onlyIdx + 1] : null

// [key, source sprite, character description]. The reference keeps each walk on-model.
const CHARS = [
  ['player', 'assets/sprites/player.png', 'a woman oncologist in an open white coat over teal scrubs, short dark brown bob, a stethoscope, small head and long legs'],
  ['npc_nurse', 'assets/sprites/npc_nurse.png', 'a senior charge nurse woman in navy-blue scrubs with a lanyard, neat tied-back dark hair, small head'],
  ['npc_onc', 'assets/sprites/npc_onc.png', 'a senior oncologist man with warm dark brown skin and short black hair, an open white coat over slate-blue scrubs, a stethoscope, small head and long legs'],
]

async function ref64(srcPath) {
  const buf = await sharp(resolve(ROOT, srcPath)).ensureAlpha().toBuffer()
  const m = await sharp(buf).metadata()
  const left = Math.max(0, Math.round((64 - m.width) / 2))
  const top = Math.max(0, 64 - m.height - 2)
  return (await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: buf, left, top }]).png().toBuffer()).toString('base64')
}

async function animate(description, ref) {
  const body = {
    description,
    action: 'walking forward toward the camera, staying front-facing, legs stepping',
    image_size: { width: 64, height: 64 },
    reference_image: { type: 'base64', base64: ref },
    view: 'low top-down',
    direction: 'south',
    n_frames: 4,
    image_guidance_scale: 4.0,
    text_guidance_scale: 7,
    negative_description: 'turning sideways, rotating, side profile, back view, twisting',
    seed: 11,
  }
  const res = await fetch('https://api.pixellab.ai/v1/animate-with-text', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` }, body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`PixelLab ${res.status}: ${(await res.text()).slice(0, 400)}`)
  const json = await res.json()
  return (json.images ?? json.image).map((im) => Buffer.from(im.base64 ?? im, 'base64'))
}

for (const [key, src, desc] of CHARS) {
  if (only && key !== only) continue
  try {
    process.stdout.write(`… animate ${key} `)
    const frames = await animate(desc, await ref64(src))
    const out = resolve(ROOT, `assets/sprites/${key}_walk.png`)
    await sharp({ create: { width: 64 * frames.length, height: 64, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(frames.map((f, i) => ({ input: f, left: i * 64, top: 0 }))).png().toFile(out)
    console.log(`✓ ${frames.length} frames -> ${key}_walk.png`)
  } catch (e) { console.log(`✗ ${e.message}`) }
}
void dirname
console.log('done')
