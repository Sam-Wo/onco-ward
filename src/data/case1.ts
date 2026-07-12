// Case 1 — HER2+ Breast Cancer (design doc §6). Content is data so the difficulty toggle can
// swap General-Audience wording for Attending-mode drug names without touching scene code.
import type { Difficulty } from '../state/GameState'

export const CASE1_ID = 'her2_breast'

export interface CaseText {
  id: string
  title: (d: Difficulty) => string
}

export const patient = {
  name: 'Dana R.',
  age: 47,
  // light, humanising, 2–3 sentences (design doc §6 Beat 1).
  blurb:
    'Dana, 47, came in after finding a lump. Biopsy confirms an invasive breast carcinoma. ' +
    'She teaches high-school chemistry and wants to know the plan in plain terms.',
}

// drug-name aware label: General Audience sees the class, Attending sees the molecule.
export const drugName = (d: Difficulty, general: string, attending: string) =>
  d === 'attending' ? attending : general

// Tumor Board briefing beats — shown one panel at a time.
export const briefing = (d: Difficulty): { title: string; body: string }[] => [
  {
    title: 'Pathology',
    body: 'Invasive ductal carcinoma. We need to know what is driving it before we pick a weapon.',
  },
  {
    title: 'IHC stain — HER2',
    body:
      'The tissue is stained for HER2, a growth-signal receptor on the cell surface. Dense brown ' +
      'staining = HER2 3+: these cells massively over-express HER2 and lean on it to grow.',
  },
  {
    title: 'The target',
    body:
      'HER2 over-expression is a liability we can exploit. An antibody that clamps onto HER2 flags ' +
      'the cell for the immune system and blunts its growth signal.',
  },
  {
    title: 'First-line choice',
    body:
      'We start with ' +
      drugName(d, 'a HER2 antibody', 'trastuzumab') +
      ' — a monoclonal antibody (mAb) aimed squarely at HER2.',
  },
]

// Mechanism Cards (design doc §3.3) — unlocked first time a modality/idea appears.
export const MECHANISM_CARDS: Record<string, { title: string; body: string }> = {
  mab_adcc: {
    title: 'Monoclonal Antibodies & ADCC',
    body:
      'A monoclonal antibody is a Y-shaped protein engineered to bind one specific surface antigen — ' +
      "here, HER2. Binding does two things: it dampens HER2's growth signalling, and its Fc tail acts " +
      'as a flag. Natural-killer cells and macrophages recognise that flag and lyse the tagged cell — ' +
      'antibody-dependent cellular cytotoxicity (ADCC). Specificity is the whole game: the antibody only ' +
      'works on cells that actually display enough HER2.',
  },
  antigen_heterogeneity: {
    title: 'Antigen Heterogeneity & Target Loss',
    body:
      'A tumour is not one clone — it is a mixed population. Some cells carry less HER2 than others, and ' +
      'under antibody pressure the high-expressers die first while HER2-low clones survive and repopulate. ' +
      "That is why a pure HER2 antibody's response is rarely complete: the cells left standing are the ones " +
      "it can barely see. The fix is a weapon that still hits low-expressers — which is where ADCs come in.",
  },
}
