import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { Audio } from '../systems/audio'
import { State } from '../state/GameState'
import { type LaunchData, isPractice, leaveRoom, exitLabel, paceScale, renderLoseActions } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { howToCustom, coachCallout } from '../ui/howto'

// Personalized mRNA Neoantigen Cancer Vaccine (Sofia L. Act 2 - Melanoma adjuvant / micrometastatic clearance).
// Clinical anchor: KEYNOTE-942 (mRNA-4157 / V940 + pembrolizumab vs pembrolizumab monotherapy in high-risk melanoma).
//
// Mechanism = Mechanic (two beats):
//   PHASE 1 — DESIGN THE PERSONALIZED mRNA CASSETTE (Sequencing -> Epitope Selection):
//     Tumor-vs-normal whole-exome + RNA sequencing surfaces 7 candidate peptides across Sofia's 3 surviving
//     melanoma subclones (Clone α, Clone β, Clone γ). The player packs 4 neoantigens into the LNP-mRNA strand:
//       • Reject germline/self antigens (shared with normal melanocytes -> central tolerance / autoimmunity).
//       • Reject HLA non-binders / unexpressed silent variants (dendritic cells cannot present them on MHC).
//       • Cover ALL THREE subclones (truncal + subclonal coverage) so no clone escapes un-targeted.
//   PHASE 2 — LNP DENDRITIC PRIMING + ANTI-PD-1 SYNERGY:
//     Pulse LNP-mRNA vaccine doses into Lymph-Node Dendritic Cells to spawn polyclonal color-matched T-cell
//     squads (α, β, γ) that infiltrate the tumor bed. When IFN-γ makes tumors raise PD-L1 shields, pulse
//     anti-PD-1 blockade to keep the newly primed T-cells killing until every clone is cleared.

const CASE_ID = 'melanoma_checkpoint'

type CloneId = 'A' | 'B' | 'C'

const CLONE_META: Record<CloneId, { label: string; color: number; hi: number }> = {
  A: { label: 'Clone α', color: 0xd95f98, hi: 0xf59bc4 },
  B: { label: 'Clone β', color: 0x56b6e8, hi: 0x9cdcff },
  C: { label: 'Clone γ', color: 0xe6a64c, hi: 0xffcf82 },
}

interface Candidate {
  id: string
  gene: string
  peptide: string
  somatic: boolean // true = tumor-only neoantigen; false = shared self-antigen
  hlaFit: 'strong' | 'none'
  rnaHigh: boolean
  clones: CloneId[]
  note: string
}

const CANDIDATES: Candidate[] = [
  {
    id: 'cdk4_r24c',
    gene: 'CDK4 R24C',
    peptide: 'ACDPHSGHFV',
    somatic: true,
    hlaFit: 'strong',
    rnaHigh: true,
    clones: ['A', 'B'],
    note: 'Truncal somatic mutation · strong HLA-A*02 anchor',
  },
  {
    id: 'tyrp1_self',
    gene: 'TYRP1 (WT)',
    peptide: 'MSLQRQFLR',
    somatic: false,
    hlaFit: 'strong',
    rnaHigh: true,
    clones: ['A', 'B', 'C'],
    note: 'Shared with normal skin melanocytes (self-antigen!)',
  },
  {
    id: 'nras_q61k',
    gene: 'NRAS Q61K',
    peptide: 'ILDTAGKEEY',
    somatic: true,
    hlaFit: 'strong',
    rnaHigh: true,
    clones: ['B', 'C'],
    note: 'Somatic driver neoepitope · high RNA + strong HLA fit',
  },
  {
    id: 'pasg_non',
    gene: 'DNAH5 V114I',
    peptide: 'GPVVTGKPL',
    somatic: true,
    hlaFit: 'none',
    rnaHigh: false,
    clones: ['A', 'C'],
    note: 'Passenger variant · fails HLA groove binding (0% presentation)',
  },
  {
    id: 'tp53_r248w',
    gene: 'TP53 R248W',
    peptide: 'GMNWRPILTI',
    somatic: true,
    hlaFit: 'strong',
    rnaHigh: true,
    clones: ['A', 'C'],
    note: 'Somatic neoantigen · bridges Clones α and γ cleanly',
  },
  {
    id: 'erbb4_s303f',
    gene: 'ERBB4 S303F',
    peptide: 'FLQRYSTVKL',
    somatic: true,
    hlaFit: 'strong',
    rnaHigh: true,
    clones: ['C'],
    note: 'Subclone γ signature neoepitope · high surface presentation',
  },
  {
    id: 'ddx3x_sub',
    gene: 'DDX3X L312F',
    peptide: 'YLLPASVFK',
    somatic: true,
    hlaFit: 'strong',
    rnaHigh: true,
    clones: ['A'],
    note: 'Subclone α neoepitope · strong HLA fit, narrow coverage',
  },
]

const MAX_SLOTS = 4

interface TumorCell {
  clone: CloneId
  x: number
  y: number
  vx: number
  vy: number
  hp: number
  maxHp: number
  pdl1: boolean // adaptive PD-L1 shield raised under immune attack
  cont: Phaser.GameObjects.Container
  shield: Phaser.GameObjects.Arc
  body: Phaser.GameObjects.Arc
}

interface PrimedTCell {
  clone: CloneId
  x: number
  y: number
  vx: number
  vy: number
  ttl: number
  atkCd: number
  dot: Phaser.GameObjects.Container
}

