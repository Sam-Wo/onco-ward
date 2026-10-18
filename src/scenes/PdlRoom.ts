// Immunohistochemistry (IHC) lab - PD-L1 "Tumour Proportion Score" (diagnostic prototype). Where the
// HER2 IHC room asks "how strong is the membrane" and lands a 0/1+/2+/3+ INTENSITY call, PD-L1 asks a
// different question - "what PROPORTION of tumour cells stain" - so the mechanic is ESTIMATION, not
// exhaustive counting. The Tumour Proportion Score (TPS) is the % of viable tumour cells showing partial
// or complete MEMBRANE staining, at any intensity. It is famously an eyeball estimate (real pathologists
// disagree at the margins), and the therapy decision hangs on which BAND it lands in, not the exact number:
//
//   BEAT 1  SAMPLE. Scan the field. Membrane staining on a TUMOUR cell counts; cytoplasm-only staining
//           does NOT, and stained IMMUNE cells (lymphocytes / macrophages) are excluded from TPS entirely
//           (they belong to CPS). Drop a few high-power reticles to sample the local proportion and
//           calibrate your eye - the field is deliberately too dense to count every cell.
//   BEAT 2  ESTIMATE + CALL. Set your TPS on the banded slider and lock it in. The bands gate the drug:
//           < 1% negative, 1-49% low-positive, >= 50% high-positive. Land the right BAND to pass; the
//           closer to the true value, the better the calibration.
//
// Teaching line: TPS = membrane-positive tumour cells / all tumour cells; exclude cytoplasm and immune
// cells; and the band - not the decimal - is what opens (or closes) single-agent pembrolizumab.
//
// PROTOTYPE: writes NOTHING to State in practice / standalone mode (so it can never corrupt a save).
// Scene key 'PdlRoom'. Registration handled separately (main.ts + DevMenu). If wired into the campaign it
// records a 'pdl1' diagnostic token, exactly like the HER2 IHC room records 'ihc'.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { Audio } from '../systems/audio'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { State } from '../state/GameState'

const CASE_ID = 'pdl1_nsclc' // Priya N. - PD-L1 TPS gates first-line pembrolizumab

// ---- histology palette (LOCAL - the DAB brown + haematoxylin blue the teaching relies on) ----
const HIST = {
  tissue: 0xe9dce6, // pale counterstain wash (field background)
  cyto: 0xf2e7ef, // pale tumour cytoplasm
  nucleus: 0x3a3d82, // haematoxylin-blue tumour nucleus
  membrane: 0x6a3d12, // DAB brown - the membrane rim that COUNTS
  cytofill: 0xc79a6d, // cytoplasm-only brown (the distractor - a fill, not a rim)
  immune: 0x6d6f96, // small immune-cell body (bluish lymphocyte)
  immuneN: 0x2b2d5e, // immune-cell nucleus
  immuneStain: 0x7a4a1e, // stained immune cell (excluded from TPS)
} as const

// ---- scope field-of-view geometry ----
const CX = 246
const CY = 300
const R = 150

// ---- eligibility bands (TPS %) ----
const NEG_MAX = 1 // < 1% = negative
const HIGH_MIN = 50 // >= 50% = high-positive

// ---- right-hand panel ----
const PN = { x: 548, y: 66, w: 396, h: 408 }
const PX = PN.x + 16
const PW = PN.w - 32
const isTouch = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

const MAX_SAMPLES = 4
const RETICLE_R = 34

type Phase = 'sample' | 'estimate' | 'done'
type Band = 'neg' | 'low' | 'high'
type Stain = 'membrane' | 'cyto' | 'none'

interface Cell {
  x: number
  y: number
  r: number
  immune: boolean // immune cell (excluded from TPS) vs tumour cell
  stain: Stain // membrane counts (tumour only); cyto & immune staining do not
  poly: Phaser.Geom.Point[]
  nx: number
  ny: number
  nr: number
}

function bandOf(tps: number): Band {
  if (tps < NEG_MAX) return 'neg'
  if (tps < HIGH_MIN) return 'low'
  return 'high'
}

