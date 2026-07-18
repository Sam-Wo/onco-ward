import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - quantitative PCR (qPCR), the molecular assay behind the game's BCR-ABL1 PCR
// diagnostic. A self-contained looping explainer (GeneScape mould: no player input, everything
// tween/timer driven). One loop walks the whole assay:
//   1 TEMPLATE  - a double-stranded DNA template drawn as a cyan ladder, split BCR | ABL1 at a magenta
//                 FUSION junction, with the two flanking primers and a DNA polymerase docked nearby.
//   2 THERMAL   - the 3-step cycle, temperature-coded on a little thermometer:
//                   DENATURE 95C (strands melt apart) -> ANNEAL 60C (primers bind their sites) ->
//                   EXTEND 72C (polymerase synthesises the new complementary strands) -> two copies.
//   3 AMPLIFY   - each cycle DOUBLES the copies; a growing token grid + a "2^n" count show the
//                 exponential run-up (1 -> 2 -> 4 -> 8 -> ...).
//   4 DETECT    - fluorescence is tracked each cycle: a sigmoid amplification CURVE (cyan) climbs and
//                 crosses a dashed THRESHOLD; the crossing cycle is the Ct. A flat no-template CONTROL
//                 line stays at baseline (specificity - no fusion, no product).
// Owns every object/tween/timer; the border persists, all per-loop drawables live in `beat` and are
// wiped each time round. DNA + the amplification curve use PAL.antigen (cyan) as the accent.

export default class Qpcr implements MechPanel {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number

  private border?: Phaser.GameObjects.Rectangle
  private content?: Phaser.GameObjects.Container
  private beat?: Phaser.GameObjects.Container
  private caption?: Phaser.GameObjects.Text
  private phaseTag?: Phaser.GameObjects.Text

  private tweens: Phaser.Tweens.Tween[] = []
  private timers: Phaser.Time.TimerEvent[] = []

  // ---- assay constants (a compact, stylised amplification model) ----
  private readonly N = 15 // cycles shown on the graph x-axis
  private readonly cMid = 8.4 // sigmoid midpoint (cycle)
  private readonly cK = 1.25 // sigmoid steepness
  private readonly thr = 0.17 // fluorescence threshold (0..1)
  private cCt = 0 // crossing cycle (computed once)

  // ---- schedule (ms) ----
  private static readonly T_TEMPLATE = 200
  private static readonly T_PRIMERS = 1200
  private static readonly T_DEN = 2400
  private static readonly T_ANN = 3900
  private static readonly T_EXT = 5400
  private static readonly T_TWO = 7300
  private static readonly T_EXP = 8100
  private static readonly STEP = 460 // ms per doubling during the exponential run
  private expDur = 0
  private tSummary = 0
  private tLoop = 0

  // ---- geometry (computed per loop) ----
  private dnaCX = 0
  private dnaCY = 0
  private dnaLen = 0
  private graphX = 0
  private graphTop = 0
  private graphBaseY = 0
  private graphPlotW = 0
  private thrY = 0
  private gridLeft = 0
  private gridTop = 0
  private popCellW = 0
  private popCellH = 0
  private popCols = 8
  private popCap = 48
  private thermoGeo = { tx: 0, tyTop: 0, tyBot: 0, tubeW: 0 }

  // ---- per-loop drawables ----
  private thermoG?: Phaser.GameObjects.Graphics
  private thermoTxt?: Phaser.GameObjects.Text
  private thermoColor: number = PAL.muted
  private thermoState = { frac: 0 }

  private topStrand?: Phaser.GameObjects.Rectangle
  private botStrand?: Phaser.GameObjects.Rectangle
  private rungG?: Phaser.GameObjects.Graphics
  private regionG?: Phaser.GameObjects.Graphics
  private junction?: Phaser.GameObjects.Container
  private primerF?: Phaser.GameObjects.Container
  private primerR?: Phaser.GameObjects.Container
  private polyTop?: Phaser.GameObjects.Container
  private polyBot?: Phaser.GameObjects.Container
  private newTop?: Phaser.GameObjects.Rectangle
  private newBot?: Phaser.GameObjects.Rectangle

