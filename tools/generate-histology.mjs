// generate-histology.mjs — realistic H&E / IHC photomicrographs via Google Imagen. Histology is
// photographic (not pixel art), so this routes to Imagen, unlike the sprite pipeline which uses
// PixelLab. Output PNGs land in assets/histology/ and are annotated in-engine (the labels are
// authored, so teaching points stay correct even if the raw image is only "realistic-ish").
//
//   node tools/generate-histology.mjs --list        # show the manifest
//   node tools/generate-histology.mjs               # generate all missing
//   node tools/generate-histology.mjs --only ihc_her2_3plus --force
//   node tools/generate-histology.mjs --fast        # cheaper Imagen 4 Fast drafts
//
// GEMINI_API_KEY comes from .env (Google AI Studio; Imagen is billed ~$0.02–0.04/image).

import { mkdir, writeFile, access } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
try { process.loadEnvFile(resolve(ROOT, '.env')) } catch {}

const args = {
  only: null,
  force: process.argv.includes('--force'),
  list: process.argv.includes('--list'),
  fast: process.argv.includes('--fast'),
}
const onlyIdx = process.argv.indexOf('--only')
if (onlyIdx >= 0) args.only = process.argv[onlyIdx + 1].split(',').map((s) => s.trim())

// Shared realism scaffolding — concrete, well-specified histology cues keep Imagen on the rails
// (vague prompts drift into abstract art). NB: do NOT append a "negative"/"avoid" clause to the
// prompt — the :predict endpoint has no negative field, so it becomes image content and the model
// literally renders the forbidden words as text. A concrete prompt is the only reliable defence.
const STYLE =
  'high-resolution brightfield microscopy histopathology photomicrograph, 20x magnification, ' +
  'sharp focus, even illumination, realistic medical-textbook quality, glass-slide tissue section'

const ASSETS = [
  {
    // Lesson learned: a forceful COLOUR-DOMINANT prompt is what makes Imagen actually paint the
    // brown DAB membrane (a "score 3+ / complete membranous staining" prompt renders as a plain
    // negative). Lead with the colour, describe it as the dominant colour of the whole field.
    key: 'ihc_her2_3plus',
    aspect: '4:3',
    path: 'assets/histology/ihc_her2_3plus.png',
    prompt:
      'HER2 IHC 3+ breast cancer. The IMAGE IS DOMINATED BY DARK COFFEE-BROWN colour: every tumour ' +
      'cell is outlined by a thick, continuous, chocolate-brown (DAB chromogen) cell membrane, forming ' +
      'a bold dark-brown honeycomb / chicken-wire mesh across the whole field. Small pale blue nuclei ' +
      'sit inside the brown-rimmed cells. Brown is by far the most prominent colour, not blue',
  },
  {
    key: 'ihc_her2_0',
    aspect: '4:3',
    path: 'assets/histology/ihc_her2_0.png',
    prompt:
      'HER2 immunohistochemistry scored 0 negative: NO brown membrane staining anywhere, only ' +
      'soft blue haematoxylin counterstained nuclei on a pale near-colourless tissue background, ' +
      'normal breast ductal epithelium, clean and faint',
  },
  {
    key: 'he_breast_carcinoma',
    aspect: '4:3',
    path: 'assets/histology/he_breast_carcinoma.png',
    prompt:
      'H&E (haematoxylin and eosin) stained section of invasive ductal carcinoma of the breast: ' +
      'pink eosinophilic cytoplasm and stroma, dark blue-purple haematoxylin nuclei, irregular ' +
      'infiltrating nests and cords of pleomorphic malignant cells with enlarged nuclei and ' +
      'occasional mitoses, desmoplastic stroma',
  },
  {
    // A blood smear is NOT a tissue section — it needs its own style (dispersed cells, Giemsa).
    // Colour-dominant again: a pink red-cell sea studded with big deep-purple-nucleated blasts.
    key: 'smear_ball',
    aspect: '4:3',
    path: 'assets/histology/smear_ball.png',
    style:
      'high-resolution brightfield microscopy of a Wright-Giemsa stained peripheral blood smear, ' +
      'oil-immersion high magnification, sharp focus, a thin monolayer of dispersed individual blood ' +
      'cells spread on a glass slide, realistic haematology-atlas quality',
    prompt:
      'Peripheral blood smear of B-cell acute lymphoblastic leukaemia (B-ALL). The background is a ' +
      'SEA OF PALE SALMON-PINK red blood cells (small biconcave discs with a pale centre), and scattered ' +
      'across it are many LARGE LEUKAEMIC LYMPHOBLASTS: each blast is a big round cell almost entirely ' +
      'filled by a single DEEP PURPLE-VIOLET nucleus (very high nuclear-to-cytoplasmic ratio) with fine ' +
      'smooth chromatin and only a thin rim of pale blue-grey cytoplasm. The bold deep-purple blast ' +
      'nuclei stand out dramatically against the salmon-pink red-cell background',
  },
  {
    // Radiology, not microscopy — its own greyscale style. Realism cues: circular limb cross-section,
    // central bone, a discrete mass. Keeping it a clean axial slice stops Imagen drifting to a full-body render.
    key: 'mri_sarcoma',
    aspect: '1:1',
    path: 'assets/imaging/mri_sarcoma.png',
    style:
      'axial T1-weighted contrast-enhanced MRI scan, greyscale black-and-white medical radiology cross-section, ' +
      'high detail, sharp, radiology PACS viewer, pure black background around the body',
    prompt:
      'A single axial MRI slice through a human thigh: a roughly CIRCULAR cross-section of the leg in shades of ' +
      'grey, with the round bright FEMUR BONE near the centre, layered thigh muscles around it, and a thin bright ' +
      'rim of subcutaneous fat under the skin. Within the muscle sits a LARGE, WELL-CIRCUMSCRIBED, BRIGHTLY ' +
      'ENHANCING ROUNDED SOFT-TISSUE MASS (a sarcoma) pushing the neighbouring structures aside. Symmetric, ' +
      'anatomically realistic, one clean cross-section centred on a black field',
  },
  {
    key: 'ct_pancreas',
    aspect: '1:1',
    path: 'assets/imaging/ct_pancreas.png',
    style:
      'axial contrast-enhanced CT scan of the abdomen, portal-venous phase, greyscale black-and-white medical ' +
      'radiology cross-section, high detail, sharp, radiology PACS viewer, pure black background around the body',
    prompt:
      'A single axial CT slice through the upper abdomen: an OVAL body cross-section in shades of grey, the bright ' +
      'oval VERTEBRAL BODY at the back centre, the large liver on one side, stomach and bowel loops, and a kidney ' +
      'on each side. In the middle, in the head of the pancreas, sits an ILL-DEFINED HYPODENSE (darker grey) ' +
      'TUMOUR MASS that surrounds and narrows the small round superior mesenteric artery. Anatomically realistic, ' +
      'one clean cross-section centred on a black field',
  },
]

