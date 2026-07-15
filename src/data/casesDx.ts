// Diagnostic workups for Cases 2–5 - the scientific-education heart of the Tumor Board. Each case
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
    title: 'Peripheral blood smear',
    body:
      'First, a look down the microscope. Milo’s smear is a sea of small salmon-pink red cells studded with ' +
      'LARGE leukaemic blasts - each an oversized cell almost entirely filled by a single deep-purple nucleus. ' +
      'That is the leukaemia, spilling out into the blood.',
    visual: {
      kind: 'slide',
      texture: 'smear_ball',
      caption: 'Wright–Giemsa peripheral smear - big purple-nucleated blasts among the red cells.',
    },
    explain: 'In plain terms: the big cells with a huge purple centre are the leukaemia cells.',
  },
  {
    title: 'Complete blood count (CBC)',
    body:
      'Milo presents pancytopenic - anaemic, low platelets, and neutropenic - yet the white count is HIGH, ' +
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
      'B-lymphoblast signature; myeloperoxidase (MPO) is negative, which rules out AML. This is B-ALL - and ' +
      'CD19 sits on every single blast. That is our target: CD19 CAR-T. (Watch for CD19-negative escape.)',
    visual: {
      kind: 'labs',
      spec: {
        title: 'Flow cytometry - immunophenotype',
        rows: [
          { name: 'Marrow blasts', value: '88%', ref: '<5', flag: 'high' },
          { name: 'CD19', value: 'positive', ref: 'B-lineage', flag: 'target' },
          { name: 'CD10 (CALLA)', value: 'positive', flag: 'pos' },
          { name: 'TdT', value: 'positive', ref: 'immature', flag: 'pos' },
          { name: 'MPO (myeloid)', value: 'negative', ref: 'rules out AML', flag: 'neg' },
        ],
        footnote: 'CD19 is on essentially all B-lineage blasts - the antigen the CAR is engineered against.',
      },
    },
    explain: 'In plain terms: the cancer cells all wear a tag called CD19 - that’s what the CAR-T is built to grab.',
  },
]

