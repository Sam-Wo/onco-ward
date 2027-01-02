// Library / Codex - a reference room reached from the ward, now organized as three walk-up STATIONS
// that map onto the painted furniture:
//   📚 Bookshelf  → "Mechanisms": the text mechanism cards (the reading codex).
//   🖥️ Workstation → "Simulator": launch any minigame in practice mode (the future home of the
//                     animated mechanism panels).
//   🩻 Imaging desk → "Scans & Slides": the real histology + radiology we generate, plus a schematic
//                     Ga-68-DOTATATE PET for the theranostics teaching moment.
// Everything unlocks as its case is completed. No game loop - a quiet reference room; only ever
// returns to the Hub.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { caseState } from '../data/schedule'
import { caseById } from '../data/campaign'
import { Button, label } from '../ui/widgets'
import type { MechPanel } from '../systems/viz/types'
import Theranostics from '../systems/viz/Theranostics'
import CellCycle from '../systems/viz/CellCycle'
import BeamConvergence from '../systems/viz/BeamConvergence'
import CarTConstruct from '../systems/viz/CarTConstruct'
import Her2Amp from '../systems/viz/Her2Amp'
import BrafMapk from '../systems/viz/BrafMapk'
import AdcBystander from '../systems/viz/AdcBystander'
import BiteBridge from '../systems/viz/BiteBridge'
import TkiPocket from '../systems/viz/TkiPocket'
import Angiogenesis from '../systems/viz/Angiogenesis'
import ApoptosisEvasion from '../systems/viz/ApoptosisEvasion'
import ReplicativeImmortality from '../systems/viz/ReplicativeImmortality'
import Metastasis from '../systems/viz/Metastasis'
import WarburgMetabolism from '../systems/viz/WarburgMetabolism'
import GenomeInstability from '../systems/viz/GenomeInstability'
import FlowCytometry from '../systems/viz/FlowCytometry'
import Qpcr from '../systems/viz/Qpcr'
import FishProtocol from '../systems/viz/FishProtocol'
import IhcMethod from '../systems/viz/IhcMethod'
import NgsSequencing from '../systems/viz/NgsSequencing'
import { REFERENCES, REF_SECTIONS, type Citation } from '../data/references'
import { GLOSSARY } from '../data/glossary'
import { QUIZ } from '../data/quiz'
import { t, type I18nKey } from '../i18n'
import { Audio } from '../systems/audio'
import { Telemetry } from '../systems/telemetry'

interface Card {
  id: string
  title: string
  subtitle: string
  body: string
}

// The full mechanism set, covering every modality in the game. Bodies are written to be accurate and
// oncologist-safe: mechanism-level teaching, no dosing or clinical advice.
const CARDS: Card[] = [
  {
    id: 'mab_adcc',
    title: 'Monoclonal antibodies & ADCC',
    subtitle: 'Flagging a cell for immune killing',
    body:
      'A monoclonal antibody is engineered to bind one specific surface antigen - for example HER2, ' +
      'overexpressed on some breast and gastric cancers. Its variable (Fab) end grips the antigen while ' +
      'its constant (Fc) tail projects outward like a flag. Natural killer (NK) cells read that Fc flag ' +
      'through their CD16 receptor and lyse the tagged cell - antibody-dependent cellular cytotoxicity ' +
      '(ADCC). Specificity is everything: the antibody only helps where the antigen is genuinely present, ' +
      'so target selection defines the whole therapy.',
  },
  {
    id: 'antigen_heterogeneity',
    title: 'Antigen heterogeneity & target loss',
    subtitle: 'Why a single target can fail',
    body:
      'A tumor is rarely one uniform clone; it is a mosaic of subpopulations expressing the target ' +
      'antigen at different levels. When an antibody applies selective pressure, high-expressing cells are ' +
      'cleared but antigen-low or antigen-negative clones survive and repopulate - acquired resistance by ' +
      'target loss. This is why an early response can be followed by relapse with a phenotypically ' +
      '"colder" tumor. Antibody-drug conjugates partly rescue this, since a diffusible payload can still ' +
      'reach low-expressers that a naked antibody would miss.',
  },
  {
    id: 'adc_bystander',
    title: 'Antibody-drug conjugates (ADCs)',
    subtitle: 'The antibody as a guided missile',
    body:
      'An ADC has three parts: a targeting antibody, a chemical linker, and a potent cytotoxic payload too ' +
      'toxic to give systemically on its own. The antibody binds its antigen (e.g. HER2-high cells), the ' +
      'complex is internalised, and the linker is cleaved inside the cell to release the payload and kill ' +
      'it. With a membrane-permeable payload the drug can also diffuse out and kill neighboring HER2-low ' +
      'cells - the bystander effect - broadening coverage across a heterogeneous tumor. Linker stability ' +
      'and payload potency set both the efficacy and the off-target toxicity.',
  },
  {
    id: 'car_t',
    title: 'CAR-T cells',
    subtitle: 'A living, engineered drug',
    body:
      "Chimeric antigen receptor T-cells are the patient's own T-cells re-engineered to express a " +
      'synthetic receptor - an extracellular scFv (e.g. anti-CD19) fused to a costimulatory domain and ' +
      'CD3ζ signaling - so they recognize the tumor antigen directly, without MHC. Reinfused, they ' +
      'are a living drug that expands in vivo and can persist for months. Rapid activation can trigger ' +
      'cytokine release syndrome (CRS), typically managed with the IL-6 blocker tocilizumab, alongside ' +
      'neurotoxicity. Relapse often occurs through CD19-negative antigen escape, which motivates ' +
      'dual-target constructs.',
  },
  {
    id: 'checkpoint',
    title: 'Checkpoint inhibitors',
    subtitle: 'Taking the brakes off T-cells',
    body:
      "Tumors switch on the immune system's own off-switches - the checkpoint receptors PD-1 and CTLA-4 - " +
      "that normally restrain T-cells so they don't attack healthy tissue. Antibodies that block these " +
      "receptors lift the brakes, so the patient's OWN T-cells recognize and kill the tumor; the drug never " +
      'touches the cancer directly. The two checkpoints act at different stages: CTLA-4 blockade (ipilimumab) ' +
      'frees T-cells as they are first primed in the lymph node, while PD-1 / PD-L1 blockade (nivolumab, ' +
      'pembrolizumab) re-arms exhausted T-cells already inside the tumor - which is why the two are sometimes ' +
      'combined for a stronger response. Because the brake is released body-wide, the signature toxicity is ' +
      'autoimmunity: immune-related adverse events (irAEs) such as colitis, pneumonitis, hepatitis, dermatitis ' +
      'or thyroiditis, managed by holding the drug and, when severe, corticosteroids. The tumors most likely to ' +
      'respond are the inflamed, mutation-heavy ones - high tumour mutational burden, MSI-high, or PD-L1 ' +
      'positive - that give T-cells plenty to see. Resistance arises when a tumor stops presenting antigen ' +
      'altogether (loss of MHC class I or β2-microglobulin, B2M), so the freed T-cell has nothing to recognize. ' +
      'When it does work, though, the response can be remarkably durable - a long tail of patients in lasting remission.',
  },
  {
    id: 'mrna_vaccine',
    title: 'Personalized mRNA cancer vaccines',
    subtitle: 'Training new T-cell clones on tumor neoantigens',
    body:
      'Checkpoint inhibitors only release the brakes on T-cells that already recognize the tumor; when a subclone ' +
      'lacks pre-existing T-cell recognition, unbraking alone leaves it untouched. An individualized neoantigen ' +
      'therapy (such as mRNA-4157 / V940) sequences the patient’s tumor DNA and RNA against normal blood to ' +
      'identify somatic, tumor-only mutant peptides (neoantigens) predicted to bind the patient’s own HLA grooves. ' +
      'Up to dozens of chosen neoepitopes are encoded onto a single mRNA strand packaged in lipid nanoparticles ' +
      '(LNPs). Taken up by dendritic cells in draining lymph nodes, the mRNA is translated and presented on MHC ' +
      'class I and II to prime a fresh, polyclonal T-cell repertoire covering multiple tumor clones at once - ' +
      'paired with anti-PD-1 blockade so adaptive PD-L1 expression at the tumor bed cannot re-brake the newly ' +
      'trained T-cells.',
  },
  {
    id: 'chemo',
    title: 'Cytotoxic chemotherapy',
    subtitle: 'Hitting cells while they divide',
    body:
      'Classical cytotoxics kill cells that are actively dividing, and many are cell-cycle-phase-specific ' +
      '(antimetabolites, for instance, act in S-phase). They cannot distinguish tumor from healthy ' +
      'tissue, so fast-turnover tissues - bone marrow, gut mucosa, hair follicles - take collateral ' +
      'damage, producing the dose-limiting toxicities of myelosuppression and mucositis. The gap between ' +
      'an effective dose and an unacceptably toxic one is the therapeutic window, which is why doses are ' +
      'capped and cycled to allow recovery. Over time, drug-efflux pumps (e.g. P-glycoprotein / ABCB1) ' +
      'expel the drug and drive resistance.',
  },
  {
    id: 'rlt',
    title: 'Radioligand therapy (RLT)',
    subtitle: 'Targeted internal radiation',
    body:
      'Radioligand therapy couples a targeting molecule to a therapeutic radionuclide - for example ' +
      'Lu-177-DOTATATE, which binds somatostatin receptor 2 (SSTR2) on well-differentiated neuroendocrine ' +
      'tumors. The bound beta-emitter irradiates the target cell and, through "crossfire", neighboring ' +
      'cells within a few millimetres, covering cells with lower receptor density. It is theranostic: the ' +
      'same vector labeled with Ga-68 is imaged on PET to confirm target expression before treating. ' +
      'Kidneys are dose-limiting - co-infused amino acids reduce renal uptake - and SSTR downregulation is ' +
      'a route to resistance.',
  },
  {
    id: 'surgery',
    title: 'Surgical resection',
    subtitle: 'Cutting the disease out',
    body:
      'For localized disease, surgery offers curative intent by physically removing the tumor with a rim ' +
      'of surrounding normal tissue. The goal is an R0 resection - microscopically negative margins - ' +
      'whereas cancer at the inked edge (R1, a positive margin) leaves disease behind and predicts local ' +
      'recurrence. How wide a margin can be taken is bounded by nearby organs-at-risk that must be spared ' +
      'to preserve function. When a clear margin cannot be achieved surgically, adjuvant radiation or ' +
      'systemic therapy is used to address the residual disease.',
  },
  {
    id: 'radiation',
    title: 'Radiation therapy',
    subtitle: 'Focusing dose with crossed beams',
    body:
      'External-beam radiotherapy uses photon beams to damage tumor-cell DNA, aiming to kill clonogens ' +
      'while sparing the tissue around them. Multiple beams enter from different angles and cross-fire on ' +
      'the target, concentrating dose at the tumor while keeping any single path through organs-at-risk ' +
      'below tolerance. Treatment is fractionated into small daily doses so normal tissue can repair ' +
      'between sessions and the tumor reoxygenates. Hypoxic tumor regions are relatively radioresistant, ' +
      'because oxygen is needed to "fix" the radiation-induced DNA damage.',
  },
  {
    id: 'bcr_abl_tki',
    title: 'BCR-ABL & tyrosine-kinase inhibitors',
    subtitle: "Plugging a kinase stuck 'on'",
    body:
      'Chronic myeloid leukemia is driven by BCR-ABL1, a fusion kinase created by the Philadelphia ' +
      'chromosome - the t(9;22) translocation. The fusion protein is a constitutively active tyrosine ' +
      'kinase: it burns ATP to phosphorylate its targets non-stop, forcing relentless proliferation. ' +
      'Tyrosine-kinase inhibitors (TKIs) are ATP-competitive drugs that occupy that ATP pocket and switch ' +
      'the signal off - imatinib first, then the 2nd-generation nilotinib and dasatinib. The T315I ' +
      '"gatekeeper" mutation bulks up the pocket entrance and resists all three. Ponatinib is engineered to ' +
      'reach past the gatekeeper within the ATP pocket, while asciminib (a STAMP inhibitor) binds the ' +
      'separate allosteric myristoyl pocket, bypassing the ATP site entirely - so both remain options at T315I.',
  },

  // ---- Drivers & targets: the molecular biology behind the cases ----
  {
    id: 'her2_amp',
    title: 'HER2 amplification',
    subtitle: 'A growth receptor in overdrive',
    body:
      'HER2 (ERBB2) is a receptor tyrosine kinase on the cell surface. When its gene is amplified - many ' +
      'extra copies - the receptor is massively over-expressed and the growth pathways it drives fire far ' +
      'too strongly, pushing relentless proliferation. That over-expression is exactly what makes it a ' +
      'target: abundant and specific enough for an anti-HER2 antibody (or an antibody-drug conjugate) to ' +
      'home in on. It is scored on tissue by immunohistochemistry (0 to 3+) and FISH.',
  },
  {
    id: 'braf_v600e',
    title: 'BRAF V600E',
    subtitle: 'A jammed MAPK growth switch',
    body:
      'BRAF is a kinase in the MAPK growth cascade: a surface receptor activates RAS, which activates BRAF, ' +
      'then MEK, then ERK, which tells the nucleus to divide. A V600E point mutation locks BRAF in the "on" ' +
      'state, so the cascade fires continuously with no upstream signal - constant proliferation. It is ' +
      'found in roughly half of melanomas and is directly targetable with BRAF/MEK inhibitors, though highly ' +
      'immunogenic melanomas often lead with immunotherapy instead.',
  },
  {
    id: 'kras_mut',
    title: 'KRAS mutation',
    subtitle: 'The switch upstream of the pathway',
    body:
      'KRAS sits at the top of the same MAPK cascade, just under the receptor. An activating KRAS mutation ' +
      '(e.g. G12) jams that switch on, driving growth - and because the signal now originates downstream of ' +
      'the receptor, it makes anti-EGFR antibodies useless (no point blocking a receptor the tumor has ' +
      'bypassed). KRAS has long been hard to drug directly, which is why KRAS-mutant tumors often lean on a ' +
      'cytotoxic-chemotherapy backbone.',
  },
  {
    id: 'sstr2',
    title: 'Somatostatin receptor 2 (SSTR2)',
    subtitle: 'Image it, then irradiate it',
    body:
      'SSTR2 is over-expressed on well-differentiated neuroendocrine tumors, and it is the basis of ' +
      'theranostics: label a somatostatin-analogue peptide with a diagnostic isotope (Ga-68) to IMAGE where ' +
      'the receptor is on PET, then label the same peptide with a therapeutic isotope (Lu-177) to irradiate ' +
      'those exact cells from within - radioligand therapy. Receptor density predicts response; SSTR can ' +
      'downregulate over cycles, a route to resistance.',
  },
]