async function exists(p) {
  try { await access(p); return true } catch { return false }
}

async function imagen(prompt, aspect, style = STYLE) {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new Error('GEMINI_API_KEY not set in .env')
  const model = args.fast ? 'imagen-4.0-fast-generate-001' : 'imagen-4.0-generate-001'
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:predict`
  const body = {
    instances: [{ prompt: `${prompt}. ${style}.` }],
    parameters: { sampleCount: 1, aspectRatio: aspect },
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`Imagen ${res.status}: ${(await res.text()).slice(0, 400)}`)
  const json = await res.json()
  const b64 = json?.predictions?.[0]?.bytesBase64Encoded
  if (!b64) throw new Error('Imagen: no image in response — ' + JSON.stringify(json).slice(0, 300))
  return Buffer.from(b64, 'base64')
}

let list = ASSETS
if (args.only) list = list.filter((a) => args.only.includes(a.key))

if (args.list) {
  console.log(`${list.length} histology asset(s):`)
  for (const a of list) console.log(`  ${a.key.padEnd(22)} ${a.aspect}  -> ${a.path}`)
  process.exit(0)
}

let ok = 0
let skipped = 0
let failed = 0
for (const a of list) {
  const out = resolve(ROOT, a.path)
  if (!args.force && (await exists(out))) {
    console.log(`· skip (exists)  ${a.key}`)
    skipped++
    continue
  }
  try {
    process.stdout.write(`… imagen  ${a.key} `)
    const png = await imagen(a.prompt, a.aspect, a.style)
    await mkdir(dirname(out), { recursive: true })
    await writeFile(out, png)
    console.log(`✓ (${(png.length / 1024).toFixed(0)} KB)  ${a.path}`)
    ok++
  } catch (e) {
    console.log(`✗ ${e.message}`)
    failed++
  }
}
console.log(`\nDone: ${ok} generated, ${skipped} skipped, ${failed} failed.`)
