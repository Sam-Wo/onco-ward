// Immunohistochemistry (IHC) lab - HER2 "stain and score" (diagnostic prototype). This is the
// diagnostic that CONFIRMS Dana R.'s HER2-positive breast cancer, the third analyser in the
// Diagnostics Lab next to Flow cytometry and qPCR. Fully procedural: the histology field is drawn
// with Phaser shapes (tumour-cell blobs with a brown DAB membrane ring over blue haematoxylin
// nuclei), so there are no external art assets. Three beats, and the mechanic IS the biology:
//
//   BEAT 1  PICK THE ANTIBODY = PICK THE QUESTION. Choose the primary antibody. Only anti-HER2
//           answers "is this HER2-positive?"; anti-ER / anti-CD20 / anti-Ki67 stain a different
//           target (a different compartment, a different question) - a cheap, memorable lesson.
//   BEAT 2  DEVELOP THE STAIN. Apply primary -> secondary (HRP) -> DAB chromogen, then a light
//           timing beat: the brown DAB signal blooms in over the blue counterstain and you STOP it
//           in the green window. Stop early = too faint; overshoot = non-specific background (a
//           false positive waiting to happen).
//   BEAT 3  SCORE UNDER THE SCOPE (the core game). Anchor the read with the mandatory positive and
//           negative CONTROLS, then judge the field on three axes - PATTERN (complete membrane is
//           what counts; cytoplasmic blush is a distractor), INTENSITY, and EXTENT (% of tumour
//           cells) - and land the call: 0 / 1+ / 2+ / 3+. 2+ is the equivocal band that reflexes to
//           ISH/FISH; 3+ (strong complete membrane in >10%) is positive.
//
// The teaching line: right antibody = right question; the answer is pattern + quantity, not just
// "is it brown". Dana's slide reads 3+.
//
// PROTOTYPE: writes NOTHING to State (so it can never corrupt a real playthrough). Standalone,
// replayable; scene key 'IHCRoom'. Registration handled separately (main.ts + DevMenu).
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { Audio } from '../systems/audio'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { State } from '../state/GameState'

const CASE_ID = 'her2_breast' // Dana - the IHC confirms HER2 before her mAb treatment (campaign gate)

// ---- histology palette (LOCAL) --------------------------------------------------------------------
// PAL is tuned for the UI/ward and carries no stain colours; a believable DAB brown + haematoxylin
// blue are essential to the teaching ("watch the brown bloom in"), so the stain gets its own hues.
const HIST = {
  tissue: 0xe6d4e0, // pale counterstain wash (the field background)
  cyto: 0xf1e4ee, // pale cytoplasm inside a cell
  nucleus: 0x3a3d82, // haematoxylin-blue nucleus
  membrane: 0x5b3411, // DAB brown - the membrane ring at full (3+) intensity
  edge: 0x2f1c0b, // crush/edge artifact (muddy dark brown)
  blush: 0xb6895c, // cytoplasmic blush (the distractor - a fill, not a ring)
  over: 0x8a5a2b, // non-specific background when over-developed
} as const

// ---- scope field-of-view geometry ----
const CX = 246
const CY = 300
const R = 150

// ---- development timing (beat 2) ----
const DEV = { lo: 0.5, hi: 0.82, over: 0.94, rate: 0.3 } // window [lo,hi]; auto-fail past `over`

// ---- right-hand panel ----
const PN = { x: 548, y: 66, w: 396, h: 408 }
const PX = PN.x + 16
const PW = PN.w - 32

type Phase = 'antibody' | 'develop' | 'score' | 'done'
type Pattern = 'membrane' | 'cytoplasmic' | 'none'
type Intensity = 'weak' | 'moderate' | 'strong'
type Extent = 'lo' | 'hi' // <=10% vs >10%

// The ground truth of Dana's slide (a genuine 3+): strong, complete circumferential membrane in the
// large majority of tumour cells. The player has to READ this, not guess it.
const TRUTH = { pattern: 'membrane' as Pattern, intensity: 'strong' as Intensity, extent: 'hi' as Extent }

interface Cell {
  x: number
  y: number
  r: number
  tumor: boolean // tumour cell (gets a membrane ring) vs stromal/immune (nucleus only)
  blush: boolean // carries a cytoplasmic blush (the pattern distractor)
  edge: boolean // sits in the crushed rim artifact (ignore when scoring)
  poly: Phaser.Geom.Point[] // pre-computed irregular outline (the cell membrane)
  nx: number // nucleus offset
  ny: number
  nr: number // nucleus radius
}

// One antibody option = one question. Only anti-HER2 asks the right one.
interface Antibody {
  id: string
  name: string
  target: string
  correct: boolean
  lesson: string // what it actually stains / why it is the wrong question
}
const ANTIBODIES: Antibody[] = [
  { id: 'her2', name: 'anti-HER2', target: 'HER2 / ERBB2 receptor', correct: true, lesson: 'Anti-HER2 binds the membrane receptor - the right question for a HER2 call.' },
  { id: 'er', name: 'anti-ER', target: 'oestrogen receptor', correct: false, lesson: 'Anti-ER stains tumour NUCLEI. It reports hormone-receptor status - a different question, not HER2.' },
  { id: 'cd20', name: 'anti-CD20', target: 'B-lymphocyte antigen', correct: false, lesson: 'CD20 is a B-cell lymphoma marker. On a breast carcinoma it finds nothing relevant - wrong target entirely.' },
  { id: 'ki67', name: 'anti-Ki67', target: 'proliferation marker', correct: false, lesson: 'Ki67 is a nuclear proliferation marker. It reports the growth fraction, not HER2 status.' },
]