// Per-card accent color (from the locked palette) - purely cosmetic, to give the grid variety.
const ACCENT: Record<string, number> = {
  mab_adcc: PAL.nk,
  antigen_heterogeneity: PAL.tumorLo,
  adc_bystander: PAL.antibody,
  car_t: PAL.scrub,
  checkpoint: PAL.antigen,
  mrna_vaccine: PAL.good,
  chemo: PAL.decoyA,
  rlt: PAL.decoyB,
  surgery: PAL.good,
  radiation: PAL.warn,
  her2_amp: PAL.tumor,
  braf_v600e: PAL.decoyB,
  kras_mut: PAL.decoyA,
  sstr2: PAL.antigen,
  bcr_abl_tki: PAL.scrub,
}

// Which case unlocks each card - a card becomes readable once that case is complete (in addition to
// any earlier in-game unlock). This is the fix for "cleared everything but cards stay locked".
const CARD_CASE: Record<string, string> = {
  mab_adcc: 'her2_breast',
  antigen_heterogeneity: 'her2_breast',
  adc_bystander: 'her2_breast',
  her2_amp: 'her2_breast',
  car_t: 'bcell_all',
  checkpoint: 'melanoma_checkpoint',
  mrna_vaccine: 'melanoma_checkpoint',
  braf_v600e: 'melanoma_checkpoint',
  chemo: 'crc_hcc',
  kras_mut: 'crc_hcc',
  rlt: 'nen_sstr',
  sstr2: 'nen_sstr',
  surgery: 'sarcoma_surgery',
  radiation: 'pancreatic_rt',
  bcr_abl_tki: 'cml_tki',
}

// Unlock every Mechanism Card whose case is complete. Exported so the Hub can run it the MOMENT a case
// finishes (which drives the "new material in the Library" badge), not only when the Library is opened.
// Returns true if anything was newly unlocked.
export function syncCodexUnlocks(): boolean {
  let any = false
  for (const card of CARDS) {
    const caseId = CARD_CASE[card.id]
    if (caseId && State.case(caseId).complete && State.unlockCodex(card.id)) any = true
  }
  return any
}

// The research LOOP: a mechanism card sits in one of three tiers driven by its case's live state.
//   locked   - the case hasn't been referred to the ward yet (nothing to read)
//   research - the case is ON the ward but not yet finished → a PRE-treatment primer is readable now
//   unlocked - the case is complete → the full mechanism (+ its papers/sim/imaging) is open
// This is what lets a player "read up before they treat", then get the full write-up as the payoff.
export type CardTier = 'locked' | 'research' | 'unlocked'
export function cardTier(cardId: string): CardTier {
  if (State.hasCodex(cardId)) return 'unlocked'
  const caseId = CARD_CASE[cardId]
  if (!caseId) return 'locked'
  const st = caseState(caseId)
  if (st === 'complete') return 'unlocked'
  if (st === 'locked') return 'locked'
  return 'research' // admittable / act1 / pending / act2 → on the ward, still open
}

// Is there a card the player could research right now that they haven't opened yet? Drives the Hub nudge.
export function researchAvailable(): boolean {
  return CARDS.some((c) => cardTier(c.id) === 'research' && !State.hasResearched(c.id))
}

// The pre-treatment primer: the opening of the card body (first couple of sentences), held to a length
// that teaches the gist without giving away the resistance/toxicity detail reserved for the full unlock.
function primerOf(body: string): string {
  const cap = 260
  if (body.length <= cap) return body
  const cut = body.slice(0, cap)
  const lastStop = cut.lastIndexOf('. ')
  return lastStop > 120 ? cut.slice(0, lastStop + 1) : cut.trimEnd() + '…'
}

// ---- Retrieval check (active recall) ----------------------------------------------------------------
// Reading a primer is passive; a single retrieval question turns it into active recall, which is what
// actually makes it stick. When a research card has a question here, the card is only marked "researched"
// (and its Hub gate cleared) once the doctor answers it - so the gate rewards understanding, not just
// opening the modal. Cards without an entry keep the old behaviour (read = researched). Sofia's checkpoint
// card is the first; the distractors are the OTHER mechanisms in the game, the meaningful confusables.
// NOTE: literal copy for now, matching the mechanism cards (which are also literal); localise together later.
interface Retrieval {
  q: string
  options: { text: string; correct?: boolean }[]
  explain: string // shown after the correct answer lands
  hint: string // coaching shown on a wrong answer (the primer is hidden, so this carries the nudge)
}
const RETRIEVAL: Record<string, Retrieval> = {
  checkpoint: {
    q: 'Before you treat Sofia: which best describes what a checkpoint inhibitor actually does?',
    options: [
      { text: "Blocks the inhibitory receptors (PD-1 / CTLA-4), releasing the brakes on her own T-cells", correct: true },
      { text: 'Carries a cytotoxic payload directly into each melanoma cell' },
      { text: 'Binds a surface antigen to flag the tumour cell for the immune system' },
    ],
    explain: "Exactly - it never touches the tumour directly. Blocking PD-1 / CTLA-4 takes the brakes off Sofia's own T-cells, and they do the killing.",
    hint: 'Not quite. A checkpoint inhibitor acts on the T-CELL, not the tumour cell - it releases an immune brake. Try again.',
  },
}

// ---- Simulator station: every minigame, launchable in practice mode. Unlocks with its case. Two tabs:
// the treatment minigames and the diagnostic lab benches (each unlocks with the case its lab method
// animation is tied to; PD-L1 rides with the checkpoint case, RECIST with the bowel-cancer liver mets). ----
type SimGroup = 'therapy' | 'diagnostic'
interface Sim {
  id: string
  scene: string
  case: string
  title: string
  sub: string
  accent: number
  group?: SimGroup // default 'therapy'
}
const SIMS: Sim[] = [
  { id: 'mab', scene: 'MabRoom', case: 'her2_breast', title: 'Monoclonal antibody', sub: 'ADCC - flag & lyse', accent: PAL.nk },
  { id: 'adc', scene: 'AdcRoom', case: 'her2_breast', title: 'Antibody-drug conjugate', sub: 'Internalise & bystander', accent: PAL.antibody },
  { id: 'cart', scene: 'CarTRoom', case: 'bcell_all', title: 'CAR-T therapy', sub: 'Living drug vs. CRS', accent: PAL.scrub },
  { id: 'bite', scene: 'BiteRoom', case: 'bcell_all', title: 'Bispecific engager (BiTE)', sub: 'Bridge T-cell to blast', accent: PAL.nk },
  { id: 'checkpoint', scene: 'CheckpointRoom', case: 'melanoma_checkpoint', title: 'Checkpoint inhibitor', sub: 'Release the T-cell brakes', accent: PAL.antigen },
  { id: 'vaccine', scene: 'VaccineRoom', case: 'melanoma_checkpoint', title: 'Personalized mRNA vaccine', sub: 'Encode neoantigens & prime DCs', accent: PAL.good },
  { id: 'chemo', scene: 'ChemoRoom', case: 'crc_hcc', title: 'Cytotoxic chemotherapy', sub: 'Strike in S-phase', accent: PAL.decoyA },
  { id: 'rlt', scene: 'RltRoom', case: 'nen_sstr', title: 'Radioligand therapy', sub: 'Aim, dose, spare kidneys', accent: PAL.decoyB },
  { id: 'surgery', scene: 'SurgeryRoom', case: 'sarcoma_surgery', title: 'Surgical resection', sub: 'Clear margins, spare OARs', accent: PAL.good },
  { id: 'radiation', scene: 'RadiationRoom', case: 'pancreatic_rt', title: 'Radiation therapy', sub: 'Cross-fire on the target', accent: PAL.warn },
  { id: 'tki', scene: 'KinaseRoom', case: 'cml_tki', title: 'Tyrosine kinase inhibitor', sub: 'Plug the ATP pocket, switch at T315I', accent: PAL.good },
  { id: 'sepsis', scene: 'SepsisRoom', case: 'crc_hcc', title: 'Febrile neutropenia', sub: '3 AM Sepsis Six emergency', accent: PAL.bad },
  { id: 'flow', group: 'diagnostic', scene: 'FlowRoom', case: 'bcell_all', title: 'Flow cytometry', sub: 'Gate the CD19+ blasts', accent: PAL.scrub },
  { id: 'pcr', group: 'diagnostic', scene: 'PcrRoom', case: 'cml_tki', title: 'qPCR (BCR-ABL1)', sub: 'Amplify, read the Ct', accent: PAL.antigen },
  { id: 'ihc', group: 'diagnostic', scene: 'IHCRoom', case: 'her2_breast', title: 'IHC (HER2)', sub: 'Stain & score the membrane', accent: PAL.antibody },
  { id: 'fish', group: 'diagnostic', scene: 'FishRoom', case: 'her2_breast', title: 'FISH (HER2)', sub: 'Count signals, take the ratio', accent: PAL.tumor },
  { id: 'pdl1', group: 'diagnostic', scene: 'PdlRoom', case: 'melanoma_checkpoint', title: 'PD-L1 (TPS)', sub: 'Estimate the proportion', accent: PAL.nk },
  { id: 'ngs', group: 'diagnostic', scene: 'NgsRoom', case: 'melanoma_checkpoint', title: 'NGS', sub: 'Read, align, call the variant', accent: PAL.good },
  { id: 'recist', group: 'diagnostic', scene: 'RecistRoom', case: 'crc_hcc', title: 'RECIST response', sub: 'Measure, sum, call it', accent: PAL.warn },
]

// ---- Imaging station: the real histology + radiology we generate, plus a schematic theranostic PET. ----
interface Finding {
  dx: number // horizontal offset from the body midline, in body-height units
  dy: number // vertical position from the body's top, in body-height units
  r: number // radius, in body-height units
  label?: string
  side?: 'left' | 'right'
  physiologic?: boolean // normal organ uptake (dim) vs. a tumor lesion (bright, pulsing)
}
interface GalleryItem {
  id: string
  case: string
  kind: 'image' | 'pet'
  title: string
  modality: string
  caption: string
  texture?: string
  inset?: { texture: string; label: string }
  findings?: Finding[]
  accent: number
}
const GALLERY: GalleryItem[] = [
  {
    id: 'he_breast',
    case: 'her2_breast',
    kind: 'image',
    title: 'H&E - breast carcinoma',
    modality: 'H&E',
    texture: 'he_breast',
    accent: PAL.tumor,
    caption: 'Invasive ductal carcinoma: sheets of pleomorphic cells with high nuclear grade - the tissue we then stain for HER2.',
  },
  {
    id: 'ihc_her2',
    case: 'her2_breast',
    kind: 'image',
    title: 'IHC - HER2 3+',
    modality: 'HER2 immunohistochemistry',
    texture: 'ihc_her2_3plus',
    inset: { texture: 'ihc_her2_0', label: 'HER2 0 (negative)' },
    accent: PAL.antigen,
    caption: 'Strong, complete membranous HER2 staining (3+) - the abundant, specific target anti-HER2 therapy needs. Inset: a HER2-0 negative control.',
  },
  {
    id: 'smear_ball',
    case: 'bcell_all',
    kind: 'image',
    title: 'Blood film - B-ALL',
    modality: 'Peripheral smear',
    texture: 'smear_ball',
    accent: PAL.scrub,
    caption: 'The blood is crowded with lymphoblasts: large nucleus, scant cytoplasm, open chromatin - the CD19+ cells CAR-T is built to hunt.',
  },
  {
    id: 'ga68_pet',
    case: 'nen_sstr',
    kind: 'image',
    texture: 'pet_dotatate',
    title: 'PET - SSTR2-avid NET',
    modality: 'Ga-68-DOTATATE PET (MIP)',
    accent: PAL.warn,
    caption: 'Whole-body MIP: SSTR2 lights up on Ga-68, then Lu-177 treats the same targets. The bright kidneys/spleen/bladder are physiologic uptake - exactly why kidneys are dose-limiting in RLT.',
  },
  {
    id: 'mri_sarcoma',
    case: 'sarcoma_surgery',
    kind: 'image',
    title: 'MRI - soft-tissue sarcoma',
    modality: 'T1 MRI',
    texture: 'mri_sarcoma',
    accent: PAL.good,
    caption: 'A lobulated soft-tissue mass. The plan is a wide excision - remove it with a cuff of normal tissue for a clear (R0) margin.',
  },
  {
    id: 'ct_pancreas',
    case: 'pancreatic_rt',
    kind: 'image',
    title: 'CT - pancreatic head mass',
    modality: 'Contrast CT',
    texture: 'ct_pancreas',
    accent: PAL.warn,
    caption: 'A pancreatic-head tumor abutting the mesenteric vessels: locally advanced and unresectable, which is why radiotherapy leads.',
  },
]