export default class VaccineRoom extends Phaser.Scene {
  private launch: LaunchData = {}
  private phase: 'design' | 'combat' = 'design'
  private done = false
  private playing = false
  private firstActDone = false
  private coachDismiss?: () => void

  // Phase 1 UI state
  private selected: string[] = []
  private designObjs: Phaser.GameObjects.GameObject[] = []
  private cardViews: Map<string, { bg: Phaser.GameObjects.Rectangle; badge: Phaser.GameObjects.Text }> = new Map()
  private slotGfx?: Phaser.GameObjects.Graphics
  private slotTexts: Phaser.GameObjects.Text[] = []
  private coverageTexts: Record<CloneId, Phaser.GameObjects.Text> = {} as Record<CloneId, Phaser.GameObjects.Text>
  private coverageBars: Record<CloneId, Phaser.GameObjects.Rectangle> = {} as Record<CloneId, Phaser.GameObjects.Rectangle>
  private feedbackTxt?: Phaser.GameObjects.Text
  private synthBtn?: Button

  // Phase 2 combat state
  private cloneWeights: Record<CloneId, number> = { A: 1, B: 1, C: 1 }
  private tumors: TumorCell[] = []
  private tcells: PrimedTCell[] = []
  private dcNodes: { x: number; y: number; pulse: Phaser.GameObjects.Arc }[] = []
  private vaccineCd = 0
  private pd1Cd = 0
  private reactogenicity = 0 // transient LNP + immune flare gauge (0..100)
  private relapseClock = 0 // 0..100 micrometastatic regrowth gauge
  private dosesGiven = 0
  private lysedCount = 0

  private reactFill?: Phaser.GameObjects.Rectangle
  private relapseFill?: Phaser.GameObjects.Rectangle
  private remainTxt?: Phaser.GameObjects.Text
  private statusBanner?: Phaser.GameObjects.Text
  private boostBtn?: Button
  private pd1Btn?: Button

  constructor() {
    super('VaccineRoom')
  }

  private drugTitle(): string {
    return State.difficulty === 'attending'
      ? 'mRNA-4157 (V940) + Pembrolizumab'
      : 'Personalized mRNA Vaccine + Checkpoint'
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    this.phase = 'design'
    this.done = false
    this.playing = false
    this.firstActDone = false
    this.coachDismiss = undefined
    this.selected = []
    this.designObjs = []
    this.cardViews.clear()
    this.slotTexts = []
    this.tumors = []
    this.tcells = []
    this.dcNodes = []
    this.vaccineCd = 0
    this.pd1Cd = 0
    this.reactogenicity = 0
    this.relapseClock = 18
    this.dosesGiven = 0
    this.lysedCount = 0

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    addExitHatch(this, this.launch)

    label(this, GAME_W / 2 + 24, 20, `PATIENT ROOM 3 — ${this.drugTitle().toUpperCase()}`, 17, PAL.antigen)
    label(
      this,
      GAME_W / 2 + 24,
      40,
      'Encode tumor-only, HLA-binding neoantigens covering Clones α, β & γ into an LNP-mRNA strand — then prime dendritic cells.',
      11,
      PAL.muted,
    )

    this.buildDesignPhase()

    howToCustom(
      this,
      {
        kicker: 'PERSONALIZED mRNA NEOANTIGEN VACCINE · SOFIA L.',
        title: this.drugTitle(),
        accent: PAL.antigen,
        rows: [
          ['BIOLOGY', 'Checkpoint blockade only releases T-cells that already exist. Encoding Sofia’s own somatic tumor mutations (neoantigens) into an LNP-mRNA strand lets dendritic cells train fresh T-cell clones against surviving subclones.'],
          ['STEP 1', 'Pick 4 candidate peptides for the mRNA cassette: choose TUMOR-ONLY mutations with STRONG HLA fit, and make sure Clones α, β, and γ are all covered (avoid normal self-proteins!).'],
          ['STEP 2', 'Pulse LNP-mRNA doses to prime polyclonal T-cells in the lymph node, and pulse Anti-PD-1 whenever tumors raise amber PD-L1 shields.'],
        ],
      },
      () => {
        this.playing = true
        this.coachDismiss = coachCallout(this, {
          text: 'Step 1: Click 4 TUMOR-ONLY, HLA-strong neoantigens on the left so Clones α, β, and γ all light up!',
          x: 286,
          y: 72,
          ringX: 282,
          ringY: 118,
          ringR: 26,
        })
      },
    )
  }

  // ================================================================ PHASE 1: DESIGN THE mRNA STRAND
  private buildDesignPhase(): void {
    const keep = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      this.designObjs.push(o)
      return o
    }

    // Left panel: Sequenced biopsy candidates
    const lx = 20
    const ly = 60
    const lw = 524
    const lh = 460
    keep(this.add.rectangle(lx, ly, lw, lh, PAL.panel, 0.72).setOrigin(0).setStrokeStyle(1, PAL.line))
    keep(label(this, lx + 14, ly + 14, 'TUMOR vs. NORMAL WES / RNA-SEQ CANDIDATES (PICK 4)', 11, PAL.antigen, 0))

