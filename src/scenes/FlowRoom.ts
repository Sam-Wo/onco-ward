// Flow cytometry - CD19 gating (diagnostic prototype). The player runs a two-step flow-cytometry
// diagnostic on a B-ALL sample and confirms the leukemic blasts are CD19+ B-lymphoblasts - the antigen
// CAR-T will target. This is the "draw the selection" archetype: on each scatter dot-plot you click-drag
// a rectangular GATE around a cell population and confirm it.
//
//   STEP 1  FSC-A (size) x SSC-A (granularity). Three clouds settle in: grey debris (bottom-left),
//           teal mature lymphocytes (mid), magenta BLASTS (higher FSC, a distinct cluster). Gate the
//           blasts. Only gated events pass to step 2.
//   STEP 2  The gated events re-plot on CD19 x CD10 with a quadrant crosshair. The blasts sit CD19+
//           CD10+ (upper-right); a few normal cells scatter elsewhere. Gate the CD19+ CD10+ cluster.
//
// WIN when BOTH gates capture the target cleanly: recovery >= 80% of blasts AND purity >= 85% (few
// non-blasts inside). Too loose grabs normals (purity drops); too tight misses blasts (recovery drops) -
// either way you get a hint and redraw.
//
// PROTOTYPE: writes NOTHING to State. Standalone scene; registration handled separately.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { Audio } from '../systems/audio'
import { isPractice, leaveRoom, exitLabel, type LaunchData } from '../systems/practice'
import { State } from '../state/GameState'

// ---- plot geometry (left) + info panel (right) --------------------------------------------------
const PLOT = { x: 72, y: 120, w: 372, h: 340 }
const PANEL = { x: 496, w: 440 }
const PX0 = PANEL.x + 16 // panel content left
const WRAP = PANEL.w - 40 // panel text wrap width

// win thresholds
const MIN_RECOVERY = 0.8 // >= 80% of blasts must land inside the gate
const MIN_PURITY = 0.85 // >= 85% of gated events must be blasts (few normals inside)

type Cat = 'debris' | 'lymph' | 'blast'
type Rect = { x: number; y: number; w: number; h: number }

interface Dot {
  cat: Cat
  blast: boolean
  p1: { x: number; y: number } // FSC/SSC in data space [0,1]
  p2: { x: number; y: number } // CD19/CD10 in data space [0,1]
  base: { x: number; y: number } // settled screen position for the current step
  phase: number // jitter phase offset (dots are alive - they shimmer)
  spd: number // jitter speed
  moving: boolean // true while a settle/transition tween drives position (jitter paused)
  gated1: boolean // passed step-1 gate (carried into step 2)
  obj: Phaser.GameObjects.Arc
}

export default class FlowRoom extends Phaser.Scene {
  private launch: LaunchData = {}

  private dots: Dot[] = []
  private totalBlasts = 0
  private step: 1 | 2 = 1
  private playing = false
  private done = false

  // gate drawing
  private gate: Rect | null = null
  private dragging = false
  private dragStart = { x: 0, y: 0 }
  private gateGfx!: Phaser.GameObjects.Graphics
  private gateTag!: Phaser.GameObjects.Text
  private xoverGfx!: Phaser.GameObjects.Graphics // step-2 quadrant crosshair

  // panel widgets
  private stepBadge!: Phaser.GameObjects.Text
  private stepTitle!: Phaser.GameObjects.Text
  private instr!: Phaser.GameObjects.Text
  private readoutMain!: Phaser.GameObjects.Text
  private readoutSub!: Phaser.GameObjects.Text
  private hint!: Phaser.GameObjects.Text
  private legendTexts: Phaser.GameObjects.Text[] = []
  private legendSwatches: Phaser.GameObjects.Arc[] = []
  private axisX!: Phaser.GameObjects.Text
  private axisY!: Phaser.GameObjects.Text
  private confirmBtn!: Button

  constructor() {
    super('FlowRoom')
  }

