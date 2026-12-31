// Campaign registry - the source of truth for the ward's case doors (design doc §5). Each case
// maps to the treatment scene(s) that play it. `ready` flips to true once a case's minigame scene
// is integrated (registered in main.ts + routed from the Hub); un-ready cases show as "coming
// soon" doors so the ward can display the whole campaign before every room is built.
//
// Case 1 is special-cased in the Hub (Tumor Board briefing → mAb room → ADC room). Cases 2–5 each
// launch a single self-contained minigame scene (which carries its own intro/resistance/epilogue).

export interface CaseDef {
  id: string
  n: number
  title: string // the cancer
  patient: string
  modality: string // short modality chain, for the door subtitle
  blurb: string
  entryScene: string // scene the Hub starts when the case door is entered (Case 1 handled specially)
  color: number // door accent (hex)
  ready: boolean // minigame scene integrated yet?
  // --- Day-based sequencing (design doc §5, ward-round model) ---
  admitDay: number // first ward day this case appears at the Tumor Board to be admitted
  resistanceDay?: number // day the SECOND act matures (resistance/relapse); absent ⇒ single-act case
  resistanceAfter?: string[] // case ids that must ALSO be complete before the 2nd act surfaces (so the
  // relapse re-presents amid/after that day's fresh cases, not the instant the day turns over)
  act1Key?: string // roomsCleared token that marks Act 1 done ('mab' | 'cart'); two-act cases only
}

// Colors are hardcoded here (not imported from config) to keep this a pure data module; they mirror
// the PAL palette so the Hub reads as one game.
export const CAMPAIGN: CaseDef[] = [
  {
    id: 'her2_breast',
    n: 1,
    title: 'HER2+ Breast Cancer',
    patient: 'Dana R.',
    modality: 'mAb → ADC',
    blurb: 'Antibody first; when HER2-low clones escape, switch to an ADC whose payload splashes onto them.',
    entryScene: 'TumorBoard',
    color: 0xb5479b,
    ready: true,
    admitDay: 1,
    resistanceDay: 2, // HER2-low clones rebiopsied "days later" → ADC
    resistanceAfter: ['melanoma_checkpoint', 'nen_sstr'], // surfaces once Day-2's fresh cases (Sofia, Greta) are cleared
    act1Key: 'mab',
  },
  {
    id: 'bcell_all',
    n: 2,
    title: 'B-ALL / Lymphoma',
    patient: 'Milo T.',
    modality: 'CAR-T',
    blurb: 'Confirm CD19 on the blasts by flow cytometry, then engineer CAR-T cells against it - managing cytokine storm and exhaustion.',
    entryScene: 'CarTRoom',
    color: 0x7ed957,
    ready: true,
    admitDay: 1,
    // Single act now: flow-cytometry diagnosis → CAR-T cures. (The BiTE relapse moved off Milo; BiteRoom is
    // benched as a standalone scene, ready for a future CD20 lymphoma case.)
  },
  {
    id: 'melanoma_checkpoint',
    n: 3,
    title: 'Melanoma',
    patient: 'Sofia L.',
    modality: 'Checkpoint → mRNA Vaccine',
    blurb: 'Cut the immune brakes first; when unrecognized subclones persist, encode her tumor neoantigens into a personalized mRNA vaccine.',
    entryScene: 'CheckpointRoom',
    color: 0x8bb6dd,
    ready: true,
    admitDay: 2,
    resistanceDay: 3, // surviving unrecognized subclones surface on ctDNA -> personalized mRNA neoantigen vaccine + anti-PD-1
    act1Key: 'checkpoint',
  },
  {
    id: 'crc_hcc',
    n: 4,
    title: 'Colorectal',
    patient: 'Arun P.',
    modality: 'Chemo',
    blurb: 'Balance the dose against marrow/gut/hair toxicity; efflux pumps blunt the same dose over cycles.',
    entryScene: 'ChemoRoom',
    color: 0xe6b34d,
    ready: true,
    admitDay: 1,
  },
  {
    id: 'nen_sstr',
    n: 5,
    title: 'Neuroendocrine Tumor',
    patient: 'Greta V.',
    modality: 'RLT',
    blurb: 'Time radioligand delivery to the isotope half-life; spare the kidneys; SSTR downregulates over cycles.',
    entryScene: 'RltRoom',
    color: 0xe0674f,
    ready: true,
    admitDay: 2, // a fresh Day-2 case, so Dana's ADC + Milo's BiTE re-present amid new patients (not alone)
  },
  {
    id: 'sarcoma_surgery',
    n: 6,
    title: 'Soft-tissue Sarcoma',
    patient: 'Mara T.',
    modality: 'Surgery → Brachy',
    blurb: 'Resect a deep high-grade sarcoma with a clean (R0) margin; if it recurs in the surgical bed, irradiate it.',
    entryScene: 'SurgeryRoom',
    color: 0x6fcf7f,
    ready: true,
    admitDay: 3,
    resistanceDay: 4, // local recurrence in the surgical bed matures the next day → salvage radiotherapy
    act1Key: 'surgery',
  },
  {
    id: 'pancreatic_rt',
    n: 7,
    title: 'Pancreatic Cancer',
    patient: 'Tomas K.',
    modality: 'Radiotherapy',
    blurb: 'Locally advanced disease - cross-fire beams onto the tumor while sparing the kidney, bowel and cord.',
    entryScene: 'RadiationRoom',
    color: 0x5bb3c9,
    ready: true,
    admitDay: 3,
  },
  {
    id: 'cml_tki',
    n: 8,
    title: 'Chronic Myeloid Leukemia',
    patient: 'Ravi S.',
    modality: 'TKI',
    blurb: 'BCR-ABL is a fusion kinase stuck ON - plug its ATP pocket with a TKI, then switch drugs when the T315I gatekeeper mutation resists.',
    entryScene: 'KinaseRoom', // lock-and-key TKI game (replaced the old TkiRoom dose/toxicity loop)
    color: 0xa77bd6,
    ready: true,
    admitDay: 3, // finale case, but shares the last day with Mara + Tomas so it isn't a lone bed
  },
  {
    id: 'lymphoma_bite',
    n: 9,
    title: 'B-cell Lymphoma',
    patient: 'Nadia R.',
    modality: 'Bispecific',
    blurb: 'Relapsed follicular lymphoma after chemo - a CD20xCD3 bispecific bridges her T-cells to the CD20+ lymphoma cells.',
    entryScene: 'BiteRoom',
    color: 0x9b7ec9,
    ready: true,
    admitDay: 2, // reuses Milo's bed once he's discharged (bcell_all completes on Day 1) - see Hub bed '9'
  },
]

export const caseById = (id: string): CaseDef | undefined => CAMPAIGN.find((c) => c.id === id)