    CANDIDATES.forEach((cand, idx) => {
      const cy = ly + 36 + idx * 60
      const cw = lw - 24
      const ch = 54
      const cx = lx + 12

      const bg = keep(
        this.add
          .rectangle(cx + cw / 2, cy + ch / 2, cw, ch, PAL.ink, 0.88)
          .setStrokeStyle(1.5, PAL.line)
          .setInteractive({ useHandCursor: true }),
      )

      // Gene & peptide sequence
      keep(this.add.text(cx + 12, cy + 7, cand.gene, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), fontStyle: 'bold' }))
      keep(this.add.text(cx + 118, cy + 9, cand.peptide, { fontFamily: 'monospace', fontSize: '11px', color: css(PAL.muted) }))

      // Origin pill (Tumor-only vs Self)
      const originTxt = cand.somatic ? 'TUMOR-ONLY' : '⚠ SELF (SKIN)'
      const originCol = cand.somatic ? PAL.good : PAL.bad
      keep(
        this.add
          .text(cx + 216, cy + 8, originTxt, {
            fontFamily: FONT,
            fontSize: '10px',
            color: css(originCol),
            backgroundColor: '#10161f',
            padding: { x: 5, y: 2 },
            fontStyle: 'bold',
          }),
      )

      // HLA binding lock-and-key pill
      const hlaTxt = cand.hlaFit === 'strong' ? 'HLA Fit: ★ Strong' : 'HLA Fit: ✕ None'
      const hlaCol = cand.hlaFit === 'strong' ? PAL.antigen : PAL.warn
      keep(this.add.text(cx + 322, cy + 9, hlaTxt, { fontFamily: FONT, fontSize: '10.5px', color: css(hlaCol), fontStyle: 'bold' }))

      // Clonal expression pips (α, β, γ)
      ;(['A', 'B', 'C'] as CloneId[]).forEach((cid, k) => {
        const has = cand.clones.includes(cid)
        const px = cx + cw - 74 + k * 22
        const py = cy + 15
        keep(this.add.circle(px, py, 8, has ? CLONE_META[cid].color : 0x1d2530, has ? 0.95 : 0.45).setStrokeStyle(1, has ? CLONE_META[cid].hi : PAL.line))
        keep(
          this.add
            .text(px, py, cid === 'A' ? 'α' : cid === 'B' ? 'β' : 'γ', {
              fontFamily: FONT,
              fontSize: '10px',
              color: has ? '#0c1118' : css(PAL.muted),
              fontStyle: 'bold',
            })
            .setOrigin(0.5),
        )
      })

      // Sub-note
      keep(this.add.text(cx + 12, cy + 31, cand.note, { fontFamily: FONT, fontSize: '10.5px', color: css(PAL.muted) }))

      // Selection indicator
      const badge = keep(
        this.add
          .text(cx + cw - 12, cy + 38, '+ Add', { fontFamily: FONT, fontSize: '10.5px', color: css(PAL.antigen), fontStyle: 'bold' })
          .setOrigin(1, 0.5),
      )

      bg.on('pointerover', () => {
        if (!this.selected.includes(cand.id)) bg.setStrokeStyle(1.5, PAL.antigen)
      })
      bg.on('pointerout', () => {
        if (!this.selected.includes(cand.id)) bg.setStrokeStyle(1.5, PAL.line)
      })
      bg.on('pointerdown', () => this.toggleCandidate(cand.id))