// ---- Cancer-mechanisms station: the animated MechPanel explainers. Split into two tabs: the therapy/
// driver mechanisms tied to each minigame, and the classical hallmarks of cancer (reference biology
// that isn't a minigame but frames every case). Each unlocks with a case it genuinely connects to. ----
type AnimGroup = 'therapy' | 'hallmark' | 'diagnostic'
interface AnimItem {
  key: string
  group: AnimGroup
  case: string
  title: string
  sub: string
  caption: string
  accent: number
  make: (s: Phaser.Scene, x: number, y: number, w: number, h: number) => MechPanel
}
// THERAPIES & DRIVERS - ordered to follow the campaign, each two-act case's pair kept adjacent
// (HER2 → ADC, CAR-T → BiTE). HALLMARKS - one per case, ordered by the case that unlocks it.
const ANIM: AnimItem[] = [
  { key: 'her2amp', group: 'therapy', case: 'her2_breast', title: 'HER2 amplification', sub: 'gene copies to receptors', accent: PAL.antibody, caption: 'Extra ERBB2 gene copies flood the surface with HER2 receptors (IHC 3+) - the target the antibody and the ADC both home in on.', make: (s, x, y, w, h) => new Her2Amp(s, x, y, w, h) },
  { key: 'adc', group: 'therapy', case: 'her2_breast', title: 'Antibody-drug conjugate', sub: 'guided payload + bystander', accent: PAL.antigen, caption: 'The antibody ferries a cytotoxic payload to HER2+ cells; once internalised it releases, and the freed drug also kills neighbouring HER2-low cells (the bystander effect).', make: (s, x, y, w, h) => new AdcBystander(s, x, y, w, h) },
  { key: 'cart', group: 'therapy', case: 'bcell_all', title: 'CAR-T cells', sub: 'the engineered receptor', accent: PAL.scrub, caption: 'How the CAR is built (scFv → costim → CD3ζ) and why it kills CD19+ cells directly, without MHC.', make: (s, x, y, w, h) => new CarTConstruct(s, x, y, w, h) },
  { key: 'bite', group: 'therapy', case: 'bcell_all', title: 'Bispecific engager (BiTE)', sub: 'one arm T-cell, one arm blast', accent: PAL.nk, caption: 'A bispecific antibody bridges a T-cell (anti-CD3) to a CD19+ blast, forcing a synapse and lysis - then the freed T-cell moves on to the next (serial killing).', make: (s, x, y, w, h) => new BiteBridge(s, x, y, w, h) },
  { key: 'brafmapk', group: 'therapy', case: 'melanoma_checkpoint', title: 'BRAF V600E', sub: 'the MAPK cascade, stuck on', accent: PAL.tumor, caption: 'A single V600E substitution locks BRAF in the "on" state, so the MAPK relay (RAS to MEK to ERK) drives the cell to divide with no signal to start.', make: (s, x, y, w, h) => new BrafMapk(s, x, y, w, h) },
  { key: 'cellcycle', group: 'therapy', case: 'crc_hcc', title: 'Cytotoxic chemotherapy', sub: 'the cell cycle', accent: PAL.decoyA, caption: 'Antimetabolites strike cells in S-phase - tumor and fast-turnover healthy tissue alike; efflux pumps drive resistance.', make: (s, x, y, w, h) => new CellCycle(s, x, y, w, h) },
  { key: 'theranostics', group: 'therapy', case: 'nen_sstr', title: 'Radioligand therapy', sub: 'image, then irradiate', accent: PAL.warn, caption: 'The same DOTATATE peptide images the SSTR2 target (Ga-68) then treats it (Lu-177); β-crossfire covers low-receptor cells; kidneys are dose-limiting.', make: (s, x, y, w, h) => new Theranostics(s, x, y, w, h) },
  { key: 'tki', group: 'therapy', case: 'cml_tki', title: 'Tyrosine kinase inhibitor', sub: 'plug the ATP pocket', accent: PAL.good, caption: 'The TKI fills BCR-ABL\'s ATP pocket so the kinase cannot signal; the T315I gatekeeper mutation blocks it, and an allosteric (myristoyl-pocket) drug gets in past it.', make: (s, x, y, w, h) => new TkiPocket(s, x, y, w, h) },
  { key: 'beams', group: 'therapy', case: 'pancreatic_rt', title: 'Radiation therapy', sub: 'crossed beams', accent: PAL.bad, caption: 'Many beams cross-fire on the tumor - high dose at the target, low dose through any one organ; fractionation lets the hypoxic core reoxygenate.', make: (s, x, y, w, h) => new BeamConvergence(s, x, y, w, h) },

  { key: 'genome', group: 'hallmark', case: 'her2_breast', title: 'Genome instability', sub: 'the mutator phenotype', accent: PAL.nk, caption: 'Defective DNA repair lets mutations accumulate unchecked - the enabling "mutator phenotype" behind every other hallmark, and behind the copy-number amplification that creates a HER2+ tumor.', make: (s, x, y, w, h) => new GenomeInstability(s, x, y, w, h) },
  { key: 'apoptosis', group: 'hallmark', case: 'bcell_all', title: 'Evading apoptosis', sub: 'the BCL-2 death switch', accent: PAL.decoyB, caption: 'Tumor cells over-express BCL-2 to hold the mitochondrial death switch shut; a BH3-mimetic displaces it and lets programmed cell death run - the basis of venetoclax in leukaemia.', make: (s, x, y, w, h) => new ApoptosisEvasion(s, x, y, w, h) },
  { key: 'metastasis', group: 'hallmark', case: 'melanoma_checkpoint', title: 'Invasion & metastasis', sub: 'losing anchorage, spreading', accent: PAL.warn, caption: 'Cells lose adhesion (E-cadherin down), invade through basement membrane, travel the circulation and seed a distant organ - the step behind most cancer death, and why melanoma is staged so carefully.', make: (s, x, y, w, h) => new Metastasis(s, x, y, w, h) },
  { key: 'angiogenesis', group: 'hallmark', case: 'crc_hcc', title: 'Inducing angiogenesis', sub: 'the VEGF blood supply', accent: PAL.bad, caption: 'A hypoxic tumor secretes VEGF to grow its own leaky blood supply; anti-VEGF therapy (bevacizumab in bowel cancer, TKIs in liver cancer) prunes those vessels back.', make: (s, x, y, w, h) => new Angiogenesis(s, x, y, w, h) },
  { key: 'immortality', group: 'hallmark', case: 'sarcoma_surgery', title: 'Replicative immortality', sub: 'telomeres & telomerase', accent: PAL.antibody, caption: 'Normal cells count divisions by shortening telomeres (the Hayflick limit); tumors switch telomere maintenance back on - telomerase, or the ALT pathway that sarcomas favour - to divide without limit.', make: (s, x, y, w, h) => new ReplicativeImmortality(s, x, y, w, h) },
  { key: 'warburg', group: 'hallmark', case: 'pancreatic_rt', title: 'Deregulated metabolism', sub: 'the Warburg effect', accent: PAL.decoyA, caption: 'Even with oxygen to spare, tumor cells run glycolysis hot (aerobic glycolysis) for fast building blocks - the sugar-avidity an FDG-PET lights up.', make: (s, x, y, w, h) => new WarburgMetabolism(s, x, y, w, h) },

  // LAB METHODS - how we diagnose, not how we treat. Each pairs with a lab minigame; unlocks with its case.
  { key: 'ihcmethod', group: 'diagnostic', case: 'her2_breast', title: 'IHC (DAB)', sub: 'antibody, enzyme, brown', accent: PAL.antibody, caption: 'A primary antibody binds the antigen; a secondary antibody brings the HRP enzyme; HRP turns colourless DAB into an insoluble brown precipitate right at the antigen - so the amount of brown membrane is the read (0/1+/2+/3+).', make: (s, x, y, w, h) => new IhcMethod(s, x, y, w, h) },
  { key: 'fishmethod', group: 'diagnostic', case: 'her2_breast', title: 'FISH', sub: 'denature, hybridise, count', accent: PAL.tumor, caption: 'Heat melts the DNA to single strands; fluorescent probes hybridise to their complementary targets (red = HER2, green = CEP17); a wash removes the rest - so the bound probes fluoresce as the signals you count for the amplification ratio.', make: (s, x, y, w, h) => new FishProtocol(s, x, y, w, h) },
  { key: 'flowcyto', group: 'diagnostic', case: 'bcell_all', title: 'Flow cytometry', sub: 'immunophenotyping & gating', accent: PAL.scrub, caption: 'Cells stream single-file past a laser; forward/side scatter read size and granularity while an anti-CD19 tag marks the B-lineage blasts - so you gate the leukaemic population and confirm the CD19 target before CAR-T.', make: (s, x, y, w, h) => new FlowCytometry(s, x, y, w, h) },
  { key: 'qpcr', group: 'diagnostic', case: 'cml_tki', title: 'qPCR (BCR-ABL1)', sub: 'amplify, then cross threshold', accent: PAL.antigen, caption: 'Denature-anneal-extend cycles double the DNA each round; the fluorescence signal only rises past its threshold (the Ct) if the BCR-ABL1 fusion is present - confirming CML and the target a TKI plugs.', make: (s, x, y, w, h) => new Qpcr(s, x, y, w, h) },
  { key: 'ngsmethod', group: 'diagnostic', case: 'melanoma_checkpoint', title: 'NGS', sub: 'read the bases, call the variant', accent: PAL.good, caption: 'Sequencing by synthesis reads the DNA one base per cycle - each fluorescent base is a colour the camera images. Aligned to the reference, a single mismatched base is the variant (here BRAF V600E) that names the targeted drug.', make: (s, x, y, w, h) => new NgsSequencing(s, x, y, w, h) },
]

// One rendered answer option in the Diagnostic Quiz - kept so it can be recolored on answer.
interface QuizOptRow {
  rect: Phaser.GameObjects.Rectangle
  strip: Phaser.GameObjects.Rectangle
  txt: Phaser.GameObjects.Text
  correct: boolean
}

type Station = 'mech' | 'papers' | 'glossary' | 'anim' | 'img' | 'sim' | 'quiz'
// The six original stations carry literal copy here; the Diagnostic Quiz ('quiz') is i18n-backed and
// resolved through stationMeta() at render time, so it is intentionally absent from this table.
const STATION_META: Record<Exclude<Station, 'quiz'>, { emoji: string; title: string; sub: string; head: string; accent: number }> = {
  mech: { emoji: '📚', title: 'Mechanisms', sub: 'the reading codex', head: 'MECHANISMS - how each therapy works', accent: PAL.scrub },
  papers: { emoji: '📖', title: 'Key Papers', sub: 'the evidence base', head: 'KEY PAPERS - the landmark trials behind each therapy', accent: PAL.antibody },
  glossary: { emoji: '📇', title: 'Glossary', sub: 'terms & acronyms', head: 'GLOSSARY - plain-English definitions', accent: PAL.nk },
  anim: { emoji: '🧬', title: 'Animations', sub: 'animated explainers', head: 'ANIMATIONS - mechanisms of cancer & therapy', accent: PAL.tumor },
  img: { emoji: '🔬', title: 'Scans & Slides', sub: 'histology & imaging', head: 'SCANS & SLIDES - the diagnostic pictures', accent: PAL.antigen },
  sim: { emoji: '🖥️', title: 'Simulator', sub: 'replay any minigame', head: 'SIMULATOR - play any mechanism (practice)', accent: PAL.good },
}

export default class LibraryRoom extends Phaser.Scene {
  private lobbyObjs: Phaser.GameObjects.GameObject[] = []
  private stationObjs: Phaser.GameObjects.GameObject[] = []
  private modal: Phaser.GameObjects.GameObject[] = []
  private modalOpen = false
  private modalWheel?: (p: unknown, o: unknown, dx: number, dy: number) => void
  private glossaryPage = 0
  private glossaryTiles: Phaser.GameObjects.GameObject[] = []
  private animPage = 0
  private animGroup: AnimGroup = 'therapy'
  private animTiles: Phaser.GameObjects.GameObject[] = []
  private simGroup: SimGroup = 'therapy'
  private simTiles: Phaser.GameObjects.GameObject[] = []
  private quickPlay = false
  private station?: Station
  private activePanel?: MechPanel
  private panelViewObjs: Phaser.GameObjects.GameObject[] = []
  // Diagnostic Quiz station state.
  private quizObjs: Phaser.GameObjects.GameObject[] = []
  private quizIdx = 0
  private quizScore = 0
  private quizAnswered = false
  private quizOptBottom = 0

  constructor() {
    super('LibraryRoom')
  }

