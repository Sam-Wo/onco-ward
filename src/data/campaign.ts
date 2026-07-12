// Campaign registry — the source of truth for the ward's case doors (design doc §5). Each case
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
}

// Colours are hardcoded here (not imported from config) to keep this a pure data module; they mirror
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
  },
  {
    id: 'bcell_all',
    n: 2,
    title: 'B-ALL / Lymphoma',
    patient: 'Milo T.',
    modality: 'CAR-T',
    blurb: 'Engineer CAR-T cells against CD19 — manage cytokine storm and exhaustion; watch for CD19-negative escape.',
    entryScene: 'CarTRoom',
    color: 0x7ed957,
    ready: true,
  },
  {
    id: 'melanoma_checkpoint',
    n: 3,
    title: 'Melanoma',
    patient: 'Sofia L.',
    modality: 'Checkpoint inhibitor',
    blurb: 'Cut the immune brakes and let the T-cell swarm clean up — pace the irAE risk; MHC-I-loss clones hide.',
    entryScene: 'CheckpointRoom',
    color: 0x8bb6dd,
    ready: true,
  },
  {
    id: 'crc_hcc',
    n: 4,
    title: 'Colorectal / Hepatocellular',
    patient: 'Arun P.',
    modality: 'Chemo → mAb → ADC',
    blurb: 'Balance the dose against marrow/gut/hair toxicity; efflux pumps blunt the same dose over cycles.',
    entryScene: 'ChemoRoom',
    color: 0xe6b34d,
    ready: true,
  },
  {
    id: 'nen_sstr',
    n: 5,
    title: 'Neuroendocrine Tumour',
    patient: 'Greta V.',
    modality: 'RLT',
    blurb: 'Time radioligand delivery to the isotope half-life; spare the kidneys; SSTR downregulates over cycles.',
    entryScene: 'RltRoom',
    color: 0xe0674f,
    ready: true,
  },
  {
    id: 'sarcoma_surgery',
    n: 6,
    title: 'Soft-tissue Sarcoma',
    patient: 'Mara T.',
    modality: 'Surgery',
    blurb: 'A localized limb sarcoma — resect it with a clean (R0) margin, sparing the neurovascular bundle.',
    entryScene: 'SurgeryRoom',
    color: 0x6fcf7f,
    ready: true,
  },
  {
    id: 'pancreatic_rt',
    n: 7,
    title: 'Pancreatic Cancer',
    patient: 'Tomas K.',
    modality: 'Radiotherapy',
    blurb: 'Locally advanced disease — cross-fire beams onto the tumour while sparing the kidney, bowel and cord.',
    entryScene: 'RadiationRoom',
    color: 0x5bb3c9,
    ready: true,
  },
]

export const caseById = (id: string): CaseDef | undefined => CAMPAIGN.find((c) => c.id === id)
