// Reusable molecular-alteration model. The point (per the user's steer): build the genetics
// representation ONCE, then every case supplies a spec — HER2 amplification here, but TP53 loss,
// KRAS activation, CD19 loss, etc. for later cases. GeneScape renders any of these from data.

export type AlterationKind =
  | 'amplification' // more gene copies → more protein (ERBB2/HER2, MYC, MET)
  | 'overexpression' // more protein without copy gain
  | 'loss' // tumour-suppressor knocked out (TP53, RB1, PTEN, B2M)
  | 'activating' // point mutation jams a signalling switch ON (KRAS, BRAF, EGFR)
  | 'antigen_loss' // surface target disappears under pressure (CD19, HER2-low)

export interface GeneAlteration {
  gene: string // display name, e.g. 'ERBB2 (HER2)'
  kind: AlterationKind
  locus?: string // e.g. '17q12'
  detail?: string // the specific variant, e.g. 'V600E'
  protein?: string // e.g. 'HER2 receptor'
  copies?: number // amplification: how many copies to draw (normal = 2)
  headline: string // one-line "what happened"
  consequence: string // plain-language "so what"
  // colour the schematic keys off (defaults to the tumour magenta if omitted)
  accent?: number
}

// Case 1 — the wired instance.
export const HER2_AMPLIFICATION: GeneAlteration = {
  gene: 'ERBB2 (HER2)',
  kind: 'amplification',
  locus: '17q12',
  protein: 'HER2 receptor',
  copies: 9,
  headline: 'ERBB2 is amplified — many extra gene copies.',
  consequence:
    'More gene copies → a membrane crowded with HER2 receptors (IHC 3+). That over-expression is ' +
    'the vulnerability we exploit: more receptors means a bigger target for the antibody.',
}

// Specs staged for later cases — proof the system is reusable, not HER2-specific. Not wired yet.
export const FUTURE_ALTERATIONS: Record<string, GeneAlteration> = {
  tp53_loss: {
    gene: 'TP53',
    kind: 'loss',
    locus: '17p13',
    protein: 'p53 (genome guardian)',
    headline: 'TP53 is lost — the genome guardian is gone.',
    consequence:
      'p53 normally halts or kills cells with damaged DNA. Without it, damaged clones survive and ' +
      'accumulate mutations — fuelling heterogeneity and resistance.',
  },
  kras_activating: {
    gene: 'KRAS',
    kind: 'activating',
    locus: '12p12',
    protein: 'KRAS switch',
    headline: 'KRAS G12 mutation — the growth switch is jammed ON.',
    consequence:
      'KRAS is a signalling switch that should flick on only when told to. A G12 mutation freezes it ' +
      'ON, so growth signals never stop — and blocking receptors upstream no longer helps.',
  },
  cd19_loss: {
    gene: 'CD19',
    kind: 'antigen_loss',
    protein: 'CD19 antigen',
    headline: 'CD19 is lost from the surface — antigen escape.',
    consequence:
      'CAR-T cells home to CD19. Clones that stop displaying CD19 become invisible to them and ' +
      'repopulate — the classic escape route after an initial response.',
  },
  braf_v600e: {
    gene: 'BRAF',
    kind: 'activating',
    locus: '7q34',
    detail: 'V600E',
    protein: 'BRAF kinase',
    headline: 'BRAF V600E — the MAPK growth switch is jammed ON.',
    consequence:
      'A V600E point mutation locks BRAF active, driving constant MAPK proliferation. It also marks a ' +
      'targetable option (BRAF/MEK inhibitors) — though this melanoma is immunogenic enough to lead with checkpoint blockade.',
  },
  men1_loss: {
    gene: 'MEN1',
    kind: 'loss',
    locus: '11q13',
    protein: 'menin (tumour suppressor)',
    headline: 'MEN1 is lost — a common driver of neuroendocrine tumours.',
    consequence:
      'Loss of the menin tumour suppressor is the classic NET driver. It does not change the treatment ' +
      "here — what matters is that the cells still display somatostatin receptors, the RLT target.",
  },
}