  // ================================================================ lifecycle
  create(data?: LaunchData): void {
    this.launch = data ?? {}
    // reset (scenes are reused across restarts)
    this.dots = []
    this.totalBlasts = 0
    this.step = 1
    this.playing = false
    this.done = false
    this.gate = null
    this.dragging = false
    this.legendTexts = []
    this.legendSwatches = []

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    // header
    label(this, GAME_W / 2, 30, 'FLOW CYTOMETRY - CD19 GATING (B-ALL DIAGNOSTIC)', 18, PAL.scrub)
    label(this, GAME_W / 2, 52, 'Draw a gate around a cell population, then confirm. Two plots confirm the blasts are CD19+.', 12, PAL.muted)

    // persistent quit (top-left)
    new Button(this, {
      x: 96,
      y: 26,
      w: 170,
      h: 30,
      label: exitLabel(this.launch),
      color: PAL.panel,
      textColor: PAL.muted,
      onClick: () => leaveRoom(this, this.launch),
    }).setDepth(300)

    this.buildPlot()
    this.buildDots()
    this.buildPanel()
    this.setupInput()
    this.refreshStepUi()
    this.showIntro()
  }

  // ================================================================ plot + dots
  private buildPlot(): void {
    this.add.rectangle(PLOT.x, PLOT.y, PLOT.w, PLOT.h, PAL.panel, 0.4).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(1)
    // faint quartile grid
    const g = this.add.graphics().setDepth(1)
    g.lineStyle(1, PAL.line, 0.28)
    for (let i = 1; i <= 3; i++) {
      const gx = PLOT.x + (PLOT.w * i) / 4
      const gy = PLOT.y + (PLOT.h * i) / 4
      g.lineBetween(gx, PLOT.y, gx, PLOT.y + PLOT.h)
      g.lineBetween(PLOT.x, gy, PLOT.x + PLOT.w, gy)
    }
    // axis ends
    label(this, PLOT.x + 4, PLOT.y + PLOT.h + 6, 'low', 10, PAL.muted, 0)
    label(this, PLOT.x + PLOT.w - 4, PLOT.y + PLOT.h + 6, 'high', 10, PAL.muted, 1)
    this.axisX = this.add.text(PLOT.x + PLOT.w / 2, PLOT.y + PLOT.h + 20, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0.5)
    this.axisY = this.add.text(PLOT.x - 30, PLOT.y + PLOT.h / 2, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0.5).setAngle(-90)

    this.xoverGfx = this.add.graphics().setDepth(3) // step-2 quadrant crosshair (drawn later)
    this.gateGfx = this.add.graphics().setDepth(20)
    this.gateTag = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.ink), backgroundColor: css(PAL.cream), padding: { x: 5, y: 2 } }).setOrigin(0, 1).setDepth(21).setVisible(false)
  }

  private colorFor(cat: Cat): number {
    return cat === 'blast' ? PAL.tumor : cat === 'lymph' ? PAL.scrub : PAL.muted
  }

  // Build the three clouds. Bands are CLAMPED so the clusters stay separated: a clean gate is possible,
  // but a loose one crosses into the neighbours (purity drops) and a tight one clips the blasts (recovery
  // drops). Each dot also carries a pre-computed CD19/CD10 position for the step-2 re-plot.
  private buildDots(): void {
    const make = (
      cat: Cat,
      n: number,
      f: { m: number; sd: number; lo: number; hi: number },
      s: { m: number; sd: number; lo: number; hi: number },
      p2: (i: number) => { x: number; y: number },
    ): void => {
      for (let i = 0; i < n; i++) {
        const p1 = { x: this.blob(f.m, f.sd, f.lo, f.hi), y: this.blob(s.m, s.sd, s.lo, s.hi) }
        const scr = { x: this.px(p1.x), y: this.py(p1.y) }
        const obj = this.add.circle(scr.x, scr.y, cat === 'debris' ? 2.4 : 3.2, this.colorFor(cat), 0.92).setDepth(5).setScale(0)
        this.tweens.add({ targets: obj, scale: 1, duration: 260, delay: Phaser.Math.Between(0, 520), ease: 'Back.out' })
        this.dots.push({
          cat,
          blast: cat === 'blast',
          p1,
          p2: p2(i),
          base: scr,
          phase: Phaser.Math.FloatBetween(0, Math.PI * 2),
          spd: Phaser.Math.FloatBetween(1.4, 2.6),
          moving: false,
          gated1: false,
          obj,
        })
      }
    }

    // debris - low FSC / low SSC, scatters low-CD19 in step 2
    make('debris', 46, { m: 0.12, sd: 0.045, lo: 0.04, hi: 0.24 }, { m: 0.12, sd: 0.05, lo: 0.04, hi: 0.26 }, () => ({
      x: this.blob(0.16, 0.06, 0.04, 0.34),
      y: this.blob(0.5, 0.13, 0.2, 0.78),
    }))
    // mature lymphocytes - mid FSC. In step 2 they split into CD19- T-cells (lower-left) and
    // CD19+ CD10- mature B-cells (lower-right) - both CD10-negative, so neither is a blast.
    make('lymph', 72, { m: 0.4, sd: 0.05, lo: 0.26, hi: 0.53 }, { m: 0.29, sd: 0.06, lo: 0.16, hi: 0.44 }, () =>
      Math.random() < 0.55
        ? { x: this.blob(0.2, 0.06, 0.06, 0.36), y: this.blob(0.2, 0.06, 0.06, 0.36) } // T-cell
        : { x: this.blob(0.74, 0.05, 0.6, 0.88), y: this.blob(0.2, 0.06, 0.06, 0.34) }, // mature B
    )
    // BLASTS - higher FSC, distinct cluster; CD19+ CD10+ in step 2 (upper-right)
    make('blast', 92, { m: 0.7, sd: 0.05, lo: 0.58, hi: 0.84 }, { m: 0.4, sd: 0.06, lo: 0.24, hi: 0.58 }, () => ({
      x: this.blob(0.76, 0.05, 0.62, 0.9),
      y: this.blob(0.72, 0.05, 0.58, 0.88),
    }))

    this.totalBlasts = this.dots.filter((d) => d.blast).length
  }

  // approximate gaussian (sum of uniforms) clamped to a band - keeps clouds tight and separated
  private blob(mean: number, sd: number, lo: number, hi: number): number {
    const g = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5
    return Phaser.Math.Clamp(mean + g * sd * 1.6, lo, hi)
  }

  private px(fx: number): number {
    return PLOT.x + fx * PLOT.w
  }
  private py(fy: number): number {
    return PLOT.y + PLOT.h - fy * PLOT.h
  }
  private inRect(x: number, y: number, r: Rect): boolean {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h
  }

  // ================================================================ right panel
  private buildPanel(): void {
    this.add.rectangle(PANEL.x, PLOT.y, PANEL.w, PLOT.h, PAL.panel, 0.25).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(1)

    this.stepBadge = this.add.text(PX0, PLOT.y + 14, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(2)
    this.stepTitle = this.add.text(PX0, PLOT.y + 32, '', { fontFamily: FONT, fontSize: '19px', color: css(PAL.tumor), fontStyle: 'bold', wordWrap: { width: WRAP } }).setDepth(2)
    this.instr = this.add.text(PX0, PLOT.y + 66, '', { fontFamily: FONT, fontSize: '13.5px', color: css(PAL.cream), wordWrap: { width: WRAP }, lineSpacing: 4 }).setDepth(2)

    // legend (rebuilt per step in refreshStepUi)
    for (let i = 0; i < 3; i++) {
      const ly = PLOT.y + 150 + i * 22
      this.legendSwatches.push(this.add.circle(PX0 + 6, ly, 5, PAL.muted).setDepth(2).setVisible(false))
      this.legendTexts.push(this.add.text(PX0 + 20, ly, '', { fontFamily: FONT, fontSize: '12.5px', color: css(PAL.cream) }).setOrigin(0, 0.5).setDepth(2).setVisible(false))
    }

    // live readout
    this.add.rectangle(PANEL.x + 12, PLOT.y + 224, PANEL.w - 24, 58, PAL.ink, 0.6).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(1)
    this.readoutMain = this.add.text(PX0, PLOT.y + 234, '', { fontFamily: FONT, fontSize: '20px', color: css(PAL.antigen), fontStyle: 'bold' }).setDepth(2)
    this.readoutSub = this.add.text(PX0, PLOT.y + 260, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) }).setDepth(2)

    this.hint = this.add.text(PX0, PLOT.y + 296, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.warn), wordWrap: { width: WRAP }, lineSpacing: 3 }).setDepth(2)

    this.confirmBtn = new Button(this, {
      x: PANEL.x + PANEL.w / 2,
      y: PLOT.y + PLOT.h - 22,
      w: 240,
      h: 42,
      label: 'Confirm gate',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.confirm(),
    })
    this.confirmBtn.setDepth(2).setDisabled(true)
  }

  // set all per-step text/legend/axes
  private refreshStepUi(): void {
    if (this.step === 1) {
      this.axisX.setText('FSC-A  (cell size)')
      this.axisY.setText('SSC-A  (granularity)')
      this.stepBadge.setText('STEP 1 OF 2  -  SCATTER')
      this.stepTitle.setText('Gate the blast population')
      this.instr.setText('Leukemic blasts are larger than mature lymphocytes, so they sit at higher FSC as a distinct magenta cluster. Click-drag a box around them; only gated events go to the CD19/CD10 plot.')
      this.setLegend([
        [PAL.tumor, 'Leukemic blasts  (target)'],
        [PAL.scrub, 'Mature lymphocytes'],
        [PAL.muted, 'Debris'],
      ])
    } else {
      this.axisX.setText('CD19  (B-lineage)')
      this.axisY.setText('CD10  (CALLA)')
      this.stepBadge.setText('STEP 2 OF 2  -  IMMUNOPHENOTYPE')
      this.stepTitle.setText('Gate the CD19+ CD10+ blasts')
      this.instr.setText('The gated events re-plot on CD19 vs CD10. B-lymphoblasts are CD19+ CD10+ (upper-right quadrant). Gate that cluster; leave the CD10-negative normal cells out.')
      this.setLegend([
        [PAL.tumor, 'CD19+ CD10+ blasts  (upper-right)'],
        [PAL.scrub, 'Normal lymphocytes  (other quadrants)'],
        [PAL.muted, 'Debris'],
      ])
    }
    this.hint.setText('')
    this.updateReadout()
  }

  private setLegend(rows: Array<[number, string]>): void {
    for (let i = 0; i < 3; i++) {
      const row = rows[i]
      const on = !!row
      this.legendSwatches[i].setVisible(on)
      this.legendTexts[i].setVisible(on)
      if (row) {
        this.legendSwatches[i].setFillStyle(row[0])
        this.legendTexts[i].setText(row[1])
      }
    }
  }

  // ================================================================ input
  private setupInput(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      Audio.unlock()
      if (!this.playing || this.done) return
      if (!this.inRect(p.x, p.y, PLOT)) return
      this.dragging = true
      this.dragStart = { x: this.clampX(p.x), y: this.clampY(p.y) }
      this.gate = { x: this.dragStart.x, y: this.dragStart.y, w: 0, h: 0 }
    })

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.dragging) return
      this.gate = this.norm(this.dragStart.x, this.dragStart.y, this.clampX(p.x), this.clampY(p.y))
    })

    this.input.on('pointerup', () => {
      if (!this.dragging) return
      this.dragging = false
      // discard a stray click (no real box drawn)
      if (!this.gate || this.gate.w < 14 || this.gate.h < 14) {
        this.gate = null
        this.gateTag.setVisible(false)
      }
      this.confirmBtn.setDisabled(!this.gate)
      this.updateReadout()
    })
  }

  private clampX(x: number): number {
    return Phaser.Math.Clamp(x, PLOT.x, PLOT.x + PLOT.w)
  }
  private clampY(y: number): number {
    return Phaser.Math.Clamp(y, PLOT.y, PLOT.y + PLOT.h)
  }
  private norm(ax: number, ay: number, bx: number, by: number): Rect {
    return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) }
  }

  // dots currently eligible for gating (step 1: all; step 2: only those carried through gate 1)
  private activeDots(): Dot[] {
    return this.step === 1 ? this.dots : this.dots.filter((d) => d.gated1)
  }

  // logical (settled, un-jittered) screen position of a dot in the current step - used for gating so the
  // maths is stable regardless of the shimmer/settle animation.
  private logical(d: Dot): { x: number; y: number } {
    const p = this.step === 1 ? d.p1 : d.p2
    return { x: this.px(p.x), y: this.py(p.y) }
  }

  private tally(gate: Rect): { inGate: number; blastsIn: number; recovery: number; purity: number } {
    let inGate = 0
    let blastsIn = 0
    for (const d of this.activeDots()) {
      const l = this.logical(d)
      if (this.inRect(l.x, l.y, gate)) {
        inGate++
        if (d.blast) blastsIn++
      }
    }
    return {
      inGate,
      blastsIn,
      recovery: this.totalBlasts ? blastsIn / this.totalBlasts : 0,
      purity: inGate ? blastsIn / inGate : 0,
    }
  }

  private updateReadout(): void {
    if (!this.gate) {
      this.readoutMain.setText('Draw a gate to begin')
      this.readoutSub.setText('click-drag a box on the plot')
      return
    }
    const t = this.tally(this.gate)
    if (this.step === 1) {
      this.readoutMain.setText(`events in gate: ${t.inGate}`)
      this.readoutSub.setText(`${Math.round(t.recovery * 100)}% of blasts  ·  ${Math.round(t.purity * 100)}% pure`)
    } else {
      this.readoutMain.setText(`CD19+ B-lymphoblasts: ${Math.round(t.purity * 100)}%`)
      this.readoutSub.setText(`${t.inGate} events gated  ·  ${Math.round(t.recovery * 100)}% of blasts recovered`)
    }
  }

  // ================================================================ confirm / evaluate
  private confirm(): void {
    if (!this.playing || this.done || !this.gate) return
    const t = this.tally(this.gate)

    // shared quality gate: too tight (misses blasts) or too loose (grabs normals)
    if (t.recovery < MIN_RECOVERY) {
      this.badGate('Gate is too tight - it is clipping blasts (recovery ' + Math.round(t.recovery * 100) + '%). Widen it to enclose the whole cluster.')
      return
    }
    if (t.purity < MIN_PURITY) {
      this.badGate('Gate is too loose - it is grabbing ' + (this.step === 1 ? 'normal lymphocytes' : 'CD10-negative normal cells') + ' (purity ' + Math.round(t.purity * 100) + '%). Tighten onto the blasts.')
      return
    }

    if (this.step === 1) {
      Audio.sfx('bind')
      this.goToStep2()
    } else {
      this.win()
    }
  }

  private badGate(msg: string): void {
    Audio.sfx('lose')
    this.hint.setText(msg).setColor(css(PAL.warn))
    this.cameras.main.shake(140, 0.004)
  }

  private goToStep2(): void {
    Audio.sfx('confirm')
    // mark carried events, then fade the rest out and re-plot the survivors on CD19 / CD10
    for (const d of this.activeDots()) {
      const l = this.logical(d)
      d.gated1 = this.inRect(l.x, l.y, this.gate!)
    }
    for (const d of this.dots) {
      if (d.gated1) {
        d.moving = true
        const target = { x: this.px(d.p2.x), y: this.py(d.p2.y) }
        this.tweens.add({
          targets: d.obj,
          x: target.x,
          y: target.y,
          duration: 620,
          delay: Phaser.Math.Between(0, 220),
          ease: 'Cubic.inOut',
          onComplete: () => {
            d.base = target
            d.moving = false
          },
        })
      } else {
        d.moving = true // excluded from the jitter loop for good (its Arc is about to be destroyed)
        this.tweens.add({ targets: d.obj, scale: 0, alpha: 0, duration: 320, onComplete: () => d.obj.destroy() })
      }
    }

    this.step = 2
    this.gate = null
    this.gateTag.setVisible(false)
    this.confirmBtn.setDisabled(true)
    this.drawCrosshair()
    this.refreshStepUi()
    this.banner('STEP 2 - Confirm CD19+ CD10+ on the gated cells', PAL.tumor)
  }

  // quadrant crosshair + quadrant labels for the CD19/CD10 plot
  private drawCrosshair(): void {
    const g = this.xoverGfx
    g.clear()
    const cx = this.px(0.5)
    const cy = this.py(0.5)
    g.lineStyle(1.5, PAL.line, 0.8)
    g.lineBetween(cx, PLOT.y, cx, PLOT.y + PLOT.h)
    g.lineBetween(PLOT.x, cy, PLOT.x + PLOT.w, cy)
    label(this, this.px(0.75), this.py(0.96), 'CD19+ CD10+', 10, PAL.tumor).setDepth(3)
    label(this, this.px(0.25), this.py(0.04), 'CD19- CD10-', 10, PAL.muted).setDepth(3)
  }

  // ================================================================ intro
  private showIntro(): void {
    const objs: Phaser.GameObjects.GameObject[] = []
    const D = 500
    objs.push(this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(D).setInteractive())

    const cw = 640
    const ch = 340
    const cx = GAME_W / 2
    const cy = GAME_H / 2
    const left = cx - cw / 2 + 30
    const top = cy - ch / 2 + 26
    objs.push(this.add.rectangle(cx, cy, cw, ch, PAL.panel).setStrokeStyle(2, PAL.line).setDepth(D + 1))
    objs.push(this.add.text(left, top, 'DIAGNOSTIC', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(D + 1))
    objs.push(this.add.text(left, top + 18, 'Flow Cytometry - CD19 Gating', { fontFamily: FONT, fontSize: '23px', color: css(PAL.scrub), fontStyle: 'bold' }).setDepth(D + 1))
    objs.push(this.add.rectangle(left, top + 54, 130, 2, PAL.scrub).setOrigin(0).setDepth(D + 1))

    const rows: Array<[string, string]> = [
      ['WHY', 'CAR-T is engineered against ONE antigen. Before you build it you must prove the blasts actually carry that antigen - here, CD19.'],
      ['DO', 'On each dot-plot, click-drag a box (a gate) around the target cell cluster and confirm. Gate the blasts, then gate the CD19+ CD10+ cells among them.'],
      ['GOAL', 'Capture the blasts cleanly on both plots - most of them in, few normal cells inside - to confirm the leukemia is CD19-positive.'],
    ]
    let ry = top + 74
    for (const [lab, body] of rows) {
      objs.push(this.add.text(left, ry, lab, { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub), fontStyle: 'bold' }).setDepth(D + 1))
      const b = this.add.text(left + 56, ry - 1, body, { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), wordWrap: { width: cw - 60 - 56 }, lineSpacing: 4 }).setDepth(D + 1)
      objs.push(b)
      ry += Math.max(b.height, 18) + 14
    }

    const begin = new Button(this, {
      x: cx + cw / 2 - 96,
      y: cy + ch / 2 - 32,
      w: 152,
      h: 40,
      label: 'Begin',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => {
        objs.forEach((o) => o.destroy())
        begin.destroy()
        this.start()
      },
    })
    begin.setDepth(D + 2)
  }

  private start(): void {
    this.playing = true
    this.banner('STEP 1 - Gate the blasts on FSC / SSC', PAL.tumor)
  }

  // ================================================================ loop
  update(time: number): void {
    // dots are alive: gently shimmer around their settled position
    for (const d of this.dots) {
      if (d.moving || !d.obj.active) continue
      const t = time / 1000
      d.obj.setPosition(d.base.x + Math.sin(t * d.spd + d.phase) * 1.2, d.base.y + Math.cos(t * d.spd * 0.9 + d.phase) * 1.2)
    }

    this.drawGate(time)
    if (this.dragging && this.gate) this.updateReadout()
  }

  private drawGate(time: number): void {
    const g = this.gateGfx
    g.clear()
    if (!this.gate || this.gate.w < 2 || this.gate.h < 2) {
      this.gateTag.setVisible(false)
      return
    }
    const r = this.gate
    g.fillStyle(PAL.cream, 0.06)
    g.fillRect(r.x, r.y, r.w, r.h)
    this.dashRect(g, r, 9, 6, PAL.cream, 0.95, (time * 0.05) % 15)

    const t = this.tally(r)
    this.gateTag.setText(`${t.inGate} events`).setPosition(r.x + 2, r.y - 3).setVisible(true)
  }

  // marching-ants dashed rectangle
  private dashRect(g: Phaser.GameObjects.Graphics, r: Rect, dash: number, gap: number, color: number, alpha: number, offset: number): void {
    g.lineStyle(2, color, alpha)
    const seg = dash + gap
    const edges: Array<[number, number, number, number]> = [
      [r.x, r.y, r.x + r.w, r.y],
      [r.x + r.w, r.y, r.x + r.w, r.y + r.h],
      [r.x + r.w, r.y + r.h, r.x, r.y + r.h],
      [r.x, r.y + r.h, r.x, r.y],
    ]
    for (const [x1, y1, x2, y2] of edges) {
      const len = Math.hypot(x2 - x1, y2 - y1)
      if (len < 0.001) continue
      const ux = (x2 - x1) / len
      const uy = (y2 - y1) / len
      let d = -(offset % seg)
      while (d < len) {
        const s = Math.max(0, d)
        const e = Math.min(len, d + dash)
        if (e > s) g.lineBetween(x1 + ux * s, y1 + uy * s, x1 + ux * e, y1 + uy * e)
        d += seg
      }
    }
  }

  private banner(text: string, color: number): void {
    const b = this.add.text(PLOT.x + PLOT.w / 2, PLOT.y + 22, text, { fontFamily: FONT, fontSize: '15px', color: css(color), backgroundColor: css(PAL.ink), padding: { x: 8, y: 4 } }).setOrigin(0.5).setDepth(45).setAlpha(0)
    this.tweens.add({ targets: b, alpha: 1, duration: 200 })
    this.time.delayedCall(1700, () => this.tweens.add({ targets: b, alpha: 0, duration: 400, onComplete: () => b.destroy() }))
  }

  // ================================================================ win
  private win(): void {
    if (this.done) return
    this.done = true
    this.playing = false
    // Campaign run (from the Lab): record the diagnosis so Milo's bedside unlocks (presentation → lab → treat).
    if (!isPractice(this.launch)) {
      const c = State.case('bcell_all')
      if (!c.roomsCleared.includes('flow')) c.roomsCleared.push('flow')
      State.save()
    }
    Audio.sfx('win')

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(600).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(601)
    const bg = this.add.rectangle(0, 0, 660, 320, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -132, 'DIAGNOSTIC RESULT', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -104, 'CD19-positive B-ALL confirmed', { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -68,
        'CD19 is on every blast - anti-CD19 CAR-T is on target.\n\n' +
          'You gated the blasts on FSC/SSC, then showed the gated cells are CD19+ CD10+ B-lymphoblasts. A single ' +
          'antigen shared by the whole leukemic population is exactly what a CAR-T product needs: the receptor will ' +
          'recognise CD19 on all of them.\n\n' +
          'Real-world grounding: flow-cytometric immunophenotyping is how B-ALL is diagnosed and how CD19 (and CD10, ' +
          'CD22) expression is confirmed before CD19-directed therapy such as blinatumomab or tisagenlecleucel.',
        { fontFamily: FONT, fontSize: '13.5px', color: css(PAL.cream), align: 'center', wordWrap: { width: 596 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 132, w: 220, h: 44, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(602)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 132,
      w: 220,
      h: 44,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'Flow cytometry: blasts confirmed CD19-positive - CAR-T is on target. ✓'),
    }).setDepth(602)
  }

  // ================================================================ test hook
  // Drives a full WIN with no pointer input: sets each gate to the correct region from the actual
  // generated dot positions and confirms both steps. A headless script can call this to verify a win.
  public autoWinForTest(): void {
    this.done = false
    this.playing = true

    // STEP 1 - tight box around the real blast cluster in FSC/SSC space
    this.gate = this.blastBox(this.dots.filter((d) => d.blast).map((d) => this.px(d.p1.x)), this.dots.filter((d) => d.blast).map((d) => this.py(d.p1.y)))
    this.confirm() // advances to step 2 (positions are set from data space, so tweens are cosmetic)

    // STEP 2 - box around the CD19+ CD10+ blasts (upper-right)
    const bl = this.dots.filter((d) => d.blast)
    this.gate = this.blastBox(bl.map((d) => this.px(d.p2.x)), bl.map((d) => this.py(d.p2.y)))
    this.confirm() // wins
  }

  // smallest axis-aligned box covering all given points, padded a little
  private blastBox(xs: number[], ys: number[]): Rect {
    const pad = 6
    const minX = Math.min(...xs) - pad
    const maxX = Math.max(...xs) + pad
    const minY = Math.min(...ys) - pad
    const maxY = Math.max(...ys) + pad
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
  }
}
