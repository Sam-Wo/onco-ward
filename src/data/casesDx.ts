// Diagnostic workups for Cases 2–5 — the scientific-education heart of the Tumor Board. Each case
// gets a short, navigable briefing that teaches how that cancer is actually diagnosed and
// characterised: presentation/labs → defining diagnostic (flow, IHC, molecular, functional imaging)
// → the target/rationale for its treatment. Content is data; the Tumor Board drives the viewers.
import type { Difficulty } from '../state/GameState'
import type { Beat } from './case1'
import { FUTURE_ALTERATIONS } from './genetics'

// Reference tone: values are illustrative but the patterns (immunophenotypes, markers, molecular
// logic) are real. General-audience wording; an oncologist should recognise every call.

const bcellAll = (): Beat[] => [
  {
    title: 'Blood count & smear',
    body:
      'Milo presents pancytopenic — anaemic, low platelets, and neutropenic — yet the white count is HIGH, ' +
      'packed with blasts. Normal blood lines are being crowded out by a leukaemic population.',
    visual: {
      kind: 'labs',
      spec: {
        title: 'Complete blood count + peripheral smear',
        rows: [
          { name: 'White cells (WBC)', value: '48 ×10⁹/L', ref: '4–11', flag: 'high' },
          { name: 'Haemoglobin', value: '8.1 g/dL', ref: '13–17', flag: 'low' },
          { name: 'Platelets', value: '22 ×10⁹/L', ref: '150–400', flag: 'low' },
          { name: 'Circulating blasts', value: '62%', ref: '0', flag: 'pos' },
        ],
        footnote: 'Blasts in the blood + failure of the normal lines → marrow packed with leukaemia.',
      },
    },
    explain: 'In plain terms: the marrow is so full of cancer cells that it can’t make normal blood.',
  },
  {
    title: 'Marrow flow cytometry',
    body:
      'Marrow shows 88% lymphoblasts. Flow cytometry reads the surface markers: CD19, CD10 and TdT are the ' +
      'B-lymphoblast signature; myeloperoxidase (MPO) is negative, which rules out AML. This is B-ALL — and ' +
      'CD19 sits on every single blast. That is our target: CD19 CAR-T. (Watch for CD19-negative escape.)',
    visual: {
      kind: 'labs',
      spec: {
        title: 'Flow cytometry — immunophenotype',
        rows: [
          { name: 'Marrow blasts', value: '88%', ref: '<5', flag: 'high' },
          { name: 'CD19', value: 'positive', ref: 'B-lineage', flag: 'target' },
          { name: 'CD10 (CALLA)', value: 'positive', flag: 'pos' },
          { name: 'TdT', value: 'positive', ref: 'immature', flag: 'pos' },
          { name: 'MPO (myeloid)', value: 'negative', ref: 'rules out AML', flag: 'neg' },
        ],
        footnote: 'CD19 is on essentially all B-lineage blasts — the antigen the CAR is engineered against.',
      },
    },
    explain: 'In plain terms: the cancer cells all wear a tag called CD19 — that’s what the CAR-T is built to grab.',
  },
]

