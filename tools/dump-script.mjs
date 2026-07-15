// dump-script.mjs — compile every line of narration & dialogue into one readable document,
// docs/story-script.md, straight from the source of truth (i18n/en.ts + data/patients.ts). Re-run
// after any writing change to refresh it:
//     node tools/dump-script.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8')

// --- pull the two objects out of their TS files (values are curly-quoted, so slicing + eval is safe) ---
function evalObject(src, startMarker, prelude = '') {
  const s = src.indexOf(startMarker)
  const b0 = src.indexOf('{', src.indexOf('=', s))
  // walk to the matching close brace
  let depth = 0
  let b1 = b0
  for (let i = b0; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}' && --depth === 0) { b1 = i; break }
  }
  const body = src.slice(b0, b1 + 1)
  // eslint-disable-next-line no-eval
  return eval(`(function(){${prelude}return ${body}})()`)
}

const EN = evalObject(read('src/i18n/en.ts'), 'export const en')
const PT = evalObject(read('src/data/patients.ts'), 'export const PATIENT_TALK', "const BEA='portrait_bea';")

// --- case running order + display names (no em-dashes anywhere in this doc either) ---
const CASES = [
  ['her2_breast', 'Dana R. · HER2-positive breast cancer'],
  ['bcell_all', 'Milo T. · B-cell acute lymphoblastic leukaemia'],
  ['crc_hcc', 'Arun P. · colorectal cancer'],
  ['melanoma_checkpoint', 'Sofia L. · melanoma'],
  ['nen_sstr', 'Greta V. · neuroendocrine tumour'],
  ['sarcoma_surgery', 'Mara T. · soft-tissue sarcoma'],
  ['pancreatic_rt', 'Tomas K. · pancreatic cancer'],
  ['cml_tki', 'Ravi S. · chronic myeloid leukaemia'],
]

const out = []
const H = (n, t) => out.push(`\n${'#'.repeat(n)} ${t}\n`)
const narr = (t) => out.push(`> ${t}\n`) // narration / stage voice
const line = (l) => out.push(l.name ? `**${l.name}:** ${l.text}\n` : `> ${l.text}\n`)
const key = (k) => { if (EN[k] != null) narr(EN[k]) }
// dialogue by explicit key order, inferring the speaker from the key stem
const speaker = (k) =>
  /milo/.test(k) ? 'Milo T.' : /dana/.test(k) ? 'Dana R.' : /clin/.test(k) ? 'You (doctor)' : null
const scripted = (keys) => keys.forEach((k) => { const s = speaker(k); s ? out.push(`**${s}:** ${EN[k]}\n`) : narr(EN[k]) })

out.push('# Onco-Ward · narration and dialogue script\n')
out.push('_Generated from `src/i18n/en.ts` and `src/data/patients.ts`. Regenerate with `node tools/dump-script.mjs`._\n')
out.push('_Reading order follows the player’s path through a run. `>` lines are narration; **Name:** lines are spoken._\n')

H(2, '1. Cold open: the ride in')
;['story.commute.l1', 'story.commute.l2', 'story.commute.l3', 'story.commute.l5', 'story.commute.l6', 'story.commute.l4'].forEach(key)

H(2, '2. Arrival at the ward (Nurse Bea, first morning)')
;['story.day1.l1', 'story.day1.l2', 'story.day1.idle', 'story.day1.back'].forEach(key)

H(2, '3. Patient arrivals at the Tumor Board (once per case, before the workup)')
for (const [id, name] of CASES) { H(3, name); (PT[id]?.arrival ?? []).forEach(line) }

H(2, '4. At the bedside (intro before treatment · win on cure)')
for (const [id, name] of CASES) {
  H(3, name)
  out.push('_Intro:_\n'); (PT[id]?.intro ?? []).forEach(line)
  out.push('_On cure:_\n'); (PT[id]?.win ?? []).forEach(line)
}

H(2, '5. Relapse: re-presented at the board')
H(3, 'Dana R. (HER2)'); ['board.relapse.her2.l1', 'board.relapse.her2.l2'].forEach((k) => (k.endsWith('l2') ? line({ name: 'Dana R.', text: EN[k] }) : narr(EN[k])))
H(3, 'Milo T. (B-ALL)'); ['board.relapse.bcell.l1', 'board.relapse.bcell.l2'].forEach((k) => (k.endsWith('l2') ? line({ name: 'Milo T.', text: EN[k] }) : narr(EN[k])))

H(2, '6. Relapse cutscene: Milo (CAR-T persistence loss → BiTE)')
scripted(['relapse.overnight', 'relapse.milo1', 'relapse.milo1b', 'relapse.clin1', 'relapse.clin1b', 'relapse.milo2', 'relapse.milo2b', 'relapse.clin2'])

H(2, '7. Relapse cutscene: Dana (HER2-low escape → ADC)')
scripted(['rebiopsy.dayslater', 'rebiopsy.dana1', 'rebiopsy.dana1b', 'rebiopsy.clin1', 'rebiopsy.clin1b', 'rebiopsy.dana2', 'rebiopsy.clin2', 'rebiopsy.dana2b'])

H(2, '8. End of day: the charge nurse walks you to the break room')
out.push('_On the ward, as she comes to collect you:_\n'); key('story.dusk.fetch')
out.push('_Over tea in the break room:_\n'); ['story.dusk.l1', 'story.dusk.l2'].forEach(key)
out.push('_The next morning begins back in the lobby, with the charge nurse’s returning-day greeting (see section 2, story.day1.back)._\n')

H(2, '9. The ride home: the ending')
;['story.home.l1', 'story.home.l2', 'story.home.l3', 'story.home.l4'].forEach(key)

H(2, 'Appendix · unused fallback (ward epilogue, not currently shown)')
;['story.epilogue.l1', 'story.epilogue.l2', 'story.epilogue.l3'].forEach(key)

mkdirSync(resolve(ROOT, 'docs'), { recursive: true })
writeFileSync(resolve(ROOT, 'docs/story-script.md'), out.join('\n'))
const words = out.join(' ').split(/\s+/).length
console.log(`docs/story-script.md written (${out.length} blocks, ~${words} words).`)
