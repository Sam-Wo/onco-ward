// generate-backgrounds.mjs — full-scene pixel-art room BACKGROUNDS via Imagen, the approach proven
// in the sibling "weathering" game (tools/generate-art.mjs there). Instead of tiling a ward from
// tiny sprites (generic, sterile), we generate one cohesive hand-painted scene per room and walk the
// character on top of an invisible collision layer. A locked style PREFIX (palette + light + shape
// language) is what keeps every room reading as one game.
//
//   node tools/generate-backgrounds.mjs --list
//   node tools/generate-backgrounds.mjs --only bg_ward,bg_library
//   node tools/generate-backgrounds.mjs --fast        # cheaper Imagen 4 Fast drafts
//
// GEMINI_API_KEY comes from .env. Imagen outputs ~1K–2K px 16:9; we use it scaled to the 960×540
// design resolution in-engine (Phaser), so no manual downscale step.

import { mkdir, writeFile, access } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
try { process.loadEnvFile(resolve(ROOT, '.env')) } catch {}

const args = { only: null, force: process.argv.includes('--force'), list: process.argv.includes('--list'), fast: process.argv.includes('--fast'), outdir: null }
const onlyIdx = process.argv.indexOf('--only')
if (onlyIdx >= 0) args.only = process.argv[onlyIdx + 1].split(',').map((s) => s.trim())
const outIdx = process.argv.indexOf('--outdir') // write here instead of overwriting the live bg (keeps a separate candidate set)
if (outIdx >= 0) args.outdir = process.argv[outIdx + 1]

// The STYLE PILLAR. A warm, human hospital (our own flavour — livelier than weathering's hushed
// palette) rendered as cozy hand-painted pixel art. Locking the palette + light + shapes is what
// makes ward / office / pharmacy read as one place. NB: do NOT add a "no text" negative clause —
// Imagen has no negative field and renders forbidden words as text; a concrete scene is the defence.
const PREFIX =
  'cozy hand-painted pixel art, warm and inviting, Stardew-Valley-adjacent; a friendly modern hospital ' +
  'that feels human and calm, NOT cold or sterile; soft muted-but-warm palette using mainly these ' +
  'colours: warm cream #f3ead6, oatmeal #e5d6bd, honey wood #a9855e, walnut #6f5237, soft teal #7bb0a8, ' +
  'sage #9cc4a2, sky blue #9bc0dd, slate #3f4a58, soft coral #e0917a, gentle amber #e7c485, pale ' +
  'mint-grey #d9e2de, cool grey #c6cfcc; rounded readable shapes; soft even top-left lighting with ' +
  'gentle long shadows; low contrast; clean pixel clusters, no dithering noise. SUBJECT: '

// A WIDE, pulled-back top-down 3/4 so the whole room fits with generous walkable floor in the
// lower-middle. Furniture stays along the walls, nothing cropped at the borders.
const HINT =
  '. Seen from a WIDE, high, pulled-back top-down three-quarter view from FAR AWAY, so the room reads as ' +
  'LARGE and SPACIOUS and the furniture appears SMALL, modest and low, kept along the walls with a big ' +
  'expanse of open floor across the lower-middle to walk on; scaled so a standing adult would look small ' +
  'in the space (only about a fifth of the room height) - a roomy scene, NOT a close-up of big furniture; ' +
  'nothing cropped at the borders; full-bleed interior, completely empty with NO people or human figures ' +
  'anywhere, wide 16:9.'

// The story cold-open is an EXTERIOR (every other bg is an interior), so it needs its own framing hint
// — a low street-level establishing shot rather than the top-down room view — and gets a cyclist in the
// painting (we have no bike sprite; the scene sells motion with a slow push-in + narration).
const COMMUTE_HINT =
  '. A wide cinematic establishing shot from a low street-level three-quarter angle taking in the whole ' +
  'building and the curving approach path; warm dawn light with long soft shadows; a generous glowing ' +
  'sunrise sky filling the upper third; full-bleed, wide 16:9.'
const COMMUTE_PROMPT =
  'the SAME friendly modern hospital seen from OUTSIDE in the early morning: a low welcoming two-storey ' +
  'building with a glass entrance canopy and big warm-glowing honey-amber windows, sage-green and ' +
  'honey-wood cladding, set among soft green trees and tidy shrubs; a pale paved cycle path curves ' +
  'across the foreground up to the front doors; a lone doctor in a coat cycling gently up the path ' +
  'toward the entrance; a row of bike racks beside the doors; a soft pink-and-gold sunrise sky, dewy ' +
  'calm morning air, faint low mist, warm and hopeful'