export default class IHCRoom extends Phaser.Scene {
  private launch: LaunchData = {}
  private phase: Phase = 'antibody'
  private done = false

  // slide model
  private cells: Cell[] = []
  private fieldGfx!: Phaser.GameObjects.Graphics
  private rimGfx!: Phaser.GameObjects.Graphics
  private devLevel = 0 // 0..1 brown development of the main field
  private developing = false

  // controls (built up-front, revealed at the scoring beat)
  private posGfx!: Phaser.GameObjects.Graphics
  private negGfx!: Phaser.GameObjects.Graphics
  private posCells: Cell[] = []
  private negCells: Cell[] = []
  private controlLabels: Phaser.GameObjects.Text[] = []
  private controlsVerified = false

  // develop-beat meter
  private meterGfx!: Phaser.GameObjects.Graphics

  // scoring worksheet state
  private read: { pattern?: Pattern; intensity?: Intensity; extent?: Extent } = {}
  private ladderCells: Phaser.GameObjects.Rectangle[] = []
  private ladderTags: Phaser.GameObjects.Text[] = []

  // per-phase UI (destroyed on transition)
  private phaseUi: Phaser.GameObjects.GameObject[] = []
  private feedback!: Phaser.GameObjects.Text
  private slideCaption!: Phaser.GameObjects.Text

  constructor() {
    super('IHCRoom')
  }

  // ================================================================ lifecycle
  create(data?: LaunchData): void {
    this.launch = data ?? {}
    // reset (scenes are reused across restarts)
    this.phase = 'antibody'
    this.done = false
    this.cells = []
    this.posCells = []
    this.negCells = []
    this.controlLabels = []
    this.controlsVerified = false
    this.devLevel = 0
    this.developing = false
    this.read = {}
    this.ladderCells = []
    this.ladderTags = []
    this.phaseUi = []

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    // header
    label(this, GAME_W / 2, 22, 'IMMUNOHISTOCHEMISTRY - HER2 STAIN & SCORE', 18, PAL.scrub)
    label(this, GAME_W / 2, 44, 'Pick the antibody, develop the DAB stain, then score the membrane: 0 / 1+ / 2+ / 3+.', 12, PAL.muted)

    // standard leave hatch (corner "Leave" button + Esc); nothing is saved on exit
    addExitHatch(this, this.launch)

    this.buildSpecimenCard()
    this.buildField()
    this.buildControls()
    this.buildMeter()

    // persistent feedback line under the scope (shared by every beat)
    this.feedback = this.add
      .text(CX, CY + R + 54, '', { fontFamily: FONT, fontSize: '12.5px', color: css(PAL.warn), align: 'center', wordWrap: { width: 420 }, lineSpacing: 3 })
      .setOrigin(0.5, 0)
      .setDepth(30)

    this.enterAntibody()
    this.showIntro()
  }

