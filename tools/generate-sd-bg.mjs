// generate-sd-bg.mjs - EXPERIMENT: pulled-back, style-locked backgrounds via FLUX on Replicate.
// The point Imagen can't do: a fixed model + seed = reproducible, cohesive output. FLUX is far more
// coherent at this than SDXL (which is weak at pixel art). Two modes:
//   txt2img  - fresh generation from the prompt (new layout, pulled-back, in-style)
//   img2img  - re-render one of our CURRENT backgrounds (keeps its bones + palette) at prompt_strength
//
//   node tools/generate-sd-bg.mjs --room bg_lobby --mode both
//
// Writes to assets/backgrounds/_sd/<room>_<mode>.png (SEPARATE - never touches the live art).
// replicate_API_KEY from .env. flux-dev ~ $0.025/image.
import { resolve, dirname } from 'node:path'
import { writeFile, mkdir, readFile } from 'node:fs/promises'
const ROOT = resolve(import.meta.dirname, '..')
process.loadEnvFile(resolve(ROOT, '.env'))
const KEY = process.env.replicate_API_KEY
if (!KEY) { console.error('no replicate_API_KEY in .env'); process.exit(1) }
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i >= 0 ? process.argv[i + 1] : d }
const MODEL = arg('model', 'black-forest-labs/flux-dev-lora') // flux-dev alone renders smooth, not pixel
const LORA = arg('lora', 'strangerzonehf/Flux-Pixel-Background-LoRA') // FLUX pixel-art BACKGROUND LoRA
const TRIGGER = arg('trigger', 'Pixel Background') // its trigger phrase
const room = arg('room', 'bg_lobby')
const mode = arg('mode', 'txt2img')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Locked style + framing. Same palette/warmth as the current backgrounds, but explicitly pulled-back with
// SMALL furniture so a small character reads cosy (Stardew-style), and crisp pixel clusters.
const STYLE =
  'cozy hand-painted pixel art, warm and inviting, Stardew-Valley style, clean crisp pixel clusters and no ' +
  'dithering, soft muted-warm palette of warm cream, oatmeal, honey wood, walnut brown, soft teal, sage ' +
  'green, sky blue, mint-grey; soft even top-left lighting with gentle long shadows, low contrast'
const FRAMING =
  'seen from a WIDE, high, pulled-back top-down three-quarter view from far away, so the room is LARGE and ' +
  'spacious and the furniture is SMALL, modest and low with a big expanse of open floor; a roomy scene, not ' +
  'a close-up; completely empty with no people; full-bleed, wide 16:9'
const SUBJECT = {
  bg_lobby: 'a welcoming hospital entrance lobby: a small curved reception desk against the back wall, a few small waiting chairs, potted plants, glass entrance doors, a wall clock and a directory board, pale mint-grey tiled floor',
  bg_corridor: 'a warm hospital corridor: a row of small wooden department doors along the back wall with small nature pictures and potted plants between them, pale mint-grey tiled floor',
}

async function runFlux(input) {
  let res, pred
  for (let a = 0; a < 8; a++) {
    res = await fetch(`https://api.replicate.com/v1/models/${MODEL}/predictions`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', Prefer: 'wait' },
      body: JSON.stringify({ input }),
    })
    pred = await res.json()
    if (res.status === 429) { await sleep(((pred.retry_after || 8) + 1) * 1000); continue } // throttled under $5 credit
    break
  }
  if (!res.ok) throw new Error(`${res.status}: ${JSON.stringify(pred).slice(0, 300)}`)
  while (!['succeeded', 'failed', 'canceled'].includes(pred.status)) {
    await sleep(2000)
    pred = await (await fetch(pred.urls.get, { headers: { Authorization: 'Bearer ' + KEY } })).json()
  }
  if (pred.status !== 'succeeded') throw new Error('prediction ' + pred.status + ': ' + JSON.stringify(pred.error))
  const url = Array.isArray(pred.output) ? pred.output[0] : pred.output
  const buf = Buffer.from(await (await fetch(url)).arrayBuffer())
  return { buf, cost: pred.metrics?.predict_time }
}

const prompt = `${TRIGGER}. ${STYLE}. SUBJECT: ${SUBJECT[room] || SUBJECT.bg_lobby}. ${FRAMING}`
const base = { prompt, aspect_ratio: '16:9', output_format: 'png', num_inference_steps: 30, guidance: 3, seed: 7, lora_weights: LORA, lora_scale: 1.0 }
const modes = mode === 'both' ? ['txt2img', 'img2img'] : [mode]

for (const m of modes) {
  process.stdout.write(`… flux ${room} ${m} `)
  const input = { ...base }
  if (m === 'img2img') {
    const png = await readFile(resolve(ROOT, `assets/backgrounds/${room}.png`))
    input.image = `data:image/png;base64,${png.toString('base64')}`
    input.prompt_strength = 0.72 // keep some of the current bones + palette, re-render the rest
  }
  try {
    const { buf, cost } = await runFlux(input)
    const out = resolve(ROOT, `assets/backgrounds/_sd/${room}_${m}.png`)
    await mkdir(dirname(out), { recursive: true })
    await writeFile(out, buf)
    console.log(`✓ (${(buf.length / 1024).toFixed(0)} KB, ${cost?.toFixed(1)}s)`)
  } catch (e) { console.log(`✗ ${e.message}`) }
}
console.log('done -> assets/backgrounds/_sd/')