// The end-of-day break room. Warm lamp-lit evening with a dusk window, so it reads as "the day is
// ending" even inside the locked warm-daytime palette. Kept cozy and human — this is the room where
// the ward's people exhale before going home.
const BREAKROOM_PROMPT =
  'a cozy hospital staff break room at the end of the day, warm and lamp-lit: a small kitchenette ' +
  'counter along the back wall with a kettle, a coffee machine and a row of hanging mugs; a soft ' +
  'two-seater sofa and a comfy armchair around a low wooden coffee table with a couple of mugs on it; ' +
  'a small round dining table with chairs off to one side; a tall window showing a calm deep-blue dusk ' +
  'sky with the very first stars; a warm glowing floor lamp and a low pendant light casting cozy amber ' +
  'pools of light; a corkboard of notes and a leafy potted plant in the corner; restful, homely and ' +
  'quiet, with plenty of open floor in the middle'

// A quiet hospital TERRACE at night - the nightshift backdrop: a place off the corridor for the doctor to
// step out, sit on a bench under the stars and breathe. It's an EXTERIOR (like the commute) so it takes
// its own framing hint; the starry sky sells "night" while warm lantern light + honey-wood keep it inside
// our cozy palette (the breakroom already proved night lighting reads fine under the locked warm palette).
const NIGHT_TERRACE_HINT =
  '. Seen from a gentle pulled-back top-down three-quarter view taking in the whole terrace, a low railing ' +
  'across the back with the bench set against it; generous open paved floor across the lower-middle to ' +
  'walk on; the deep starry night sky filling the upper third beyond the railing; nothing cropped at the ' +
  'borders; full-bleed, no people, wide 16:9.'
const NIGHT_TERRACE_PROMPT =
  'a peaceful little rooftop garden terrace of the friendly hospital late at night, a quiet place to step ' +
  'out and breathe: a warm honey-wood bench with a soft cushion set against a low railing at the back, ' +
  'wooden planters of soft sage-green shrubs and a small potted tree beside it, a warm glowing lantern and ' +
  'a string of tiny warm fairy-lights along the railing casting cozy amber pools of light, the same ' +
  'honey-wood and sage-green tones as indoors; a warm-stone paved terrace floor with plenty of open space ' +
  'in front to walk; beyond the railing a calm deep midnight-blue sky filling the upper half, full of soft ' +
  'glowing stars and a gentle crescent moon, distant warm town lights low on the horizon; still, hushed, ' +
  'contemplative and cozy'

// The staff canteen / cantina - a warm communal room for a colleague beat (a possible home for the Okafor
// scene). Same daytime warm palette; a servery + dining tables read it instantly as "the canteen".
const CANTINA_PROMPT =
  'a warm, welcoming hospital staff canteen at lunchtime: a servery counter along the back wall with a ' +
  'glass guard over trays of colourful food, a coffee and drinks station beside it and a neat stack of ' +
  'trays; several light honey-wood dining tables with chairs spread across the room, a couple set with ' +
  'mugs and lunch trays; a chalk menu board on the wall, a leafy potted plant in the corner, tall windows ' +
  'spilling soft daylight; homely, communal and relaxed, with plenty of open tiled floor in the middle to walk'

// The diagnostic LAB — home for the flow-cytometry / PCR minigames (case presentation → lab → treatment).
// Equipment kept as DISTINCT pieces along the walls so the game can anchor its stations onto them (like the
// sepsis room). Same locked warm palette; a clean tiled floor + benchtop analysers read it as "the lab".
const LAB_PROMPT =
  'a friendly hospital diagnostic laboratory with a pale clean mint-grey clinical tiled floor (NOT wood): ' +
  'tidy lab benches along the back and side walls topped with equipment as clearly separate pieces — a ' +
  'benchtop flow-cytometer / cell analyser with a small glowing screen, a boxy PCR thermocycler machine with ' +
  'a lid, two microscopes, a small centrifuge, neat racks of colourful capped sample tubes and vials, a ' +
  'stand of pipettes, a computer monitor showing a faint scatter-plot readout; a glass-fronted reagent ' +
  'cabinet against the side wall; a leafy potted plant in the corner; tidy, calm and gently clinical; a big ' +
  'clear open tiled floor across the whole lower half to walk'