const BAND_INFO: Record<Band, { title: string; elig: string; color: number }> = {
  neg: { title: 'TPS < 1%  -  PD-L1 negative', elig: 'No single-agent PD-1/PD-L1 indication. Treat with chemotherapy +/- combination immunotherapy by other criteria.', color: 0x9aa0b5 },
  low: { title: 'TPS 1-49%  -  low positive', elig: 'Pembrolizumab PLUS platinum-doublet chemotherapy. Single-agent benefit is modest in this band.', color: 0xe0a23c },
  high: { title: 'TPS >= 50%  -  high positive', elig: 'First-line pembrolizumab MONOTHERAPY - chemotherapy can be spared (KEYNOTE-024).', color: 0x54c878 },
}

export default class PdlRoom extends Phaser.Scene {
  private launch: LaunchData = {}
  private phase: Phase = 'sample'
  private done = false

  // slide model
  private cells: Cell[] = []
  private fieldGfx!: Phaser.GameObjects.Graphics
  private truthTps = 0 // computed from the drawn field (honest reveal)

  // sampling beat
  private samplesLeft = MAX_SAMPLES
  private sampleUi: Phaser.GameObjects.GameObject[] = []
  private sampleCounter?: Phaser.GameObjects.Text

  // estimate beat - banded slider
  private estValue = 25
  private estAttempts = 0
  private sx = 0 // slider track geometry
  private sy = 0
  private sw = 0
  private estGfx?: Phaser.GameObjects.Graphics
  private estHandle?: Phaser.GameObjects.Rectangle
  private estReadout?: Phaser.GameObjects.Text
  private truthMarkerShown = false

  // per-phase UI (destroyed on transition)
  private phaseUi: Phaser.GameObjects.GameObject[] = []
  private feedback!: Phaser.GameObjects.Text
  private slideCaption!: Phaser.GameObjects.Text

  constructor() {
    super('PdlRoom')
  }

  // ================================================================ lifecycle
  create(data?: LaunchData): void {
    this.launch = data ?? {}
    this.phase = 'sample'
    this.done = false
    this.cells = []
    this.samplesLeft = MAX_SAMPLES
    this.sampleUi = []
    this.estValue = 25
    this.estAttempts = 0
    this.truthMarkerShown = false
    this.phaseUi = []

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 22, 'IMMUNOHISTOCHEMISTRY - PD-L1 TUMOUR PROPORTION SCORE', 18, PAL.scrub)
    label(this, GAME_W / 2, 44, 'Estimate the % of tumour cells with membrane staining, then read the eligibility band.', 12, PAL.muted)

    addExitHatch(this, this.launch)

    this.buildSpecimenCard()
    this.buildField()
    this.buildLegend()

    this.feedback = this.add
      .text(CX, CY + R + 30, '', { fontFamily: FONT, fontSize: '12.5px', color: css(PAL.warn), align: 'center', wordWrap: { width: 430 }, lineSpacing: 3 })
      .setOrigin(0.5, 0)
      .setDepth(30)

