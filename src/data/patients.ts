// Patient voice - the human layer over the biology. Each case's patient gets, in narrative order:
//   • arrival - the first meeting, presented at the Tumor Board: Nurse Bea hands you the new admit,
//     then the patient's first words. Fires once, before the clinical workup.
//   • intro - a couple of bedside lines on treatment day. They have ALREADY met you at the board, so
//     these read as a continuation (no re-introductions), picking up who they are and what scares them.
//   • win - one line when the treatment works (relief, or an honest consequence).
// Deliberately light and plain-spoken (design: light flavor, patient-centered). No em-dashes. Tone
// stays medically honest per modality: remission for CAR-T, a durable response for checkpoint, an R0
// for surgery, and only local control (never "cure") for locally-advanced pancreatic RT.
//
// Consumed by the Tumor Board (arrival, on first admit) and the Hub (intro on entering treatment,
// campaign only and skipped on replay; win on walking back in cured), typed out through the Dialog box.
import type { DialogLine } from '../systems/dialog'
import { getLocale } from '../i18n'
import { PATIENT_TALK_DE } from './patients.de'
import { PATIENT_TALK_IT } from './patients.it'

const BEA = 'portrait_bea' // the charge nurse presents each new admit at the board

export interface PatientTalk {
  portrait: string // texture key (assets/sprites/portrait_<id>.png), shown beside the lines
  arrival: DialogLine[]
  intro: DialogLine[]
  win: DialogLine[]
}

// Locale-aware accessor: the German build uses the German dialogue where present, else falls back to the
// English table (so a case missing a localized entry still speaks, never nothing). Consumers use this
// rather than indexing PATIENT_TALK directly.
export function patientTalk(id: string): PatientTalk | undefined {
  const loc = getLocale()
  if (loc === 'de' && PATIENT_TALK_DE[id]) return PATIENT_TALK_DE[id]
  if (loc === 'it' && PATIENT_TALK_IT[id]) return PATIENT_TALK_IT[id]
  return PATIENT_TALK[id]
}

