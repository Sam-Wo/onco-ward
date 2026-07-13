// Library / Codex — a reference room reached from the ward. A gallery of "Mechanism Cards", one per
// treatment concept in the game. Cards the player has already met in a case are unlocked and readable;
// the rest show as a locked silhouette until their case is played. No game loop — this is a quiet
// reference screen. Only ever returns to the Hub.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label, panel } from '../ui/widgets'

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
      'A monoclonal antibody is engineered to bind one specific surface antigen — for example HER2, ' +
      'overexpressed on some breast and gastric cancers. Its variable (Fab) end grips the antigen while ' +
      'its constant (Fc) tail projects outward like a flag. Natural killer (NK) cells read that Fc flag ' +
      'through their CD16 receptor and lyse the tagged cell — antibody-dependent cellular cytotoxicity ' +
      '(ADCC). Specificity is everything: the antibody only helps where the antigen is genuinely present, ' +
      'so target selection defines the whole therapy.',
  },
  {
    id: 'antigen_heterogeneity',
    title: 'Antigen heterogeneity & target loss',
    subtitle: 'Why a single target can fail',
    body:
      'A tumour is rarely one uniform clone; it is a mosaic of subpopulations expressing the target ' +
      'antigen at different levels. When an antibody applies selective pressure, high-expressing cells are ' +
      'cleared but antigen-low or antigen-negative clones survive and repopulate — acquired resistance by ' +
      'target loss. This is why an early response can be followed by relapse with a phenotypically ' +
      '"colder" tumour. Antibody-drug conjugates partly rescue this, since a diffusible payload can still ' +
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
      'it. With a membrane-permeable payload the drug can also diffuse out and kill neighbouring HER2-low ' +
      'cells — the bystander effect — broadening coverage across a heterogeneous tumour. Linker stability ' +
      'and payload potency set both the efficacy and the off-target toxicity.',
  },
  {
    id: 'car_t',
    title: 'CAR-T cells',
    subtitle: 'A living, engineered drug',
    body:
      "Chimeric antigen receptor T-cells are the patient's own T-cells re-engineered to express a " +
      'synthetic receptor — an extracellular scFv (e.g. anti-CD19) fused to a costimulatory domain and ' +
      'CD3ζ signalling — so they recognise the tumour antigen directly, without MHC. Reinfused, they ' +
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
      "Tumours exploit inhibitory checkpoint pathways — PD-1/PD-L1 and CTLA-4 — that normally restrain " +
      "T-cells to prevent autoimmunity. Blocking antibodies release these brakes so the patient's own " +
      'T-cells can recognise and attack the tumour, rather than delivering a drug that kills cancer ' +
      'directly. Because the brake is lifted across the body, off-target autoimmunity — immune-related ' +
      'adverse events such as colitis, pneumonitis or thyroiditis — is the characteristic toxicity. ' +
      'Resistance arises when a tumour stops presenting antigen (loss of MHC class I or β2-microglobulin, ' +
      'B2M), so the freed T-cell has nothing to see.',
  },
  {
    id: 'chemo',
    title: 'Cytotoxic chemotherapy',
    subtitle: 'Hitting cells while they divide',
    body:
      'Classical cytotoxics kill cells that are actively dividing, and many are cell-cycle-phase-specific ' +
      '(antimetabolites, for instance, act in S-phase). They cannot distinguish tumour from healthy ' +
      'tissue, so fast-turnover tissues — bone marrow, gut mucosa, hair follicles — take collateral ' +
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
      'Radioligand therapy couples a targeting molecule to a therapeutic radionuclide — for example ' +
      'Lu-177-DOTATATE, which binds somatostatin receptor 2 (SSTR2) on well-differentiated neuroendocrine ' +
      'tumours. The bound beta-emitter irradiates the target cell and, through "crossfire", neighbouring ' +
      'cells within a few millimetres, covering cells with lower receptor density. It is theranostic: the ' +
      'same vector labelled with Ga-68 is imaged on PET to confirm target expression before treating. ' +
      'Kidneys are dose-limiting — co-infused amino acids reduce renal uptake — and SSTR downregulation is ' +
      'a route to resistance.',
  },
  {
    id: 'surgery',
    title: 'Surgical resection',
    subtitle: 'Cutting the disease out',
    body:
      'For localized disease, surgery offers curative intent by physically removing the tumour with a rim ' +
      'of surrounding normal tissue. The goal is an R0 resection — microscopically negative margins — ' +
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
      'External-beam radiotherapy uses photon beams to damage tumour-cell DNA, aiming to kill clonogens ' +
      'while sparing the tissue around them. Multiple beams enter from different angles and cross-fire on ' +
      'the target, concentrating dose at the tumour while keeping any single path through organs-at-risk ' +
      'below tolerance. Treatment is fractionated into small daily doses so normal tissue can repair ' +
      'between sessions and the tumour reoxygenates. Hypoxic tumour regions are relatively radioresistant, ' +
      'because oxygen is needed to "fix" the radiation-induced DNA damage.',
  },

  // ---- Drivers & targets: the molecular biology behind the cases ----
  {
    id: 'her2_amp',
    title: 'HER2 amplification',
    subtitle: 'A growth receptor in overdrive',
    body:
      'HER2 (ERBB2) is a receptor tyrosine kinase on the cell surface. When its gene is amplified — many ' +
      'extra copies — the receptor is massively over-expressed and the growth pathways it drives fire far ' +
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
      'state, so the cascade fires continuously with no upstream signal — constant proliferation. It is ' +
      'found in roughly half of melanomas and is directly targetable with BRAF/MEK inhibitors, though highly ' +
      'immunogenic melanomas often lead with immunotherapy instead.',
  },
  {
    id: 'kras_mut',
    title: 'KRAS mutation',
    subtitle: 'The switch upstream of the pathway',
    body:
      'KRAS sits at the top of the same MAPK cascade, just under the receptor. An activating KRAS mutation ' +
      '(e.g. G12) jams that switch on, driving growth — and because the signal now originates downstream of ' +
      'the receptor, it makes anti-EGFR antibodies useless (no point blocking a receptor the tumour has ' +
      'bypassed). KRAS has long been hard to drug directly, which is why KRAS-mutant tumours often lean on a ' +
      'cytotoxic-chemotherapy backbone.',
  },
  {
    id: 'sstr2',
    title: 'Somatostatin receptor 2 (SSTR2)',
    subtitle: 'Image it, then irradiate it',
    body:
      'SSTR2 is over-expressed on well-differentiated neuroendocrine tumours, and it is the basis of ' +
      'theranostics: label a somatostatin-analogue peptide with a diagnostic isotope (Ga-68) to IMAGE where ' +
      'the receptor is on PET, then label the same peptide with a therapeutic isotope (Lu-177) to irradiate ' +
      'those exact cells from within — radioligand therapy. Receptor density predicts response; SSTR can ' +
      'downregulate over cycles, a route to resistance.',
  },
]

