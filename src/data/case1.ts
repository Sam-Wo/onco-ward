// Case 1 — HER2+ Breast Cancer (design doc §6). Content is data so the difficulty toggle can
// swap General-Audience wording for Attending-mode drug names without touching scene code.
import type { Difficulty } from '../state/GameState'
import type { Annotation } from '../systems/SlideViewer'
import type { LabsSpec } from '../systems/LabsPanel'
import type { ImagingSpec } from '../systems/ImagingViewer'
import type { GeneAlteration } from './genetics'
import { HER2_AMPLIFICATION } from './genetics'
import { PAL } from '../config'

export const CASE1_ID = 'her2_breast'

// Each briefing beat drives the left-hand viewport: annotated histology, the genetics schematic, a
// labs/biomarker panel, or a scan. The narration (title/body) sits on the right — so the diagnostic
// reasoning is visual: tissue → protein → gene → labs/imaging → treatment.
export type BeatVisual =
  | { kind: 'slide'; texture: string; caption: string; annotations?: Annotation[]; inset?: { texture: string; label: string } }
  | { kind: 'genes'; alteration: GeneAlteration }
  | { kind: 'binding' } // antibody↔antigen lock-and-key specificity schematic
  | { kind: 'labs'; spec: LabsSpec } // tumour markers / flow cytometry / molecular panel
  | { kind: 'imaging'; spec: ImagingSpec } // CT / MRI / functional PET

export interface Beat {
  title: string
  body: string
  visual: BeatVisual
  explain?: string // plain-language one-liner, shown in a softer tone under the body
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

// Tumor Board briefing beats — one viewport + narration per step.
export const briefing = (d: Difficulty): Beat[] => [
  {
    title: 'Pathology (H&E)',
    body:
      'Invasive ductal carcinoma. Nests of tumour cells infiltrate the stroma — but morphology alone ' +
      "won't tell us how to treat it. We need to know what's driving these cells.",
    visual: {
      kind: 'slide',
      texture: 'he_breast',
      caption: 'H&E — haematoxylin (blue nuclei) & eosin (pink cytoplasm/stroma)',
      annotations: [
        { nx: 0.5, ny: 0.42, text: 'Nests of tumour cells', side: 'right', color: PAL.tumor },
        { nx: 0.28, ny: 0.24, text: 'Enlarged, irregular nuclei', side: 'left' },
        { nx: 0.2, ny: 0.72, text: 'Pink desmoplastic stroma', side: 'left', color: PAL.decoyB },
      ],
    },
    explain: 'In plain terms: this is the cancer under the microscope — the purple blobs are crowded, abnormal cells.',
  },
  {
    title: 'IHC stain — HER2',
    body:
      'We stain for the HER2 protein on the cell surface. Strong, COMPLETE brown membrane staining ' +
      'wrapping every cell = HER2 3+: these cells massively over-express HER2 and lean on it to grow.',
    visual: {
      kind: 'slide',
      texture: 'ihc_her2_3plus',
      caption: 'HER2 IHC 3+ — strong complete membranous (DAB) staining',
      annotations: [
        { nx: 0.5, ny: 0.5, text: 'Complete brown membrane = 3+', side: 'right', color: PAL.warn },
        { nx: 0.26, ny: 0.32, text: 'Pale blue nuclei inside', side: 'left' },
      ],
      inset: { texture: 'ihc_her2_0', label: 'HER2 0 — normal' },
    },
    explain: "In plain terms: the brown stain marks a protein 'antenna' called HER2. More brown = more antennae = our target.",
  },
  {
    title: 'Why so much HER2?',
    body:
      HER2_AMPLIFICATION.headline +
      ' The protein flood traces straight back to the gene: extra copies of ERBB2 mean the cell ' +
      'builds far more HER2 receptor than normal.',
    visual: { kind: 'genes', alteration: HER2_AMPLIFICATION },
    explain: 'In plain terms: the cell has too many copies of the HER2 gene, so it builds far too many HER2 antennae.',
  },
  {
    title: 'First-line choice',
    body:
      'HER2 3+ hands us a precise target. We start with ' +
      drugName(d, 'a HER2 antibody', 'trastuzumab') +
      ' — a monoclonal antibody that clamps onto the receptor and flags the cell for the immune system.',
    visual: { kind: 'binding' },
    explain: 'In plain terms: a guided antibody sticks to HER2 and flags the cell for the immune system to destroy.',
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