// Single-patient acute-care / resus room for the frantic-bedside sepsis emergency. ONE bed + real
// equipment as distinct pieces along the walls (IV pole, monitor, crash cart, drug cabinet, O2) so the
// game can anchor its supply stations onto them; a big clear centre floor to run. Rendered warm/daytime
// per the locked palette, then dimmed to a night emergency tone in-engine.
const SEPSIS_PROMPT =
  'a single-patient acute-care treatment and resuscitation room with a pale clean mint-grey clinical tiled ' +
  'floor (NOT wood), EXACTLY ONE hospital bed with side rails and a soft blanket set against the upper back ' +
  'wall, a tall stainless IV drip stand with a hanging clear saline bag right beside the bed, a wall-mounted ' +
  'patient vitals monitor screen on the wall just above the bed, a red emergency crash cart with small ' +
  'drawers off to one side, a tall glass-fronted white medicine cabinet against the side wall, a green ' +
  'oxygen cylinder on a small stand near the bedside, a small stainless instrument trolley; tidy, calm but ' +
  'clinical; ONLY ONE bed and nothing in the middle of the room; a big clear open tiled floor across the ' +
  'whole lower half to walk'

const ASSETS = [
  // Single-bed sepsis/resus room candidates - pick the best and copy to bg_patient_room (or bg_sepsis).
  ...[1, 2, 3].map((n) => ({ key: `bg_sepsis_${n}`, path: `assets/backgrounds/bg_sepsis_${n}.png`, prompt: SEPSIS_PROMPT })),
  // Night-terrace candidates for the nightshift - pick the best and copy to bg_terrace.
  ...[1, 2, 3].map((n) => ({ key: `bg_terrace_${n}`, path: `assets/backgrounds/bg_terrace_${n}.png`, prompt: NIGHT_TERRACE_PROMPT, hint: NIGHT_TERRACE_HINT })),
  // Staff-cantina candidates - pick the best and copy to bg_cantina.
  ...[1, 2, 3].map((n) => ({ key: `bg_cantina_${n}`, path: `assets/backgrounds/bg_cantina_${n}.png`, prompt: CANTINA_PROMPT })),
  // Diagnostic-lab candidates (flow-cytometry / PCR minigames) - pick the best and copy to bg_lab.
  ...[1, 2, 3].map((n) => ({ key: `bg_lab_${n}`, path: `assets/backgrounds/bg_lab_${n}.png`, prompt: LAB_PROMPT })),
  {
    key: 'bg_ward',
    path: 'assets/backgrounds/bg_ward.png',
    prompt:
      'a wide spacious hospital ward with a long central walkway of pale clean mint-grey clinical vinyl floor ' +
      'tiles (NOT wood, NOT planks), several tidy made patient beds set back in alcoves along the far side ' +
      'walls, potted plants and framed pictures on the walls, tall windows spilling soft daylight, welcoming ' +
      'and human but clean and clinical, lots of open tiled floor in the middle to walk',
  },
  {
    key: 'bg_tumorboard',
    path: 'assets/backgrounds/bg_tumorboard.png',
    prompt:
      'a large bright hospital tumor-board conference room, tall windows along the back wall letting in soft ' +
      'daylight, a long oval conference table with office chairs around it in the middle of the room, a big ' +
      'wall-mounted flat presentation screen showing a greyscale medical scan, a whiteboard beside it, a ' +
      'potted plant in the corner, warm wood floor, clean and professional',
  },
  {
    key: 'bg_library',
    path: 'assets/backgrounds/bg_library.png',
    prompt:
      'a hospital medical library and study room with a pale clean tiled floor, tall bookshelves packed with ' +
      'colourful medical textbooks and journals lining the walls, two study desks with computers and green ' +
      'desk lamps, a couple of framed anatomical charts on the wall, a small trolley of books, tidy, quiet ' +
      'and professional, a little clinical',
  },
  {
    key: 'bg_pharmacy',
    path: 'assets/backgrounds/bg_pharmacy.png',
    prompt:
      'a friendly hospital pharmacy, a light-wood dispensing counter across the back, tall shelving units ' +
      'neatly stocked with rows of medicine bottles pill boxes and vials, a small set of drawers, a potted ' +
      'plant, tidy and calm',
  },
  {
    key: 'bg_patient_room',
    path: 'assets/backgrounds/bg_patient_room.png',
    prompt:
      'a warm single patient room with a pale clean mint-grey clinical tiled floor (NOT wood), one neatly ' +
      'made hospital bed with a soft blanket against the back wall, a bedside cabinet with a small lamp and a ' +
      'vase of flowers, a big window with soft daylight and a plant, a visitor chair, reassuring and homely',
  },
  {
    key: 'bg_corridor',
    path: 'assets/backgrounds/bg_corridor.png',
    prompt:
      'a warm welcoming hospital corridor with a pale clean mint-grey clinical tiled floor, a row of four ' +
      'evenly-spaced wooden department doors each with a small blank sign placard set into the wood-panelled ' +
      'back wall, potted plants and framed nature pictures between the doors, soft daylight, a wide clear ' +
      'tiled floor across the whole front for walking, calm and tidy',
  },
  {
    key: 'bg_wardhall',
    path: 'assets/backgrounds/bg_wardhall.png',
    prompt:
      'a warm welcoming hospital corridor with a pale clean mint-grey clinical tiled floor, a row of four ' +
      'evenly-spaced wooden patient-room doors each with a small blank sign placard set into the wood-panelled ' +
      'back wall, sage-green upper wall, potted plants and framed nature pictures between the doors, soft ' +
      'daylight, a wide clear tiled floor across the whole front for walking, calm and tidy',
  },
  {
    key: 'bg_lobby',
    path: 'assets/backgrounds/bg_lobby.png',
    prompt:
      'a welcoming hospital entrance lobby with a pale clean mint-grey clinical tiled floor (NOT wood), a ' +
      'curved reception desk with a small potted plant against the back wall, soft waiting chairs and a low ' +
      'table off to one side, big glass entrance doors at the bottom letting in warm daylight, a wall clock ' +
      'and a friendly directory board, lots of open floor to walk',
  },
  // Story cold-open — the exterior establishing shot for the Day-1 bike ride in. (Chosen from a batch
  // of Imagen samples; re-run with --force to reroll.)
  { key: 'bg_commute', path: 'assets/backgrounds/bg_commute.png', prompt: COMMUTE_PROMPT, hint: COMMUTE_HINT },
  // Staff break room — the end-of-day interlude backdrop where Nurse Bea and the doctor decompress
  // before the day rolls over. Evening/lamp-lit so it reads as "end of day" under the locked palette.
  // Candidates 1/2/3; pick the best and copy to bg_breakroom.
  ...[1, 2, 3].map((n) => ({ key: `bg_breakroom_${n}`, path: `assets/backgrounds/bg_breakroom_${n}.png`, prompt: BREAKROOM_PROMPT })),
]

