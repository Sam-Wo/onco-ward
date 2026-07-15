// Patient voice — the human layer over the biology. Each case's patient gets a couple of lines at
// the bedside before treatment (who they are, what they're afraid of) and one line when the
// treatment works (relief / honest consequence). Deliberately LIGHT (design: light flavor,
// patient-centered — not heavy narration): 1–2 intro lines, 1 win line. Tone stays medically honest
// per modality — remission for CAR-T, a durable response for checkpoint, an R0 for surgery, and only
// local control (never "cure") for locally-advanced pancreatic RT.
//
// Consumed by the Hub, which types these out through the Dialog box: the intro plays when you enter a
// case's treatment (campaign only, skipped on replay), the win plays when you walk back in cured.
import type { DialogLine } from '../systems/dialog'

interface PatientTalk {
  portrait: string // texture key (assets/sprites/portrait_<id>.png), shown beside the lines
  intro: DialogLine[]
  win: DialogLine[]
}

export const PATIENT_TALK: Record<string, PatientTalk> = {
  her2_breast: {
    portrait: 'portrait_dana',
    intro: [
      { name: 'Dana R.', text: '“You must be my doctor. Sorry — I read too much online last night. They said mine is the ‘aggressive’ kind?”' },
      { name: 'Dana R.', text: '“HER2-positive, the letter said. If there’s a treatment that actually targets that… I’ve got two kids. I’ll do whatever it takes.”' },
    ],
    win: [{ name: 'Dana R.', text: '“The scan looks better — really? I keep waiting for the catch. Thank you, doctor. Truly.”' }],
  },
  bcell_all: {
    portrait: 'portrait_milo',
    intro: [
      { name: 'Milo T.', text: '“Are those the fixed-up cells? Mum says you taught my own blood to hunt the bad ones.”' },
      { name: 'Milo T.', text: '“…Will the fever come back? I don’t like the fever.”' },
    ],
    win: [{ name: 'Milo T.', text: '“The fever’s gone! Can I have juice now? …And can I tell Mum the bad cells lost?”' }],
  },
  melanoma_checkpoint: {
    portrait: 'portrait_sofia',
    intro: [
      { name: 'Sofia L.', text: '“It started as a mole on my shoulder. Now they’re talking about the lymph nodes.”' },
      { name: 'Sofia L.', text: '“This one doesn’t poison the cancer — it wakes up my own immune system to do it? Just tell me what I should watch for.”' },
    ],
    win: [{ name: 'Sofia L.', text: '“My own T-cells did that. That’s wild. I’ll keep an eye on the rash and the rest — thank you.”' }],
  },
  crc_hcc: {
    portrait: 'portrait_arun',
    intro: [
      { name: 'Arun P.', text: '“I’ve seen the chemo films. I run a kitchen — I can’t be flat on my back for weeks.”' },
      { name: 'Arun P.', text: '“Be straight with me about the dose. How hard is this going to hit?”' },
    ],
    win: [{ name: 'Arun P.', text: '“Rough few days, but the tumour’s shrinking and I kept my feet under me. That’s the deal I wanted. Cheers, doc.”' }],
  },
  nen_sstr: {
    portrait: 'portrait_greta',
    intro: [
      { name: 'Greta V.', text: '“For years they told me it was ‘just flushing.’ Turns out the little tumours light right up on that special scan.”' },
      { name: 'Greta V.', text: '“And now you send a speck of radiation straight to them? Marvellous. Only — mind my kidneys, dear. They’re not young.”' },
    ],
    win: [{ name: 'Greta V.', text: '“The flushing’s settling and my kidneys held. At my age, that’s a very good day. Thank you, dear.”' }],
  },
  sarcoma_surgery: {
    portrait: 'portrait_mara',
    intro: [
      { name: 'Mara T.', text: '“It’s in my thigh. I dance — please, I need the leg to still work.”' },
      { name: 'Mara T.', text: '“Take a clean margin, they said. Just… get all of it, and leave me the nerve. I’m trusting you.”' },
    ],
    win: [{ name: 'Mara T.', text: '“Clean margins — and I can still feel my foot. When can I try to stand? …Sorry. Thank you, really.”' }],
  },
  pancreatic_rt: {
    portrait: 'portrait_tomas',
    intro: [
      { name: 'Tomas K.', text: '“Nobody sugar-coats pancreatic, and I’d rather you didn’t either. It’s wrapped round a vessel, so surgery’s out.”' },
      { name: 'Tomas K.', text: '“So we aim the beams instead — hold it back, keep the pain down. I’ll take good weeks wherever I can get them.”' },
    ],
    win: [{ name: 'Tomas K.', text: '“Smaller, and it hasn’t spread. Not a cure — I know that. But it bought me time, and the pain’s eased. I’ll take it.”' }],
  },
  cml_tki: {
    portrait: 'portrait_ravi',
    intro: [
      { name: 'Ravi S.', text: '“Leukaemia — that word knocked the wind out of me. But the haematologist says this kind, you take a tablet and carry on?”' },
      { name: 'Ravi S.', text: '“Chronic myeloid, she called it. One rogue gene stuck switched on. If a pill can switch it off again… I’ve a grandson due in spring. Let’s keep this quiet.”' },
    ],
    win: [{ name: 'Ravi S.', text: '“Counts back to normal, and I barely feel the tablet. When that stubborn clone flared you changed the drug and stayed ahead of it. I’ll take the pill as long as it takes — thank you, doctor.”' }],
  },
}
