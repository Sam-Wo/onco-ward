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
  // CML chronic-phase smear candidates — the OPPOSITE picture to B-ALL: not a wall of big blasts but a
  // busy, hypercellular field of small-to-medium maturing granulocytes at every stage + basophilia.
  // Colour-dominant (salmon-pink RBCs + many deep-purple lobed nuclei). Positive-only wording (no
  // "avoid"/"not" clauses — the :predict endpoint would render those words). Generate 1/2/3, pick one.
  ...[1, 2, 3].map((n) => ({
    key: `smear_cml_${n}`,
    aspect: '4:3',
    path: `assets/histology/smear_cml_${n}.png`,
    style:
      'high-resolution brightfield microscopy of a Wright-Giemsa stained peripheral blood smear, ' +
      'oil-immersion high magnification, sharp focus, a thin monolayer of dispersed individual blood ' +
      'cells spread on a glass slide, realistic haematology-atlas quality',
    prompt:
      'Peripheral blood smear of chronic-phase chronic myeloid leukaemia (CML), Wright-Giemsa stained. ' +
      'A SEA OF PALE SALMON-PINK red blood cells fills the background, and scattered densely across the ' +
      'whole field are MANY MATURE and MATURING GRANULOCYTES: neutrophils with segmented, multi-lobed ' +
      'DEEP-PURPLE nuclei and pale pink cytoplasm; slightly earlier myelocytes and metamyelocytes with ' +
      'rounder purple nuclei and more blue-grey cytoplasm; and several distinctive BASOPHILS packed with ' +
      'COARSE DARK BLUE-BLACK granules. The white cells are numerous, small-to-medium sized, and varied ' +
      'in nuclear shape — a full spectrum of maturing granulocytes — giving a busy, hypercellular smear ' +
      'dominated by many purple-nucleated granulocytes crowding the salmon-pink red-cell background',
  })),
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
  // Ga-68-DOTATATE PET candidates (task: real RLT PET). Three looks to choose from; the winner gets
  // renamed to assets/imaging/pet_dotatate.png, optimised, and wired into the Case-5 briefing + Library.
  {
    key: 'pet_dotatate_1',
    aspect: '3:4',
    path: 'assets/imaging/pet_dotatate_1.png',
    style:
      'nuclear-medicine PET maximum-intensity-projection (MIP), whole-body coronal functional scan, grainy monochrome, ' +
      'PACS viewer, pure black background',
    prompt:
      'A Ga-68-DOTATATE PET whole-body MIP: an anterior coronal projection of a whole standing human body shown as a ' +
      'very faint grey silhouette on a PURE BLACK background. Bright glowing WHITE-HOT foci mark tracer uptake — normal ' +
      'physiologic uptake in the SPLEEN, both KIDNEYS, the urinary BLADDER low in the pelvis and the PITUITARY in the ' +
      'head — PLUS several abnormal, intensely bright focal HOTSPOTS clustered in the LIVER and mid-abdomen ' +
      '(SSTR-positive neuroendocrine tumour metastases). Grainy monochrome functional image, one centred whole-body ' +
      'projection on a black field',
  },
  {
    key: 'pet_dotatate_2',
    aspect: '3:4',
    path: 'assets/imaging/pet_dotatate_2.png',
    style:
      'nuclear-medicine PET maximum-intensity-projection (MIP), whole-body coronal functional scan, INVERTED greyscale ' +
      '(high uptake is DARK), radiology PACS viewer, clean white background',
    prompt:
      'A Ga-68-DOTATATE PET whole-body MIP in the classic INVERTED greyscale look: an anterior coronal projection of a ' +
      'whole standing human body on a clean near-white background, where areas of high tracer uptake are rendered DARK ' +
      'BLACK. Dark physiologic uptake in the SPLEEN, both KIDNEYS, the BLADDER and the PITUITARY, plus several ' +
      'abnormal intensely DARK focal spots in the LIVER and abdomen (neuroendocrine tumour metastases). Grainy ' +
      'monochrome functional nuclear-medicine image, one centred whole-body projection',
  },
  {
    key: 'pet_dotatate_3',
    aspect: '3:4',
    path: 'assets/imaging/pet_dotatate_3.png',
    style:
      'nuclear-medicine PET maximum-intensity-projection (MIP), whole-body coronal functional scan, grainy monochrome, ' +
      'PACS viewer, pure black background',
    prompt:
      'A Ga-68-DOTATATE PET whole-body MIP: an anterior coronal projection of a whole human body as a faint grey ' +
      'silhouette on a PURE BLACK background, with bright WHITE-HOT uptake. Normal bright uptake in the SPLEEN, both ' +
      'KIDNEYS and the BLADDER, and ONE DOMINANT very bright rounded HOTSPOT in the LIVER plus two or three smaller ' +
      'bright foci nearby (a neuroendocrine primary with liver metastases). Strong contrast between the hot foci and ' +
      'the near-black body, grainy monochrome functional image, one centred whole-body projection',
  },
  // Colonoscopy candidates (Arun / CRC case). Endoscopic colour photo, NOT microscopy — its own style.
  // Winner → assets/imaging/endo_crc.png, wired into the crcHcc briefing.
  {
    key: 'endo_crc_1',
    aspect: '4:3',
    path: 'assets/imaging/endo_crc_1.png',
    style:
      'endoscopic photograph taken during a colonoscopy, wide-angle fisheye view looking down the tube of the colon, ' +
      'wet glistening pink mucosa lit by the endoscope light, realistic gastroenterology / GI-atlas quality, sharp focus',
    prompt:
      'A colonoscopy view down the lumen of the colon: smooth healthy PINK mucosa with fine surface vessels forming ' +
      'the walls of the tube, and rising from one side a LARGE FUNGATING ULCERATED TUMOUR MASS (a colorectal ' +
      'adenocarcinoma) — an irregular, lobulated, reddish cauliflower-like growth with a central pale ulcer crater and ' +
      'contact bleeding, partly narrowing the dark lumen that recedes into the distance. Realistic wet endoscopic ' +
      'photograph, one clean centred view',
  },
  {
    key: 'endo_crc_2',
    aspect: '4:3',
    path: 'assets/imaging/endo_crc_2.png',
    style:
      'endoscopic photograph taken during a colonoscopy, wide-angle view of the colon interior, wet glistening mucosa ' +
      'under bright endoscope illumination, realistic gastroenterology / GI-atlas quality, sharp focus',
    prompt:
      'A colonoscopy image of a circumferential, partly OBSTRUCTING colorectal cancer: a nearly annular reddish ' +
      'ulcerated MASS encircling the bowel wall and tightly narrowing the residual dark lumen at the centre, with ' +
      'heaped-up irregular edges, friable surface and a little blood, surrounded by smoother pale-pink normal mucosa. ' +
      'Realistic wet endoscopic photograph, one clean centred view down the colon',
  },
  {
    key: 'endo_crc_3',
    aspect: '4:3',
    path: 'assets/imaging/endo_crc_3.png',
    style:
      'endoscopic photograph taken during a colonoscopy, close wide-angle view, wet glistening colon mucosa under ' +
      'endoscope light, realistic clinical gastroenterology quality, sharp focus',
    prompt:
      'A colonoscopy close-up of a single large POLYPOID colorectal tumour: a rounded, lobulated, deep-red ' +
      'adenocarcinoma bulging into the lumen on a broad base, its surface irregular and ulcerated with a whitish ' +
      'fibrin-covered crater and a trace of fresh blood, the healthy PINK mucosa and vascular pattern clearly visible ' +
      'around it, the dark lumen curving away behind. Realistic wet endoscopic photograph, one clean centred view',
  },
  // Dermoscopy candidates (Sofia / melanoma case). Polarized-light dermatoscopy close-up of the skin lesion.
  // Winner → assets/imaging/derm_melanoma.png, wired into the melanomaCheckpoint briefing.
  {
    key: 'derm_mel_1',
    aspect: '1:1',
    path: 'assets/imaging/derm_mel_1.png',
    style:
      'dermoscopy (dermatoscopy) polarized-light close-up photograph of a skin lesion, high magnification, circular ' +
      'field of view, realistic dermatology-atlas quality, sharp focus, surrounding normal skin at the edges',
    prompt:
      'A dermoscopic image of a malignant MELANOMA on skin: a markedly ASYMMETRIC pigmented lesion with an IRREGULAR, ' +
      'notched border, filling most of a circular dermoscope field. It shows MULTIPLE COLOURS at once — light and dark ' +
      'brown, jet BLACK, blue-grey and a little pink-red — with an atypical/irregular pigment network, off-centre ' +
      'blotches and a hazy BLUE-WHITE VEIL over part of it. The pale beige normal skin with faint skin lines shows at ' +
      'the rim. Realistic clinical dermoscopy photograph, one centred lesion',
  },
  {
    key: 'derm_mel_2',
    aspect: '1:1',
    path: 'assets/imaging/derm_mel_2.png',
    style:
      'clinical close-up photograph of a mole / skin lesion on human skin (macro dermatology photo), even lighting, ' +
      'realistic dermatology-atlas quality, sharp focus, healthy skin around the lesion',
    prompt:
      'A clinical close-up of a suspicious MELANOMA following the ABCDE rule: an ASYMMETRIC mole on pale skin with an ' +
      'irregular, ragged, poorly-defined BORDER, VARIED COLOURATION across it (tan, dark brown, black and a patch of ' +
      'blue-grey), a diameter clearly larger than a pencil eraser, and an uneven, slightly raised surface. Normal ' +
      'skin with fine texture and a few tiny benign freckles surrounds it. Realistic macro photograph, one centred lesion',
  },
  {
    key: 'derm_mel_3',
    aspect: '1:1',
    path: 'assets/imaging/derm_mel_3.png',
    style:
      'dermoscopy (dermatoscopy) polarized-light close-up photograph of a skin lesion, high magnification, circular ' +
      'dermatoscope field of view, realistic dermatology-atlas quality, sharp focus',
    prompt:
      'A dermoscopic image of a superficial spreading MELANOMA: a large flat ASYMMETRIC pigmented lesion filling the ' +
      'round dermatoscope field, with a chaotic ATYPICAL PIGMENT NETWORK, irregular dark brown-black globules and ' +
      'streaks radiating at the edge, a central structureless jet-black BLOTCH and a grey-blue regression area, over ' +
      'pale skin at the border. High-contrast realistic clinical dermoscopy photograph, one centred lesion',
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