async function exists(p) { try { await access(p); return true } catch { return false } }

async function imagen(prompt) {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new Error('GEMINI_API_KEY not set in .env')
  const model = args.fast ? 'imagen-4.0-fast-generate-001' : 'imagen-4.0-generate-001'
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:predict`
  const body = { instances: [{ prompt }], parameters: { sampleCount: 1, aspectRatio: '16:9' } }
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`Imagen ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const json = await res.json()
  const b64 = json?.predictions?.[0]?.bytesBase64Encoded
  if (!b64) throw new Error('Imagen: no image in response')
  return Buffer.from(b64, 'base64')
}

let list = ASSETS
if (args.only) list = list.filter((a) => args.only.includes(a.key))
if (args.list) { for (const a of list) console.log(`  ${a.key.padEnd(18)} -> ${a.path}`); process.exit(0) }

let ok = 0, skipped = 0, failed = 0
for (const a of list) {
  const out = args.outdir ? resolve(ROOT, args.outdir, a.key + '.png') : resolve(ROOT, a.path)
  if (!args.force && (await exists(out))) { console.log(`· skip ${a.key}`); skipped++; continue }
  try {
    process.stdout.write(`… imagen ${a.key} `)
    const png = await imagen(PREFIX + a.prompt + (a.hint ?? HINT))
    await mkdir(dirname(out), { recursive: true })
    await writeFile(out, png)
    console.log(`✓ (${(png.length / 1024).toFixed(0)} KB) ${args.outdir ? out : a.path}`)
    ok++
  } catch (e) { console.log(`✗ ${e.message}`); failed++ }
}
console.log(`\nDone: ${ok} generated, ${skipped} skipped, ${failed} failed.`)