// Per-card accent colour (from the locked palette) — purely cosmetic, to give the grid variety.
const ACCENT: Record<string, number> = {
  mab_adcc: PAL.nk,
  antigen_heterogeneity: PAL.tumorLo,
  adc_bystander: PAL.antibody,
  car_t: PAL.scrub,
  checkpoint: PAL.antigen,
  chemo: PAL.decoyA,
  rlt: PAL.decoyB,
  surgery: PAL.good,
  radiation: PAL.warn,
  her2_amp: PAL.tumor,
  braf_v600e: PAL.decoyB,
  kras_mut: PAL.decoyA,
  sstr2: PAL.antigen,
}

// Which case unlocks each card — a card becomes readable once that case is complete (in addition to
// any earlier in-game unlock). This is the fix for "cleared everything but cards stay locked".
const CARD_CASE: Record<string, string> = {
  mab_adcc: 'her2_breast',
  antigen_heterogeneity: 'her2_breast',
  adc_bystander: 'her2_breast',
  her2_amp: 'her2_breast',
  car_t: 'bcell_all',
  checkpoint: 'melanoma_checkpoint',
  braf_v600e: 'melanoma_checkpoint',
  chemo: 'crc_hcc',
  kras_mut: 'crc_hcc',
  rlt: 'nen_sstr',
  sstr2: 'nen_sstr',
  surgery: 'sarcoma_surgery',
  radiation: 'pancreatic_rt',
}

// Which minigame each card can launch as practice (the "simulator"). Concept/driver cards have no
// game and just read.
const CARD_SCENE: Record<string, string> = {
  mab_adcc: 'MabRoom',
  adc_bystander: 'AdcRoom',
  car_t: 'CarTRoom',
  checkpoint: 'CheckpointRoom',
  chemo: 'ChemoRoom',
  rlt: 'RltRoom',
  surgery: 'SurgeryRoom',
  radiation: 'RadiationRoom',
}