    this.enterSample()
    this.showIntro()
  }

  private setFeedback(msg: string, color: number = PAL.warn): void {
    this.feedback.setText(msg).setColor(css(color))
  }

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

  // ================================================================ how-to intro (bespoke, no i18n)
  private showIntro(): void {
    const objs: Phaser.GameObjects.GameObject[] = []
    const cw = 640
    const ch = 356
    const cx = GAME_W / 2
    const cy = GAME_H / 2
    const top = cy - ch / 2
    const pad = 30
    const x0 = cx - cw / 2 + pad

    objs.push(this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.85).setOrigin(0).setDepth(500).setInteractive())
    objs.push(this.add.rectangle(cx, cy, cw, ch, PAL.panel).setStrokeStyle(2, PAL.scrub).setDepth(501))
    objs.push(this.add.text(x0, top + pad, 'MOLECULAR PATHOLOGY', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(502))
    objs.push(
      this.add
        .text(x0, top + pad + 20, 'PD-L1 - Tumour Proportion Score', { fontFamily: FONT, fontSize: '22px', color: css(PAL.scrub), fontStyle: 'bold', wordWrap: { width: cw - pad * 2 } })
        .setDepth(502),
    )
    objs.push(this.add.rectangle(x0, top + pad + 58, 120, 2, PAL.scrub).setOrigin(0).setDepth(502))

    const rows: [string, string][] = [
      ['WHY', "Priya's lung tumour may respond to pembrolizumab. Whether she gets it as a single agent, with chemo, or not at all depends on the PD-L1 TPS."],
      ['DO', 'TPS = the % of TUMOUR cells with membrane staining. Cytoplasm-only staining and stained immune cells do NOT count. Sample the field, then estimate the proportion.'],
      ['GOAL', 'Land the right band: < 1% negative, 1-49% low, >= 50% high. >= 50% opens first-line pembrolizumab on its own.'],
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

  // ================================================================ specimen card
  private buildSpecimenCard(): void {
    const x = 96
    const y = 64
    const w = 300
    const h = 74
    this.add.rectangle(x, y, w, h, PAL.panel, 0.9).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(2)
    if (this.textures.exists('portrait_priya')) {
      const img = this.add.image(x + 34, y + h / 2, 'portrait_priya').setDepth(3)
      img.setScale(Math.min(52 / img.width, 62 / img.height))
      this.add.rectangle(x + 34, y + h / 2, 56, 66, PAL.ink, 0.28).setStrokeStyle(1, PAL.line).setDepth(2)
    } else {
      this.add.rectangle(x + 34, y + h / 2, 56, 66, PAL.ink, 0.28).setStrokeStyle(1, PAL.line).setDepth(2)
      this.add.text(x + 34, y + h / 2, 'PN', { fontFamily: FONT, fontSize: '18px', color: css(PAL.muted) }).setOrigin(0.5).setDepth(3)
    }
    this.add.text(x + 68, y + 12, 'SPECIMEN', { fontFamily: FONT, fontSize: '9px', color: css(PAL.antigen) }).setDepth(3)
    this.add.text(x + 68, y + 26, 'Priya N., 63', { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) }).setDepth(3)
    this.add.text(x + 68, y + 46, 'NSCLC adenocarcinoma - PD-L1 22C3 (TPS)', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setDepth(3)
  }

  // ================================================================ the scope field
  private buildField(): void {
    this.add.circle(CX, CY, R + 10, PAL.ink, 1).setStrokeStyle(2, PAL.line).setDepth(3)

    this.makeCells()
    this.fieldGfx = this.add.graphics().setDepth(4)
    const shape = this.make.graphics({ x: 0, y: 0 }, false)
    shape.fillStyle(0xffffff, 1).fillCircle(CX, CY, R)
    this.fieldGfx.setMask(shape.createGeometryMask())
    this.drawField()

    // rim + crosshair ticks + magnification tag
    const g = this.add.graphics().setDepth(6)
    g.lineStyle(6, PAL.ink, 1).strokeCircle(CX, CY, R + 3)
    g.lineStyle(2, PAL.line, 0.9).strokeCircle(CX, CY, R)
    g.lineStyle(1, PAL.line, 0.35)
    for (let a = 0; a < 4; a++) {
      const ang = (a * Math.PI) / 2
      g.lineBetween(CX + Math.cos(ang) * (R - 12), CY + Math.sin(ang) * (R - 12), CX + Math.cos(ang) * R, CY + Math.sin(ang) * R)
    }
    label(this, CX + R - 6, CY - R + 8, '20x', 11, PAL.muted, 1).setDepth(7)
    this.slideCaption = this.add.text(CX, CY + R + 8, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setOrigin(0.5).setDepth(7)
  }

  // Dense tumour field with immune infiltrate. Target TPS ~60% (high band): among tumour cells, ~60%
  // membrane-positive, ~10% cytoplasm-only (excluded), ~30% unstained; plus scattered immune cells,
  // some stained (also excluded). The true TPS is COMPUTED from what is drawn, so the reveal is honest.
  private makeCells(): void {
    const out: Cell[] = []
    const step = 21
    for (let gx = CX - R; gx <= CX + R; gx += step) {
      for (let gy = CY - R; gy <= CY + R; gy += step) {
        const jx = gx + Phaser.Math.Between(-step / 3, step / 3)
        const jy = gy + Phaser.Math.Between(-step / 3, step / 3)
        if (Math.hypot(jx - CX, jy - CY) > R - 4) continue
        const immune = Math.random() < 0.24
        if (immune) {
          const r = Phaser.Math.Between(6, 8)
          out.push({ x: jx, y: jy, r, immune: true, stain: Math.random() < 0.4 ? 'membrane' : 'none', poly: this.blobPoly(jx, jy, r), nx: 0, ny: 0, nr: r * 0.72 })
        } else {
          const roll = Math.random()
          const stain: Stain = roll < 0.6 ? 'membrane' : roll < 0.7 ? 'cyto' : 'none'
          const r = Phaser.Math.Between(12, 15)
          out.push({ x: jx, y: jy, r, immune: false, stain, poly: this.blobPoly(jx, jy, r), nx: Phaser.Math.Between(-2, 2), ny: Phaser.Math.Between(-2, 2), nr: r * 0.6 })
        }
      }
    }
    this.cells = out
    const tumour = out.filter((c) => !c.immune)
    const mem = tumour.filter((c) => c.stain === 'membrane').length
    this.truthTps = Math.round((mem / Math.max(1, tumour.length)) * 100)
  }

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

  private drawField(): void {
    const g = this.fieldGfx
    g.clear()
    g.fillStyle(HIST.tissue, 1).fillCircle(CX, CY, R)
    for (const c of this.cells) {
      if (c.immune) {
        // small lymphocyte / macrophage - stained ones are a DISTRACTOR (excluded from TPS)
        g.fillStyle(c.stain === 'membrane' ? HIST.immuneStain : HIST.immune, 0.9).fillPoints(c.poly, true)
        g.fillStyle(HIST.immuneN, 0.95).fillCircle(c.x, c.y, c.nr)
        continue
      }
      // tumour cytoplasm
      g.fillStyle(HIST.cyto, 1).fillPoints(c.poly, true)
      // cytoplasm-only staining (a FILL, not a rim) - does NOT count for TPS
      if (c.stain === 'cyto') g.fillStyle(HIST.cytofill, 0.7).fillPoints(c.poly, true)
      // membrane staining (the rim) - the only thing that COUNTS
      if (c.stain === 'membrane') g.lineStyle(3.2, HIST.membrane, 1).strokePoints(c.poly, true, true)
      // haematoxylin nucleus
      g.fillStyle(HIST.nucleus, 0.92).fillEllipse(c.x + c.nx, c.y + c.ny, c.nr * 1.1, c.nr * 1.35)
    }
  }

  // ================================================================ legend (persistent)
  // Sits in the empty column between the scope (right edge ~400) and the panel (x 548) - so it never
  // collides with the feedback line under the scope.
  private buildLegend(): void {
    const lx = 410
    this.add.text(lx, 176, 'WHAT COUNTS', { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) }).setDepth(7)
    const items: [number, 'ring' | 'fill' | 'dot', string][] = [
      [HIST.membrane, 'ring', 'membrane+\ntumour = COUNTS'],
      [HIST.cytofill, 'fill', 'cytoplasm only\n= excluded'],
      [HIST.immuneStain, 'dot', 'immune cell\n= excluded'],
    ]
    let yy = 202
    for (const [col, shape, text] of items) {
      const g = this.add.graphics().setDepth(7)
      if (shape === 'ring') g.lineStyle(2.6, col, 1).strokeCircle(lx + 6, yy + 9, 7)
      else if (shape === 'fill') g.fillStyle(col, 0.85).fillCircle(lx + 6, yy + 9, 7)
      else g.fillStyle(col, 0.95).fillCircle(lx + 6, yy + 9, 4.5)
      this.add.text(lx + 22, yy, text, { fontFamily: FONT, fontSize: '10.5px', color: css(PAL.muted), lineSpacing: 2 }).setDepth(7)
      yy += 40
    }
  }

  // ================================================================ BEAT 1 - sample
  private enterSample(): void {
    this.phase = 'sample'
    this.clearPhaseUi()
    this.slideCaption.setText('Scan the field - sample a few high-power spots')
    this.panelBg('BEAT 1  -  SAMPLE THE FIELD')
    this.keep(
      this.add
        .text(PX, PN.y + 40, 'TPS = tumour cells with MEMBRANE staining, divided by ALL tumour cells. Cytoplasm-only staining does not count, and stained immune cells are excluded entirely.', {
          fontFamily: FONT,
          fontSize: '13px',
          color: css(PAL.cream),
          wordWrap: { width: PW },
          lineSpacing: 4,
        })
        .setDepth(2),
    )
    this.keep(
      this.add
        .text(PX, PN.y + 132, 'Click inside the scope to drop a high-power reticle. Each one reports the local proportion so you can calibrate your eye - the slide is too dense to count every cell.', {
          fontFamily: FONT,
          fontSize: '13px',
          color: css(PAL.muted),
          wordWrap: { width: PW },
          lineSpacing: 4,
        })
        .setDepth(2),
    )
    this.sampleCounter = this.keep(this.add.text(PX, PN.y + 216, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setDepth(2))
    this.updateSampleCounter()

    // click-to-sample on the field
    const hit = this.keep(this.add.circle(CX, CY, R, 0xffffff, 0.001).setDepth(20).setInteractive({ useHandCursor: true }))
    hit.on('pointerdown', (p: Phaser.Input.Pointer) => this.dropReticle(p.worldX, p.worldY))

    const next = new Button(this, {
      x: PN.x + PN.w / 2,
      y: PN.y + PN.h - 44,
      w: PN.w - 40,
      h: 44,
      label: 'Estimate the whole slide ▸',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.enterEstimate(),
    })
    next.setDepth(3)
    this.keep(next)

    this.setFeedback('Sample a few representative spots, then estimate the proportion across the whole slide.', PAL.muted)
  }

  private updateSampleCounter(): void {
    this.sampleCounter?.setText(`High-power reticles left: ${this.samplesLeft} / ${MAX_SAMPLES}`)
  }

  private dropReticle(px: number, py: number): void {
    if (this.phase !== 'sample') return
    if (Math.hypot(px - CX, py - CY) > R - 6) return
    if (this.samplesLeft <= 0) {
      this.setFeedback('No reticles left - go ahead and estimate the whole slide.', PAL.warn)
      return
    }
    this.samplesLeft--
    this.updateSampleCounter()
    Audio.sfx('click')

    // tally the cells under the reticle
    const inside = this.cells.filter((c) => Math.hypot(c.x - px, c.y - py) <= RETICLE_R)
    const tumour = inside.filter((c) => !c.immune)
    const mem = tumour.filter((c) => c.stain === 'membrane').length
    const pct = tumour.length ? Math.round((mem / tumour.length) * 100) : 0

    const ring = this.add.circle(px, py, RETICLE_R, 0x000000, 0).setStrokeStyle(2, PAL.antigen, 0.95).setDepth(21)
    this.sampleUi.push(ring)
    this.phaseUi.push(ring)
    this.tweens.add({ targets: ring, scale: { from: 1.3, to: 1 }, duration: 200, ease: 'Back.out' })

    // callout - clamp to keep it on-screen
    const bx = Phaser.Math.Clamp(px, CX - R + 40, CX + R - 40)
    const by = py < CY ? py + RETICLE_R + 6 : py - RETICLE_R - 34
    const box = this.add.rectangle(bx, by, 128, 30, PAL.ink, 0.92).setStrokeStyle(1, PAL.antigen).setDepth(22)
    const txt = this.add
      .text(bx, by, tumour.length ? `~ ${pct}%   (${mem}/${tumour.length} tumour)` : 'no tumour cells here', { fontFamily: FONT, fontSize: '11px', color: css(PAL.cream), align: 'center' })
      .setOrigin(0.5)
      .setDepth(23)
    this.phaseUi.push(box, txt)

    if (tumour.length) this.setFeedback(`This field: ${mem} of ${tumour.length} tumour cells are membrane-positive (~${pct}%). Cytoplasm-only and immune cells were excluded.`, PAL.good)
    else this.setFeedback('That spot is mostly stroma - no scorable tumour. Sample a tumour-rich area.', PAL.warn)
  }

  // ================================================================ BEAT 2 - estimate + call
  private enterEstimate(): void {
    this.phase = 'estimate'
    this.clearPhaseUi()
    this.truthMarkerShown = false
    this.slideCaption.setText('Estimate the tumour proportion score')
    this.panelBg('BEAT 2  -  ESTIMATE THE TPS')
    this.keep(
      this.add
        .text(PX, PN.y + 40, 'Across the WHOLE slide, what proportion of tumour cells show membrane staining? Drag the slider (or use the arrow keys), then lock it in.', {
          fontFamily: FONT,
          fontSize: '13px',
          color: css(PAL.cream),
          wordWrap: { width: PW },
          lineSpacing: 4,
        })
        .setDepth(2),
    )

    // slider geometry
    this.sx = PX + 10
    this.sy = PN.y + 150
    this.sw = PW - 20

    this.estGfx = this.keep(this.add.graphics().setDepth(2))

    // band labels above the track
    this.keep(this.add.text(this.sx, this.sy - 34, 'NEG', { fontFamily: FONT, fontSize: '10px', color: css(BAND_INFO.neg.color) }).setDepth(3))
    this.keep(this.add.text(this.sx + this.sw * (HIGH_MIN / 100) * 0.5, this.sy - 34, 'LOW  1-49%', { fontFamily: FONT, fontSize: '10px', color: css(BAND_INFO.low.color) }).setOrigin(0.5, 0).setDepth(3))
    this.keep(this.add.text(this.sx + this.sw * (HIGH_MIN / 100 + (1 - HIGH_MIN / 100) / 2), this.sy - 34, 'HIGH  >= 50%', { fontFamily: FONT, fontSize: '10px', color: css(BAND_INFO.high.color) }).setOrigin(0.5, 0).setDepth(3))

    // draggable handle (on touch the 14x30 handle gets a 60x60 grab pad; the visual stays slim)
    const touch = isTouch()
    const handleHit = touch ? { hitArea: new Phaser.Geom.Rectangle(-23, -15, 60, 60), hitAreaCallback: Phaser.Geom.Rectangle.Contains } : {}
    this.estHandle = this.keep(
      this.add.rectangle(this.sx + (this.estValue / 100) * this.sw, this.sy + 6, 14, 30, PAL.cream).setStrokeStyle(2, PAL.ink).setDepth(5).setInteractive({ ...handleHit, useHandCursor: true, draggable: true }),
    )
    this.input.setDraggable(this.estHandle)
    this.estHandle.on('drag', (_p: Phaser.Input.Pointer, dragX: number) => {
      this.estValue = Math.round(Phaser.Math.Clamp(((dragX - this.sx) / this.sw) * 100, 0, 100))
      this.drawEstimate()
    })

    // click-the-track to jump
    const track = this.keep(this.add.rectangle(this.sx, this.sy, this.sw, touch ? 60 : 28, 0xffffff, 0.001).setOrigin(0, 0.5).setDepth(4).setInteractive({ useHandCursor: true }))
    track.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.estValue = Math.round(Phaser.Math.Clamp(((p.worldX - this.sx) / this.sw) * 100, 0, 100))
      this.drawEstimate()
    })

    // keyboard nudge
    this.input.keyboard?.on('keydown-LEFT', this.nudgeDown, this)
    this.input.keyboard?.on('keydown-RIGHT', this.nudgeUp, this)

    this.estReadout = this.keep(this.add.text(PX, this.sy + 44, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), wordWrap: { width: PW }, lineSpacing: 4 }).setDepth(3))

    const lock = new Button(this, {
      x: PN.x + PN.w / 2,
      y: PN.y + PN.h - 44,
      w: PN.w - 40,
      h: 44,
      label: 'Lock in estimate ▸',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.lockIn(),
    })
    lock.setDepth(3)
    this.keep(lock)

    this.drawEstimate()
    this.setFeedback('The band is what matters clinically - land it, and the closer to the true value the better.', PAL.muted)
  }

  private nudgeDown(): void {
    if (this.phase !== 'estimate') return
    this.estValue = Math.max(0, this.estValue - 1)
    this.drawEstimate()
  }

  private nudgeUp(): void {
    if (this.phase !== 'estimate') return
    this.estValue = Math.min(100, this.estValue + 1)
    this.drawEstimate()
  }

  private drawEstimate(): void {
    if (!this.estGfx) return
    const g = this.estGfx
    g.clear()
    // zones
    const zoneX = (pct: number): number => this.sx + (pct / 100) * this.sw
    g.fillStyle(PAL.ink, 1).fillRoundedRect(this.sx, this.sy - 6, this.sw, 12, 4)
    g.fillStyle(BAND_INFO.neg.color, 0.5).fillRect(this.sx, this.sy - 6, (NEG_MAX / 100) * this.sw, 12)
    g.fillStyle(BAND_INFO.low.color, 0.35).fillRect(zoneX(NEG_MAX), this.sy - 6, ((HIGH_MIN - NEG_MAX) / 100) * this.sw, 12)
    g.fillStyle(BAND_INFO.high.color, 0.35).fillRect(zoneX(HIGH_MIN), this.sy - 6, ((100 - HIGH_MIN) / 100) * this.sw, 12)
    // boundary ticks at 1% and 50%
    g.lineStyle(2, PAL.cream, 0.9)
    g.lineBetween(zoneX(HIGH_MIN), this.sy - 12, zoneX(HIGH_MIN), this.sy + 12)
    g.lineStyle(1, PAL.line, 0.9).strokeRoundedRect(this.sx, this.sy - 6, this.sw, 12, 4)
    // true marker (revealed after a correct call or as progressive help)
    if (this.truthMarkerShown) {
      g.lineStyle(3, PAL.antigen, 1)
      g.lineBetween(zoneX(this.truthTps), this.sy - 20, zoneX(this.truthTps), this.sy + 20)
    }
    // handle follows value
    if (this.estHandle) this.estHandle.x = zoneX(this.estValue)

    const b = bandOf(this.estValue)
    if (this.estReadout) this.estReadout.setText(`Your estimate: ${this.estValue}%   ->   ${BAND_INFO[b].title}\n${BAND_INFO[b].elig}`).setColor(css(BAND_INFO[b].color))
  }

  private lockIn(): void {
    if (this.phase !== 'estimate' || this.done) return
    this.estAttempts++
    const guessBand = bandOf(this.estValue)
    const trueBand = bandOf(this.truthTps)
    if (guessBand === trueBand) {
      this.win()
      return
    }
    // wrong band - coach by direction, and reveal the true value as progressive help after two misses
    Audio.sfx('lose')
    this.cameras.main.shake(120, 0.003)
    const low = this.estValue < this.truthTps
    let msg: string
    if (low) msg = 'You under-called. Partial membrane rims still count, and even faint ones count - you are probably missing positives. Estimate higher.'
    else msg = 'You over-called. Remember cytoplasm-only staining and stained immune cells do NOT count toward TPS - do not let the brown fool you. Estimate lower.'
    if (this.estAttempts >= 2) {
      this.truthMarkerShown = true
      this.drawEstimate()
      msg += `  (The true TPS is ${this.truthTps}% - marked on the track.)`
    }
    this.setFeedback(msg, PAL.bad)
  }

  // ================================================================ win
  private win(): void {
    if (this.done) return
    this.done = true
    this.phase = 'done'
    Audio.sfx('win')
    this.truthMarkerShown = true
    this.drawEstimate()

    if (!isPractice(this.launch)) {
      const c = State.case(CASE_ID)
      if (!c.roomsCleared.includes('pdl1')) c.roomsCleared.push('pdl1')
      State.save()
    }

    const band = bandOf(this.truthTps)
    const info = BAND_INFO[band]
    const close = Math.abs(this.estValue - this.truthTps) <= 10
    const calib = close ? `Your estimate of ${this.estValue}% was within 10 points of the true ${this.truthTps}% - well calibrated.` : `You called the band correctly. Your ${this.estValue}% vs the true ${this.truthTps}% - the band is what drives the decision, but keep tightening the estimate.`

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(600).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(601)
    const bg = this.add.rectangle(0, 0, 700, 372, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -162, 'MOLECULAR PATHOLOGY RESULT', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -136, `PD-L1 ${info.title}`, { fontFamily: FONT, fontSize: '21px', color: css(info.color) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -104,
        `${calib}\n\n${info.elig}\n\n` +
          'The score is only membrane staining on tumour cells: cytoplasmic blush and PD-L1-positive immune cells (which belong to the CPS, not the TPS) are excluded. ' +
          'TPS is an eyeball estimate and observers genuinely disagree near the cut-points - which is why the 1% and 50% thresholds, not the exact decimal, are what you defend.\n\n' +
          'Real-world grounding: at TPS >= 50%, first-line single-agent pembrolizumab outperformed chemotherapy (KEYNOTE-024), so a high score can spare Priya cytotoxic chemo up front.',
        { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: 636 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 158, w: 210, h: 44, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(602)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 158,
      w: 210,
      h: 44,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, `PD-L1 TPS ${this.truthTps}% (${band === 'high' ? 'high' : band === 'low' ? 'low positive' : 'negative'}). ${band === 'high' ? 'First-line pembrolizumab monotherapy is on the table.' : 'Eligibility band recorded.'} ✓`),
    }).setDepth(602)
  }

  // ================================================================ headless test hook
  public autoWinForTest(): void {
    this.done = false
    if (this.phase === 'sample') this.enterEstimate()
    this.estValue = this.truthTps // land the exact true band
    this.drawEstimate()
    this.lockIn()
  }
}