  // ================================================================ self-contained how-to intro
  // A bespoke card (matching the shared how-to card's dimensions) rather than howToCard(), so this
  // prototype needs no new i18n keys and stays fully standalone - exactly how FlowRoom / PcrRoom do it.
  private showIntro(): void {
    const objs: Phaser.GameObjects.GameObject[] = []
    const cw = 640
    const ch = 356
    const cx = GAME_W / 2
    const cy = GAME_H / 2
    const left = cx - cw / 2
    const top = cy - ch / 2
    const pad = 30
    const x0 = left + pad

    objs.push(this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.85).setOrigin(0).setDepth(500).setInteractive())
    objs.push(this.add.rectangle(cx, cy, cw, ch, PAL.panel).setStrokeStyle(2, PAL.scrub).setDepth(501))
    objs.push(this.add.text(x0, top + pad, 'HISTOPATHOLOGY', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(502))
    objs.push(
      this.add
        .text(x0, top + pad + 20, 'Immunohistochemistry - HER2 Scoring', { fontFamily: FONT, fontSize: '22px', color: css(PAL.scrub), fontStyle: 'bold', wordWrap: { width: cw - pad * 2 } })
        .setDepth(502),
    )
    objs.push(this.add.rectangle(x0, top + pad + 58, 120, 2, PAL.scrub).setOrigin(0).setDepth(502))

    const rows: [string, string][] = [
      ['WHY', "Dana's breast tumour may over-express HER2. Only a HER2-directed antibody answers that - the stain you choose IS the question you ask."],
      ['DO', 'Pick the primary antibody, develop the DAB stain (stop the brown in the green window), then read the field against your controls: pattern, intensity, and percent.'],
      ['GOAL', 'Land the score. Complete strong membrane in >10% of tumour cells is 3+ (positive); 2+ is equivocal and reflexes to ISH / FISH.'],
    ]
    let ry = top + pad + 80
    for (const [lab, body] of rows) {
      objs.push(this.add.text(x0, ry, lab, { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub), fontStyle: 'bold' }).setDepth(502))
      const b = this.add.text(x0 + 56, ry - 1, body, { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), wordWrap: { width: cw - pad * 2 - 56 }, lineSpacing: 4 }).setDepth(502)
      objs.push(b)
      ry += Math.max(b.height, 18) + 14
    }

    const begin = new Button(this, {
      x: cx + cw / 2 - 96,
      y: cy + ch / 2 - 34,
      w: 152,
      h: 40,
      label: 'Begin ▸',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => {
        objs.forEach((o) => o.destroy())
        begin.destroy()
      },
    })
    begin.setDepth(503)
  }

  // ================================================================ specimen card (grounds the case)
  private buildSpecimenCard(): void {
    const x = 96
    const y = 64
    const w = 300
    const h = 74
    this.add.rectangle(x, y, w, h, PAL.panel, 0.9).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(2)
    // portrait if the texture is loaded, else a neutral chip
    if (this.textures.exists('portrait_dana')) {
      const img = this.add.image(x + 34, y + h / 2, 'portrait_dana').setDepth(3)
      const sc = Math.min(52 / img.width, 62 / img.height)
      img.setScale(sc)
      this.add.rectangle(x + 34, y + h / 2, 56, 66, PAL.ink, 0.28).setStrokeStyle(1, PAL.line).setDepth(2)
    }
    this.add.text(x + 68, y + 12, 'SPECIMEN', { fontFamily: FONT, fontSize: '9px', color: css(PAL.antigen) }).setDepth(3)
    this.add.text(x + 68, y + 26, 'Dana R., 42', { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) }).setDepth(3)
    this.add.text(x + 68, y + 46, 'Breast core biopsy - block A1', { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setDepth(3)
  }

  // ================================================================ the scope field
  private buildField(): void {
    // scope backing
    this.add.circle(CX, CY, R + 10, PAL.ink, 1).setStrokeStyle(2, PAL.line).setDepth(3)

    this.cells = this.makeCells(CX, CY, R, { count: 70, tumorFrac: 0.74, withBlush: true, withEdge: true })
    this.fieldGfx = this.add.graphics().setDepth(4)
    // clip the drawn tissue to the round field of view
    const shape = this.make.graphics({ x: 0, y: 0 }, false)
    shape.fillStyle(0xffffff, 1).fillCircle(CX, CY, R)
    this.fieldGfx.setMask(shape.createGeometryMask())

    // rim + faint vignette + crosshair ticks + magnification tag, drawn over the (masked) field
    this.rimGfx = this.add.graphics().setDepth(6)
    const g = this.rimGfx
    g.fillStyle(PAL.bg, 0.0)
    g.lineStyle(6, PAL.ink, 1).strokeCircle(CX, CY, R + 3)
    g.lineStyle(2, PAL.line, 0.9).strokeCircle(CX, CY, R)
    g.lineStyle(1, PAL.line, 0.35)
    for (let a = 0; a < 4; a++) {
      const ang = (a * Math.PI) / 2
      g.lineBetween(CX + Math.cos(ang) * (R - 12), CY + Math.sin(ang) * (R - 12), CX + Math.cos(ang) * R, CY + Math.sin(ang) * R)
    }
    label(this, CX + R - 6, CY - R + 8, '40x', 11, PAL.muted, 1).setDepth(7)

    this.slideCaption = this.add.text(CX, CY + R + 8, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setOrigin(0.5).setDepth(7)

    this.drawField()
  }

  // Build one clump of cells packed into a circle via a jittered grid (keeps them spread, not stacked).
  private makeCells(cx: number, cy: number, radius: number, opt: { count: number; tumorFrac: number; withBlush: boolean; withEdge: boolean }): Cell[] {
    const out: Cell[] = []
    const step = Math.max(22, Math.floor((radius * 2) / Math.sqrt(opt.count * 1.35)))
    for (let gx = cx - radius; gx <= cx + radius; gx += step) {
      for (let gy = cy - radius; gy <= cy + radius; gy += step) {
        const jx = gx + Phaser.Math.Between(-step / 3, step / 3)
        const jy = gy + Phaser.Math.Between(-step / 3, step / 3)
        const d = Math.hypot(jx - cx, jy - cy)
        if (d > radius - 3) continue
        const edge = opt.withEdge && d > radius - 26 && jx > cx // crush artifact along one rim
        const tumor = Math.random() < opt.tumorFrac
        const r = tumor ? Phaser.Math.Between(13, 16) : Phaser.Math.Between(8, 11)
        out.push({
          x: jx,
          y: jy,
          r,
          tumor,
          blush: opt.withBlush && tumor && Math.random() < 0.22,
          edge,
          poly: this.blobPoly(jx, jy, r),
          nx: Phaser.Math.Between(-2, 2),
          ny: Phaser.Math.Between(-2, 2),
          nr: r * 0.62,
        })
      }
    }
    return out
  }

  // an irregular closed outline around (x,y) - deterministic per call, so fill and ring agree
  private blobPoly(x: number, y: number, r: number): Phaser.Geom.Point[] {
    const verts = 11
    const seed = x * 0.7 + y * 1.3
    const pts: Phaser.Geom.Point[] = []
    for (let k = 0; k < verts; k++) {
      const ang = (k / verts) * Math.PI * 2
      const rad = r * (0.82 + 0.16 * Math.sin(seed + k * 1.7) + 0.06 * Math.cos(seed * 0.5 + k * 3.1))
      pts.push(new Phaser.Geom.Point(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad))
    }
    return pts
  }

  // Redraw the whole field at the current development level. brownAlpha follows devLevel so the stain
  // "blooms in"; overAmt muddies the background (the false-positive risk of over-development).
  private drawField(): void {
    const brownAlpha = Phaser.Math.Clamp(this.devLevel / DEV.hi, 0, 1)
    const overAmt = Phaser.Math.Clamp((this.devLevel - DEV.hi) / (1 - DEV.hi), 0, 1)
    const g = this.fieldGfx
    g.clear()
    g.fillStyle(HIST.tissue, 1).fillCircle(CX, CY, R)
    if (overAmt > 0) g.fillStyle(HIST.over, overAmt * 0.5).fillCircle(CX, CY, R) // non-specific background

    for (const c of this.cells) {
      // cytoplasm body
      g.fillStyle(HIST.cyto, 1).fillPoints(c.poly, true)
      // cytoplasmic blush (a FILL, not a ring) - the pattern distractor, and over-develop worsens it
      if (c.blush || (c.tumor && overAmt > 0.3)) {
        g.fillStyle(HIST.blush, (0.22 + overAmt * 0.3) * brownAlpha).fillPoints(c.poly, true)
      }
      // membrane ring - the thing that actually scores for HER2
      if (c.tumor) {
        const col = c.edge ? HIST.edge : HIST.membrane
        g.lineStyle(c.edge ? 4.4 : 3.4, col, brownAlpha).strokePoints(c.poly, true, true)
      }
      // haematoxylin nucleus (always visible, even unstained)
      g.fillStyle(HIST.nucleus, 0.92).fillEllipse(c.x + c.nx, c.y + c.ny, c.nr * 1.1, c.nr * 1.35)
    }
  }

  // ================================================================ positive / negative controls
  private buildControls(): void {
    const drawCtrl = (cxp: number, cyp: number, rr: number): { gfx: Phaser.GameObjects.Graphics; cells: Cell[] } => {
      this.add.circle(cxp, cyp, rr + 5, PAL.ink, 1).setStrokeStyle(2, PAL.line).setDepth(3)
      const cells = this.makeCells(cxp, cyp, rr, { count: 12, tumorFrac: 0.85, withBlush: false, withEdge: false })
      const gfx = this.add.graphics().setDepth(4)
      const shape = this.make.graphics({ x: 0, y: 0 }, false)
      shape.fillStyle(0xffffff, 1).fillCircle(cxp, cyp, rr)
      gfx.setMask(shape.createGeometryMask())
      this.add.graphics().setDepth(6).lineStyle(2, PAL.line, 0.9).strokeCircle(cxp, cyp, rr)
      return { gfx, cells }
    }

    const pos = drawCtrl(476, 236, 46)
    this.posGfx = pos.gfx
    this.posCells = pos.cells
    const neg = drawCtrl(476, 360, 46)
    this.negGfx = neg.gfx
    this.negCells = neg.cells

    this.controlLabels = [
      label(this, 476, 288, 'POS CONTROL', 10, PAL.muted).setDepth(7),
      label(this, 476, 412, 'NEG CONTROL', 10, PAL.muted).setDepth(7),
    ]
    this.drawControls()
    this.setControlsVisible(false)
  }

  // Positive control = strong complete membrane everywhere; negative = counterstain only (no brown).
  private drawControls(): void {
    const draw = (g: Phaser.GameObjects.Graphics, cells: Cell[], cxp: number, cyp: number, rr: number, stained: boolean): void => {
      g.clear()
      g.fillStyle(HIST.tissue, 1).fillCircle(cxp, cyp, rr)
      for (const c of cells) {
        g.fillStyle(HIST.cyto, 1).fillPoints(c.poly, true)
        if (stained && c.tumor) g.lineStyle(3.4, HIST.membrane, 1).strokePoints(c.poly, true, true)
        g.fillStyle(HIST.nucleus, 0.92).fillEllipse(c.x + c.nx, c.y + c.ny, c.nr * 1.1, c.nr * 1.35)
      }
    }
    draw(this.posGfx, this.posCells, 476, 236, 46, true)
    draw(this.negGfx, this.negCells, 476, 360, 46, false)
  }

  private setControlsVisible(v: boolean): void {
    this.posGfx.setVisible(v)
    this.negGfx.setVisible(v)
    for (const l of this.controlLabels) l.setVisible(v)
  }

  // ================================================================ develop-beat meter
  private buildMeter(): void {
    this.meterGfx = this.add.graphics().setDepth(8).setVisible(false)
  }

  private drawMeter(): void {
    const g = this.meterGfx
    g.clear()
    const x = CX - 130
    const y = CY + R + 28
    const w = 260
    const h = 12
    // track + window band + over zone
    g.fillStyle(PAL.ink, 1).fillRoundedRect(x, y, w, h, 4)
    g.fillStyle(PAL.good, 0.32).fillRect(x + DEV.lo * w, y, (DEV.hi - DEV.lo) * w, h)
    g.fillStyle(PAL.bad, 0.28).fillRect(x + DEV.hi * w, y, (1 - DEV.hi) * w, h)
    // fill
    const inWin = this.devLevel >= DEV.lo && this.devLevel <= DEV.hi
    g.fillStyle(this.devLevel > DEV.hi ? PAL.bad : inWin ? PAL.good : PAL.warn, 1).fillRoundedRect(x, y, Phaser.Math.Clamp(this.devLevel, 0, 1) * w, h, 4)
    g.lineStyle(1, PAL.line, 0.8).strokeRoundedRect(x, y, w, h, 4)
  }

  // ================================================================ per-phase UI plumbing
  private clearPhaseUi(): void {
    for (const o of this.phaseUi) o.destroy()
    this.phaseUi = []
  }

  private keep<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.phaseUi.push(o)
    return o
  }

  private panelBg(title: string): void {
    this.keep(this.add.rectangle(PN.x, PN.y, PN.w, PN.h, PAL.panel, 0.3).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(1))
    this.keep(this.add.text(PX, PN.y + 14, title, { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) }).setDepth(2))
  }

  private setFeedback(msg: string, color: number = PAL.warn): void {
    this.feedback.setText(msg).setColor(css(color))
  }

  // ================================================================ BEAT 1 - pick the antibody
  private enterAntibody(): void {
    this.phase = 'antibody'
    this.clearPhaseUi()
    this.setControlsVisible(false)
    this.slideCaption.setText('Unstained section - choose a primary antibody')
    this.panelBg('BEAT 1  -  PICK THE ANTIBODY')
    this.keep(
      this.add
        .text(PX, PN.y + 36, 'The stain you choose is the question you ask. Which primary antibody answers "is this HER2-positive?"', {
          fontFamily: FONT,
          fontSize: '13px',
          color: css(PAL.cream),
          wordWrap: { width: PW },
          lineSpacing: 4,
        })
        .setDepth(2),
    )

    let y = PN.y + 96
    for (const ab of ANTIBODIES) {
      const card = this.keep(this.add.rectangle(PN.x + 14, y, PN.w - 28, 58, PAL.panelHi, 1).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(2).setInteractive({ useHandCursor: true }))
      this.keep(this.add.text(PN.x + 26, y + 10, ab.name, { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) }).setDepth(3))
      this.keep(this.add.text(PN.x + 26, y + 32, ab.target, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setDepth(3))
      this.keep(this.add.text(PN.x + PN.w - 26, y + 20, 'stain ▸', { fontFamily: FONT, fontSize: '12px', color: css(PAL.scrub) }).setOrigin(1, 0.5).setDepth(3))
      card.on('pointerover', () => card.setFillStyle(PAL.line))
      card.on('pointerout', () => card.setFillStyle(PAL.panelHi))
      card.on('pointerdown', () => {
        Audio.unlock()
        this.chooseAntibody(ab)
      })
      y += 68
    }
    this.setFeedback('Only one antibody asks the HER2 question. The others stain a different target.', PAL.muted)
  }

  private chooseAntibody(ab: Antibody): void {
    if (this.phase !== 'antibody') return
    if (!ab.correct) {
      // a wrong pick stains the wrong compartment (or nothing) - the memorable lesson
      Audio.sfx('back')
      this.cameras.main.shake(120, 0.003)
      this.flashWrongStain(ab)
      this.setFeedback(`${ab.name}: ${ab.lesson}`, PAL.bad)
      return
    }
    Audio.sfx('confirm')
    this.setFeedback('anti-HER2 selected. Now develop the stain.', PAL.good)
    this.enterDevelop()
  }

  // Show, briefly, WHERE the wrong antibody would land: ER/Ki67 stain nuclei, CD20 finds nothing.
  private flashWrongStain(ab: Antibody): void {
    const nuclear = ab.id === 'er' || ab.id === 'ki67'
    const g = this.add.graphics().setDepth(5)
    const shape = this.make.graphics({ x: 0, y: 0 }, false)
    shape.fillStyle(0xffffff, 1).fillCircle(CX, CY, R)
    g.setMask(shape.createGeometryMask())
    if (nuclear) {
      for (const c of this.cells) if (c.tumor) g.fillStyle(HIST.membrane, 0.85).fillEllipse(c.x + c.nx, c.y + c.ny, c.nr * 1.2, c.nr * 1.45)
    } else {
      this.keep(label(this, CX, CY, 'no target', 13, PAL.muted).setDepth(9))
    }
    this.tweens.add({ targets: g, alpha: { from: 1, to: 0 }, duration: 900, delay: 500, onComplete: () => g.destroy() })
  }

  // ================================================================ BEAT 2 - develop the stain
  private enterDevelop(): void {
    this.phase = 'develop'
    this.clearPhaseUi()
    this.devLevel = 0
    this.developing = false
    this.drawField()
    this.meterGfx.setVisible(false)
    this.slideCaption.setText('Apply reagents, then develop')
    this.panelBg('BEAT 2  -  DEVELOP THE DAB STAIN')

    const steps: [string, string][] = [
      ['1 · Apply primary (anti-HER2)', 'Primary antibody bound to HER2.'],
      ['2 · Apply secondary (HRP)', 'HRP-polymer secondary attached.'],
      ['3 · Add DAB chromogen', 'DAB added - the brown starts to develop.'],
    ]
    let applied = 0
    const btns: Button[] = []
    steps.forEach(([lbl, ok], i) => {
      const b = new Button(this, {
        x: PN.x + PN.w / 2,
        y: PN.y + 84 + i * 56,
        w: PN.w - 40,
        h: 44,
        label: lbl,
        color: PAL.panelHi,
        textColor: PAL.cream,
        onClick: () => {
          if (i !== applied) return // must go in order
          Audio.sfx('bind')
          b.setLabel('✓ ' + lbl).setDisabled(true)
          this.setFeedback(ok, PAL.good)
          applied++
          if (applied === steps.length) this.beginDevelopRun()
        },
      })
      b.setDepth(3)
      this.keep(b)
      btns.push(b)
    })
    this.setFeedback('Add the reagents in order: primary, then secondary, then DAB.', PAL.muted)
  }

  private beginDevelopRun(): void {
    this.developing = true
    this.meterGfx.setVisible(true)
    this.slideCaption.setText('Watch the brown bloom - STOP in the green window')
    // swap the reagent buttons for a single STOP control
    this.clearPhaseUi()
    this.panelBg('BEAT 2  -  DEVELOP THE DAB STAIN')
    this.keep(
      this.add
        .text(PX, PN.y + 44, 'The DAB signal is developing. Stop it in the green window: too little and the true stain is too faint to score; too much and non-specific background creeps in - a false positive.', {
          fontFamily: FONT,
          fontSize: '13px',
          color: css(PAL.cream),
          wordWrap: { width: PW },
          lineSpacing: 4,
        })
        .setDepth(2),
    )
    const stop = new Button(this, {
      x: PN.x + PN.w / 2,
      y: PN.y + 200,
      w: 220,
      h: 52,
      label: '■ STOP (space)',
      color: PAL.bad,
      textColor: PAL.ink,
      onClick: () => this.stopDevelop(),
    })
    stop.setDepth(3)
    this.keep(stop)
    this.input.keyboard?.once('keydown-SPACE', () => this.stopDevelop())
    this.setFeedback('Stop the development in the green band.', PAL.muted)
  }

  private stopDevelop(): void {
    if (!this.developing) return
    this.developing = false
    if (this.devLevel < DEV.lo) {
      Audio.sfx('back')
      this.setFeedback('Under-developed - the signal is too faint to score reliably. Re-develop and let it come up.', PAL.warn)
      this.time.delayedCall(700, () => this.enterDevelop())
      return
    }
    if (this.devLevel > DEV.hi) {
      Audio.sfx('lose')
      this.cameras.main.shake(140, 0.004)
      this.setFeedback('Over-developed - non-specific brown background will masquerade as a positive. Re-develop and stop sooner.', PAL.bad)
      this.time.delayedCall(800, () => this.enterDevelop())
      return
    }
    // clean stain in the window
    Audio.sfx('bind')
    this.meterGfx.setVisible(false)
    this.setFeedback('Crisp stain - clean brown over blue. Now read it under the scope.', PAL.good)
    this.enterScore()
  }

  // ================================================================ BEAT 3 - score under the scope
  private enterScore(): void {
    this.phase = 'score'
    this.clearPhaseUi()
    this.developing = false
    this.devLevel = Phaser.Math.Clamp(this.devLevel < DEV.lo ? 0.72 : this.devLevel, DEV.lo, DEV.hi) // fully developed, clean
    this.drawField()
    this.setControlsVisible(true)
    this.slideCaption.setText('Score the field against your controls')
    this.panelBg('BEAT 3  -  SCORE THE HER2 STAIN')

    // STEP 1 - controls
    const ctrlBtn = new Button(this, {
      x: PN.x + PN.w / 2,
      y: PN.y + 52,
      w: PN.w - 40,
      h: 36,
      label: '1 · Verify controls',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => this.verifyControls(ctrlBtn),
    })
    ctrlBtn.setDepth(3)
    this.keep(ctrlBtn)

    // STEP 2 - pattern / STEP 3 - intensity / STEP 4 - extent (worksheet chips)
    this.buildAxis(PN.y + 96, '2 · Pattern (where is the signal?)', [
      ['Complete membrane', 'membrane'],
      ['Cytoplasmic', 'cytoplasmic'],
      ['None', 'none'],
    ], (v) => this.selectPattern(v as Pattern))
    this.buildAxis(PN.y + 156, '3 · Intensity', [
      ['Weak', 'weak'],
      ['Moderate', 'moderate'],
      ['Strong', 'strong'],
    ], (v) => this.selectIntensity(v as Intensity))
    this.buildAxis(PN.y + 216, '4 · Extent (% tumour cells)', [
      ['≤ 10%', 'lo'],
      ['> 10%', 'hi'],
    ], (v) => this.selectExtent(v as Extent))

    this.buildLadder(PN.y + 288)

    const commit = new Button(this, {
      x: PN.x + PN.w / 2,
      y: PN.y + 380,
      w: PN.w - 40,
      h: 40,
      label: 'Confirm call ▸',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.commit(),
    })
    commit.setDepth(3)
    this.keep(commit)

    this.setFeedback('Verify the controls first, then read pattern, intensity, and extent. Ignore the crushed rim.', PAL.muted)
    this.updateLadder()
  }

  private verifyControls(btn: Button): void {
    if (this.controlsVerified) return
    this.controlsVerified = true
    Audio.sfx('confirm')
    btn.setLabel('✓ Controls valid').setDisabled(true)
    for (const l of this.controlLabels) l.setColor(css(PAL.good))
    this.tweens.add({ targets: [this.posGfx, this.negGfx], alpha: { from: 0.4, to: 1 }, duration: 300 })
    this.setFeedback('Controls valid: the positive stains strong membrane, the negative is clean. Now read the case.', PAL.good)
  }

  // a labelled row of mutually-exclusive option chips
  private buildAxis(y: number, title: string, opts: [string, string][], onPick: (value: string) => void): void {
    this.keep(this.add.text(PX, y, title, { fontFamily: FONT, fontSize: '11.5px', color: css(PAL.antigen) }).setDepth(2))
    const group: Phaser.GameObjects.Rectangle[] = []
    const gap = 8
    const total = PW
    const w = (total - gap * (opts.length - 1)) / opts.length
    opts.forEach(([lbl, value], i) => {
      const cx = PX + i * (w + gap)
      const rect = this.keep(this.add.rectangle(cx, y + 18, w, 30, PAL.panelHi, 1).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(2).setInteractive({ useHandCursor: true }))
      this.keep(this.add.text(cx + w / 2, y + 33, lbl, { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(3))
      rect.setData('value', value)
      group.push(rect)
      rect.on('pointerover', () => rect.strokeColor !== PAL.antigen && rect.setFillStyle(PAL.line))
      rect.on('pointerout', () => rect.setFillStyle(rect.getData('sel') ? PAL.line : PAL.panelHi))
      rect.on('pointerdown', () => {
        Audio.sfx('click')
        for (const r of group) {
          r.setData('sel', false)
          r.setStrokeStyle(1, PAL.line).setFillStyle(PAL.panelHi)
        }
        rect.setData('sel', true)
        rect.setStrokeStyle(2, PAL.antigen).setFillStyle(PAL.line)
        onPick(value)
      })
    })
  }

  private selectPattern(v: Pattern): void {
    this.read.pattern = v
    if (v === 'cytoplasmic') this.setFeedback('Careful: the faint cell FILL is cytoplasmic blush. HER2 is scored on the membrane RING, not the cytoplasm.', PAL.warn)
    else if (v === 'none') this.setFeedback('Look again - each tumour cell is outlined by a brown ring.', PAL.warn)
    else this.setFeedback('Complete membrane: a crisp brown ring encircling each tumour cell.', PAL.muted)
    this.updateLadder()
  }

  private selectIntensity(v: Intensity): void {
    this.read.intensity = v
    this.updateLadder()
  }

  private selectExtent(v: Extent): void {
    this.read.extent = v
    this.updateLadder()
  }

  // the 0 / 1+ / 2+ / 3+ ladder - the live derived score from the current read (2+ = the equivocal band)
  private buildLadder(y: number): void {
    this.keep(this.add.text(PX, y, 'SCORE', { fontFamily: FONT, fontSize: '11.5px', color: css(PAL.antigen) }).setDepth(2))
    this.ladderCells = []
    this.ladderTags = []
    const labels = ['0', '1+', '2+', '3+']
    const gap = 8
    const w = (PW - gap * 3) / 4
    labels.forEach((lb, i) => {
      const cx = PX + i * (w + gap)
      const cell = this.keep(this.add.rectangle(cx, y + 16, w, 34, PAL.ink, 1).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(2))
      this.keep(this.add.text(cx + w / 2, y + 27, lb, { fontFamily: FONT, fontSize: '15px', color: css(PAL.muted) }).setOrigin(0.5).setDepth(3))
      this.ladderCells.push(cell)
      this.ladderTags.push(this.add.text(cx + w / 2, y + 27, lb, { fontFamily: FONT, fontSize: '15px', color: css(PAL.muted) }).setOrigin(0.5).setDepth(3))
      this.keep(this.ladderTags[i])
    })
    this.keep(this.add.text(PX, y + 54, '2+ is equivocal - it reflexes to ISH / FISH.', { fontFamily: FONT, fontSize: '10.5px', color: css(PAL.warn) }).setDepth(2))
  }

  // CAP-style mapping, simplified for teaching: complete membrane + strong + >10% = 3+; moderate>10%
  // or strong<=10% = 2+ (equivocal); weak>10% or moderate<=10% = 1+; otherwise 0. Cytoplasm/none = 0.
  private deriveScore(p?: Pattern, i?: Intensity, e?: Extent): number | null {
    if (!p || !i || !e) return null
    if (p !== 'membrane') return 0
    const many = e === 'hi'
    if (i === 'strong' && many) return 3
    if ((i === 'moderate' && many) || (i === 'strong' && !many)) return 2
    if ((i === 'weak' && many) || (i === 'moderate' && !many)) return 1
    return 0
  }

  private updateLadder(): void {
    if (!this.ladderCells.length) return
    const s = this.deriveScore(this.read.pattern, this.read.intensity, this.read.extent)
    for (let i = 0; i < 4; i++) {
      const on = s === i
      const col = i === 2 ? PAL.warn : i === 3 ? PAL.good : PAL.cream
      this.ladderCells[i].setFillStyle(on ? col : PAL.ink).setStrokeStyle(on ? 2 : 1, on ? col : PAL.line)
      this.ladderTags[i].setColor(css(on ? PAL.ink : PAL.muted))
    }
  }

  private commit(): void {
    if (this.phase !== 'score' || this.done) return
    if (!this.controlsVerified) {
      Audio.sfx('back')
      this.cameras.main.shake(120, 0.003)
      this.setFeedback('Never score a HER2 stain without controls. Verify the positive and negative controls first.', PAL.warn)
      return
    }
    if (!this.read.pattern || !this.read.intensity || !this.read.extent) {
      Audio.sfx('back')
      this.setFeedback('Complete the read: pattern, intensity, and extent.', PAL.warn)
      return
    }
    const s = this.deriveScore(this.read.pattern, this.read.intensity, this.read.extent)!
    if (s === 3 && this.read.pattern === TRUTH.pattern && this.read.intensity === TRUTH.intensity && this.read.extent === TRUTH.extent) {
      this.win()
      return
    }
    // wrong call: coach on the axis that is off, and teach the equivocal band when they land on 2+
    Audio.sfx('lose')
    this.cameras.main.shake(120, 0.003)
    if (this.read.pattern === 'cytoplasmic') this.setFeedback('You weighted cytoplasmic blush. HER2 is scored on the crisp membrane RING - and it is strong and complete here. Re-read the pattern.', PAL.bad)
    else if (this.read.pattern === 'none') this.setFeedback('There IS signal - every tumour cell is ringed with brown. That is complete membrane. Re-read the pattern.', PAL.bad)
    else if (s === 2) this.setFeedback('2+ is the equivocal band that reflexes to ISH / FISH. But look again against the positive control: this membrane is STRONG and COMPLETE in >10% of cells - that is 3+.', PAL.warn)
    else this.setFeedback('You are under-reading. The controls confirm the stain worked; the tumour shows strong, complete membrane in the majority of cells. Re-check intensity and extent.', PAL.bad)
  }

  // ================================================================ main loop
  update(_t: number, delta: number): void {
    if (this.developing) {
      const dt = Math.min(delta / 1000, 0.05)
      this.devLevel = Math.min(1, this.devLevel + DEV.rate * dt)
      this.drawField()
      this.drawMeter()
      if (this.devLevel >= DEV.over) {
        // let it run away = over-developed (auto-fail the beat)
        this.developing = false
        this.stopDevelopOvershoot()
      }
    }
  }

  private stopDevelopOvershoot(): void {
    Audio.sfx('lose')
    this.cameras.main.shake(160, 0.005)
    this.setFeedback('Over-developed - the whole field browned out into non-specific background. Re-develop and stop in the window.', PAL.bad)
    this.time.delayedCall(900, () => this.enterDevelop())
  }

  // ================================================================ win
  private win(): void {
    if (this.done) return
    this.done = true
    this.phase = 'done'
    this.developing = false
    Audio.sfx('win')
    // Campaign run (launched from the Diagnostics Lab as Dana's HER2 gate): record the diagnostic so the
    // bedside mAb unlocks. Practice / standalone (#IHCRoom, Dev Menu) writes NOTHING - can't corrupt a save.
    if (!isPractice(this.launch)) {
      const c = State.case(CASE_ID)
      if (!c.roomsCleared.includes('ihc')) c.roomsCleared.push('ihc')
      State.save()
    }

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(600).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(601)
    const bg = this.add.rectangle(0, 0, 700, 348, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -150, 'HISTOPATHOLOGY RESULT', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -124, 'HER2 IHC 3+ - positive', { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -92,
        'Strong, complete circumferential membrane staining in >10% of tumour cells - that is a 3+, and 3+ is HER2-positive. ' +
          'No reflex ISH is needed (2+ would have reflexed to FISH). Dana R.\'s breast cancer is HER2-positive.\n\n' +
          'You asked the right question by choosing anti-HER2, developed a clean stain against a valid positive and negative control, ' +
          'and read the pattern (membrane, not cytoplasmic blush) plus the quantity - not just "is it brown".\n\n' +
          'Real-world grounding: HER2 IHC 3+ opens HER2-directed therapy - trastuzumab, and antibody-drug conjugates such as T-DXd - ' +
          'because the tumour over-expresses the receptor these drugs home to.',
        { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: 636 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 146, w: 210, h: 44, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(602)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 146,
      w: 210,
      h: 44,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'IHC: HER2 3+ (positive). Dana R. is HER2-positive - HER2-directed therapy is on the table. ✓'),
    }).setDepth(602)
  }

  // ================================================================ headless test hook
  // Drives a full WIN with no pointer input: pick anti-HER2, develop into the window, verify the
  // controls, read the slide correctly (strong complete membrane in >10%), and confirm the 3+ call.
  public autoWinForTest(): void {
    this.done = false
    if (this.phase === 'antibody') this.chooseAntibody(ANTIBODIES[0]) // anti-HER2 -> develop
    this.developing = false
    this.devLevel = 0.7
    if (this.phase !== 'score') this.enterScore()
    this.controlsVerified = true
    this.read = { pattern: TRUTH.pattern, intensity: TRUTH.intensity, extent: TRUTH.extent }
    this.updateLadder()
    this.commit() // wins
  }
}