  private axisG?: Phaser.GameObjects.Graphics
  private curveG?: Phaser.GameObjects.Graphics
  private ctG?: Phaser.GameObjects.Graphics
  private gp = { c: 0 } // curve reveal progress (0..N)

  private countTxt?: Phaser.GameObjects.Text
  private popC?: Phaser.GameObjects.Container
  private cycleN = 0
  private copies = 1
  private popCount = 0

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
    this.scene = scene
    this.x = x
    this.y = y
    this.w = w
    this.h = h
    this.drawBorder()
  }

  // ---------------------------------------------------------------- lifecycle ----
  play(): void {
    this.stop()
    if (!this.border || !this.border.active) this.drawBorder()

    const c = this.scene.add.container(0, 0).setDepth(3)
    this.content = c
    this.drawChrome(c)

    this.beat = this.scene.add.container(0, 0).setDepth(3)
    c.add(this.beat)

    this.runSequence()
  }

  destroy(): void {
    this.stop()
    this.border?.destroy()
    this.border = undefined
  }

  private stop(): void {
    this.clearTimeline()
    this.content?.destroy()
    this.content = undefined
    this.beat = undefined
    this.caption = undefined
    this.phaseTag = undefined
    this.thermoG = undefined
    this.thermoTxt = undefined
    this.topStrand = undefined
    this.botStrand = undefined
    this.rungG = undefined
    this.regionG = undefined
    this.junction = undefined
    this.primerF = undefined
    this.primerR = undefined
    this.polyTop = undefined
    this.polyBot = undefined
    this.newTop = undefined
    this.newBot = undefined
    this.axisG = undefined
    this.curveG = undefined
    this.ctG = undefined
    this.countTxt = undefined
    this.popC = undefined
  }

  private drawBorder(): void {
    this.border = this.scene.add.rectangle(this.x, this.y, this.w, this.h, PAL.ink).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(1)
  }

  // ------------------------------------------------------------- timeline utils ----
  private tw(cfg: Phaser.Types.Tweens.TweenBuilderConfig): Phaser.Tweens.Tween {
    const t = this.scene.tweens.add(cfg)
    this.tweens.push(t)
    return t
  }

  private at(ms: number, cb: () => void): Phaser.Time.TimerEvent {
    const e = this.scene.time.delayedCall(ms, cb)
    this.timers.push(e)
    return e
  }

  private clearTimeline(): void {
    for (const t of this.tweens) t.remove()
    for (const e of this.timers) e.remove(false)
    this.tweens = []
    this.timers = []
  }

  // ------------------------------------------------------------------ helpers ----
  private mkText(cx: number, cy: number, str: string, size: number, color: number, ox = 0, oy = 0): Phaser.GameObjects.Text {
    const t = this.scene.add.text(cx, cy, str, { fontFamily: FONT, fontSize: `${size}px`, color: css(color) }).setOrigin(ox, oy)
    this.beat?.add(t)
    return t
  }

  private addB<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.beat?.add(o)
    return o
  }

  private setPhase(str: string): void {
    this.phaseTag?.setText(str)
  }

  private setCaption(str: string): void {
    if (!this.caption) return
    this.caption.setText(str)
    this.caption.setAlpha(0.25)
    this.tw({ targets: this.caption, alpha: 1, duration: 260 })
  }

  private dash(g: Phaser.GameObjects.Graphics, x1: number, y1: number, x2: number, y2: number, color: number, alpha: number, dashLen = 6, gap = 4, width = 1.5): void {
    const dx = x2 - x1
    const dy = y2 - y1
    const len = Math.hypot(dx, dy)
    if (len === 0) return
    const ux = dx / len
    const uy = dy / len
    g.lineStyle(width, color, alpha)
    let d = 0
    while (d < len) {
      const s = d
      const e = Math.min(d + dashLen, len)
      g.beginPath()
      g.moveTo(x1 + ux * s, y1 + uy * s)
      g.lineTo(x1 + ux * e, y1 + uy * e)
      g.strokePath()
      d += dashLen + gap
    }
  }

  private fl(c: number): number {
    return 1 / (1 + Math.exp(-(c - this.cMid) / this.cK))
  }

  private xForCyc(c: number): number {
    return this.graphX + (c / this.N) * this.graphPlotW
  }

  private yForFlu(f: number): number {
    const plotH = (this.graphBaseY - this.graphTop) * 0.9
    return this.graphBaseY - Phaser.Math.Clamp(f, 0, 1.05) * plotH
  }

  // ------------------------------------------------------------------ chrome ----
  private drawChrome(c: Phaser.GameObjects.Container): void {
    const { x, y, w, h } = this
    c.add(this.scene.add.text(x + 14, y + 12, 'qPCR - BCR-ABL1 detection', { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) }).setDepth(4))
    this.phaseTag = this.scene.add.text(x + w - 14, y + 12, 'TEMPLATE', { fontFamily: FONT, fontSize: '12px', color: css(PAL.antigen) }).setOrigin(1, 0).setDepth(4)
    c.add(this.phaseTag)

    this.caption = this.scene.add
      .text(x + w / 2, y + h - 14, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), align: 'center', wordWrap: { width: w - 28 } })
      .setOrigin(0.5, 1)
      .setDepth(4)
    c.add(this.caption)
  }

  // ------------------------------------------------------------------ the loop ----
  private runSequence(): void {
    this.clearTimeline()
    this.beat?.removeAll(true)
    this.cCt = this.cMid + this.cK * Math.log(this.thr / (1 - this.thr))
    this.expDur = Qpcr.STEP * (this.N - 1)
    this.tSummary = Qpcr.T_EXP + this.expDur + 900
    this.tLoop = this.tSummary + 3000
    this.cycleN = 0
    this.copies = 1
    this.popCount = 0
    this.thermoState = { frac: 0 }
    this.thermoColor = PAL.muted
    this.gp = { c: 0 }

    const { x, y, w, h } = this
    const innerTop = y + 34
    const innerBot = y + h - 30
    const innerH = innerBot - innerTop

    // split: molecular stage on the left, real-time graph on the right
    const graphW = Math.round(w * 0.4)
    const graphRight = x + w - 16
    const graphLeft = graphRight - graphW
    const stageLeft = x + 16
    const stageRight = graphLeft - 18
    const stageInnerLeft = stageLeft + 40 // past the thermometer

    // DNA hero
    this.dnaCX = (stageInnerLeft + stageRight) / 2
    this.dnaCY = innerTop + Math.round(innerH * 0.24)
    this.dnaLen = Math.min((stageRight - stageInnerLeft) / 2 - 10, 165)

    // thermometer
    this.thermoGeo = { tx: stageLeft + 11, tyTop: this.dnaCY - 44, tyBot: this.dnaCY + 30, tubeW: 13 }

    // population grid
    const gridRight = stageRight
    this.gridLeft = stageInnerLeft
    this.gridTop = innerTop + Math.round(innerH * 0.6)
    const gridBot = innerBot - 4
    const popRows = 6
    this.popCols = 8
    this.popCap = this.popCols * popRows
    this.popCellW = (gridRight - this.gridLeft) / this.popCols
    this.popCellH = (gridBot - this.gridTop) / popRows

    // graph geometry
    this.graphX = graphLeft + 30
    this.graphTop = innerTop + 26
    this.graphBaseY = innerBot - 26
    this.graphPlotW = graphRight - this.graphX
    this.thrY = this.yForFlu(this.thr)

    // ---- persistent per-loop layers ----
    this.thermoG = this.addB(this.scene.add.graphics().setDepth(3))
    this.thermoTxt = this.mkText(this.thermoGeo.tx, this.thermoGeo.tyBot + 22, '', 10, PAL.muted, 0.5, 0).setDepth(4)
    this.drawThermo()

    this.axisG = this.addB(this.scene.add.graphics().setDepth(3))
    this.curveG = this.addB(this.scene.add.graphics().setDepth(5))
    this.ctG = this.addB(this.scene.add.graphics().setDepth(6))
    this.drawGraphChrome(innerTop)

    this.popC = this.scene.add.container(0, 0).setDepth(4)
    this.addB(this.popC)

    this.countTxt = this.mkText(this.dnaCX, innerTop + Math.round(innerH * 0.53), '', 12, PAL.cream, 0.5, 0.5).setDepth(4)

    this.setPhase('TEMPLATE')

    // ---- beats ----
    this.at(Qpcr.T_TEMPLATE, () => this.drawTemplate())
    this.at(Qpcr.T_PRIMERS, () => this.revealPrimersPoly())
    this.at(Qpcr.T_DEN, () => this.denature())
    this.at(Qpcr.T_ANN, () => this.anneal())
    this.at(Qpcr.T_EXT, () => this.extend())
    this.at(Qpcr.T_TWO, () => this.formTwo())
    this.at(Qpcr.T_EXP, () => this.startExponential())
    this.at(Qpcr.T_EXP + this.expDur * (this.cCt / this.N), () => this.drawCt())
    this.at(this.tSummary, () => {
      this.setPhase('DETECT')
      this.setCaption('A true BCR-ABL1 curve crosses the threshold (its Ct); the no-template control stays flat - that flat control is the specificity check')
    })
    this.at(this.tLoop, () => this.runSequence())
  }

  // ------------------------------------------------------------------ template ----
  private drawTemplate(): void {
    const { dnaCX, dnaCY, dnaLen } = this
    const s = this.scene
    const gap = 7
    const topY = dnaCY - gap
    const botY = dnaCY + gap

    // base-pair rungs (fade out on denature)
    this.rungG = this.addB(s.add.graphics().setDepth(3))
    const rg = this.rungG
    rg.lineStyle(2, PAL.muted, 0.5)
    const rungs = 15
    for (let i = 1; i < rungs; i++) {
      const px = dnaCX - dnaLen + (i / rungs) * 2 * dnaLen
      rg.beginPath()
      rg.moveTo(px, topY)
      rg.lineTo(px, botY)
      rg.strokePath()
    }

    // the two cyan strands
    this.topStrand = this.addB(s.add.rectangle(dnaCX, topY, 2 * dnaLen, 4, PAL.antigen).setOrigin(0.5).setDepth(4))
    this.botStrand = this.addB(s.add.rectangle(dnaCX, botY, 2 * dnaLen, 4, PAL.antigen).setOrigin(0.5).setDepth(4))

    // BCR | ABL1 region brackets, joined at the magenta fusion junction
    this.regionG = this.addB(s.add.graphics().setDepth(4))
    const bg = this.regionG
    const brY = topY - 12
    bg.lineStyle(2, PAL.scrub, 0.9)
    bg.beginPath()
    bg.moveTo(dnaCX - dnaLen, brY + 5)
    bg.lineTo(dnaCX - dnaLen, brY)
    bg.lineTo(dnaCX - 6, brY)
    bg.lineTo(dnaCX - 6, brY + 5)
    bg.strokePath()
    bg.lineStyle(2, PAL.decoyA, 0.9)
    bg.beginPath()
    bg.moveTo(dnaCX + 6, brY + 5)
    bg.lineTo(dnaCX + 6, brY)
    bg.lineTo(dnaCX + dnaLen, brY)
    bg.lineTo(dnaCX + dnaLen, brY + 5)
    bg.strokePath()
    this.mkText(dnaCX - dnaLen / 2, brY - 3, 'BCR', 11, PAL.scrub, 0.5, 1).setDepth(5)
    this.mkText(dnaCX + dnaLen / 2, brY - 3, 'ABL1', 11, PAL.decoyA, 0.5, 1).setDepth(5)

    // fusion junction: a magenta tick through both strands + a diamond
    const jc = s.add.container(dnaCX, dnaCY).setDepth(6)
    const jtick = s.add.rectangle(0, 0, 2.5, 2 * gap + 8, PAL.tumor, 0.85).setOrigin(0.5)
    const jdia = s.add.rectangle(0, 0, 9, 9, PAL.tumor).setOrigin(0.5).setRotation(Math.PI / 4).setStrokeStyle(1, PAL.cream, 0.6)
    jc.add([jtick, jdia])
    this.junction = this.addB(jc)
    this.mkText(dnaCX, botY + 12, 'BCR-ABL1 fusion junction', 10, PAL.tumor, 0.5, 0).setDepth(6)

    this.setCaption('qPCR targets the BCR-ABL1 fusion - the abnormal junction where the BCR and ABL1 genes are joined')
    this.updateCount()
    this.growPopulation(1)
  }

  private revealPrimersPoly(): void {
    const { dnaCX, dnaCY, dnaLen } = this
    // two primers flanking the junction (forward = amber, reverse = green)
    this.primerF = this.makePrimer(PAL.warn, 1)
    this.primerF.setPosition(dnaCX - dnaLen * 0.5, dnaCY - 26).setAlpha(0)
    this.primerR = this.makePrimer(PAL.good, -1)
    this.primerR.setPosition(dnaCX + dnaLen * 0.5, dnaCY + 26).setAlpha(0)
    this.tw({ targets: [this.primerF, this.primerR], alpha: 1, duration: 320 })

    // a DNA polymerase parked to each side, ready to copy each strand
    this.polyTop = this.makePoly()
    this.polyTop.setPosition(dnaCX - dnaLen - 4, dnaCY - 30).setAlpha(0)
    this.polyBot = this.makePoly()
    this.polyBot.setPosition(dnaCX - dnaLen - 4, dnaCY + 30).setAlpha(0)
    this.tw({ targets: [this.polyTop, this.polyBot], alpha: 1, duration: 320, delay: 120 })

    this.mkText(dnaCX - dnaLen * 0.5, dnaCY - 40, 'primers', 9, PAL.muted, 0.5, 1).setDepth(7)
    this.mkText(dnaCX - dnaLen - 4, dnaCY - 44, 'DNA polymerase', 9, PAL.muted, 0.5, 1).setDepth(7)

    this.setCaption('Two primers flank the fusion junction; a DNA polymerase will copy each strand from them')
  }

  // primer glyph: a short bar with an arrowhead at the leading end
  private makePrimer(color: number, dir: number): Phaser.GameObjects.Container {
    const s = this.scene
    const g = s.add.graphics()
    g.fillStyle(color, 1)
    g.fillRoundedRect(-11, -2.5, 20, 5, 2)
    const tip = dir > 0 ? 9 : -9
    g.fillTriangle(tip, -6, tip, 6, tip + dir * 8, 0)
    g.lineStyle(1, PAL.ink, 0.6).strokeRoundedRect(-11, -2.5, 20, 5, 2)
    const c = s.add.container(0, 0, [g]).setDepth(7)
    return this.addB(c)
  }

  // polymerase glyph: a rounded blob
  private makePoly(): Phaser.GameObjects.Container {
    const s = this.scene
    const body = s.add.ellipse(0, 0, 26, 20, PAL.scrub, 0.95).setStrokeStyle(1.5, PAL.cream, 0.5)
    const nub = s.add.circle(0, 4, 4, PAL.ink, 0.5)
    const c = s.add.container(0, 0, [body, nub]).setDepth(8)
    return this.addB(c)
  }

  // ------------------------------------------------------------------ 3-step cycle ----
  private denature(): void {
    this.setPhase('DENATURE 95C')
    this.setTemp(95, PAL.bad)
    this.setCaption('DENATURE at 95C: heat melts the double helix, separating it into two single strands')
    const spread = 22
    if (this.topStrand) this.tw({ targets: this.topStrand, y: this.dnaCY - spread, duration: 700, ease: 'Sine.inOut' })
    if (this.botStrand) this.tw({ targets: this.botStrand, y: this.dnaCY + spread, duration: 700, ease: 'Sine.inOut' })
    if (this.rungG) this.tw({ targets: this.rungG, alpha: 0, duration: 500 })
    if (this.regionG) this.tw({ targets: this.regionG, alpha: 0.3, duration: 500 })
    if (this.junction) this.tw({ targets: this.junction, scaleY: 2.6, alpha: 0.5, duration: 700, ease: 'Sine.inOut' })
    // primers/polymerase drift outward while the strands are melting
    if (this.primerF) this.tw({ targets: this.primerF, x: this.dnaCX - this.dnaLen * 0.7, y: this.dnaCY - 40, duration: 700, ease: 'Sine.out' })
    if (this.primerR) this.tw({ targets: this.primerR, x: this.dnaCX + this.dnaLen * 0.7, y: this.dnaCY + 40, duration: 700, ease: 'Sine.out' })
  }

  private anneal(): void {
    this.setPhase('ANNEAL 60C')
    this.setTemp(60, PAL.scrub)
    this.setCaption('ANNEAL at 60C: the primers bind their matching sites flanking the junction, one on each strand')
    const topY = this.dnaCY - 22
    const botY = this.dnaCY + 22
    // forward primer seats on the top strand (upstream / BCR side); reverse on the bottom (ABL1 side)
    if (this.primerF) this.tw({ targets: this.primerF, x: this.dnaCX - this.dnaLen * 0.55, y: topY, duration: 620, ease: 'Back.out' })
    if (this.primerR) this.tw({ targets: this.primerR, x: this.dnaCX + this.dnaLen * 0.55, y: botY, duration: 620, ease: 'Back.out' })
    if (this.polyTop) this.tw({ targets: this.polyTop, x: this.dnaCX - this.dnaLen * 0.72, y: topY, duration: 620, ease: 'Sine.inOut' })
    if (this.polyBot) this.tw({ targets: this.polyBot, x: this.dnaCX - this.dnaLen * 0.72, y: botY, duration: 620, ease: 'Sine.inOut' })
  }

  private extend(): void {
    this.setPhase('EXTEND 72C')
    this.setTemp(72, PAL.warn)
    this.setCaption('EXTEND at 72C: the polymerase runs along each template, synthesising a new complementary strand')
    const s = this.scene
    const dur = 1500
    const topY = this.dnaCY - 22
    const botY = this.dnaCY + 22
    const x0 = this.dnaCX - this.dnaLen
    const x1 = this.dnaCX + this.dnaLen

    // new complementary strands grow left -> right behind each polymerase (lighter cyan)
    this.newBot = this.addB(s.add.rectangle(x0, topY + 6, 2 * this.dnaLen, 3.5, PAL.antigen, 0.5).setOrigin(0, 0.5).setDepth(4).setScale(0, 1))
    this.newTop = this.addB(s.add.rectangle(x0, botY - 6, 2 * this.dnaLen, 3.5, PAL.antigen, 0.5).setOrigin(0, 0.5).setDepth(4).setScale(0, 1))
    this.tw({ targets: [this.newBot, this.newTop], scaleX: 1, duration: dur, ease: 'Sine.inOut' })
    if (this.polyTop) this.tw({ targets: this.polyTop, x: x1, y: topY, duration: dur, ease: 'Sine.inOut' })
    if (this.polyBot) this.tw({ targets: this.polyBot, x: x1, y: botY, duration: dur, ease: 'Sine.inOut' })
  }

  private formTwo(): void {
    this.setPhase('AMPLIFY')
    this.cycleN = 1
    this.copies = 2
    this.updateCount()
    this.growPopulation(2)
    this.setCaption('One thermal cycle has copied the target: 1 template becomes 2. Polymerases release the finished strands')
    // polymerases lift off the finished duplexes
    if (this.polyTop) this.tw({ targets: this.polyTop, y: this.dnaCY - 38, alpha: 0.25, duration: 500, ease: 'Sine.out' })
    if (this.polyBot) this.tw({ targets: this.polyBot, y: this.dnaCY + 38, alpha: 0.25, duration: 500, ease: 'Sine.out' })
    // a quick pop on the two new duplexes
    if (this.newBot) this.tw({ targets: this.newBot, alpha: { from: 0.5, to: 0.75 }, duration: 300, yoyo: true })
    if (this.newTop) this.tw({ targets: this.newTop, alpha: { from: 0.5, to: 0.75 }, duration: 300, yoyo: true })
  }

  // ------------------------------------------------------------------ exponential ----
  private startExponential(): void {
    this.setPhase('AMPLIFY')
    this.setCaption('Every cycle doubles the copies - 1, 2, 4, 8, 16 ... exponential amplification of the fusion target')
    // discrete doublings for cycles 2..N
    this.timers.push(
      this.scene.time.addEvent({
        delay: Qpcr.STEP,
        repeat: this.N - 2,
        callback: () => {
          this.cycleN += 1
          this.copies *= 2
          this.updateCount()
          this.growPopulation(this.copies)
        },
        callbackScope: this,
      }),
    )
    // the amplification curve reveals smoothly over the same window
    this.gp.c = 0
    this.tw({
      targets: this.gp,
      c: this.N,
      duration: this.expDur,
      ease: 'Linear',
      onUpdate: () => this.drawCurve(this.gp.c),
    })
  }

  private updateCount(): void {
    this.countTxt?.setText(`Cycle ${this.cycleN}     2^${this.cycleN} = ${this.copies.toLocaleString()} copies`)
  }

  private growPopulation(target: number): void {
    const s = this.scene
    const want = Math.min(target, this.popCap)
    while (this.popCount < want) {
      const i = this.popCount
      this.popCount += 1
      const col = i % this.popCols
      const row = Math.floor(i / this.popCols)
      const px = this.gridLeft + col * this.popCellW + this.popCellW / 2
      const py = this.gridTop + row * this.popCellH + this.popCellH / 2
      const tok = s.add.container(px, py)
      tok.add(s.add.rectangle(0, -2.5, 15, 3, PAL.antigen, 0.95).setOrigin(0.5))
      tok.add(s.add.rectangle(0, 2.5, 15, 3, PAL.antigen, 0.7).setOrigin(0.5))
      tok.setScale(0)
      this.popC?.add(tok)
      this.tw({ targets: tok, scale: 1, duration: 260, ease: 'Back.out' })
    }
    // beyond the visible cap, pulse the whole grid so continued doubling still reads
    if (target > this.popCap && this.popC) {
      this.tw({ targets: this.popC, scale: { from: 1, to: 1.05 }, duration: 160, yoyo: true })
    }
  }

  // ------------------------------------------------------------------ graph ----
  private drawGraphChrome(innerTop: number): void {
    const g = this.axisG
    if (!g) return
    g.clear()
    const gx0 = this.graphX
    const gx1 = this.graphX + this.graphPlotW
    const gy0 = this.graphTop
    const gy1 = this.graphBaseY

    // plot backdrop + axes
    g.fillStyle(PAL.panel, 0.35).fillRect(gx0 - 2, gy0 - 2, this.graphPlotW + 4, gy1 - gy0 + 4)
    g.lineStyle(2, PAL.line, 1)
    g.beginPath()
    g.moveTo(gx0, gy0 - 2)
    g.lineTo(gx0, gy1)
    g.lineTo(gx1, gy1)
    g.strokePath()

    // x ticks
    const ticks = [0, 5, 10, 15]
    ticks.forEach((c) => {
      const px = this.xForCyc(c)
      g.lineStyle(1, PAL.line, 0.8)
      g.beginPath()
      g.moveTo(px, gy1)
      g.lineTo(px, gy1 + 4)
      g.strokePath()
      this.mkText(px, gy1 + 5, `${c}`, 9, PAL.muted, 0.5, 0).setDepth(4)
    })

    // dashed threshold
    this.dash(g, gx0, this.thrY, gx1, this.thrY, PAL.warn, 0.9, 7, 5, 1.5)
    this.mkText(gx1 - 2, this.thrY - 3, 'threshold', 10, PAL.warn, 1, 1).setDepth(5)

    // flat no-template control (never crosses threshold)
    g.lineStyle(2, PAL.muted, 0.85)
    g.beginPath()
    for (let i = 0; i <= 40; i++) {
      const c = (i / 40) * this.N
      const f = 0.03 + 0.006 * Math.sin(i * 0.8)
      const px = this.xForCyc(c)
      const py = this.yForFlu(f)
      if (i === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    }
    g.strokePath()
    this.mkText(gx1 - 2, this.yForFlu(0.03) - 4, 'control', 9, PAL.muted, 1, 1).setDepth(5)

    // titles + legend
    this.mkText(gx0, innerTop, 'Real-time fluorescence', 12, PAL.cream, 0, 0).setDepth(5)
    this.addB(this.scene.add.rectangle(gx0 + 8, gy0 + 12, 12, 3, PAL.antigen).setOrigin(0.5).setDepth(5))
    this.mkText(gx0 + 18, gy0 + 12, 'BCR-ABL1 sample', 9, PAL.antigen, 0, 0.5).setDepth(5)
    this.addB(this.scene.add.rectangle(gx0 + 8, gy0 + 26, 12, 3, PAL.muted).setOrigin(0.5).setDepth(5))
    this.mkText(gx0 + 18, gy0 + 26, 'no-template control', 9, PAL.muted, 0, 0.5).setDepth(5)

    // axis labels
    this.mkText((gx0 + gx1) / 2, gy1 + 17, 'PCR cycle', 10, PAL.muted, 0.5, 0).setDepth(5)
    this.mkText(this.graphX - 22, (gy0 + gy1) / 2, 'fluorescence', 9, PAL.muted, 0.5, 0.5).setAngle(-90).setDepth(5)
  }

  private drawCurve(cMax: number): void {
    const g = this.curveG
    if (!g) return
    g.clear()
    if (cMax <= 0) return
    g.lineStyle(2.5, PAL.antigen, 1)
    g.beginPath()
    let started = false
    for (let c = 0; c <= cMax + 0.001; c += 0.15) {
      const cc = Math.min(c, cMax)
      const px = this.xForCyc(cc)
      const py = this.yForFlu(this.fl(cc))
      if (!started) {
        g.moveTo(px, py)
        started = true
      } else {
        g.lineTo(px, py)
      }
    }
    g.strokePath()
    // leading dot
    g.fillStyle(PAL.antigen, 1).fillCircle(this.xForCyc(cMax), this.yForFlu(this.fl(cMax)), 3)
  }

  private drawCt(): void {
    const g = this.ctG
    if (!g) return
    this.setPhase('DETECT')
    this.setCaption('The fluorescence crosses the threshold - the cycle at the crossing is the Ct (lower Ct = more starting target)')
    const cx = this.xForCyc(this.cCt)
    const cyF = this.yForFlu(this.thr)
    // dashed drop from the crossing to the axis
    this.dash(g, cx, cyF, cx, this.graphBaseY, PAL.cream, 0.7, 5, 4, 1.5)
    g.fillStyle(PAL.cream, 1).fillCircle(cx, cyF, 3.5)
    this.mkText(cx + 5, cyF - 6, `Ct = ${Math.round(this.cCt)}`, 11, PAL.cream, 0, 1).setDepth(7)

    // a little flash ring on the crossing
    const ring = this.addB(this.scene.add.circle(cx, cyF, 4).setStrokeStyle(2.5, PAL.antigen, 0.95).setDepth(7))
    this.tw({ targets: ring, radius: 16, alpha: 0, duration: 560, ease: 'Cubic.out', onComplete: () => ring.destroy() })
  }

  // ------------------------------------------------------------------ thermometer ----
  private setTemp(temp: number, color: number): void {
    this.thermoColor = color
    const frac = Phaser.Math.Clamp((temp - 20) / 80, 0, 1)
    this.thermoTxt?.setText(`${temp}C`).setColor(css(color))
    this.tw({ targets: this.thermoState, frac, duration: 420, ease: 'Sine.inOut', onUpdate: () => this.drawThermo() })
    this.drawThermo()
  }

  private drawThermo(): void {
    const g = this.thermoG
    if (!g) return
    const { tx, tyTop, tyBot, tubeW } = this.thermoGeo
    const r = tubeW / 2
    g.clear()
    // tube well
    g.fillStyle(PAL.ink, 1).fillRoundedRect(tx - r, tyTop, tubeW, tyBot - tyTop, r)
    // mercury column
    const frac = Phaser.Math.Clamp(this.thermoState.frac, 0, 1)
    const fillTop = tyBot - frac * (tyBot - tyTop)
    g.fillStyle(this.thermoColor, 1)
    g.fillRoundedRect(tx - r + 2, fillTop, tubeW - 4, tyBot - fillTop, Math.max(1, r - 2))
    // bulb
    g.fillStyle(this.thermoColor, 1).fillCircle(tx, tyBot + r + 2, r + 2)
    // outline
    g.lineStyle(2, PAL.line, 1)
    g.strokeRoundedRect(tx - r, tyTop, tubeW, tyBot - tyTop, r)
    g.strokeCircle(tx, tyBot + r + 2, r + 2)
  }
}