const melanomaCheckpoint = (): Beat[] => [
  {
    title: 'Biopsy & IHC',
    body:
      'The excised lesion shows sheets of atypical melanocytes. Immunostains SOX10, S100 and HMB-45 confirm ' +
      'melanocytic origin; Breslow depth and ulceration set the stage. This is a melanoma.',
    visual: {
      kind: 'labs',
      spec: {
        title: 'Histopathology + immunohistochemistry',
        rows: [
          { name: 'SOX10', value: 'positive', ref: 'melanocyte', flag: 'pos' },
          { name: 'S100', value: 'positive', flag: 'pos' },
          { name: 'HMB-45', value: 'positive', flag: 'pos' },
          { name: 'Breslow depth', value: '3.2 mm', ref: 'ulcerated', flag: 'high' },
          { name: 'Ki-67', value: '30%', ref: 'proliferation', flag: 'high' },
        ],
        footnote: 'SOX10/S100/HMB-45 nail the diagnosis; depth + ulceration drive the stage.',
      },
    },
    explain: 'In plain terms: the stains prove these are pigment cells gone malignant, and it’s grown deep.',
  },
  {
    title: 'Driver mutation',
    body:
      FUTURE_ALTERATIONS.braf_v600e.headline +
      ' Roughly half of melanomas carry BRAF V600E. It is targetable with BRAF/MEK inhibitors — but this ' +
      'tumour is also highly immunogenic, which points to a different first move.',
    visual: { kind: 'genes', alteration: FUTURE_ALTERATIONS.braf_v600e },
    explain: 'In plain terms: a broken “growth switch” (BRAF) is stuck on — one of two ways we could attack it.',
  },
  {
    title: 'Immunotherapy biomarkers',
    body:
      'Melanoma is one of the most mutated cancers — a high tumour mutational burden makes it visible to the ' +
      'immune system, and PD-L1 is expressed. That immunogenicity is why we lead with checkpoint blockade: ' +
      'release the brakes on the patient’s own T-cells rather than block BRAF first.',
    visual: {
      kind: 'labs',
      spec: {
        title: 'Immunotherapy predictive markers',
        rows: [
          { name: 'Tumour mutational burden', value: 'high', ref: 'UV signature', flag: 'target' },
          { name: 'PD-L1 (tumour)', value: '45%', ref: 'expressed', flag: 'pos' },
          { name: 'LDH', value: '340 U/L', ref: '<250 (prognostic)', flag: 'high' },
          { name: 'MMR / MSI', value: 'proficient', flag: 'neg' },
        ],
        footnote: 'High TMB + PD-L1 → immunogenic → checkpoint inhibitor first-line.',
      },
    },
    explain: 'In plain terms: this tumour is “visible” to the immune system, so we free the immune system to fight it.',
  },
]

const crcHcc = (): Beat[] => [
  {
    title: 'Colonoscopy & biopsy',
    body:
      'Colonoscopy for iron-deficiency anaemia found an obstructing mass; biopsy shows invasive adenocarcinoma. ' +
      'The tumour marker CEA is raised — useful as a baseline to track response later.',
    visual: {
      kind: 'labs',
      spec: {
        title: 'Pathology + tumour marker',
        rows: [
          { name: 'Histology', value: 'adenocarcinoma', ref: 'invasive', flag: 'pos' },
          { name: 'CEA', value: '38 ng/mL', ref: '<5', flag: 'high' },
          { name: 'Haemoglobin', value: '9.4 g/dL', ref: '13–17 (occult loss)', flag: 'low' },
        ],
        footnote: 'CEA isn’t diagnostic, but a raised baseline lets us follow treatment response.',
      },
    },
    explain: 'In plain terms: a bowel cancer, plus a blood marker (CEA) we can watch to see if treatment works.',
  },
  {
    title: 'Molecular profile',
    body:
      'Before we treat, we profile the tumour. It is KRAS-mutant (so anti-EGFR antibodies won’t help), BRAF ' +
      'wild-type, and mismatch-repair proficient / microsatellite-stable — which means immunotherapy won’t work ' +
      'either. No clean targeted or immune option: the cytotoxic backbone (e.g. FOLFOX) does the heavy lifting.',
    visual: {
      kind: 'labs',
      spec: {
        title: 'RAS / BRAF / MMR panel',
        rows: [
          { name: 'KRAS', value: 'G12 mutant', ref: 'anti-EGFR out', flag: 'high' },
          { name: 'BRAF', value: 'wild-type', flag: 'neg' },
          { name: 'MMR / MSI', value: 'proficient / MSS', ref: 'IO unlikely', flag: 'neg' },
        ],
        footnote: 'KRAS-mutant + MSS closes the targeted/IO doors → chemotherapy backbone.',
      },
    },
    explain: 'In plain terms: the tumour’s mutations rule out the “smart” drugs, so we use classic chemo.',
  },
]