      this.cardViews.set(cand.id, { bg, badge })
    })

    // Right panel: mRNA Cassette & Clonal Coverage Preview
    const rx = 558
    const ry = 60
    const rw = 382
    const rh = 460
    keep(this.add.rectangle(rx, ry, rw, rh, PAL.panel, 0.78).setOrigin(0).setStrokeStyle(1, PAL.line))
    keep(label(this, rx + 16, ry + 14, 'LNP-mRNA POLY-EPITOPE STRAND (4 SLOTS)', 11, PAL.antigen, 0))
    keep(label(this, rx + 16, ry + 32, '5′-Cap  ──  [E1] · [E2] · [E3] · [E4]  ──  Poly(A)', 10.5, PAL.muted, 0))

    this.slotGfx = keep(this.add.graphics())
    for (let i = 0; i < MAX_SLOTS; i++) {
      const sy = ry + 60 + i * 38
      const st = keep(
        this.add.text(rx + 28, sy + 9, `Slot ${i + 1}: — click a candidate peptide —`, {
          fontFamily: FONT,
          fontSize: '12px',
          color: css(PAL.muted),
        }),
      )
      // Allow clicking a slot to remove its epitope
      const hit = keep(
        this.add
          .rectangle(rx + rw / 2, sy + 15, rw - 32, 30, 0xffffff, 0.001)
          .setInteractive({ useHandCursor: true }),
      )
      hit.on('pointerdown', () => {
        if (this.selected[i]) this.toggleCandidate(this.selected[i])
      })
      this.slotTexts.push(st)
    }

    // Clonal coverage preview meters
    const covTop = ry + 224
    keep(label(this, rx + 16, covTop, 'PREDICTED CLONAL COVERAGE (SOFIA’S BIOPSY)', 11, PAL.cream, 0))
    ;(['A', 'B', 'C'] as CloneId[]).forEach((cid, i) => {
      const my = covTop + 26 + i * 38
      const m = CLONE_META[cid]
      keep(this.add.circle(rx + 24, my + 8, 7, m.color))
      keep(this.add.text(rx + 38, my, m.label, { fontFamily: FONT, fontSize: '12.5px', color: css(PAL.cream), fontStyle: 'bold' }))
      keep(this.add.rectangle(rx + 112, my + 8, 146, 12, PAL.ink).setOrigin(0, 0.5).setStrokeStyle(1, PAL.line))
      const bar = keep(this.add.rectangle(rx + 112, my + 8, 0, 12, m.color).setOrigin(0, 0.5))
      const txt = keep(this.add.text(rx + 268, my + 1, '0 epitopes', { fontFamily: FONT, fontSize: '11px', color: css(PAL.bad) }))
      this.coverageBars[cid] = bar
      this.coverageTexts[cid] = txt
    })

    // Clinical validation / coaching box
    keep(this.add.rectangle(rx + rw / 2, ry + 374, rw - 28, 52, PAL.ink, 0.85).setStrokeStyle(1, PAL.line))
    this.feedbackTxt = keep(
      this.add
        .text(rx + rw / 2, ry + 374, 'Select 4 tumor-specific, HLA-binding neoantigens so every clone is covered.', {
          fontFamily: FONT,
          fontSize: '11.5px',
          color: css(PAL.cream),
          align: 'center',
          wordWrap: { width: rw - 48 },
          lineSpacing: 3,
        })
        .setOrigin(0.5),
    )

    this.synthBtn = new Button(this, {
      x: rx + rw / 2,
      y: ry + 428,
      w: rw - 32,
      h: 42,
      label: 'Synthesize LNP-mRNA & Vaccinate ▸',
      color: PAL.antigen,
      textColor: PAL.ink,
      onClick: () => this.tryStartCombat(),
    })
    keep(this.synthBtn)

    this.refreshStrandUI()
  }

  private toggleCandidate(id: string): void {
    if (this.phase !== 'design' || this.done) return
    this.coachDismiss?.()
    this.coachDismiss = undefined

    const idx = this.selected.indexOf(id)
    if (idx >= 0) {
      this.selected.splice(idx, 1)
      Audio.sfx('back')
    } else {
      if (this.selected.length >= MAX_SLOTS) {
        this.feedbackTxt?.setText('All 4 mRNA slots are full — click an active peptide (or slot) to swap one out.').setColor(css(PAL.warn))
        Audio.sfx('back')
        return
      }
      this.selected.push(id)
      Audio.sfx('click')
    }
    this.refreshStrandUI()
  }

  private evaluateCassette(): { ok: boolean; msg: string; color: number; counts: Record<CloneId, number> } {
    const picks = this.selected.map((id) => CANDIDATES.find((c) => c.id === id)!).filter(Boolean)
    const counts: Record<CloneId, number> = { A: 0, B: 0, C: 0 }
    for (const p of picks) {
      if (p.somatic && p.hlaFit === 'strong' && p.rnaHigh) {
        for (const cid of p.clones) counts[cid]++
      }
    }

    const selfPick = picks.find((p) => !p.somatic)
    if (selfPick) {
      return {
        ok: false,
        msg: `⚠ ${selfPick.gene} is shared with healthy skin melanocytes! Encoding self-antigens risks autoimmunity — click it to remove.`,
        color: PAL.bad,
        counts,
      }
    }
    const nonBinder = picks.find((p) => p.hlaFit === 'none' || !p.rnaHigh)
    if (nonBinder) {
      return {
        ok: false,
        msg: `⚠ ${nonBinder.gene} cannot bind Sofia’s HLA groove — dendritic cells won’t present it. Swap it for a strong HLA binder.`,
        color: PAL.warn,
        counts,
      }
    }
    if (picks.length < MAX_SLOTS) {
      return {
        ok: false,
        msg: `Fill all ${MAX_SLOTS} mRNA slots (${picks.length}/${MAX_SLOTS} encoded) to maximize polyclonal T-cell breadth.`,
        color: PAL.cream,
        counts,
      }
    }
    const missing = (['A', 'B', 'C'] as CloneId[]).find((cid) => counts[cid] === 0)
    if (missing) {
      return {
        ok: false,
        msg: `⚠ ${CLONE_META[missing].label} has 0 neoepitopes in your strand — it will escape! Swap one slot to cover ${CLONE_META[missing].label}.`,
        color: PAL.warn,
        counts,
      }
    }
    return {
      ok: true,
      msg: '✓ Clean polyclonal neoantigen strand! Every clone covered, zero self-antigens — ready to encapsulate & inject.',
      color: PAL.good,
      counts,
    }
  }

  private refreshStrandUI(): void {
    for (const cand of CANDIDATES) {
      const view = this.cardViews.get(cand.id)
      if (!view) continue
      const slotIdx = this.selected.indexOf(cand.id)
      if (slotIdx >= 0) {
        const okCand = cand.somatic && cand.hlaFit === 'strong'
        view.bg.setFillStyle(0x162636, 0.96).setStrokeStyle(2, okCand ? PAL.good : PAL.bad)
        view.badge.setText(`✓ Slot ${slotIdx + 1}`).setColor(css(okCand ? PAL.good : PAL.bad))
      } else {
        view.bg.setFillStyle(PAL.ink, 0.88).setStrokeStyle(1.5, PAL.line)
        view.badge.setText('+ Add').setColor(css(PAL.antigen))
      }
    }

    const rx = 558
    const ry = 60
    const rw = 382
    this.slotGfx?.clear()
    for (let i = 0; i < MAX_SLOTS; i++) {
      const sy = ry + 60 + i * 38
      const id = this.selected[i]
      const cand = id ? CANDIDATES.find((c) => c.id === id) : undefined
      const col = !cand ? PAL.line : !cand.somatic ? PAL.bad : cand.hlaFit === 'none' ? PAL.warn : PAL.good
      this.slotGfx?.fillStyle(0x101720, 0.92).fillRoundedRect(rx + 16, sy, rw - 32, 30, 5)
      this.slotGfx?.lineStyle(1.5, col, 0.9).strokeRoundedRect(rx + 16, sy, rw - 32, 30, 5)
      if (cand) {
        const clonesStr = cand.clones.map((c) => (c === 'A' ? 'α' : c === 'B' ? 'β' : 'γ')).join('+')
        this.slotTexts[i].setText(`Slot ${i + 1}: ${cand.gene}  (${clonesStr})   [click to remove]`).setColor(css(col))
      } else {
        this.slotTexts[i].setText(`Slot ${i + 1}: — click a candidate peptide —`).setColor(css(PAL.muted))
      }
    }

    const ev = this.evaluateCassette()
    ;(['A', 'B', 'C'] as CloneId[]).forEach((cid) => {
      const n = ev.counts[cid]
      const w = Math.min(1, n / 2) * 146
      this.coverageBars[cid].setSize(Math.max(n > 0 ? 74 : 0, w), 12)
      this.coverageTexts[cid]
        .setText(n === 0 ? '0 · escapes!' : n === 1 ? '1 epitope ✓' : `${n} epitopes ★`)
        .setColor(css(n === 0 ? PAL.bad : n === 1 ? PAL.good : PAL.antigen))
    })

    this.feedbackTxt?.setText(ev.msg).setColor(css(ev.color))
    this.synthBtn?.setPulse(ev.ok)
  }

  private tryStartCombat(): void {
    if (this.phase !== 'design' || this.done) return
    const ev = this.evaluateCassette()
    if (!ev.ok) {
      Audio.sfx('back')
      this.cameras.main.shake(110, 0.003)
      return
    }
    Audio.sfx('confirm')
    this.cloneWeights = { ...ev.counts }
    this.designObjs.forEach((o) => o.destroy())
    this.designObjs = []
    this.cardViews.clear()
    this.startCombatPhase()
  }

  // ================================================================ PHASE 2: LNP PRIMING & TUMOR CLEARANCE
  private startCombatPhase(): void {
    this.phase = 'combat'
    this.firstActDone = false

    // Left zone: Draining Lymph Node (Dendritic Cells presenting LNP-mRNA)
    this.add.rectangle(24, 62, 236, 404, PAL.panel, 0.72).setOrigin(0).setStrokeStyle(1.5, PAL.antigen, 0.7)
    label(this, 142, 80, 'DRAINING LYMPH NODE', 11.5, PAL.antigen)
    label(this, 142, 98, 'Dendritic cells translate LNP-mRNA', 10, PAL.muted)

    const dcCoords = [
      { x: 112, y: 176 },
      { x: 174, y: 266 },
      { x: 118, y: 356 },
    ]
    for (const pt of dcCoords) {
      const pulse = this.add.circle(pt.x, pt.y, 34, PAL.antigen, 0.12).setStrokeStyle(1.5, PAL.antigen, 0.5)
      // Star-like dendritic arms
      const g = this.add.graphics()
      g.lineStyle(4, 0x62d2c6, 0.85)
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2
        g.lineBetween(pt.x, pt.y, pt.x + Math.cos(a) * 24, pt.y + Math.sin(a) * 24)
      }
      this.add.circle(pt.x, pt.y, 13, 0x2d8a84).setStrokeStyle(2, 0x9ff5eb)
      this.add.text(pt.x, pt.y, 'DC', { fontFamily: FONT, fontSize: '9.5px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5)

      const hit = this.add.circle(pt.x, pt.y, 36, 0xffffff, 0.001).setInteractive({ useHandCursor: true })
      hit.on('pointerdown', () => this.injectLnpDose())
      this.dcNodes.push({ x: pt.x, y: pt.y, pulse })
    }
    label(this, 142, 430, 'Click a Dendritic Cell or LNP Dose\nto prime polyclonal T-cell waves', 10.5, PAL.cream)

    // Right zone: Sofia's Micrometastatic Melanoma Bed (Clones α, β, γ)
    this.add.rectangle(274, 62, 662, 404, PAL.panel, 0.55).setOrigin(0).setStrokeStyle(1.5, PAL.line)
    label(this, 605, 80, 'MICROMETASTATIC TUMOR BED (CLONES α · β · γ)', 11.5, PAL.cream)

    this.statusBanner = this.add
      .text(605, 102, 'Waiting for first LNP-mRNA prime dose...', { fontFamily: FONT, fontSize: '11.5px', color: css(PAL.antigen) })
      .setOrigin(0.5)
      .setDepth(20)

    // Spawn 5 cells of each clone (15 total)
    const clones: CloneId[] = ['A', 'A', 'A', 'A', 'A', 'B', 'B', 'B', 'B', 'B', 'C', 'C', 'C', 'C', 'C']
    clones.forEach((cid, i) => {
      const col = i % 5
      const row = Math.floor(i / 5)
      const x = 390 + col * 105 + Phaser.Math.Between(-24, 24)
      const y = 166 + row * 105 + Phaser.Math.Between(-22, 22)
      this.spawnTumor(cid, x, y)
    })

    // Bottom HUD & Action Controls
    this.add.rectangle(0, GAME_H - 64, GAME_W, 64, PAL.ink).setOrigin(0).setDepth(30)
    this.add.rectangle(0, GAME_H - 64, GAME_W, 2, PAL.line).setOrigin(0).setDepth(30)

    label(this, 18, GAME_H - 54, 'MICROMET REGROWTH', 10, PAL.muted, 0).setDepth(31)
    this.add.rectangle(18, GAME_H - 34, 158, 12, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(31)
    this.relapseFill = this.add.rectangle(18, GAME_H - 34, 28, 12, PAL.tumor).setOrigin(0).setDepth(32)

    label(this, 192, GAME_H - 54, 'IMMUNE REACTOGENICITY', 10, PAL.muted, 0).setDepth(31)
    this.add.rectangle(192, GAME_H - 34, 150, 12, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(31)
    this.reactFill = this.add.rectangle(192, GAME_H - 34, 0, 12, PAL.warn).setOrigin(0).setDepth(32)

    this.remainTxt = this.add
      .text(356, GAME_H - 52, '', { fontFamily: FONT, fontSize: '11.5px', color: css(PAL.cream), lineSpacing: 3 })
      .setDepth(32)

    this.boostBtn = new Button(this, {
      x: 628,
      y: GAME_H - 32,
      w: 198,
      h: 40,
      fontSize: 13.5,
      label: '💉 Pulse LNP-mRNA (Space)',
      color: PAL.antigen,
      hover: 0x8ef5e4,
      textColor: PAL.ink,
      onClick: () => this.injectLnpDose(),
    }).setDepth(32)
    this.boostBtn.setPulse(true)

    this.pd1Btn = new Button(this, {
      x: 840,
      y: GAME_H - 32,
      w: 198,
      h: 40,
      fontSize: 13.5,
      label: '🛡 Anti-PD-1 Blockade (E)',
      color: PAL.scrub,
      hover: 0x8ce2f5,
      textColor: PAL.ink,
      onClick: () => this.pulseAntiPd1(),
    }).setDepth(32)

    this.input.keyboard!.on('keydown-SPACE', () => {
      if (this.phase === 'combat') this.injectLnpDose()
    })
    this.input.keyboard!.on('keydown-E', () => {
      if (this.phase === 'combat') this.pulseAntiPd1()
    })

    this.coachDismiss = coachCallout(this, {
      text: 'Step 2: Click Pulse LNP-mRNA (or a Dendritic Cell) to prime polyclonal T-cells!',
      x: 600,
      y: 446,
      ringX: 142,
      ringY: 266,
      ringR: 38,
    })
  }

  private spawnTumor(clone: CloneId, x: number, y: number): void {
    const m = CLONE_META[clone]
    const cont = this.add.container(x, y).setDepth(10)
    const shield = this.add.circle(0, 0, 21, 0xf3b855, 0.16).setStrokeStyle(2.5, 0xf3b855, 0.95).setVisible(false)
    const body = this.add.circle(0, 0, 14, m.color, 0.94).setStrokeStyle(2, m.hi)
    const lbl = this.add
      .text(0, 0, clone === 'A' ? 'α' : clone === 'B' ? 'β' : 'γ', { fontFamily: FONT, fontSize: '11px', color: '#0d1118', fontStyle: 'bold' })
      .setOrigin(0.5)
    cont.add([shield, body, lbl])

    // Clicking a PD-L1-shielded tumor also triggers anti-PD-1 blockade directly (one-hand mouse friendly!)
    body.setInteractive({ useHandCursor: true })
    body.on('pointerdown', () => {
      if (this.tumors.some((t) => t.pdl1)) this.pulseAntiPd1()
      else this.injectLnpDose()
    })

    this.tumors.push({
      clone,
      x,
      y,
      vx: Phaser.Math.FloatBetween(-14, 14),
      vy: Phaser.Math.FloatBetween(-14, 14),
      hp: 2,
      maxHp: 2,
      pdl1: false,
      cont,
      shield,
      body,
    })
  }

  private injectLnpDose(): void {
    if (this.phase !== 'combat' || !this.playing || this.done) return
    if (this.vaccineCd > 0) return

    this.firstActDone = true
    this.coachDismiss?.()
    this.coachDismiss = undefined
    this.boostBtn?.setPulse(false)

    this.dosesGiven++
    this.vaccineCd = 1.65
    this.reactogenicity = Math.min(100, this.reactogenicity + 22)
    Audio.sfx('confirm')

    if (this.reactogenicity >= 100) {
      this.lose('Severe cytokine / reactogenicity flare — space out LNP boosters and let transient inflammation settle between doses.')
      return
    }

    // Visual LNP burst across the 3 dendritic cells -> spawn color-matched T-cells proportional to strand coverage!
    for (const dc of this.dcNodes) {
      this.tweens.add({ targets: dc.pulse, scale: { from: 0.9, to: 1.55 }, alpha: { from: 0.5, to: 0.12 }, duration: 520 })
    }

    ;(['A', 'B', 'C'] as CloneId[]).forEach((cid, idx) => {
      const n = 2 + this.cloneWeights[cid] // 3..4 T-cells per covered clone!
      const dc = this.dcNodes[idx % this.dcNodes.length]
      for (let k = 0; k < n; k++) {
        this.time.delayedCall(k * 90, () => {
          if (this.done) return
          this.spawnTCell(cid, dc.x + Phaser.Math.Between(-10, 14), dc.y + Phaser.Math.Between(-14, 14))
        })
      }
    })

    // Under IFN-γ attack after dose 2+, surviving clones upregulate adaptive PD-L1 shields (teaching anti-PD-1 synergy!)
    if (this.dosesGiven >= 2 && this.tumors.length > 0) {
      this.time.delayedCall(900, () => {
        if (this.done || this.tumors.length === 0) return
        let shielded = 0
        for (const tu of this.tumors) {
          if (!tu.pdl1 && Math.random() < 0.55) {
            tu.pdl1 = true
            tu.shield.setVisible(true)
            shielded++
          }
        }
        if (shielded > 0) {
          this.statusBanner?.setText('⚠ IFN-γ adaptive resistance: clones raised PD-L1 shields! Click Anti-PD-1 Blockade!').setColor(css(PAL.warn))
          this.pd1Btn?.setPulse(true)
        }
      })
    } else {
      this.statusBanner?.setText('Dendritic cells presenting mRNA neoepitopes → polyclonal T-cells infiltrating!').setColor(css(PAL.good))
    }
  }

  private pulseAntiPd1(): void {
    if (this.phase !== 'combat' || !this.playing || this.done) return
    if (this.pd1Cd > 0) return

    this.firstActDone = true
    this.coachDismiss?.()
    this.coachDismiss = undefined
    this.pd1Btn?.setPulse(false)

    this.pd1Cd = 1.4
    this.reactogenicity = Math.min(100, this.reactogenicity + 12)
    Audio.sfx('click')

    if (this.reactogenicity >= 100) {
      this.lose('Immune-related toxicity peaked — let the reactogenicity bar cool slightly before stacking more pulses.')
      return
    }

    let stripped = 0
    for (const tu of this.tumors) {
      if (tu.pdl1) {
        tu.pdl1 = false
        tu.shield.setVisible(false)
        stripped++
        const ring = this.add.circle(tu.x, tu.y, 22, PAL.scrub, 0.35).setDepth(15)
        this.tweens.add({ targets: ring, scale: 1.7, alpha: 0, duration: 360, onComplete: () => ring.destroy() })
      }
    }
    this.statusBanner
      ?.setText(
        stripped > 0
          ? `Anti-PD-1 stripped ${stripped} PD-L1 shield${stripped > 1 ? 's' : ''} — vaccine-primed T-cells unlocked!`
          : 'PD-1 blockade active — T-cells stay unbraked at the tumor bed.',
      )
      .setColor(css(PAL.scrub))
  }

  private spawnTCell(clone: CloneId, x: number, y: number): void {
    const m = CLONE_META[clone]
    const dot = this.add.container(x, y).setDepth(14)
    const halo = this.add.circle(0, 0, 9, m.hi, 0.25)
    const core = this.add.circle(0, 0, 5.5, m.hi).setStrokeStyle(1.5, 0xffffff)
    dot.add([halo, core])
    this.tcells.push({
      clone,
      x,
      y,
      vx: Phaser.Math.FloatBetween(65, 110),
      vy: Phaser.Math.FloatBetween(-35, 35),
      ttl: 9.5,
      atkCd: 0,
      dot,
    })
  }

  update(_time: number, delta: number): void {
    if (this.phase !== 'combat' || !this.playing || this.done) return
    const dt = Math.min(0.05, delta / 1000)
    const pace = paceScale(this.launch)

    if (this.vaccineCd > 0) this.vaccineCd = Math.max(0, this.vaccineCd - dt)
    if (this.pd1Cd > 0) this.pd1Cd = Math.max(0, this.pd1Cd - dt)

    // Cool transient reactogenicity over time; advance micromet regrowth only after player's first move
    this.reactogenicity = Math.max(0, this.reactogenicity - 11.5 * dt)
    if (this.firstActDone && this.tumors.length > 0) {
      const growthRate = (1.6 + this.tumors.length * 0.17) * pace
      this.relapseClock = Math.min(100, this.relapseClock + growthRate * dt)
      if (this.relapseClock >= 100) {
        this.lose('Micrometastatic clones outgrew the immune response — pulse LNP boosters steadily and strip PD-L1 shields promptly.')
        return
      }
    }

    // Drift tumor clones inside right bed [296..914, 122..444]
    for (const tu of this.tumors) {
      tu.x += tu.vx * dt
      tu.y += tu.vy * dt
      if (tu.x < 304 || tu.x > 908) tu.vx *= -1
      if (tu.y < 126 || tu.y > 440) tu.vy *= -1
      tu.x = Phaser.Math.Clamp(tu.x, 304, 908)
      tu.y = Phaser.Math.Clamp(tu.y, 126, 440)
      tu.cont.setPosition(tu.x, tu.y)
    }

    // Steer polyclonal T-cells onto their matching neoantigen clone!
    for (let i = this.tcells.length - 1; i >= 0; i--) {
      const tc = this.tcells[i]
      tc.ttl -= dt
      if (tc.atkCd > 0) tc.atkCd -= dt
      if (tc.ttl <= 0) {
        tc.dot.destroy()
        this.tcells.splice(i, 1)
        continue
      }

      // Find nearest tumor of the SAME clone
      let target: TumorCell | undefined
      let bestD = Infinity
      for (const tu of this.tumors) {
        if (tu.clone !== tc.clone) continue
        const d = Phaser.Math.Distance.Between(tc.x, tc.y, tu.x, tu.y)
        if (d < bestD) {
          bestD = d
          target = tu
        }
      }

      if (target) {
        const ang = Phaser.Math.Angle.Between(tc.x, tc.y, target.x, target.y)
        tc.vx = Phaser.Math.Linear(tc.vx, Math.cos(ang) * 165, 0.12)
        tc.vy = Phaser.Math.Linear(tc.vy, Math.sin(ang) * 165, 0.12)

        if (bestD < 22 && tc.atkCd <= 0) {
          tc.atkCd = 0.45
          if (target.pdl1) {
            // PD-L1 shield bounces braked T-cell until Anti-PD-1 is pulsed!
            tc.vx = -tc.vx * 0.7
            tc.vy = -tc.vy * 0.7
          } else {
            target.hp -= 1
            Audio.sfx('hit')
            if (target.hp <= 0) {
              this.lyseTumor(target)
            } else {
              this.tweens.add({ targets: target.cont, scale: { from: 1.25, to: 1 }, duration: 160 })
            }
            tc.ttl -= 2.2
          }
        }
      }

      tc.x += tc.vx * dt
      tc.y += tc.vy * dt
      tc.dot.setPosition(tc.x, tc.y)
    }

    // Update HUD bars
    this.relapseFill?.setSize(Math.round((this.relapseClock / 100) * 158), 12)
    this.reactFill?.setSize(Math.round((this.reactogenicity / 100) * 150), 12)
    const shieldedN = this.tumors.filter((t) => t.pdl1).length
    this.remainTxt?.setText(
      shieldedN
        ? `Clones left: ${this.tumors.length}/15\n⚠ ${shieldedN} PD-L1 shielded`
        : `Clones left: ${this.tumors.length}/15\nAll clones unshielded`,
    )

    if (this.tumors.length === 0) {
      this.win()
    }
  }

  private lyseTumor(tu: TumorCell): void {
    const idx = this.tumors.indexOf(tu)
    if (idx < 0) return
    this.tumors.splice(idx, 1)
    this.lysedCount++
    this.relapseClock = Math.max(0, this.relapseClock - 4.5)

    const pop = this.add.circle(tu.x, tu.y, 18, CLONE_META[tu.clone].hi, 0.7).setDepth(16)
    this.tweens.add({ targets: pop, scale: 1.9, alpha: 0, duration: 300, onComplete: () => pop.destroy() })
    tu.cont.destroy()
  }

  // Public so DevMenu's `dev-win` shortcut works seamlessly here too.
  public win(): void {
    if (this.done) return
    this.done = true
    this.playing = false
    this.coachDismiss?.()
    Audio.sfx('win')

    if (!isPractice(this.launch)) {
      const c = State.case(CASE_ID)
      if (!c.roomsCleared.includes('vaccine')) c.roomsCleared.push('vaccine')
      c.complete = true
      State.unlockCodex('mrna_vaccine')
      State.save()
    }

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 660, 324, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add
      .text(0, -132, 'POLYCLONAL NEOANTIGEN MEMORY ESTABLISHED', { fontFamily: FONT, fontSize: '12px', color: css(PAL.antigen) })
      .setOrigin(0.5)
    const title = this.add
      .text(0, -102, 'Micrometastatic Clones Eradicated', { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) })
      .setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -64,
        'By encoding tumor-only, HLA-binding neoepitopes across Clones α, β, and γ into an LNP-mRNA strand, Sofia’s dendritic cells primed a brand-new polyclonal T-cell repertoire — while anti-PD-1 kept adaptive PD-L1 brakes off at the tumor bed.\n\nThis exact synergy (personalized mRNA neoantigen therapy + pembrolizumab, as in KEYNOTE-942) cuts recurrence risk where checkpoint monotherapy alone leaves "quiet" subclones behind.',
        { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: 596 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 122,
      w: 240,
      h: 44,
      label: exitLabel(this.launch),
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'Sofia L. cleared — personalized mRNA vaccine + anti-PD-1 wiped out all three residual subclones.'),
    }).setDepth(62)
  }

  private lose(reason: string): void {
    if (this.done) return
    this.done = true
    this.playing = false
    this.coachDismiss?.()
    Audio.sfx('lose')

    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 620, 276, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add.text(0, -104, 'Clonal Escape / Immune Overload', { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) }).setOrigin(0.5)
    const body = this.add
      .text(0, -64, reason, {
        fontFamily: FONT,
        fontSize: '14px',
        color: css(PAL.cream),
        align: 'center',
        wordWrap: { width: 556 },
        lineSpacing: 5,
      })
      .setOrigin(0.5, 0)
    cont.add([bg, title, body])

    renderLoseActions(this, this.launch, {
      y: GAME_H / 2 + 98,
      retryLabel: '↻ Retry',
      onAssist: () => {
        scrim.destroy()
        cont.destroy()
        this.done = false
        this.win()
      },
      onLeave: () => leaveRoom(this, this.launch, 'Returned to the ward — revisit Sofia’s mRNA vaccine when ready.'),
    })
  }
}