  create(data?: { quickPlay?: boolean }): void {
    this.quickPlay = Boolean(data?.quickPlay)
    this.lobbyObjs = []
    this.stationObjs = []
    this.modal = []
    this.modalOpen = false
    this.station = undefined
    this.quizObjs = []
    if (!this.quickPlay) {
      this.syncCodex()
      State.markLibrarySeen() // visiting clears the "new material" badge on the Library door
    }

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0).setDepth(-20)
    if (this.textures.exists('bg_library')) this.add.image(0, 0, 'bg_library').setOrigin(0).setDisplaySize(GAME_W, GAME_H).setDepth(-10)

    // Persistent exit, present in every view.
    new Button(this, {
      x: 120,
      y: 512,
      w: 190,
      h: 40,
      label: this.quickPlay ? t('intro.backToTitle') : '‹ Back to ward',
      color: PAL.panelHi,
      textColor: PAL.cream,
      onClick: () => this.backToWard(),
    }).setDepth(20)

    if (this.quickPlay) {
      const hasProgress = Object.values(State.data.cases).some((c) => c.briefingDone || c.complete) || State.data.codex.length > 0
      new Button(this, {
        x: GAME_W - 134,
        y: 512,
        w: 212,
        h: 40,
        label: hasProgress ? t('intro.continue') : t('intro.startStory'),
        color: PAL.good,
        textColor: PAL.ink,
        onClick: () => {
          Telemetry.track('quickplay_to_story')
          this.cameras.main.fadeOut(180, 0, 0, 0)
          const coldOpen = !State.hasBeat('day1_open')
          this.registry.set('hubMode', 'lobby')
          this.cameras.main.once('camerafadeoutcomplete', () => {
            if (coldOpen) this.scene.start('Commute')
            else this.scene.start('Hub', { mode: 'lobby' })
          })
        },
      }).setDepth(20)
    }

    // ESC steps back one level: panel view → modal → station → ward/title.
    this.input.keyboard!.on('keydown-ESC', () => {
      if (this.activePanel) this.closePanelViewer()
      else if (this.modalOpen) this.closeModal()
      else if (this.station && !this.quickPlay) this.closeStation()
      else this.backToWard()
    })