const nenSstr = (): Beat[] => [
  {
    title: 'Biopsy, IHC & grade',
    body:
      'The biopsy shows a nested, “organoid” neuroendocrine architecture. Synaptophysin and chromogranin A ' +
      'confirm neuroendocrine lineage; the Ki-67 index of 8% makes this a well-differentiated grade-2 NET.',
    visual: {
      kind: 'labs',
      spec: {
        title: 'Neuroendocrine immunohistochemistry',
        rows: [
          { name: 'Synaptophysin', value: 'positive', ref: 'neuroendocrine', flag: 'pos' },
          { name: 'Chromogranin A', value: 'positive', flag: 'pos' },
          { name: 'Ki-67 index', value: '8%', ref: 'Grade 2 (3–20%)', flag: 'high' },
        ],
        footnote: 'Synaptophysin + chromogranin = neuroendocrine; Ki-67 sets the grade.',
      },
    },
    explain: 'In plain terms: a hormone-cell tumour, growing at a moderate pace (grade 2).',
  },
  {
    title: 'Functional markers',
    body:
      'Chromogranin A in the blood is elevated, and urinary 5-HIAA is high — a functional, serotonin-secreting ' +
      'tumour. These give us a baseline to follow, but the decisive test is imaging the receptor itself.',
    visual: {
      kind: 'labs',
      spec: {
        title: 'Circulating markers',
        rows: [
          { name: 'Chromogranin A', value: '410 ng/mL', ref: '<100', flag: 'high' },
          { name: 'Urinary 5-HIAA', value: '52 mg/24h', ref: '<10', flag: 'high' },
        ],
        footnote: 'Secretory markers confirm a functional NET and track the disease over time.',
      },
    },
    explain: 'In plain terms: the tumour leaks hormones we can measure to keep tabs on it.',
  },
  {
    title: 'Ga-68-DOTATATE PET',
    body:
      'The key scan: a Ga-68-DOTATATE PET. The DOTATATE peptide targets somatostatin receptor 2 (SSTR2); the ' +
      'lesions light up intensely, proving they display the receptor. This is theranostics — we IMAGE the target ' +
      'with Ga-68, then TREAT the same target with Lu-177-DOTATATE (RLT). Image it, then irradiate it.',
    visual: {
      kind: 'imaging',
      spec: {
        modality: 'Ga-68-DOTATATE PET/CT',
        caption: 'Intense SSTR2 uptake — the tumour is receptor-avid → an RLT candidate',
        findings: [
          { nx: 0.4, ny: 0.42, r: 0.07, label: 'SSTR-avid primary', hot: true, side: 'left' },
          { nx: 0.62, ny: 0.58, r: 0.045, label: 'Avid nodal deposit', hot: true, side: 'right' },
        ],
      },
    },
    explain: 'In plain terms: a scan that makes the tumour glow proves the exact target our radiation drug will hit.',
  },
]

const sarcomaSurgery = (): Beat[] => [
  {
    title: 'MRI of the thigh mass',
    body:
      'Mara noticed a deep, painless thigh mass that kept enlarging. MRI is the workhorse for sarcoma: it maps ' +
      'the tumour’s compartment and — critically — how close it sits to the femoral neurovascular bundle. That ' +
      'relationship decides whether a limb-sparing wide resection is even possible.',
    visual: {
      kind: 'imaging',
      spec: {
        modality: 'MRI — T1 post-contrast',
        caption: 'Deep mass abutting (not encasing) the neurovascular bundle → limb-sparing resection feasible',
        findings: [
          { nx: 0.42, ny: 0.46, r: 0.1, label: 'Enhancing soft-tissue mass', hot: false, side: 'left' },
          { nx: 0.56, ny: 0.56, r: 0.03, label: 'Neurovascular bundle', hot: false, side: 'right' },
        ],
      },
    },
    explain: 'In plain terms: the scan shows exactly where the tumour is and what delicate structures sit next to it.',
  },
  {
    title: 'Core-needle biopsy & grade',
    body:
      'A core-needle biopsy (never a big open biopsy — that would contaminate tissue planes) shows a high-grade ' +
      'spindle-cell sarcoma. The FNCLCC grade is built from differentiation, mitotic count and necrosis; grade 3 ' +
      'raises metastatic risk and argues for peri-operative radiotherapy. But the curative act is SURGERY: a wide ' +
      'excision that removes the tumour inside a cuff of normal tissue — an R0 (negative) margin. A positive ' +
      'margin (R1) is the single biggest driver of local recurrence — that is what the operation is fighting.',
    visual: {
      kind: 'labs',
      spec: {
        title: 'Histopathology + FNCLCC grade',
        rows: [
          { name: 'Histology', value: 'high-grade spindle-cell', ref: 'sarcoma', flag: 'pos' },
          { name: 'FNCLCC grade', value: 'Grade 3', ref: '1–3', flag: 'high' },
          { name: 'Mitotic count', value: '>20 / 10 HPF', flag: 'high' },
          { name: 'Necrosis', value: 'present', flag: 'high' },
          { name: 'MDM2 (FISH)', value: 'not amplified', ref: 'rules out dediff. liposarcoma', flag: 'neg' },
        ],
        footnote: 'The goal in theatre: take the whole tumour with a clean rim — R0. R1 (ink on tumour) recurs.',
      },
    },
    explain: 'In plain terms: cut the tumour out with a margin of healthy tissue all around — no cancer left at the edge.',
  },
]