const melanomaCheckpoint = (): Beat[] => [
  {
    title: 'The lesion',
    body:
      'Sofia points out the changing mole on her shoulder. Up close it breaks every rule: ASYMMETRIC, with an ' +
      'irregular notched BORDER, several COLOURS at once (tan, brown, black and a patch of blue-grey), and well ' +
      'over 6 mm across. It is excised for histology.',
    visual: {
      kind: 'imaging',
      spec: {
        modality: 'Dermatoscopy · schematic',
        caption: 'Melanoma - asymmetry, an irregular border, and several colours at once (the ABCDE warning signs).',
        findings: [],
        image: 'derm_melanoma',
        legend: [
          'A - the two halves do not match (asymmetric)',
          'B - ragged, notched border',
          'C - several colours: tan, brown, black + blue-grey',
          'D - diameter well over 6 mm',
        ],
      },
    },
    explain: 'In plain terms: the mole is lopsided, ragged-edged and many-coloured - the classic warning signs of melanoma.',
  },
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
      ' Roughly half of melanomas carry BRAF V600E. It is targetable with BRAF/MEK inhibitors - but this ' +
      'tumour is also highly immunogenic, which points to a different first move.',
    visual: { kind: 'genes', alteration: FUTURE_ALTERATIONS.braf_v600e },
    explain: 'In plain terms: a broken “growth switch” (BRAF) is stuck on - one of two ways we could attack it.',
  },
  {
    title: 'Immunotherapy biomarkers',
    body:
      'Melanoma is one of the most mutated cancers - a high tumour mutational burden makes it visible to the ' +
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
    title: 'Colonoscopy',
    body:
      'Colonoscopy - done for iron-deficiency anaemia - finds the culprit: a fungating, ulcerated mass bulging into ' +
      'the lumen of the sigmoid colon, friable and bleeding on contact. Biopsies are taken from its edge.',
    visual: {
      kind: 'imaging',
      spec: {
        modality: 'Colonoscopy',
        caption: 'Fungating colorectal adenocarcinoma - an ulcerated mass narrowing the bowel lumen.',
        findings: [],
        image: 'endo_crc',
      },
    },
    explain: 'In plain terms: the camera inside the bowel finds a bleeding tumour blocking the way.',
  },
  {
    title: 'Biopsy & tumour marker',
    body:
      'The biopsy confirms invasive adenocarcinoma. The tumour marker CEA is raised - not diagnostic, but a useful ' +
      'baseline to track response later.',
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
      'wild-type, and mismatch-repair proficient / microsatellite-stable - which means immunotherapy won’t work ' +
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
      'Chromogranin A in the blood is elevated, and urinary 5-HIAA is high - a functional, serotonin-secreting ' +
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
      'lesions light up intensely, proving they display the receptor. This is theranostics - we IMAGE the target ' +
      'with Ga-68, then TREAT the same target with Lu-177-DOTATATE (RLT). Image it, then irradiate it.',
    visual: {
      kind: 'imaging',
      spec: {
        image: 'pet_dotatate',
        modality: 'Ga-68-DOTATATE PET (MIP)',
        caption: 'Intense SSTR2 uptake - the tumour is receptor-avid → an RLT candidate',
        orient: 'coronal',
        legend: ['Bright foci - SSTR2-avid tumour + liver mets', 'Kidneys, spleen, bladder - physiologic uptake'],
        // Fallback schematic hot-spots (only drawn if the real PET texture fails to load).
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
      'A deep, painless thigh mass that keeps enlarging. MRI maps the tumour and how close it sits to the femoral ' +
      'neurovascular bundle - which decides whether a limb-sparing wide resection is possible.',
    visual: {
      kind: 'imaging',
      spec: {
        image: 'mri_sarcoma',
        modality: 'MRI - T1 post-contrast',
        caption: 'Large enhancing soft-tissue mass in the muscle, abutting (not encasing) the neurovascular bundle → limb-sparing resection is feasible.',
        findings: [],
      },
    },
    explain: 'In plain terms: the scan shows where the tumour is and what delicate structures sit right next to it.',
  },
  {
    title: 'Core-needle biopsy & grade',
    body:
      'Core-needle biopsy shows a high-grade (FNCLCC grade 3) spindle-cell sarcoma. The cure is surgery: a wide ' +
      'excision that takes the tumour inside a cuff of normal tissue - a clean R0 margin. A positive margin (R1) ' +
      'is the biggest driver of local recurrence.',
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
        footnote: 'R0 = whole tumour + a clean rim. R1 (ink on tumour) recurs locally.',
      },
    },
    explain: 'In plain terms: cut the tumour out with a margin of healthy tissue all around - no cancer left at the edge.',
  },
]

const pancreaticRt = (): Beat[] => [
  {
    title: 'CA 19-9 & EUS biopsy',
    body:
      'Painless jaundice, weight loss, and a markedly raised CA 19-9 (bilirubin high from a blocked bile duct). ' +
      'EUS-guided biopsy confirms pancreatic ductal adenocarcinoma - the question now is whether it can be removed.',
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
      'The CT decides everything: the tumour encases the superior mesenteric artery - locally advanced, not ' +
      'resectable. So radiation leads: cross-fire beams concentrate dose on the tumour while the kidney, bowel ' +
      'and spinal cord stay under tolerance.',
    visual: {
      kind: 'imaging',
      spec: {
        image: 'ct_pancreas',
        modality: 'CT - pancreatic protocol',
        caption: 'Hypodense pancreatic-head mass encasing the SMA >180° → locally advanced, unresectable → chemoradiation.',
        orient: 'axial',
        legend: ['Centre - mass encasing the SMA', 'Back centre - vertebral body', 'Both flanks - kidneys (spare)', 'One side - liver'],
        findings: [],
      },
    },
    explain: 'In plain terms: it has wrapped a major artery, so we aim radiation instead of operating - but its low-oxygen core resists it.',
  },
]