    if (this.quickPlay) this.openStation('sim')
    else this.showLobby()
  }

  // Reveal a card once its case is complete (so clearing a case unlocks its mechanism card).
  private syncCodex(): void {
    syncCodexUnlocks()
  }

  // ---- Lobby: seven diegetic stations anchored onto the painted furniture - the back computers are the
  // do/watch/test tools (simulator, animations, imaging, quiz); the shelf + carts hold the reading (codex,
  // papers, glossary). See stationHotspot() for the furniture-to-station mapping. ----
  private showLobby(): void {
    this.station = undefined
    const unlockedMech = CARDS.filter((c) => State.hasCodex(c.id)).length
    const unlockedPapers = REF_SECTIONS.filter((s) => State.case(s.caseId).complete).length
    const unlockedSim = SIMS.filter((s) => State.case(s.case).complete).length
    const unlockedImg = GALLERY.filter((g) => State.case(g.case).complete).length
    const unlockedAnim = ANIM.filter((a) => State.case(a.case).complete).length
    const toResearch = CARDS.filter((c) => cardTier(c.id) === 'research' && !State.hasResearched(c.id)).length

    // Title on a crisp dark strip wide enough to frame the full subtitle cleanly over the bright room.
    const strip = this.add.rectangle(GAME_W / 2, 34, 650, 50, PAL.ink, 0.88).setStrokeStyle(1, PAL.line).setDepth(4)
    const t1 = label(this, GAME_W / 2, 23, 'Medical Library', 20, PAL.cream).setDepth(5)
    const t2 = label(this, GAME_W / 2, 46, 'Use the room - the computers to watch, replay, review scans or test yourself; the shelf and carts to read', 11, PAL.cream).setDepth(5)
    t2.setAlpha(0.85)
    this.lobbyObjs.push(strip, t1, t2)

    // Diegetic stations: each maps onto a painted piece of furniture, so the room reads as a place you
    // use rather than a menu. Computers = the do/watch/test tools (simulator, animations, imaging, quiz);
    // the shelf + carts = the reading resources (mechanisms codex, key papers, glossary). A nameplate
    // floats above each; the furniture lights up on hover.
    const counts: Record<Station, string> = {
      mech: toResearch > 0 ? `${unlockedMech}/${CARDS.length} unlocked · ${toResearch} to research` : `${unlockedMech}/${CARDS.length} unlocked`,
      papers: `${unlockedPapers}/${REF_SECTIONS.length} unlocked`,
      glossary: `${GLOSSARY.length} terms`,
      anim: `${unlockedAnim}/${ANIM.length} unlocked`,
      img: `${unlockedImg}/${GALLERY.length} unlocked`,
      sim: `${unlockedSim}/${SIMS.length} unlocked`,
      quiz: t('quiz.station.count', { n: QUIZ.length }),
    }
    // [kind, hover-zone centre x, y, w, h, nameplate x, nameplate y]. The nameplate x is decoupled from
    // the zone so the two cramped bottom-left pieces (corner desk + adjacent cart) don't collide.
    const spots: [Station, number, number, number, number, number, number][] = [
      ['anim', 206, 176, 96, 78, 206, 126], // back-left computer
      ['sim', 408, 178, 96, 78, 408, 128], // back-centre computer
      ['img', 638, 178, 96, 78, 638, 128], // back-right computer
      ['mech', 806, 214, 128, 210, 806, 112], // right bookshelf
      ['quiz', 66, 392, 118, 92, 82, 330], // small corner desk workstation (label high)
      ['papers', 152, 412, 104, 96, 196, 374], // bottom-left book cart (label low + right of the quiz plate)
      ['glossary', 872, 418, 108, 96, 872, 360], // bottom-right book cart
    ]
    spots.forEach(([kind, x, y, zw, zh, px, py]) => this.stationHotspot(kind, x, y, zw, zh, px, py, counts[kind]))
  }

  // One diegetic station: an invisible click zone over a painted furniture piece (lights up on hover),
  // with a floating nameplate (emoji + title + unlock count) clamped on-screen near it.
  private stationHotspot(kind: Station, x: number, y: number, zw: number, zh: number, plateX: number, plateY: number, count: string): void {
    const m = this.stationMeta(kind)
    const glow = this.add.rectangle(x, y, zw, zh, m.accent, 0).setDepth(4)
    const zone = this.add.rectangle(x, y, zw, zh, m.accent, 0.001).setInteractive({ useHandCursor: true }).setDepth(6)

    const title = `${m.emoji}  ${m.title}`
    const est = Math.max(m.title.length * 9 + 44, count.length * 6 + 24)
    const px = Phaser.Math.Clamp(plateX, est / 2 + 6, GAME_W - est / 2 - 6)
    const tt = this.add.text(px, plateY - 8, title, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(7)
    const cc = this.add.text(px, plateY + 9, count, { fontFamily: FONT, fontSize: '10px', color: css(m.accent) }).setOrigin(0.5).setDepth(7)
    const plateW = Math.max(tt.width, cc.width) + 24
    const plate = this.add.rectangle(px, plateY, plateW, 36, PAL.ink, 0.9).setStrokeStyle(1.5, PAL.line).setDepth(6)

    // Both the furniture zone AND the floating nameplate trigger the station - the plate reads as a button,
    // so hovering/clicking it should work, not only the (decoupled) zone painted over the furniture.
    const hoverOn = (): void => {
      glow.setFillStyle(m.accent, 0.16)
      plate.setStrokeStyle(1.5, m.accent)
    }
    const hoverOff = (): void => {
      glow.setFillStyle(m.accent, 0)
      plate.setStrokeStyle(1.5, PAL.line)
    }
    const open = (): void => this.openStation(kind)
    plate.setInteractive({ useHandCursor: true })
    for (const hit of [zone, plate]) {
      hit.on('pointerover', hoverOn)
      hit.on('pointerout', hoverOff)
      hit.on('pointerdown', open)
    }
    this.lobbyObjs.push(glow, zone, plate, tt, cc)
  }

  // Station metadata. The six literal-copy stations come from STATION_META; the i18n-backed quiz is
  // resolved through t() here so its strings are localized and never hardcoded in the table.
  private stationMeta(kind: Station): { emoji: string; title: string; sub: string; head: string; accent: number } {
    if (kind === 'quiz')
      return { emoji: '🩺', title: t('quiz.station.title'), sub: t('quiz.station.sub'), head: t('quiz.station.head'), accent: PAL.scrub }
    return STATION_META[kind]
  }

  // ---- Station open / close ----
  private openStation(kind: Station): void {
    if (this.station) return
    this.station = kind
    this.lobbyObjs.forEach((o) => o.destroy())
    this.lobbyObjs = []
    const m = this.stationMeta(kind)

    const objs: Phaser.GameObjects.GameObject[] = []
    objs.push(this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.6).setOrigin(0).setDepth(-9)) // dim so the UI reads
    objs.push(
      label(
        this,
        GAME_W / 2,
        30,
        this.quickPlay ? '⚡ QUICK PLAY - pick any cancer therapy or diagnostic lab to play immediately' : m.head,
        17,
        m.accent,
      ).setDepth(5),
    )
    if (!this.quickPlay) {
      objs.push(
        new Button(this, { x: 328, y: 512, w: 150, h: 40, label: '‹ Library', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.closeStation() }).setDepth(20),
      )
    }
    this.stationObjs = objs

    if (kind === 'mech') this.buildMechGrid(objs)
    else if (kind === 'papers') this.buildPapersGrid(objs)
    else if (kind === 'glossary') this.buildGlossaryGrid(objs)
    else if (kind === 'sim') this.buildSimGrid(objs)
    else if (kind === 'img') this.buildImagingGrid(objs)
    else if (kind === 'quiz') this.buildQuiz()
    else this.buildAnimGrid(objs)
  }

  private closeStation(): void {
    if (this.activePanel) this.closePanelViewer(false)
    if (this.modalOpen) this.closeModal()
    this.glossaryTiles.forEach((o) => o.destroy())
    this.glossaryTiles = []
    this.animTiles.forEach((o) => o.destroy())
    this.animTiles = []
    this.simTiles.forEach((o) => o.destroy())
    this.simTiles = []
    this.quizObjs.forEach((o) => o.destroy())
    this.quizObjs = []
    this.stationObjs.forEach((o) => o.destroy())
    this.stationObjs = []
    this.showLobby()
  }

  // ---- Diagnostic Quiz station: one immediate-feedback multiple-choice question at a time. The
  // header + '‹ Library' button live in stationObjs (added by openStation); each question's widgets
  // live in quizObjs so they can be swapped without tearing down the station chrome. ----
  private buildQuiz(): void {
    this.quizIdx = 0
    this.quizScore = 0
    this.quizObjs = []
    this.renderQuestion()
  }

  private renderQuestion(): void {
    this.quizObjs.forEach((o) => o.destroy())
    this.quizObjs = []
    this.quizAnswered = false
    const q = QUIZ[this.quizIdx]
    const accent = PAL.scrub
    const pw = 864
    const ph = 442
    const pcx = GAME_W / 2
    const pcy = 278
    const top = pcy - ph / 2
    const left = pcx - pw / 2 + 30
    const wrap = pw - 60

    this.quizObjs.push(this.add.rectangle(pcx, pcy, pw, ph, PAL.panel).setStrokeStyle(2, accent).setDepth(51))
    this.quizObjs.push(this.add.rectangle(pcx, top, pw, 4, accent).setDepth(52))

    // progress (left) + running score (right)
    this.quizObjs.push(
      this.add.text(left, top + 14, t('quiz.progress', { n: this.quizIdx + 1, total: QUIZ.length }), { fontFamily: FONT, fontSize: '12px', color: css(accent) }).setOrigin(0, 0).setDepth(52),
    )
    this.quizObjs.push(
      this.add.text(pcx + pw / 2 - 30, top + 14, t('quiz.scoreRunning', { score: this.quizScore }), { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setOrigin(1, 0).setDepth(52),
    )
    this.quizObjs.push(this.add.rectangle(pcx, top + 40, pw - 52, 1, PAL.line).setDepth(52))

    // stem
    const stem = this.add
      .text(left, top + 54, t(q.stem), { fontFamily: FONT, fontSize: '16px', color: css(PAL.cream), wordWrap: { width: wrap }, lineSpacing: 4 })
      .setOrigin(0, 0)
      .setDepth(52)
    this.quizObjs.push(stem)

    // clue - a small accent tag followed by the italic diagnostic clue
    let y = top + 54 + stem.height + 12
    const clueTag = this.add.text(left, y, t('quiz.clueLabel'), { fontFamily: FONT, fontSize: '11px', color: css(accent), fontStyle: 'bold' }).setOrigin(0, 0).setDepth(52)
    const clue = this.add
      .text(left + clueTag.width + 10, y - 1, t(q.clue), { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), fontStyle: 'italic', wordWrap: { width: wrap - clueTag.width - 10 }, lineSpacing: 3 })
      .setOrigin(0, 0)
      .setDepth(52)
    this.quizObjs.push(clueTag, clue)

    // options (order randomized so the correct slot is never predictable)
    y += Math.max(clueTag.height, clue.height) + 14
    const optH = 38
    const optGap = 8
    const opts = q.options.map((key, i) => ({ key, correct: i === q.correct }))
    Phaser.Utils.Array.Shuffle(opts)
    const rows: QuizOptRow[] = []
    opts.forEach((opt, i) => {
      const oy = y + i * (optH + optGap)
      const rect = this.add.rectangle(left, oy, wrap, optH, PAL.panelHi).setOrigin(0, 0).setDepth(52).setStrokeStyle(2, PAL.line).setInteractive({ useHandCursor: true })
      const strip = this.add.rectangle(left, oy, 4, optH, accent).setOrigin(0, 0).setDepth(53)
      const txt = this.add.text(left + 18, oy + optH / 2, t(opt.key), { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), wordWrap: { width: wrap - 34 } }).setOrigin(0, 0.5).setDepth(53)
      const row: QuizOptRow = { rect, strip, txt, correct: opt.correct }
      rect.on('pointerover', () => {
        if (!this.quizAnswered) rect.setFillStyle(PAL.line).setStrokeStyle(2, accent)
      })
      rect.on('pointerout', () => {
        if (!this.quizAnswered) rect.setFillStyle(PAL.panelHi).setStrokeStyle(2, PAL.line)
      })
      rect.on('pointerdown', () => this.answerQuestion(rows, row))
      this.quizObjs.push(rect, strip, txt)
      rows.push(row)
    })
    this.quizOptBottom = y + opts.length * (optH + optGap) - optGap
  }

  private answerQuestion(rows: QuizOptRow[], chosen: QuizOptRow): void {
    if (this.quizAnswered) return
    this.quizAnswered = true
    const correct = chosen.correct
    if (correct) this.quizScore++
    Audio.sfx(correct ? 'confirm' : 'back')
    // Highlight: correct → green, chosen-but-wrong → red, the rest → dimmed.
    rows.forEach((r) => {
      r.rect.disableInteractive()
      if (r.correct) {
        r.rect.setFillStyle(PAL.good, 0.22).setStrokeStyle(2, PAL.good)
        r.strip.setFillStyle(PAL.good)
      } else if (r === chosen) {
        r.rect.setFillStyle(PAL.bad, 0.22).setStrokeStyle(2, PAL.bad)
        r.strip.setFillStyle(PAL.bad)
      } else {
        r.rect.setFillStyle(PAL.panel).setStrokeStyle(1, PAL.line)
        r.strip.setFillStyle(PAL.line)
        r.txt.setColor(css(PAL.muted))
      }
    })
    this.revealExplanation(correct)
  }

  private revealExplanation(correct: boolean): void {
    const q = QUIZ[this.quizIdx]
    const pw = 864
    const pcx = GAME_W / 2
    const left = pcx - pw / 2 + 30
    const wrap = pw - 60
    let y = this.quizOptBottom + 12

    this.quizObjs.push(
      this.add.text(left, y, correct ? t('quiz.badgeCorrect') : t('quiz.badgeWrong'), { fontFamily: FONT, fontSize: '13px', color: css(correct ? PAL.good : PAL.bad), fontStyle: 'bold' }).setOrigin(0, 0).setDepth(52),
    )
    y += 20
    this.quizObjs.push(
      this.add.text(left, y, t(q.explain), { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream), wordWrap: { width: wrap }, lineSpacing: 3 }).setOrigin(0, 0).setDepth(52),
    )

    const last = this.quizIdx >= QUIZ.length - 1
    this.quizObjs.push(
      new Button(this, {
        x: 770,
        y: 512,
        w: 190,
        h: 40,
        label: last ? t('quiz.seeResults') : t('quiz.next'),
        color: PAL.panelHi,
        textColor: PAL.cream,
        onClick: () => (last ? this.showResults() : this.advanceQuestion()),
      }).setDepth(20),
    )
  }

  private advanceQuestion(): void {
    this.quizIdx++
    this.renderQuestion()
  }

  private showResults(): void {
    this.quizObjs.forEach((o) => o.destroy())
    this.quizObjs = []
    const accent = PAL.scrub
    const total = QUIZ.length
    const score = this.quizScore
    const passMark = Math.ceil(total * 0.7)
    Audio.sfx(score >= passMark ? 'win' : 'lose')

    const pw = 620
    const ph = 300
    const pcx = GAME_W / 2
    const pcy = 262
    const top = pcy - ph / 2
    this.quizObjs.push(this.add.rectangle(pcx, pcy, pw, ph, PAL.panel).setStrokeStyle(2, accent).setDepth(51))
    this.quizObjs.push(this.add.rectangle(pcx, top, pw, 4, accent).setDepth(52))
    this.quizObjs.push(label(this, pcx, top + 30, t('quiz.resultsHead'), 14, accent).setDepth(52))
    this.quizObjs.push(label(this, pcx, top + 88, t('quiz.resultsScore', { score, total }), 34, PAL.cream).setDepth(52))
    const line: I18nKey = score === total ? 'quiz.resultPerfect' : score >= passMark ? 'quiz.resultGood' : 'quiz.resultOkay'
    this.quizObjs.push(
      this.add.text(pcx, top + 140, t(line), { fontFamily: FONT, fontSize: '15px', color: css(PAL.muted), align: 'center', wordWrap: { width: pw - 80 }, lineSpacing: 4 }).setOrigin(0.5, 0).setDepth(52),
    )
    this.quizObjs.push(
      new Button(this, {
        x: pcx,
        y: top + ph - 40,
        w: 200,
        h: 42,
        label: t('quiz.retry'),
        color: PAL.panelHi,
        textColor: PAL.cream,
        onClick: () => {
          this.quizIdx = 0
          this.quizScore = 0
          this.renderQuestion()
        },
      }).setDepth(52),
    )
  }

  // ---- Mechanisms station: the 3-column grid of text cards ----
  private buildMechGrid(objs: Phaser.GameObjects.GameObject[]): void {
    const cols = 3
    const rows = Math.ceil(CARDS.length / cols)
    const marginX = 34
    const gapX = 16
    const gapY = 12
    const top = 64
    const bottom = 486
    const tileW = (GAME_W - 2 * marginX - (cols - 1) * gapX) / cols
    const tileH = (bottom - top - (rows - 1) * gapY) / rows

    CARDS.forEach((card, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const x = marginX + col * (tileW + gapX)
      const y = top + row * (tileH + gapY)
      this.buildCardTile(card, x, y, tileW, tileH, objs)
    })
  }

  private buildCardTile(card: Card, x: number, y: number, w: number, h: number, objs: Phaser.GameObjects.GameObject[]): void {
    const tier = cardTier(card.id)
    const accent = ACCENT[card.id] ?? PAL.scrub
    const cx = x + w / 2

    if (tier === 'unlocked') {
      const bg = this.add.rectangle(x, y, w, h, PAL.panel).setOrigin(0).setDepth(1).setStrokeStyle(2, PAL.line).setInteractive({ useHandCursor: true })
      bg.on('pointerover', () => bg.setFillStyle(PAL.panelHi).setStrokeStyle(2, accent))
      bg.on('pointerout', () => bg.setFillStyle(PAL.panel).setStrokeStyle(2, PAL.line))
      bg.on('pointerdown', () => this.openCard(card))
      const strip = this.add.rectangle(x, y, w, 4, accent).setOrigin(0).setDepth(2)
      const title = this.add
        .text(x + 14, y + 14, card.title, { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream), wordWrap: { width: w - 28 }, lineSpacing: 2 })
        .setOrigin(0, 0)
        .setDepth(2)
      const sub = this.add
        .text(x + 14, y + 54, card.subtitle, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted), wordWrap: { width: w - 28 } })
        .setOrigin(0, 0)
        .setDepth(2)
      objs.push(bg, strip, title, sub)
    } else if (tier === 'research') {
      // On the ward but not finished: a readable PRE-treatment primer. Dashed accent frame marks it as
      // "in progress" (distinct from the solid unlocked card), with a pulsing dot until you've read it.
      const bg = this.add.rectangle(x, y, w, h, PAL.panel, 0.6).setOrigin(0).setDepth(1).setStrokeStyle(2, accent, 0.55).setInteractive({ useHandCursor: true })
      bg.on('pointerover', () => bg.setStrokeStyle(2, accent, 1))
      bg.on('pointerout', () => bg.setStrokeStyle(2, accent, 0.55))
      bg.on('pointerdown', () => this.openResearchPreview(card, objs))
      const strip = this.add.rectangle(x, y, w, 4, accent, 0.7).setOrigin(0).setDepth(2)
      const tag = label(this, x + 14, y + 12, '📖 RESEARCH', 9, accent, 0).setDepth(2)
      const title = this.add
        .text(x + 14, y + 30, card.title, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), wordWrap: { width: w - 28 }, lineSpacing: 2 })
        .setOrigin(0, 0)
        .setDepth(2)
      const hint = label(this, x + 14, y + h - 20, 'read up before you treat', 10, PAL.muted, 0).setDepth(2)
      objs.push(bg, strip, tag, title, hint)
      if (!State.hasResearched(card.id)) {
        const dot = this.add.text(x + w - 16, y + 12, '●', { fontFamily: FONT, fontSize: '11px', color: css(PAL.warn) }).setOrigin(0.5).setDepth(3)
        dot.setName('researchdot:' + card.id)
        this.tweens.add({ targets: dot, alpha: { from: 1, to: 0.3 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
        objs.push(dot)
      }
    } else {
      const bg = this.add.rectangle(x, y, w, h, PAL.ink).setOrigin(0).setDepth(1).setStrokeStyle(2, PAL.line).setAlpha(0.9)
      const lock = label(this, x + 14, y + 14, 'LOCKED', 10, PAL.muted, 0).setDepth(2)
      const q = label(this, cx, y + h / 2 - 6, '?', 30, PAL.line).setDepth(2)
      const hint = label(this, cx, y + h - 20, '🔒 not yet on the ward', 10, PAL.muted).setDepth(2)
      objs.push(bg, lock, q, hint)
    }
  }

  // The pre-treatment research primer: the opening of the mechanism, plus a note that the full write-up
  // (and the case's papers/sim/imaging) unlocks on completion. Reading it clears the card's "new" dot.
  private openResearchPreview(card: Card, tileObjs: Phaser.GameObjects.GameObject[]): void {
    if (this.modalOpen) return
    this.modalOpen = true
    const retr = RETRIEVAL[card.id]

    // Marking a card "researched" clears its Hub gate + fades the tile's "new" dot. With a retrieval
    // question, this is DEFERRED until the doctor answers correctly - so understanding, not just opening
    // the modal, is what clears the gate. Cards without a question keep the old read-is-researched flow.
    const markDone = (): void => {
      State.markResearched(card.id)
      const dot = tileObjs.find((o) => o.name === 'researchdot:' + card.id) as Phaser.GameObjects.Text | undefined
      if (dot) {
        this.tweens.killTweensOf(dot)
        dot.setAlpha(0.25)
      }
    }
    if (!retr) markDone()

    const accent = ACCENT[card.id] ?? PAL.scrub
    const caseId = CARD_CASE[card.id]
    const patient = caseId ? caseById(caseId)?.patient : undefined
    const objs: Phaser.GameObjects.GameObject[] = []
    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.85).setOrigin(0).setDepth(50).setInteractive()
    scrim.on('pointerdown', () => this.closeModal())
    objs.push(scrim)

    const pw = 620
    const ph = 388
    const pcx = GAME_W / 2
    const pcy = 258
    const top = pcy - ph / 2
    objs.push(this.add.rectangle(pcx, pcy, pw, ph, PAL.panel).setStrokeStyle(2, accent).setDepth(51).setInteractive())
    objs.push(this.add.rectangle(pcx, top, pw, 4, accent).setDepth(52))
    objs.push(label(this, pcx, top + 22, '📖 RESEARCH PRIMER', 10, accent).setDepth(52))
    objs.push(label(this, pcx, top + 44, card.title, 19, PAL.cream).setDepth(52))
    objs.push(label(this, pcx, top + 68, card.subtitle, 12, PAL.muted).setDepth(52))

    // ---- primer phase (hidden when the retrieval question opens) ----
    const primerText = this.add
      .text(pcx, top + 100, primerOf(card.body), { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'left', wordWrap: { width: pw - 72 }, lineSpacing: 5 })
      .setOrigin(0.5, 0)
      .setDepth(52)
    const foot = patient
      ? `Full mechanism, key papers, imaging & simulator unlock when you complete ${patient}'s case.`
      : 'The full mechanism and its resources unlock when you complete this case.'
    const footText = this.add
      .text(pcx, top + ph - 66, foot, { fontFamily: FONT, fontSize: '11px', color: css(accent), fontStyle: 'italic', align: 'center', wordWrap: { width: pw - 80 } })
      .setOrigin(0.5, 0)
      .setDepth(52)
    const showRetrieval = (): void => this.openRetrieval(retr!, accent, pcx, top, pw, ph, objs, markDone)
    const primerBtn = new Button(this, {
      x: pcx,
      y: top + ph - 28,
      w: retr ? 250 : 180,
      h: 36,
      label: retr ? 'Check your understanding ▸' : 'Close',
      color: retr ? accent : PAL.panelHi,
      textColor: retr ? PAL.ink : PAL.cream,
      onClick: retr ? () => { primerText.setVisible(false); footText.setVisible(false); primerBtn.setVisible(false); showRetrieval() } : () => this.closeModal(),
    }).setDepth(53)
    objs.push(primerText, footText, primerBtn)

    this.modal = objs
  }

  // The one-question active-recall check that clears a research gate. Built on demand when the doctor
  // clicks "Check your understanding" in the primer. Correct -> markDone() (the Hub gate clears) + the
  // explanation + Close; wrong -> coach with the card's hint and let them retry. Everything is appended to
  // the live modal array so closeModal tears it down.
  private openRetrieval(retr: Retrieval, accent: number, pcx: number, top: number, pw: number, ph: number, objs: Phaser.GameObjects.GameObject[], markDone: () => void): void {
    Audio.sfx('click')
    let answered = false
    objs.push(label(this, pcx, top + 96, 'RETRIEVAL CHECK', 10, accent).setDepth(52))
    objs.push(
      this.add.text(pcx, top + 116, retr.q, { fontFamily: FONT, fontSize: '13.5px', color: css(PAL.cream), align: 'center', wordWrap: { width: pw - 72 }, lineSpacing: 4 }).setOrigin(0.5, 0).setDepth(52),
    )
    const wrap = pw - 88
    const left = pcx - wrap / 2
    const optH = 40
    const optGap = 8
    const oy0 = top + 168
    const fb = this.add.text(pcx, top + ph - 54, '', { fontFamily: FONT, fontSize: '11.5px', color: css(PAL.warn), align: 'center', wordWrap: { width: pw - 76 }, lineSpacing: 3 }).setOrigin(0.5, 0).setDepth(52)
    objs.push(fb)

    const optionEls: (Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text)[] = []
    retr.options.forEach((opt, i) => {
      const oy = oy0 + i * (optH + optGap)
      const rect = this.add.rectangle(left, oy, wrap, optH, PAL.panelHi).setOrigin(0, 0).setDepth(52).setStrokeStyle(2, PAL.line).setInteractive({ useHandCursor: true })
      const strip = this.add.rectangle(left, oy, 4, optH, accent).setOrigin(0, 0).setDepth(53)
      const txt = this.add.text(left + 18, oy + optH / 2, opt.text, { fontFamily: FONT, fontSize: '12.5px', color: css(PAL.cream), wordWrap: { width: wrap - 34 } }).setOrigin(0, 0.5).setDepth(53)
      rect.on('pointerover', () => !answered && rect.setFillStyle(PAL.line).setStrokeStyle(2, accent))
      rect.on('pointerout', () => !answered && rect.setFillStyle(PAL.panelHi).setStrokeStyle(2, PAL.line))
      rect.on('pointerdown', () => {
        if (answered) return
        if (opt.correct) {
          answered = true
          Audio.sfx('confirm')
          optionEls.forEach((o) => o.setVisible(false))
          fb.setVisible(false)
          objs.push(label(this, pcx, top + 168, '✓ CORRECT', 13, PAL.good).setDepth(52))
          objs.push(
            this.add.text(pcx, top + 194, retr.explain, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: pw - 80 }, lineSpacing: 5 }).setOrigin(0.5, 0).setDepth(52),
          )
          markDone()
          objs.push(new Button(this, { x: pcx, y: top + ph - 30, w: 200, h: 36, label: 'Close ▸', color: PAL.good, textColor: PAL.ink, onClick: () => this.closeModal() }).setDepth(53))
        } else {
          Audio.sfx('back')
          rect.setFillStyle(PAL.bad, 0.18).setStrokeStyle(2, PAL.bad)
          this.cameras.main.shake(90, 0.002)
          fb.setText(retr.hint).setColor(css(PAL.bad))
        }
      })
      objs.push(rect, strip, txt)
      optionEls.push(rect, strip, txt)
    })
  }

  // ---- Key Papers station: the landmark trials, grouped by case; a section opens its citations ----
  private buildPapersGrid(objs: Phaser.GameObjects.GameObject[]): void {
    const cols = 4
    const rows = Math.ceil(REF_SECTIONS.length / cols)
    const marginX = 30
    const gapX = 14
    const gapY = 14
    const top = 66
    const bottom = 486
    const tileW = (GAME_W - 2 * marginX - (cols - 1) * gapX) / cols
    const tileH = (bottom - top - (rows - 1) * gapY) / rows
    const accent = PAL.antibody

    REF_SECTIONS.forEach((sec, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const x = marginX + col * (tileW + gapX)
      const y = top + row * (tileH + gapY)
      const cx = x + tileW / 2
      const cites = sec.topics.flatMap((topic) => REFERENCES[topic] ?? [])

      if (State.case(sec.caseId).complete) {
        const bg = this.add.rectangle(x, y, tileW, tileH, PAL.panel).setOrigin(0).setDepth(1).setStrokeStyle(2, PAL.line).setInteractive({ useHandCursor: true })
        bg.on('pointerover', () => bg.setFillStyle(PAL.panelHi).setStrokeStyle(2, accent))
        bg.on('pointerout', () => bg.setFillStyle(PAL.panel).setStrokeStyle(2, PAL.line))
        bg.on('pointerdown', () => this.openPaperSection(sec.label, cites, accent))
        const strip = this.add.rectangle(x, y, tileW, 4, accent).setOrigin(0).setDepth(2)
        const title = this.add
          .text(x + 12, y + 14, sec.label, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), wordWrap: { width: tileW - 24 }, lineSpacing: 3 })
          .setOrigin(0, 0)
          .setDepth(2)
        const n = label(this, x + 12, y + tileH - 46, `${cites.length} key paper${cites.length > 1 ? 's' : ''}`, 12, accent, 0).setDepth(2)
        objs.push(bg, strip, title, n)
        const teaser = cites[0]
        if (teaser)
          objs.push(
            this.add
              .text(x + 12, y + tileH - 28, `${teaser.authors}, ${teaser.journal} ${teaser.year}`, { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted), wordWrap: { width: tileW - 24 } })
              .setOrigin(0, 0)
              .setDepth(2),
          )
      } else {
        const bg = this.add.rectangle(x, y, tileW, tileH, PAL.ink).setOrigin(0).setDepth(1).setStrokeStyle(2, PAL.line).setAlpha(0.9)
        const lock = label(this, x + 12, y + 14, 'LOCKED', 10, PAL.muted, 0).setDepth(2)
        const q = label(this, cx, y + tileH / 2 - 4, '?', 26, PAL.line).setDepth(2)
        const hint = label(this, cx, y + tileH - 18, '🔒 play its case to unlock', 10, PAL.muted).setDepth(2)
        objs.push(bg, lock, q, hint)
      }
    })
  }

  // Full citation list for one case section - authors/year, title, journal+identifiers, plain-English
  // why. The list is masked to a viewport and mouse-wheel scrollable, so a section with many papers
  // (e.g. HER2 has five) never spills past the panel.
  private openPaperSection(sectionLabel: string, cites: Citation[], accent: number): void {
    if (this.modalOpen) return
    this.modalOpen = true
    const objs: Phaser.GameObjects.GameObject[] = []
    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.85).setOrigin(0).setDepth(50).setInteractive()
    scrim.on('pointerdown', () => this.closeModal())
    objs.push(scrim)

    const pw = 720
    const ph = 490
    const pcx = GAME_W / 2
    const pcy = 258
    const top = pcy - ph / 2
    const left = pcx - pw / 2 + 30
    const wrap = pw - 72

    objs.push(this.add.rectangle(pcx, pcy, pw, ph, PAL.panel).setStrokeStyle(2, accent).setDepth(51).setInteractive())
    objs.push(this.add.rectangle(pcx, top, pw, 4, accent).setDepth(52))
    objs.push(label(this, pcx, top + 24, 'KEY PAPERS', 12, accent).setDepth(52))
    objs.push(label(this, pcx, top + 48, sectionLabel, 18, PAL.cream).setDepth(52))
    objs.push(this.add.rectangle(pcx, top + 66, pw - 80, 1, PAL.line).setDepth(52))

    // Scrollable viewport for the citation flow.
    const vx = pcx - pw / 2 + 24
    const vy = top + 78
    const vw = pw - 48
    const vh = ph - 78 - 48
    const content = this.add.container(0, 0).setDepth(52)
    objs.push(content)

    let cy = vy
    cites.forEach((c) => {
      const a = this.add.text(left, cy, `${c.authors} (${c.year})`, { fontFamily: FONT, fontSize: '13px', color: css(accent) }).setOrigin(0, 0)
      cy += a.height + 2
      const ti = this.add.text(left, cy, c.title, { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream), fontStyle: 'italic', wordWrap: { width: wrap }, lineSpacing: 2 }).setOrigin(0, 0)
      cy += ti.height + 2
      const meta = this.add.text(left, cy, `${c.journal} ${c.volume}:${c.pages} · PMID ${c.pmid} · doi ${c.doi}`, { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted), wordWrap: { width: wrap } }).setOrigin(0, 0)
      cy += meta.height + 3
      const note = this.add.text(left, cy, c.note, { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream), wordWrap: { width: wrap }, lineSpacing: 3 }).setOrigin(0, 0)
      cy += note.height + 16
      content.add([a, ti, meta, note])
    })
    const contentH = cy - vy

    const maskG = this.make.graphics({})
    maskG.fillStyle(0xffffff).fillRect(vx, vy, vw, vh)
    content.setMask(maskG.createGeometryMask())
    objs.push(maskG)

    // Wheel scroll (only needed when the flow overruns the viewport).
    const minY = Math.min(0, vh - contentH)
    if (minY < 0) {
      const hint = label(this, pcx, top + ph - 52, 'scroll for more ▾', 10, PAL.muted).setDepth(53)
      objs.push(hint)
      const wheel = (_p: unknown, _o: unknown, _dx: number, dy: number): void => {
        if (!this.modalOpen) return
        content.y = Phaser.Math.Clamp(content.y - dy * 0.5, minY, 0)
        hint.setAlpha(content.y <= minY + 2 ? 0 : 1)
      }
      this.input.on('wheel', wheel)
      this.modalWheel = wheel
    }

    objs.push(new Button(this, { x: pcx, y: top + ph - 26, w: 180, h: 38, label: 'Close', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.closeModal() }).setDepth(53))
    this.modal = objs
  }

  // ---- Glossary station: an always-available, plain-English lookup - a 3-column page, paginated
  // (fewer per page = more readable) with Prev / Next. ----
  private static readonly GLOSS_PER_PAGE = 21 // 3 cols × 7 rows

  private buildGlossaryGrid(objs: Phaser.GameObjects.GameObject[]): void {
    this.glossaryPage = 0
    this.glossaryTiles = []
    const pages = Math.max(1, Math.ceil(GLOSSARY.length / LibraryRoom.GLOSS_PER_PAGE))

    const pageLbl = label(this, GAME_W / 2, 512, '', 12, PAL.muted).setDepth(20)
    const prev = new Button(this, { x: GAME_W / 2 - 150, y: 512, w: 96, h: 34, label: '‹ Prev', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.turnGlossary(-1, pages, pageLbl, prev, next) }).setDepth(20)
    const next = new Button(this, { x: GAME_W / 2 + 150, y: 512, w: 96, h: 34, label: 'Next ›', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.turnGlossary(1, pages, pageLbl, prev, next) }).setDepth(20)
    objs.push(pageLbl, prev, next)
    if (pages === 1) {
      prev.setVisible(false)
      next.setVisible(false)
      pageLbl.setVisible(false)
    }
    this.renderGlossaryPage(pages, pageLbl, prev, next)
  }

  private turnGlossary(dir: number, pages: number, pageLbl: ReturnType<typeof label>, prev: Button, next: Button): void {
    this.glossaryPage = Phaser.Math.Clamp(this.glossaryPage + dir, 0, pages - 1)
    this.renderGlossaryPage(pages, pageLbl, prev, next)
  }

  private renderGlossaryPage(pages: number, pageLbl: ReturnType<typeof label>, prev: Button, next: Button): void {
    this.glossaryTiles.forEach((o) => o.destroy())
    this.glossaryTiles = []
    const cols = 3
    const rowsPerPage = 7
    const marginX = 28
    const gapX = 14
    const gapY = 7
    const top = 56
    const bottom = 494
    const tileW = (GAME_W - 2 * marginX - (cols - 1) * gapX) / cols
    const tileH = (bottom - top - (rowsPerPage - 1) * gapY) / rowsPerPage
    const accent = PAL.nk

    const start = this.glossaryPage * LibraryRoom.GLOSS_PER_PAGE
    const slice = GLOSSARY.slice(start, start + LibraryRoom.GLOSS_PER_PAGE)
    slice.forEach((g, i) => {
      const col = Math.floor(i / rowsPerPage) // column-major → reads down each column
      const row = i % rowsPerPage
      const x = marginX + col * (tileW + gapX)
      const y = top + row * (tileH + gapY)
      this.glossaryTiles.push(this.add.rectangle(x, y, tileW, tileH, PAL.panel, 0.55).setOrigin(0).setDepth(1))
      this.glossaryTiles.push(this.add.rectangle(x, y, 3, tileH, accent).setOrigin(0).setDepth(2))
      this.glossaryTiles.push(this.add.text(x + 12, y + 6, g.term, { fontFamily: FONT, fontSize: '13px', color: css(accent), fontStyle: 'bold' }).setOrigin(0, 0).setDepth(2))
      this.glossaryTiles.push(this.add.text(x + 12, y + 23, g.def, { fontFamily: FONT, fontSize: '11px', color: css(PAL.cream), wordWrap: { width: tileW - 22 }, lineSpacing: 2 }).setOrigin(0, 0).setDepth(2))
    })

    pageLbl.setText(`Page ${this.glossaryPage + 1} / ${pages}`)
    prev.setDisabled(this.glossaryPage === 0)
    next.setDisabled(this.glossaryPage >= pages - 1)
  }

  // ---- Simulator station: launch any minigame in practice ----
  private buildSimGrid(objs: Phaser.GameObjects.GameObject[]): void {
    this.simTiles = []
    // Two-segment tab toggle under the header (same look as the Animations station's tabs).
    const tabs: { g: SimGroup; label: string; accent: number }[] = [
      { g: 'therapy', label: 'Treatments', accent: PAL.good },
      { g: 'diagnostic', label: 'Diagnostics lab', accent: PAL.antigen },
    ]
    const tw = 200
    const gap = 8
    const totalW = tabs.length * tw + (tabs.length - 1) * gap
    const x0 = GAME_W / 2 - totalW / 2
    objs.push(this.add.rectangle(GAME_W / 2, 62, totalW + 8, 32, PAL.ink).setDepth(19))
    const restyle: (() => void)[] = []
    tabs.forEach((tab, i) => {
      const tx = x0 + i * (tw + gap)
      const rect = this.add.rectangle(tx, 62, tw, 28, PAL.panelHi).setOrigin(0, 0.5).setDepth(20).setStrokeStyle(2, PAL.line).setInteractive({ useHandCursor: true })
      const txt = this.add.text(tx + tw / 2, 62, tab.label, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(21)
      const style = (): void => {
        const on = this.simGroup === tab.g
        rect.setFillStyle(on ? tab.accent : PAL.panelHi, on ? 0.22 : 1).setStrokeStyle(2, on ? tab.accent : PAL.line)
        txt.setColor(css(on ? tab.accent : PAL.muted))
      }
      restyle.push(style)
      rect.on('pointerover', () => this.simGroup !== tab.g && rect.setStrokeStyle(2, tab.accent))
      rect.on('pointerout', () => this.simGroup !== tab.g && rect.setStrokeStyle(2, PAL.line))
      rect.on('pointerdown', () => {
        if (this.simGroup === tab.g) return
        Audio.sfx('click')
        this.simGroup = tab.g
        restyle.forEach((s) => s())
        this.renderSimTiles()
      })
      objs.push(rect, txt)
    })
    restyle.forEach((s) => s())
    this.renderSimTiles()
  }

  private renderSimTiles(): void {
    this.simTiles.forEach((o) => o.destroy())
    this.simTiles = []
    const objs = this.simTiles
    const list = SIMS.filter((s) => (s.group ?? 'therapy') === this.simGroup)
    const cols = 4
    const rows = Math.ceil(list.length / cols)
    const marginX = 34
    const gapX = 16
    const gapY = 16
    const top = 96
    const bottom = 470
    const tileW = (GAME_W - 2 * marginX - (cols - 1) * gapX) / cols
    const tileH = (bottom - top - (rows - 1) * gapY) / rows

    list.forEach((sim, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const x = marginX + col * (tileW + gapX)
      const y = top + row * (tileH + gapY)
      const cx = x + tileW / 2
      const unlocked = this.quickPlay || State.case(sim.case).complete

      if (unlocked) {
        const bg = this.add.rectangle(x, y, tileW, tileH, PAL.panel).setOrigin(0).setDepth(1).setStrokeStyle(2, PAL.line).setInteractive({ useHandCursor: true })
        bg.on('pointerover', () => bg.setFillStyle(PAL.panelHi).setStrokeStyle(2, sim.accent))
        bg.on('pointerout', () => bg.setFillStyle(PAL.panel).setStrokeStyle(2, PAL.line))
        bg.on('pointerdown', () => this.playScene(sim.scene))
        const strip = this.add.rectangle(x, y, tileW, 4, sim.accent).setOrigin(0).setDepth(2)
        const title = this.add
          .text(x + 12, y + 16, sim.title, { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), wordWrap: { width: tileW - 24 }, lineSpacing: 2 })
          .setOrigin(0, 0)
          .setDepth(2)
        const sub = this.add
          .text(x + 12, y + tileH - 46, sim.sub, { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted), wordWrap: { width: tileW - 24 } })
          .setOrigin(0, 0)
          .setDepth(2)
        const play = label(this, x + 12, y + tileH - 20, '▶ Play', 12, sim.accent, 0).setDepth(2)
        objs.push(bg, strip, title, sub, play)
      } else {
        const bg = this.add.rectangle(x, y, tileW, tileH, PAL.ink).setOrigin(0).setDepth(1).setStrokeStyle(2, PAL.line).setAlpha(0.9)
        const lock = label(this, x + 12, y + 14, 'LOCKED', 10, PAL.muted, 0).setDepth(2)
        const title = this.add
          .text(x + 12, y + tileH / 2 - 10, sim.title, { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted), wordWrap: { width: tileW - 24 } })
          .setOrigin(0, 0)
          .setDepth(2)
        objs.push(bg, lock, title)
      }
    })
  }

  // ---- Imaging station: thumbnail gallery of scans & slides ----
  private buildImagingGrid(objs: Phaser.GameObjects.GameObject[]): void {
    const cols = 3
    const rows = Math.ceil(GALLERY.length / cols)
    const marginX = 34
    const gapX = 16
    const gapY = 16
    const top = 96
    const bottom = 470
    const tileW = (GAME_W - 2 * marginX - (cols - 1) * gapX) / cols
    const tileH = (bottom - top - (rows - 1) * gapY) / rows

    GALLERY.forEach((item, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const x = marginX + col * (tileW + gapX)
      const y = top + row * (tileH + gapY)
      const unlocked = State.case(item.case).complete
      const imgH = tileH - 34 // leave a caption strip

      if (unlocked) {
        const bg = this.add.rectangle(x, y, tileW, tileH, PAL.panel).setOrigin(0).setDepth(1).setStrokeStyle(2, PAL.line).setInteractive({ useHandCursor: true })
        bg.on('pointerover', () => bg.setStrokeStyle(2, item.accent))
        bg.on('pointerout', () => bg.setStrokeStyle(2, PAL.line))
        bg.on('pointerdown', () => this.openViewer(item))
        objs.push(bg)
        // thumbnail: contained image, or a mini schematic for the PET
        objs.push(this.add.rectangle(x + 6, y + 6, tileW - 12, imgH - 12, 0x05070a).setOrigin(0).setDepth(2))
        if (item.kind === 'image' && item.texture && this.textures.exists(item.texture)) {
          const src = this.textures.get(item.texture).getSourceImage() as HTMLImageElement
          const iw = tileW - 16
          const ih = imgH - 16
          const sc = Math.min(iw / src.width, ih / src.height)
          objs.push(this.add.image(x + tileW / 2, y + 6 + (imgH - 12) / 2, item.texture).setScale(sc).setDepth(3))
        } else {
          this.drawPetSchematic(x + 8, y + 8, tileW - 16, imgH - 16, item.findings ?? [], objs, true)
        }
        objs.push(this.add.rectangle(x + 6, y + 6, 4, imgH - 12, item.accent).setOrigin(0).setDepth(3))
        objs.push(label(this, x + tileW / 2, y + tileH - 15, item.title, 12, PAL.cream).setDepth(3))
      } else {
        const bg = this.add.rectangle(x, y, tileW, tileH, PAL.ink).setOrigin(0).setDepth(1).setStrokeStyle(2, PAL.line).setAlpha(0.9)
        const lock = label(this, x + 12, y + 14, 'LOCKED', 10, PAL.muted, 0).setDepth(2)
        const q = label(this, x + tileW / 2, y + tileH / 2 - 4, '🔬', 26, PAL.line).setDepth(2)
        const hint = label(this, x + tileW / 2, y + tileH - 18, 'play its case to unlock', 10, PAL.muted).setDepth(2)
        objs.push(bg, lock, q, hint)
      }
    })
  }

  // ---- Cancer-mechanisms station: paginated 2×2 tiles (kept tall + readable however many exist) that
  // open a full-screen animated panel. Two tabs - therapy/driver mechanisms and the hallmarks of cancer -
  // filter the set; Prev/Next appear only once the active tab has more than one page. ----
  private static readonly ANIM_PER_PAGE = 4 // 2 cols × 2 rows

  private animList(): AnimItem[] {
    return ANIM.filter((a) => a.group === this.animGroup)
  }

  private buildAnimGrid(objs: Phaser.GameObjects.GameObject[]): void {
    this.animPage = 0 // group is preserved across panel views (field default 'therapy' on first open)
    this.animTiles = []

    // Pager sits on the right half, clear of the shared '‹ Library' back button (centred at x=328).
    const pageLbl = label(this, 695, 512, '', 12, PAL.muted).setDepth(20)
    const prev = new Button(this, { x: 590, y: 512, w: 96, h: 34, label: '‹ Prev', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.turnAnim(-1, pageLbl, prev, next) }).setDepth(20)
    const next = new Button(this, { x: 800, y: 512, w: 96, h: 34, label: 'Next ›', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.turnAnim(1, pageLbl, prev, next) }).setDepth(20)
    objs.push(pageLbl, prev, next)

    // Two-segment tab toggle, centred just under the header. The active tab reads in its group accent.
    const tabs: { g: AnimGroup; label: string; accent: number }[] = [
      { g: 'therapy', label: 'Therapies & drivers', accent: PAL.good },
      { g: 'hallmark', label: 'Hallmarks of cancer', accent: PAL.tumor },
      { g: 'diagnostic', label: 'Lab methods', accent: PAL.antigen },
    ]
    const tw = 200
    const gap = 8
    const totalW = tabs.length * tw + (tabs.length - 1) * gap
    const x0 = GAME_W / 2 - totalW / 2
    // Opaque backing so the active tab's translucent accent fill sits on dark ink, not the painted room.
    objs.push(this.add.rectangle(GAME_W / 2, 62, totalW + 8, 32, PAL.ink).setDepth(19))
    const restyle: (() => void)[] = []
    tabs.forEach((tab, i) => {
      const tx = x0 + i * (tw + gap)
      const rect = this.add.rectangle(tx, 62, tw, 28, PAL.panelHi).setOrigin(0, 0.5).setDepth(20).setStrokeStyle(2, PAL.line).setInteractive({ useHandCursor: true })
      const txt = this.add.text(tx + tw / 2, 62, tab.label, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(21)
      const style = (): void => {
        const on = this.animGroup === tab.g
        rect.setFillStyle(on ? tab.accent : PAL.panelHi, on ? 0.22 : 1).setStrokeStyle(2, on ? tab.accent : PAL.line)
        txt.setColor(css(on ? tab.accent : PAL.muted))
      }
      restyle.push(style)
      rect.on('pointerover', () => this.animGroup !== tab.g && rect.setStrokeStyle(2, tab.accent))
      rect.on('pointerout', () => this.animGroup !== tab.g && rect.setStrokeStyle(2, PAL.line))
      rect.on('pointerdown', () => {
        if (this.animGroup === tab.g) return
        Audio.sfx('click')
        this.animGroup = tab.g
        this.animPage = 0
        restyle.forEach((s) => s())
        this.renderAnimPage(pageLbl, prev, next)
      })
      objs.push(rect, txt)
    })
    restyle.forEach((s) => s())

    this.renderAnimPage(pageLbl, prev, next)
  }

  private turnAnim(dir: number, pageLbl: ReturnType<typeof label>, prev: Button, next: Button): void {
    const pages = Math.max(1, Math.ceil(this.animList().length / LibraryRoom.ANIM_PER_PAGE))
    this.animPage = Phaser.Math.Clamp(this.animPage + dir, 0, pages - 1)
    this.renderAnimPage(pageLbl, prev, next)
  }

  private renderAnimPage(pageLbl: ReturnType<typeof label>, prev: Button, next: Button): void {
    this.animTiles.forEach((o) => o.destroy())
    this.animTiles = []
    const list = this.animList()
    const pages = Math.max(1, Math.ceil(list.length / LibraryRoom.ANIM_PER_PAGE))
    this.animPage = Phaser.Math.Clamp(this.animPage, 0, pages - 1)
    const cols = 2
    const rows = 2
    const marginX = 40
    const gapX = 20
    const gapY = 18
    const top = 100
    const bottom = 474
    const tileW = (GAME_W - 2 * marginX - (cols - 1) * gapX) / cols
    const tileH = (bottom - top - (rows - 1) * gapY) / rows

    const start = this.animPage * LibraryRoom.ANIM_PER_PAGE
    const slice = list.slice(start, start + LibraryRoom.ANIM_PER_PAGE)
    slice.forEach((item, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const x = marginX + col * (tileW + gapX)
      const y = top + row * (tileH + gapY)
      const unlocked = State.case(item.case).complete

      if (unlocked) {
        const bg = this.add.rectangle(x, y, tileW, tileH, PAL.panel).setOrigin(0).setDepth(1).setStrokeStyle(2, PAL.line).setInteractive({ useHandCursor: true })
        bg.on('pointerover', () => bg.setFillStyle(PAL.panelHi).setStrokeStyle(2, item.accent))
        bg.on('pointerout', () => bg.setFillStyle(PAL.panel).setStrokeStyle(2, PAL.line))
        bg.on('pointerdown', () => this.openPanelViewer(item))
        const strip = this.add.rectangle(x, y, tileW, 4, item.accent).setOrigin(0).setDepth(2)
        const title = this.add.text(x + 16, y + 16, item.title, { fontFamily: FONT, fontSize: '17px', color: css(PAL.cream) }).setOrigin(0, 0).setDepth(2)
        const sub = this.add.text(x + 16, y + 42, item.sub, { fontFamily: FONT, fontSize: '12px', color: css(item.accent) }).setOrigin(0, 0).setDepth(2)
        const cap = this.add
          .text(x + 16, y + 70, item.caption, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted), wordWrap: { width: tileW - 32 }, lineSpacing: 3 })
          .setOrigin(0, 0)
          .setDepth(2)
        const play = label(this, x + 16, y + tileH - 20, '▶ Watch animation', 12, item.accent, 0).setDepth(2)
        this.animTiles.push(bg, strip, title, sub, cap, play)
      } else {
        const bg = this.add.rectangle(x, y, tileW, tileH, PAL.ink).setOrigin(0).setDepth(1).setStrokeStyle(2, PAL.line).setAlpha(0.9)
        const lock = label(this, x + 16, y + 16, 'LOCKED', 10, PAL.muted, 0).setDepth(2)
        const title = this.add.text(x + 16, y + tileH / 2 - 10, item.title, { fontFamily: FONT, fontSize: '15px', color: css(PAL.muted) }).setOrigin(0, 0).setDepth(2)
        const hint = label(this, x + 16, y + tileH - 20, '🔒 play its case to unlock', 10, PAL.muted, 0).setDepth(2)
        this.animTiles.push(bg, lock, title, hint)
      }
    })

    // Pager only when the active tab spans more than one page (Therapies does, Hallmarks may not).
    const solo = pages === 1
    pageLbl.setVisible(!solo).setText(`Page ${this.animPage + 1} / ${pages}`)
    prev.setVisible(!solo).setDisabled(this.animPage === 0)
    next.setVisible(!solo).setDisabled(this.animPage >= pages - 1)
  }

  // The animated MechPanels use absolute scene depths (they were built to own a scene), so we give one
  // the whole screen rather than layering it inside a modal. Tearing down the station grid first keeps
  // the depth space clear; closing rebuilds the grid.
  private openPanelViewer(item: AnimItem): void {
    if (this.activePanel) return
    this.stationObjs.forEach((o) => o.destroy())
    this.stationObjs = []
    this.animTiles.forEach((o) => o.destroy()) // the tiles live in their own array (paginated); clear them too
    this.animTiles = []

    const objs: Phaser.GameObjects.GameObject[] = []
    objs.push(this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 1).setOrigin(0).setDepth(-6)) // opaque backdrop
    objs.push(label(this, GAME_W / 2, 28, STATION_META.anim.head, 16, item.accent).setDepth(60))
    objs.push(new Button(this, { x: 328, y: 512, w: 170, h: 40, label: '‹ Animations', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.closePanelViewer() }).setDepth(60))
    this.panelViewObjs = objs

    this.activePanel = item.make(this, 70, 56, GAME_W - 140, 396)
    this.activePanel.play()
  }

  private closePanelViewer(rebuild = true): void {
    this.activePanel?.destroy()
    this.activePanel = undefined
    this.panelViewObjs.forEach((o) => o.destroy())
    this.panelViewObjs = []
    if (rebuild) {
      this.station = undefined
      this.openStation('anim')
    }
  }

  // ---- readable full-text modal for one mechanism card ----
  private openCard(card: Card): void {
    if (this.modalOpen) return
    this.modalOpen = true
    const accent = ACCENT[card.id] ?? PAL.scrub
    const objs: Phaser.GameObjects.GameObject[] = []

    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(50).setInteractive()
    scrim.on('pointerdown', () => this.closeModal())
    objs.push(scrim)

    const pw = 680
    const ph = 436
    const pcx = GAME_W / 2
    const pcy = 262
    const top = pcy - ph / 2

    const panelRect = this.add.rectangle(pcx, pcy, pw, ph, PAL.panel).setStrokeStyle(2, accent).setDepth(51).setInteractive()
    objs.push(panelRect)
    objs.push(this.add.rectangle(pcx, top, pw, 4, accent).setDepth(52))
    objs.push(label(this, pcx, top + 26, 'MECHANISM CARD', 12, accent).setDepth(52))
    objs.push(label(this, pcx, top + 54, card.title, 22, PAL.cream).setDepth(52))
    objs.push(label(this, pcx, top + 82, card.subtitle, 13, PAL.muted).setDepth(52))
    objs.push(this.add.rectangle(pcx, top + 100, pw - 88, 1, PAL.line).setDepth(52))
    objs.push(
      this.add
        .text(pcx, top + 112, card.body, { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'left', wordWrap: { width: pw - 80 }, lineSpacing: 5 })
        .setOrigin(0.5, 0)
        .setDepth(52),
    )

    // Footer: surface the single most-pivotal paper for this card's case (full list in Key Papers).
    const cite = this.topPaperFor(card.id)
    if (cite) {
      objs.push(this.add.rectangle(pcx, top + ph - 86, pw - 88, 1, PAL.line).setDepth(52))
      objs.push(label(this, pcx, top + ph - 72, 'KEY PAPER', 10, accent).setDepth(52))
      objs.push(
        this.add
          .text(pcx, top + ph - 58, `${cite.authors} - ${cite.journal} ${cite.year}. PMID ${cite.pmid}.`, {
            fontFamily: FONT,
            fontSize: '11px',
            color: css(PAL.muted),
            align: 'center',
            wordWrap: { width: pw - 80 },
          })
          .setOrigin(0.5, 0)
          .setDepth(52),
      )
    }

    objs.push(
      new Button(this, { x: pcx, y: top + ph - 26, w: 200, h: 38, label: 'Close', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.closeModal() }).setDepth(53),
    )
    this.modal = objs
  }

  // The top citation for a mechanism card, via its case → the first paper of the case's first topic.
  private topPaperFor(cardId: string): Citation | undefined {
    const caseId = CARD_CASE[cardId]
    const sec = REF_SECTIONS.find((s) => s.caseId === caseId)
    if (!sec) return undefined
    return (REFERENCES[sec.topics[0]] ?? [])[0]
  }

  // ---- image / scan viewer modal ----
  private openViewer(item: GalleryItem): void {
    if (this.modalOpen) return
    this.modalOpen = true
    const objs: Phaser.GameObjects.GameObject[] = []

    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.85).setOrigin(0).setDepth(50).setInteractive()
    scrim.on('pointerdown', () => this.closeModal())
    objs.push(scrim)

    const pw = 760
    const ph = 470
    const pcx = GAME_W / 2
    const pcy = 262
    const top = pcy - ph / 2

    const panelRect = this.add.rectangle(pcx, pcy, pw, ph, PAL.panel).setStrokeStyle(2, item.accent).setDepth(51).setInteractive()
    objs.push(panelRect)
    objs.push(this.add.rectangle(pcx, top, pw, 4, item.accent).setDepth(52))
    objs.push(label(this, pcx, top + 24, item.title, 20, PAL.cream).setDepth(52))
    objs.push(label(this, pcx, top + 46, item.modality, 12, item.accent).setDepth(52))

    // viewport
    const iw = pw - 48
    const ih = 296
    const ix = pcx - iw / 2
    const iy = top + 62
    objs.push(this.add.rectangle(ix, iy, iw, ih, 0x05070a).setOrigin(0).setDepth(51).setStrokeStyle(1, PAL.line))

    if (item.kind === 'image' && item.texture && this.textures.exists(item.texture)) {
      const src = this.textures.get(item.texture).getSourceImage() as HTMLImageElement
      const sc = Math.min((iw - 16) / src.width, (ih - 16) / src.height)
      objs.push(this.add.image(ix + iw / 2, iy + ih / 2, item.texture).setScale(sc).setDepth(52))
      if (item.inset && this.textures.exists(item.inset.texture)) {
        const tw = 120
        const th = 90
        const tx = ix + iw - tw - 10
        const ty = iy + 10
        objs.push(this.add.rectangle(tx, ty, tw, th, 0x000000).setOrigin(0).setDepth(53).setStrokeStyle(1, PAL.muted))
        const tsrc = this.textures.get(item.inset.texture).getSourceImage() as HTMLImageElement
        const tsc = Math.min(tw / tsrc.width, th / tsrc.height)
        objs.push(this.add.image(tx + tw / 2, ty + th / 2, item.inset.texture).setScale(tsc).setDepth(53))
        objs.push(this.add.text(tx + tw / 2, ty + th + 2, item.inset.label, { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setOrigin(0.5, 0).setDepth(53))
      }
    } else if (item.kind === 'pet') {
      this.drawPetSchematic(ix + 8, iy + 8, iw - 16, ih - 16, item.findings ?? [], objs, false)
      objs.push(this.add.text(ix + 10, iy + 8, item.modality, { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) }).setDepth(53))
    } else {
      objs.push(label(this, ix + iw / 2, iy + ih / 2, 'image unavailable - run: npm run art', 13, PAL.muted).setDepth(52))
    }

    objs.push(
      this.add
        .text(pcx, iy + ih + 10, item.caption, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: pw - 80 }, lineSpacing: 4 })
        .setOrigin(0.5, 0)
        .setDepth(52),
    )
    objs.push(
      new Button(this, { x: pcx, y: top + ph - 26, w: 180, h: 38, label: 'Close', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.closeModal() }).setDepth(53),
    )
    this.modal = objs
  }

  // Schematic whole-body Ga-68-DOTATATE PET (a maximum-intensity-projection): a dark anterior body
  // silhouette on the black scan, with bright pulsing tumor foci and dim physiologic organ uptake.
  // Coordinates are body-relative (see the Finding interface). `mini` trims labels for the thumbnail.
  private drawPetSchematic(x: number, y: number, w: number, h: number, findings: Finding[], objs: Phaser.GameObjects.GameObject[], mini: boolean): void {
    const H = h * 0.92 // body height fills most of the viewport
    const cx = x + w / 2
    const top = y + h * 0.04
    const P = (dx: number, dy: number) => ({ x: cx + dx * H, y: top + dy * H })

    // --- body silhouette (head + neck + torso + two arms + two legs), composed of convex pieces ---
    const body = this.add.graphics().setDepth(mini ? 3 : 52)
    body.fillStyle(0x263141, 0.95)
    const head = P(0, 0.055)
    body.fillCircle(head.x, head.y, 0.052 * H)
    body.fillRect(cx - 0.035 * H, top + 0.1 * H, 0.07 * H, 0.05 * H) // neck
    body.fillPoints([P(-0.15, 0.16), P(0.15, 0.16), P(0.12, 0.55), P(-0.12, 0.55)], true) // torso
    body.fillPoints([P(-0.15, 0.17), P(-0.19, 0.46), P(-0.145, 0.46), P(-0.105, 0.19)], true) // left arm
    body.fillPoints([P(0.15, 0.17), P(0.19, 0.46), P(0.145, 0.46), P(0.105, 0.19)], true) // right arm
    body.fillPoints([P(-0.12, 0.52), P(-0.1, 0.99), P(-0.02, 0.99), P(-0.005, 0.55)], true) // left leg
    body.fillPoints([P(0.12, 0.52), P(0.1, 0.99), P(0.02, 0.99), P(0.005, 0.55)], true) // right leg
    objs.push(body)

    for (const f of findings) {
      const p = P(f.dx, f.dy)
      const rad = Math.max(mini ? 2 : 3, f.r * H)
      const g = this.add.graphics().setDepth(mini ? 4 : 53)
      if (f.physiologic) {
        // normal organ uptake - dim, steady
        g.fillStyle(PAL.warn, 0.22).fillCircle(p.x, p.y, rad * 1.5)
        g.fillStyle(PAL.warn, 0.55).fillCircle(p.x, p.y, rad)
        objs.push(g)
      } else {
        // tumor lesion - bright hot core, layered glow, gentle pulse
        g.fillStyle(PAL.warn, 0.18).fillCircle(p.x, p.y, rad * 2.1)
        g.fillStyle(PAL.warn, 0.45).fillCircle(p.x, p.y, rad * 1.35)
        g.fillStyle(0xfff2c8, 0.98).fillCircle(p.x, p.y, rad)
        this.tweens.add({ targets: g, alpha: { from: 1, to: 0.68 }, duration: 900, yoyo: true, repeat: -1 })
        objs.push(g)
      }
      if (!mini && f.label) {
        const left = f.side === 'left'
        const lx = left ? x + 6 : x + w - 6
        const lead = this.add.graphics().setDepth(53)
        lead.lineStyle(1, PAL.warn, 0.6).lineBetween(p.x + (left ? -rad : rad), p.y, lx + (left ? 40 : -40), p.y)
        objs.push(lead)
        objs.push(
          this.add
            .text(lx, p.y, f.label, { fontFamily: FONT, fontSize: '11px', color: css(f.physiologic ? PAL.muted : PAL.warn), align: left ? 'left' : 'right', wordWrap: { width: 150 } })
            .setOrigin(left ? 0 : 1, 0.5)
            .setDepth(53),
        )
      }
    }
  }

  // Launch a minigame in PRACTICE mode (no campaign save changes); returns here on exit.
  private playScene(sceneKey: string): void {
    Telemetry.track(this.quickPlay ? 'quickplay_room' : 'sim_room', { room: sceneKey })
    const retData = this.quickPlay ? { quickPlay: true } : undefined
    this.cameras.main.fadeOut(180, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () =>
      this.scene.start(sceneKey, { practice: true, returnScene: 'LibraryRoom', returnData: retData }),
    )
  }

  private closeModal(): void {
    if (!this.modalOpen) return
    if (this.modalWheel) {
      this.input.off('wheel', this.modalWheel)
      this.modalWheel = undefined
    }
    this.modal.forEach((o) => o.destroy())
    this.modal = []
    this.modalOpen = false
  }

  private backToWard(): void {
    this.activePanel?.destroy()
    this.activePanel = undefined
    this.cameras.main.fadeOut(180, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(this.quickPlay ? 'Intro' : 'Hub'))
  }
}