const pancreaticRt = (): Beat[] => [
  {
    title: 'CA 19-9 & EUS biopsy',
    body:
      'Tomas presented with painless jaundice, back pain and weight loss. CA 19-9 is markedly elevated and the ' +
      'bilirubin is high from a blocked bile duct. Endoscopic-ultrasound fine-needle aspiration confirms ' +
      'pancreatic ductal adenocarcinoma — the diagnosis is made; now the question is whether it can be removed.',
    visual: {
      kind: 'labs',
      spec: {
        title: 'Tumour marker + biopsy',
        rows: [
          { name: 'CA 19-9', value: '620 U/mL', ref: '<37', flag: 'high' },
          { name: 'Bilirubin', value: '4.8 mg/dL', ref: '<1.2 (obstructive)', flag: 'high' },
          { name: 'Histology (EUS-FNA)', value: 'ductal adenocarcinoma', flag: 'pos' },
          { name: 'CEA', value: '9 ng/mL', ref: '<5', flag: 'high' },
        ],
        footnote: 'CA 19-9 gives a baseline to track; the CT decides whether surgery or radiation leads.',
      },
    },
    explain: 'In plain terms: a pancreatic cancer confirmed by biopsy, with a blood marker we can follow over time.',
  },
  {
    title: 'Pancreatic-protocol CT',
    body:
      'The staging CT decides the strategy. The head-of-pancreas tumour encases the superior mesenteric artery ' +
      'through more than half its circumference — that vascular involvement makes it locally advanced and NOT ' +
      'safely resectable up front. So radiation leads: cross-fire beams from several angles to pile dose onto the ' +
      'tumour while the kidney, bowel and spinal cord — all sitting in the blast path — stay under tolerance. ' +
      'Beware the hypoxic core: poorly-oxygenated tumour cells are markedly more radioresistant.',
    visual: {
      kind: 'imaging',
      spec: {
        modality: 'CT — pancreatic protocol',
        caption: 'Tumour encases the SMA >180° → locally advanced, unresectable → chemoradiation',
        findings: [
          { nx: 0.46, ny: 0.5, r: 0.09, label: 'Pancreatic head mass', hot: false, side: 'left' },
          { nx: 0.52, ny: 0.56, r: 0.025, label: 'Encased SMA', hot: false, side: 'right' },
        ],
      },
    },
    explain: 'In plain terms: the tumour has wrapped around a major artery, so instead of cutting we aim radiation at it.',
  },
]

// Keyed by case id (matches the campaign registry). Cases without an entry fall back to the plain card.
export const caseDx: Record<string, (d: Difficulty) => Beat[]> = {
  bcell_all: bcellAll,
  melanoma_checkpoint: melanomaCheckpoint,
  crc_hcc: crcHcc,
  nen_sstr: nenSstr,
  sarcoma_surgery: sarcomaSurgery,
  pancreatic_rt: pancreaticRt,
}