export const PATIENT_TALK: Record<string, PatientTalk> = {
  her2_breast: {
    portrait: 'portrait_dana',
    arrival: [
      { name: 'Nurse Bea', text: '“First on the board is Dana R., forty-two. She found the lump herself in the shower and came straight in. Two little ones at home. Putting a brave face on it, but only just.”', portrait: BEA },
      { name: 'Dana R.', text: '“So you’re the one who decides what we do next. Okay. Just tell me what’s the plan, and I’ll do my part.”', portrait: 'portrait_dana' },
    ],
    intro: [
      { name: 'Dana R.', text: '“You came back with a plan, then. Good. I’ve done nothing but read since we spoke.”' },
      { name: 'Dana R.', text: '“HER2-positive, the letter said. If there’s a drug that actually goes after that, I’m ready. I’ve got two kids. Whatever it takes.”' },
    ],
    win: [{ name: 'Dana R.', text: '“The scan looks better? Really? I keep waiting for the catch. Thank you, doctor. Truly.”' }],
  },
  bcell_all: {
    portrait: 'portrait_milo',
    arrival: [
      { name: 'Nurse Bea', text: '“Bed 2 is a brave one. Milo, nine. Bruises that wouldn’t fade, then his blood work came back wrong. His mom’s out in the corridor, trying not to cry where he can see.”', portrait: BEA },
      { name: 'Milo T.', text: '“Are you the blood doctor? I’ve got a bruise shaped like Australia. Want to see it?”', portrait: 'portrait_milo' },
    ],
    intro: [
      { name: 'Milo T.', text: '“You came back! Are those the fixed-up cells? Mom says you taught my own blood to hunt the bad ones.”' },
      { name: 'Milo T.', text: '“Will the fever come back? I don’t like the fever.”' },
    ],
    win: [{ name: 'Milo T.', text: '“The fever’s gone! Can I have juice now? And can I tell Mom the bad cells lost?”' }],
  },
  melanoma_checkpoint: {
    portrait: 'portrait_sofia',
    arrival: [
      { name: 'Nurse Bea', text: '“Sofia L., thirty-six. Always out on some trail. A mole on her shoulder started changing shape. She caught it early, which matters more than she knows.”', portrait: BEA },
      { name: 'Sofia L.', text: '“I nearly didn’t come in over a mole. Then it started looking wrong. Tell me I wasn’t being dramatic.”', portrait: 'portrait_sofia' },
    ],
    intro: [
      { name: 'Sofia L.', text: '“So it’s in the lymph nodes now, like you thought it might be.”' },
      { name: 'Sofia L.', text: '“This one doesn’t poison the cancer. It wakes up my own immune system to do it. Just tell me what I should watch for.”' },
    ],
    win: [{ name: 'Sofia L.', text: '“My own T-cells did that. That’s wild. I’ll keep an eye on the rash and the rest. Thank you.”' }],
  },
  crc_hcc: {
    portrait: 'portrait_arun',
    arrival: [
      { name: 'Nurse Bea', text: '“Arun P., fifty-eight. Runs the bistro on Mill Street. Bowel screening picked it up. He’s already asking when he can get back to the kitchen.”', portrait: BEA },
      { name: 'Arun P.', text: '“Doc. I’ve got a kitchen to run and a wedding to cater Saturday. Give it to me straight. What are we doing?”', portrait: 'portrait_arun' },
    ],
    intro: [
      { name: 'Arun P.', text: '“Right, so this is the chemo you told me about. I run a kitchen. I can’t be flat on my back for weeks.”' },
      { name: 'Arun P.', text: '“Be straight with me about the dose. How hard is this going to hit?”' },
    ],
    win: [{ name: 'Arun P.', text: '“Rough few days, but the tumor’s shrinking and I kept my feet under me. That’s the deal I wanted. Thanks, doc.”' }],
  },
  nen_sstr: {
    portrait: 'portrait_greta',
    arrival: [
      { name: 'Nurse Bea', text: '“Greta V., seventy-one. Years of being told it was ‘just the flushing’ before anyone thought to scan her. Sharp as a tack, and she’s done her reading.”', portrait: BEA },
      { name: 'Greta V.', text: '“Don’t you dare talk over my head, dear. I’ve looked it all up. Now. What lights up on that clever scan of yours?”', portrait: 'portrait_greta' },
    ],
    intro: [
      { name: 'Greta V.', text: '“So it’s the scan that finds the little tumors, and now the treatment that follows them. Clever.”' },
      { name: 'Greta V.', text: '“You send a speck of radiation straight to them. Marvelous. Only mind my kidneys, dear. They’re not young.”' },
    ],
    win: [{ name: 'Greta V.', text: '“The flushing’s settling and my kidneys held. At my age, that’s a very good day. Thank you, dear.”' }],
  },
  sarcoma_surgery: {
    portrait: 'portrait_mara',
    arrival: [
      { name: 'Nurse Bea', text: '“Mara T., twenty-four. A dancer. A lump in the thigh that turned out to be a sarcoma. She’s more frightened about the leg than the cancer.”', portrait: BEA },
      { name: 'Mara T.', text: '“Please tell me you know what you’re doing. I need the leg. I dance. Sorry. I just… please.”', portrait: 'portrait_mara' },
    ],
    intro: [
      { name: 'Mara T.', text: '“So today’s the day you cut it out.”' },
      { name: 'Mara T.', text: '“Take a clean margin, they said. Just get all of it, and leave me the nerve. I’m trusting you.”' },
    ],
    win: [{ name: 'Mara T.', text: '“Clean margins, and I can still feel my foot. When can I try to stand? Sorry. Thank you. Really.”' }],
  },
  pancreatic_rt: {
    portrait: 'portrait_tomas',
    arrival: [
      { name: 'Nurse Bea', text: '“Tomas K., sixty-three. Pancreatic, wrapped around a vessel, so the surgeons have already said no. He knows exactly what that means.”', portrait: BEA },
      { name: 'Tomas K.', text: '“I’ve read the survival curves, doctor. I’m not here for a miracle. I’m here for good weeks. Let’s talk about how we get them.”', portrait: 'portrait_tomas' },
    ],
    intro: [
      { name: 'Tomas K.', text: '“So we aim the beams, like you said. Surgery’s off the table, I know.”' },
      { name: 'Tomas K.', text: '“Hold it back, keep the pain down. I’ll take good weeks wherever I can get them.”' },
    ],
    win: [{ name: 'Tomas K.', text: '“Smaller, and it hasn’t spread. Not a cure. I know that. But it bought me time, and the pain’s eased. I’ll take it.”' }],
  },
  cml_tki: {
    portrait: 'portrait_ravi',
    arrival: [
      { name: 'Nurse Bea', text: '“Last of the morning is Ravi S., fifty-eight. Tired, heavy under the left ribs, a white count off the chart. About to be a granddad. Keen to keep it quiet at work.”', portrait: BEA },
      { name: 'Ravi S.', text: '“The nurse said this might be the kind you manage with a pill. Is that really true? I’ve got my grandchild’s birthday to be around for.”', portrait: 'portrait_ravi' },
    ],
    intro: [
      { name: 'Ravi S.', text: '“So it really is a pill. Chronic myeloid, you called it. One rogue broken overactive gene.”' },
      { name: 'Ravi S.', text: '“If a pill can switch it back off, I’ll take it every day without fail. Just let me keep this quiet, and let me see my grandson again.”' },
    ],
    win: [{ name: 'Ravi S.', text: '“Counts back to normal, and I barely feel the pill. When that stubborn clone flared up you changed the drug and stayed ahead of it. I’ll take the pill for as long as it takes. Thank you, doctor.”' }],
  },
  lymphoma_bite: {
    portrait: 'portrait_nadia',
    arrival: [
      { name: 'Nurse Bea', text: '“New referral: Nadia R., sixty-two. Follicular lymphoma, treated years ago, kept quiet, and now it’s back. Retired teacher, still marks essays for the school down the road. Steady as they come.”', portrait: BEA },
      { name: 'Nadia R.', text: '“It came back, then. I rather suspected. I taught long enough to read a room. So, doctor, what’s the new plan?”', portrait: 'portrait_nadia' },
    ],
    intro: [
      { name: 'Nadia R.', text: '“The chemo did its work last time, but not for good. This one’s different, you said. It uses my own cells.”' },
      { name: 'Nadia R.', text: '“A bridge, was it, between my T-cells and the lymphoma. I like the thought of my own body finishing the job. Tell me what to watch for.”' },
    ],
    win: [{ name: 'Nadia R.', text: '“The nodes have settled and I feel like myself again. My own T-cells did that, with a little matchmaking. Thank you, doctor. I’ve essays to get back to.”' }],
  },
}