const cmlTki = (): Beat[] => [
  {
    title: 'Peripheral blood smear',
    body:
      'First, a look down the microscope. Ravi’s smear is crowded - a salmon-pink sea of red cells packed with ' +
      'FAR TOO MANY white cells of the myeloid line, caught at every stage of maturation: segmented neutrophils, ' +
      'earlier myelocytes and metamyelocytes, and a scattering of dark-granuled BASOPHILS. Not a wall of blasts - ' +
      'a teeming, still-maturing myeloid population. That is chronic-phase CML spilling into the blood.',
    visual: {
      kind: 'slide',
      texture: 'smear_cml',
      caption: 'Wright–Giemsa peripheral smear - a hypercellular, left-shifted myeloid population with basophilia.',
    },
    explain: 'In plain terms: the blood is flooded with white cells at every stage of growing up - the classic look of chronic-phase CML.',
  },
  {
    title: 'Complete blood count',
    body:
      'Ravi came in tired, with a heavy fullness under the left ribs - an enlarged spleen. His white count is ' +
      'strikingly high, but packed with the FULL spectrum of maturing myeloid cells (neutrophils, myelocytes, ' +
      'metamyelocytes) plus a basophilia - not a wall of blasts. That “left-shifted” myeloid picture with basophilia ' +
      'is the fingerprint of chronic-phase CML.',
    visual: {
      kind: 'labs',
      spec: {
        title: 'Complete blood count + differential',
        rows: [
          { name: 'White cells (WBC)', value: '184 ×10⁹/L', ref: '4–11', flag: 'high' },
          { name: 'Myeloid precursors', value: 'left-shifted', ref: 'mature only', flag: 'pos' },
          { name: 'Basophils', value: '7%', ref: '<2', flag: 'high' },
          { name: 'Circulating blasts', value: '2%', ref: '<5 (chronic phase)', flag: 'neg' },
          { name: 'Platelets', value: '512 ×10⁹/L', ref: '150–400', flag: 'high' },
        ],
        footnote: 'A vast, MATURING myeloid population with basophilia - myeloproliferative, not a blast crisis.',
      },
    },
    explain: 'In plain terms: the marrow is over-making white cells that still grow up normally - the classic look of chronic-phase CML.',
  },
  {
    title: 'The Philadelphia chromosome',
    body:
      'Cytogenetics gives the answer: a reciprocal swap between chromosomes 9 and 22, t(9;22) - the Philadelphia ' +
      'chromosome. It fuses the BCR gene to ABL1, gluing two genes into one: BCR-ABL1.',
    visual: {
      kind: 'labs',
      spec: {
        title: 'Cytogenetics / FISH',
        rows: [
          { name: 'Karyotype', value: 't(9;22)(q34;q11)', ref: 'normal 46,XY', flag: 'pos' },
          { name: 'Philadelphia chromosome', value: 'present', ref: 'absent', flag: 'pos' },
          { name: 'BCR-ABL1 fusion (FISH)', value: 'positive', flag: 'target' },
        ],
        footnote: 'One swapped pair of chromosomes fuses two genes into a single driver - BCR-ABL1.',
      },
    },
    explain: 'In plain terms: two chromosomes have traded pieces, gluing two genes into one troublemaker gene.',
  },
  {
    title: 'BCR-ABL1 - the driver, and the target',
    body:
      'BCR-ABL1 encodes a tyrosine kinase that is CONSTITUTIVELY ON - it never switches off, so it drives the myeloid ' +
      'cells to divide relentlessly. Quantitative PCR confirms and quantifies the transcript. Because a single, defined ' +
      'kinase drives the whole disease, it is the ideal drug target: a tyrosine-kinase inhibitor (TKI) that plugs its ATP ' +
      'pocket. (Watch for the T315I gatekeeper mutation, which resists imatinib and the 2nd-generation ATP-site drugs.)',
    visual: {
      kind: 'labs',
      spec: {
        title: 'Molecular - quantitative PCR',
        rows: [
          { name: 'BCR-ABL1 transcript (IS)', value: '82% IS', ref: 'goal <0.1%', flag: 'high' },
          { name: 'Kinase activity', value: 'constitutive', ref: 'regulated', flag: 'pos' },
          { name: 'Target', value: 'ATP pocket → TKI', flag: 'target' },
        ],
        footnote: 'One always-on kinase drives everything → jam its ATP pocket with a TKI.',
      },
    },
    explain: 'In plain terms: one broken “on-switch” protein drives the leukaemia - so we jam that exact switch with a targeted pill.',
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
  cml_tki: cmlTki,
}
