// generate-portraits.mjs — one 64×68 pixel-art bust portrait per patient, for the bedside dialogue.
// Uses PixelLab pixflux (the same call the sibling "weathering" project uses for its portraits) with
// no_background so each face comes out on transparency. Descriptions are matched to OUR patients and
// their stories — kind, dignified people, not sick caricatures.
//
//   node tools/generate-portraits.mjs            # generate any missing portraits
//   node tools/generate-portraits.mjs --force    # regenerate all
//   node tools/generate-portraits.mjs milo tomas # only these ids
//
// Requires PIXELLAB_SECRET in .env. After running: they land in assets/sprites/portrait_<id>.png,
// are picked up by the Boot loader (ART_MAP), and shown in the Dialog box.

import { readFile, writeFile, stat } from 'node:fs/promises'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')

// load .env (KEY=VALUE lines) without a dep
for (const line of (await readFile(resolve(ROOT, '.env'), 'utf8').catch(() => '')).split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
}

// Shared style so all seven read as one set — clean warm pixel busts, gentle and dignified.
const STYLE =
  'cozy hand-painted pixel art bust portrait, head and shoulders, front-facing, soft warm lighting, gentle kind dignified expression, clean readable rounded pixel shapes, simple plain background'
const NEGATIVE = 'blurry, distorted, deformed, extra limbs, text, letters, watermark, frame, border, harsh, scary, grotesque, gory, sickly green'

// key = 'portrait_<id>', matched to the campaign caseId's patient.
const PATIENTS = [
  { id: 'dana', desc: 'a woman in her early forties, shoulder-length warm brown hair, warm skin, a soft coral blouse, a determined but quietly anxious look' },
  { id: 'milo', desc: 'a young boy about nine years old, short dark hair, a little pale but bright-eyed, a striped pyjama top, a small nervous smile' },
  { id: 'sofia', desc: 'a woman in her thirties, sun-freckled skin, auburn hair tied back, an olive outdoors shirt, a calm thoughtful expression' },
  { id: 'arun', desc: 'a man in his fifties, warm brown skin, short greying black hair and a trimmed beard, a white chef top, a steady no-nonsense look' },
  { id: 'greta', desc: 'an elderly woman, silver hair in a neat bun, a warm kind wrinkled face, a lilac cardigan, a gentle patient smile' },
  { id: 'mara', desc: 'a young woman in her twenties, dark hair in a dancer bun, warm tan skin, a soft teal top, a brave hopeful expression' },
  { id: 'tomas', desc: 'a man in his sixties, weathered fair skin, short grey hair, a plain flannel shirt, a calm sober accepting expression' },
  { id: 'ravi', desc: 'a gentle man about sixty, warm brown skin, short neatly combed grey-and-black hair, thin wire-rimmed glasses, clean-shaven, a soft moss-green knitted cardigan over a collared shirt, a tired but hopeful and quietly private expression' },
  { id: 'nadia', desc: 'a woman in her early sixties, warm light-brown skin, short salt-and-pepper hair thinning a little after prior chemotherapy, small pearl earrings, a soft lavender cardigan over a collared blouse, a gently weary but warm and determined expression' },
  // Charge nurse (Nurse Bea) — the ward's warm, steady constant; shown when she speaks in the lobby / interludes.
  { id: 'bea', desc: 'a warm senior charge nurse woman in her fifties, silver-streaked dark hair tied back, navy-blue nurse scrubs with a lanyard, a kind steady reassuring smile' },
  // Dr. Okafor — the attending who chairs the Tumor Board and guides the doctor on the ward. Matches his
  // walking sprite (npc_onc): a distinguished senior oncologist, white coat over teal scrubs.
  { id: 'okafor', desc: 'a distinguished senior attending oncologist, a man in his late fifties, warm dark brown skin, short greying black hair, a neat close-cropped greying beard, thin rectangular glasses, a white doctor coat over teal-blue scrubs with a stethoscope round the neck, a calm authoritative but warm and reassuring expression' },
]

async function pixellab(description) {
  const key = process.env.PIXELLAB_SECRET
  if (!key) throw new Error('PIXELLAB_SECRET not set')
  const base = process.env.PIXELLAB_BASE_URL || 'https://api.pixellab.ai/v1'
  const res = await fetch(`${base}/generate-image-pixflux`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      description: `${description}, ${STYLE}`,
      image_size: { width: 64, height: 68 },
      no_background: true,
      negative_description: NEGATIVE,
      text_guidance_scale: 8,
    }),
  })
  if (!res.ok) throw new Error(`PixelLab ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const json = await res.json()
  const raw = json?.image?.base64
  if (!raw) throw new Error('PixelLab: no image in response')
  return Buffer.from(raw.replace(/^data:image\/\w+;base64,/, ''), 'base64')
}

const args = process.argv.slice(2)
const force = args.includes('--force')
const only = args.filter((a) => !a.startsWith('--'))
const targets = PATIENTS.filter((p) => (only.length ? only.includes(p.id) : true))

for (const p of targets) {
  const out = resolve(ROOT, `assets/sprites/portrait_${p.id}.png`)
  if (!force && (await stat(out).catch(() => null))) {
    console.log(`  skip  portrait_${p.id} (exists)`)
    continue
  }
  process.stdout.write(`  gen   portrait_${p.id} … `)
  try {
    const buf = await pixellab(p.desc)
    await writeFile(out, buf)
    console.log(`ok (${(buf.length / 1024).toFixed(1)} KB)`)
  } catch (e) {
    console.log(`FAIL — ${e.message}`)
  }
}
console.log('done.')