export default class LibraryRoom extends Phaser.Scene {
  private modal: Phaser.GameObjects.GameObject[] = []
  private modalOpen = false
  private entryObjs: Phaser.GameObjects.GameObject[] = []
  private browsing = false

  constructor() {
    super('LibraryRoom')
  }

  create(): void {
    this.modal = []
    this.modalOpen = false
    this.entryObjs = []
    this.browsing = false
    this.syncCodex()

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0).setDepth(-20)
    // Show the painted library BRIGHT first; the codex grid only overlays once you engage the shelf.
    if (this.textures.exists('bg_library')) this.add.image(0, 0, 'bg_library').setOrigin(0).setDisplaySize(GAME_W, GAME_H).setDepth(-10)

    new Button(this, {
      x: 120,
      y: 510,
      w: 200,
      h: 40,
      label: '‹ Back to ward',
      color: PAL.panelHi,
      textColor: PAL.cream,
      onClick: () => this.backToWard(),
    }).setDepth(20)

    this.showEntry()
  }

  // Reveal a card once its case is complete (so clearing a case unlocks its mechanism card).
  private syncCodex(): void {
    for (const card of CARDS) {
      const caseId = CARD_CASE[card.id]
      if (caseId && State.case(caseId).complete) State.unlockCodex(card.id)
    }
  }

  private showEntry(): void {
    const cx = GAME_W / 2
    const cy = GAME_H / 2
    const unlocked = CARDS.filter((c) => State.hasCodex(c.id)).length
    const card = panel(this, cx, cy, 460, 150)
    const t1 = label(this, cx, cy - 42, 'Medical Library', 20, PAL.cream)
    const t2 = label(this, cx, cy - 14, `${unlocked}/${CARDS.length} mechanism cards unlocked`, 13, PAL.muted)
    const btn = new Button(this, {
      x: cx,
      y: cy + 40,
      w: 320,
      h: 50,
      label: '▶  Browse the shelves  (E)',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.beginBrowse(),
    })
    this.entryObjs.push(card, t1, t2, btn)
    this.input.keyboard!.once('keydown-E', () => this.beginBrowse())
    this.input.keyboard!.once('keydown-ENTER', () => this.beginBrowse())
  }

  private beginBrowse(): void {
    if (this.browsing) return
    this.browsing = true
    this.entryObjs.forEach((o) => o.destroy())
    this.entryObjs = []
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.52).setOrigin(0).setDepth(-9) // dim so the codex reads

    label(this, GAME_W / 2, 30, 'LIBRARY — MECHANISM CARDS', 20, PAL.scrub)
    const unlocked = CARDS.filter((c) => State.hasCodex(c.id)).length
    label(
      this,
      GAME_W / 2,
      56,
      `A reference of treatment mechanisms — ${unlocked}/${CARDS.length} unlocked. Click a card to read it; play its case to unlock the rest.`,
      12,
      PAL.muted,
    )
    this.buildGrid()
  }

  // ---- grid of tiles (3 columns × N rows within y ~86..484) ----
  private buildGrid(): void {
    const cols = 3
    const rows = Math.ceil(CARDS.length / cols)
    const marginX = 34
    const gapX = 16
    const gapY = 14
    const top = 86
    const bottom = 484
    const tileW = (GAME_W - 2 * marginX - (cols - 1) * gapX) / cols
    const tileH = (bottom - top - (rows - 1) * gapY) / rows

    CARDS.forEach((card, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const x = marginX + col * (tileW + gapX)
      const y = top + row * (tileH + gapY)
      this.buildTile(card, x, y, tileW, tileH)
    })
  }

  private buildTile(card: Card, x: number, y: number, w: number, h: number): void {
    const unlocked = State.hasCodex(card.id)
    const accent = ACCENT[card.id] ?? PAL.scrub
    const cx = x + w / 2

    if (unlocked) {
      const bg = this.add
        .rectangle(x, y, w, h, PAL.panel)
        .setOrigin(0)
        .setStrokeStyle(2, PAL.line)
        .setInteractive({ useHandCursor: true })
      bg.on('pointerover', () => bg.setFillStyle(PAL.panelHi).setStrokeStyle(2, accent))
      bg.on('pointerout', () => bg.setFillStyle(PAL.panel).setStrokeStyle(2, PAL.line))
      bg.on('pointerdown', () => this.openCard(card))

      this.add.rectangle(x, y, w, 4, accent).setOrigin(0) // accent strip along the top
      this.add
        .text(x + 14, y + 16, card.title, {
          fontFamily: FONT,
          fontSize: '15px',
          color: css(PAL.cream),
          wordWrap: { width: w - 28 },
          lineSpacing: 2,
        })
        .setOrigin(0, 0)
      this.add
        .text(x + 14, y + 60, card.subtitle, {
          fontFamily: FONT,
          fontSize: '11px',
          color: css(PAL.muted),
          wordWrap: { width: w - 28 },
        })
        .setOrigin(0, 0)
      label(this, x + 14, y + h - 20, 'Open →', 12, accent, 0)
    } else {
      this.add.rectangle(x, y, w, h, PAL.ink).setOrigin(0).setStrokeStyle(2, PAL.line).setAlpha(0.9)
      label(this, x + 14, y + 16, 'LOCKED', 10, PAL.muted, 0)
      label(this, cx, y + h / 2 - 8, '?', 34, PAL.line)
      label(this, cx, y + h - 24, '🔒 unlock by playing its case', 11, PAL.muted)
    }
  }

  // ---- readable full-text modal for one card ----
  private openCard(card: Card): void {
    if (this.modalOpen) return
    this.modalOpen = true
    const accent = ACCENT[card.id] ?? PAL.scrub
    const objs: Phaser.GameObjects.GameObject[] = []

    const scrim = this.add
      .rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82)
      .setOrigin(0)
      .setDepth(50)
      .setInteractive()
    scrim.on('pointerdown', () => this.closeCard()) // click outside the panel closes
    objs.push(scrim)

    const pw = 680
    const ph = 408
    const pcx = GAME_W / 2
    const pcy = 260
    const top = pcy - ph / 2

    const panelRect = this.add
      .rectangle(pcx, pcy, pw, ph, PAL.panel)
      .setStrokeStyle(2, accent)
      .setDepth(51)
      .setInteractive() // swallow clicks so they don't reach the scrim
    objs.push(panelRect)
    objs.push(this.add.rectangle(pcx, top, pw, 4, accent).setDepth(52)) // accent header strip

    objs.push(label(this, pcx, top + 26, 'MECHANISM CARD', 12, accent).setDepth(52))
    objs.push(label(this, pcx, top + 54, card.title, 22, PAL.cream).setDepth(52))
    objs.push(label(this, pcx, top + 82, card.subtitle, 13, PAL.muted).setDepth(52))
    objs.push(this.add.rectangle(pcx, top + 100, pw - 88, 1, PAL.line).setDepth(52))

    objs.push(
      this.add
        .text(pcx, top + 116, card.body, {
          fontFamily: FONT,
          fontSize: '14px',
          color: css(PAL.cream),
          align: 'left',
          wordWrap: { width: pw - 80 },
          lineSpacing: 5,
        })
        .setOrigin(0.5, 0)
        .setDepth(52),
    )

    // Cards with a minigame get a ▶ Play (practice) button; concept cards just close.
    const sceneKey = CARD_SCENE[card.id]
    const by = top + ph - 34
    if (sceneKey) {
      const play = new Button(this, {
        x: pcx - 116,
        y: by,
        w: 220,
        h: 42,
        label: '▶  Play this minigame',
        color: PAL.good,
        textColor: PAL.ink,
        onClick: () => this.playCard(sceneKey),
      }).setDepth(53)
      const close = new Button(this, { x: pcx + 116, y: by, w: 180, h: 42, label: 'Close', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.closeCard() }).setDepth(53)
      objs.push(play, close)
    } else {
      objs.push(new Button(this, { x: pcx, y: by, w: 200, h: 42, label: 'Close', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.closeCard() }).setDepth(53))
    }

    this.modal = objs
  }

  // Launch a minigame in PRACTICE mode (no campaign save changes); returns here on exit.
  private playCard(sceneKey: string): void {
    this.closeCard()
    this.cameras.main.fadeOut(180, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(sceneKey, { practice: true, returnScene: 'LibraryRoom' }))
  }

  private closeCard(): void {
    if (!this.modalOpen) return
    this.modal.forEach((o) => o.destroy())
    this.modal = []
    this.modalOpen = false
  }

  private backToWard(): void {
    this.cameras.main.fadeOut(180, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Hub'))
  }
}
