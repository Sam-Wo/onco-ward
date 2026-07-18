import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - flow cytometry / CD19 immunophenotyping (the flow-cytometry diagnostic behind
// the B-ALL cases). A self-contained, looping explainer with no player input; the fluidics run
// continuously on a per-frame driver while a caption timeline narrates the four teaching beats:
//   1. FLUIDICS    - a reservoir of MIXED cells (blasts, lymphocytes, debris) is hydrodynamically
//                    focused by sheath fluid down a funnel into a SINGLE-FILE stream.
//   2. INTERROGATE - each cell crosses a LASER point: forward scatter (FSC = size) and side scatter
//                    (SSC = granularity) are read on two gauges, with amber (forward) + teal (side)
//                    scatter bursts.
//   3. CD19 / FITC - a fluorescent anti-CD19 antibody lights up the B-lineage blasts with a green
//                    (FITC) glow as they pass the laser.
//   4. SCATTER/GATE - every event drops a dot on an FSC-vs-SSC plot; the events separate into three
//                    clusters and a dashed GATE frames the large, low-SSC, CD19+ blast population.
// Teaching: hydrodynamic focusing, scatter (size/granularity), fluorescent gating on CD19.
//
// Owns every object/tween/timer and tears them down in destroy(); the frame persists, all per-play
// objects live in `content` and are wiped each time round. No hot-path tweens (scalar decays are
// driven in onUpdate) so the tracked-tween array stays tiny and teardown is leak-free.

type CellType = 'blast' | 'lymph' | 'debris'

interface FlowCell {
  cont: Phaser.GameObjects.Container
  glow: Phaser.GameObjects.Arc
  type: CellType
  color: number
  cd19: boolean
  size: number // 0..1 forward scatter (drives FSC + plot x)
  gran: number // 0..1 side scatter (drives SSC + plot y)
  r: number // draw radius in the stream
  lane: number // lateral offset in the reservoir (collapses to single file)
  phase: number // jiggle phase
  y: number
  prevY: number
  fired: boolean
  glowLevel: number
}

interface Spark {
  o: Phaser.GameObjects.Arc
  vx: number
  vy: number
  life: number
  maxLife: number
}

interface FloatLbl {
  o: Phaser.GameObjects.Text
  life: number
  maxLife: number
}

const TAU = Math.PI * 2
const TRAVEL_MS = 7200 // ms for a cell to fall reservoir -> waste
const MAX_DOTS = 48 // scatter-plot event cap (FIFO recycle)

// the fixed sample mix - three visually distinct populations that form three plot clusters.
const SPECS: { type: CellType; color: number; cd19: boolean; size: number; gran: number; count: number }[] = [
  { type: 'blast', color: PAL.tumor, cd19: true, size: 0.74, gran: 0.46, count: 3 },
  { type: 'lymph', color: PAL.scrub, cd19: false, size: 0.42, gran: 0.3, count: 4 },
  { type: 'debris', color: PAL.muted, cd19: false, size: 0.15, gran: 0.18, count: 2 },
]

export default class FlowCytometry implements MechPanel {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number

  private frame?: Phaser.GameObjects.Rectangle
  private content?: Phaser.GameObjects.Container
  private tweensArr: Phaser.Tweens.Tween[] = []
  private timers: Phaser.Time.TimerEvent[] = []
  private running = false

  private cells: FlowCell[] = []
  private sparks: Spark[] = []
  private floats: FloatLbl[] = []
  private dots: { cont: Phaser.GameObjects.Container; spawnT: number }[] = []

  // dynamic display refs
  private beam?: Phaser.GameObjects.Rectangle
  private beamGlow?: Phaser.GameObjects.Rectangle
  private fscFill?: Phaser.GameObjects.Rectangle
  private sscFill?: Phaser.GameObjects.Rectangle
  private caption?: Phaser.GameObjects.Text
  private phaseTag?: Phaser.GameObjects.Text
  private gateG?: Phaser.GameObjects.Graphics
  private gateLabel?: Phaser.GameObjects.Text

  // scalar animation state
  private laserFlash = 0
  private fscLevel = 0
  private sscLevel = 0

  // geometry (computed in play from x/y/w/h)
  private fcx = 0
  private fcy = 0
  private resTop = 0
  private resBot = 0
  private resW = 0
  private funnelBot = 0
  private chanW = 0
  private botY = 0
  private exitY = 0
  private span = 0
  private speed = 0
  private gaugeX = 0
  private gaugeMax = 0
  private plotL = 0
  private plotR = 0
  private plotT = 0
  private plotB = 0

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
    this.scene = scene
    this.x = x
    this.y = y
    this.w = w
    this.h = h
    this.drawFrame()
  }

  // ---- lifecycle -----------------------------------------------------------
  play(): void {
    this.teardownContent()
    this.drawFrame()

    this.content = this.scene.add.container(0, 0).setDepth(3)
    this.computeGeom()
    this.buildStatic()
    this.spawnCells()

    this.scene.events.on(Phaser.Scenes.Events.UPDATE, this.onUpdate)
    this.running = true
    this.startStory()

    this.content.setAlpha(0)
    this.track(this.scene.tweens.add({ targets: this.content, alpha: 1, duration: 300 }))
  }

  destroy(): void {
    this.teardownContent()
    this.frame?.destroy()
    this.frame = undefined
  }

  private drawFrame(): void {
    if (this.frame && this.frame.active) return
    this.frame = this.scene.add.rectangle(this.x, this.y, this.w, this.h, PAL.ink).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(1)
  }

  private teardownContent(): void {
    this.running = false
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.onUpdate)
    this.timers.forEach((t) => t.remove(false))
    this.timers = []
    this.tweensArr.forEach((tw) => tw.stop())
    this.tweensArr = []
    this.content?.destroy()
    this.content = undefined
    this.cells = []
    this.sparks = []
    this.floats = []
    this.dots = []
    this.beam = undefined
    this.beamGlow = undefined
    this.fscFill = undefined
    this.sscFill = undefined
    this.caption = undefined
    this.phaseTag = undefined
    this.gateG = undefined
    this.gateLabel = undefined
    this.laserFlash = 0
    this.fscLevel = 0
    this.sscLevel = 0
  }

  private track<T extends Phaser.Tweens.Tween>(tw: T): T {
    this.tweensArr.push(tw)
    return tw
  }

  private mkText(px: number, py: number, str: string, size: number, color: number, ox = 0, oy = 0): Phaser.GameObjects.Text {
    return this.scene.add.text(px, py, str, { fontFamily: FONT, fontSize: `${size}px`, color: css(color) }).setOrigin(ox, oy).setDepth(6)
  }

  // ---- geometry ------------------------------------------------------------
  private computeGeom(): void {
    const { x, y, w, h } = this
    const pad = 14
    const topY = y + 42
    this.botY = y + h - 36

    // fluidics column on the left; flow cell about a quarter across.
    this.fcx = x + Math.round(w * 0.22)
    this.resW = Phaser.Math.Clamp(w * 0.17, 74, 120)
    this.resTop = topY + 12
    this.resBot = this.resTop + 36 // funnel top
    this.funnelBot = this.resBot + 32 // channel top
    const maxR = 3.5 + 1 * 7
    this.chanW = 2 * maxR + 6
    this.exitY = this.botY + 16
    this.span = this.exitY - this.resTop
    this.speed = this.span / TRAVEL_MS
    this.fcy = this.funnelBot + (this.botY - this.funnelBot) * 0.52 // interrogation point

    // scatter readout gauges, just right of the channel.
    this.gaugeX = this.fcx + this.chanW + 26
    this.gaugeMax = Phaser.Math.Clamp(x + w * 0.47 - this.gaugeX, 54, 100)

    // FSC-vs-SSC scatter plot on the right.
    this.plotL = x + Math.round(w * 0.57)
    this.plotR = x + w - pad - 6
    this.plotT = topY + 16
    this.plotB = this.botY - 30
  }

  private sizeToX(sz: number): number {
    return Phaser.Math.Clamp(this.plotL + sz * (this.plotR - this.plotL), this.plotL + 2, this.plotR - 2)
  }

  private granToY(gr: number): number {
    return Phaser.Math.Clamp(this.plotB - gr * (this.plotB - this.plotT), this.plotT + 2, this.plotB - 2)
  }

  // ---- static build --------------------------------------------------------
  private buildStatic(): void {
    const c = this.content
    if (!c) return
    const s = this.scene
    const { x, y, w, h } = this

    // header + phase tag
    c.add(this.mkText(x + 14, y + 12, 'Flow cytometry - CD19 immunophenotyping', 15, PAL.cream))
    this.phaseTag = this.mkText(x + w - 14, y + 12, 'FLUIDICS', 12, PAL.scrub, 1, 0)
    c.add(this.phaseTag)

    this.buildFluidics()
    this.buildDetectors()
    this.buildPlot()

    // teaching caption (bottom, centered)
    this.caption = s.add
      .text(x + w / 2, y + h - 14, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), align: 'center', wordWrap: { width: w - 28 } })
      .setOrigin(0.5, 1)
      .setDepth(7)
    c.add(this.caption)
  }

  private buildFluidics(): void {
    const c = this.content
    if (!c) return
    const s = this.scene
    const { fcx, resTop, resBot, resW, funnelBot, chanW, botY } = this
    const half = resW / 2

    // sheath wash: reservoir -> funnel -> channel, so the field reads as fluid.
    const wash = s.add.graphics().setDepth(2)
    wash.fillStyle(PAL.scrub, 0.06)
    wash.fillRect(fcx - half, resTop, resW, resBot - resTop) // reservoir
    wash.beginPath() // funnel (converging walls)
    wash.moveTo(fcx - half, resBot)
    wash.lineTo(fcx - chanW / 2, funnelBot)
    wash.lineTo(fcx + chanW / 2, funnelBot)
    wash.lineTo(fcx + half, resBot)
    wash.closePath()
    wash.fillPath()
    wash.fillRect(fcx - chanW / 2, funnelBot, chanW, botY - funnelBot) // single-file channel
    c.add(wash)

    // outlines
    const g = s.add.graphics().setDepth(3)
    g.lineStyle(1.5, PAL.line, 0.85)
    g.strokeRect(fcx - half, resTop, resW, resBot - resTop)
    g.lineBetween(fcx - half, resBot, fcx - chanW / 2, funnelBot)
    g.lineBetween(fcx + half, resBot, fcx + chanW / 2, funnelBot)
    g.lineBetween(fcx - chanW / 2, funnelBot, fcx - chanW / 2, botY)
    g.lineBetween(fcx + chanW / 2, funnelBot, fcx + chanW / 2, botY)
    c.add(g)

    c.add(this.mkText(fcx, resTop - 4, 'mixed sample', 10, PAL.muted, 0.5, 1))
    c.add(this.mkText(fcx + half + 6, (resBot + funnelBot) / 2, 'sheath\nfocusing', 9, PAL.muted, 0, 0.5))
    c.add(this.mkText(fcx, botY + 2, 'to waste', 9, PAL.muted, 0.5, 0))
  }

  private buildDetectors(): void {
    const c = this.content
    if (!c) return
    const s = this.scene
    const { x, fcx, fcy, chanW, gaugeX, gaugeMax } = this

    // laser source at the left edge, beam sweeping in to the interrogation point.
    const lx = x + 25
    c.add(s.add.rectangle(lx, fcy, 24, 16, PAL.panelHi, 1).setStrokeStyle(1.5, PAL.bad).setDepth(4))
    c.add(s.add.rectangle(lx, fcy, 10, 6, PAL.bad, 1).setDepth(5))
    c.add(this.mkText(lx, fcy + 12, 'LASER', 10, PAL.bad, 0.5, 0))

    const beamX0 = lx + 14
    this.beamGlow = s.add.rectangle((beamX0 + fcx) / 2, fcy, fcx - beamX0, 8, PAL.bad, 1).setDepth(3).setAlpha(0.12)
    this.beam = s.add.rectangle((beamX0 + fcx) / 2, fcy, fcx - beamX0, 3, PAL.bad, 1).setDepth(4).setAlpha(0.22)
    c.add(this.beamGlow)
    c.add(this.beam)

    // FSC + SSC readout gauges just right of the channel.
    const fscY = fcy - 15
    const sscY = fcy + 15
    c.add(this.mkText(gaugeX, fscY - 9, 'FSC · size', 10, PAL.warn, 0, 1))
    c.add(this.mkText(gaugeX, sscY + 9, 'SSC · granularity', 10, PAL.antigen, 0, 0))
    c.add(s.add.rectangle(gaugeX, fscY, gaugeMax, 6, PAL.panel, 1).setOrigin(0, 0.5).setStrokeStyle(1, PAL.line).setDepth(4))
    c.add(s.add.rectangle(gaugeX, sscY, gaugeMax, 6, PAL.panel, 1).setOrigin(0, 0.5).setStrokeStyle(1, PAL.line).setDepth(4))
    this.fscFill = s.add.rectangle(gaugeX, fscY, gaugeMax, 6, PAL.warn, 1).setOrigin(0, 0.5).setDepth(5)
    this.sscFill = s.add.rectangle(gaugeX, sscY, gaugeMax, 6, PAL.antigen, 1).setOrigin(0, 0.5).setDepth(5)
    this.fscFill.scaleX = 0.001
    this.sscFill.scaleX = 0.001
    c.add(this.fscFill)
    c.add(this.sscFill)

    // CD19 detector cue
    c.add(this.mkText(fcx + chanW / 2 + 6, fcy - 34, 'anti-CD19\nFITC (green)', 9, PAL.nk, 0, 0.5))
  }

  private buildPlot(): void {
    const c = this.content
    if (!c) return
    const s = this.scene
    const { plotL, plotR, plotT, plotB } = this

    c.add(s.add.rectangle((plotL + plotR) / 2, (plotT + plotB) / 2, plotR - plotL, plotB - plotT, PAL.panel, 0.35).setStrokeStyle(1, PAL.line, 0.6).setDepth(3))

    const g = s.add.graphics().setDepth(4)
    g.lineStyle(1, PAL.line, 0.25)
    for (let i = 1; i <= 3; i++) {
      const gx = plotL + (i / 4) * (plotR - plotL)
      const gy = plotT + (i / 4) * (plotB - plotT)
      g.lineBetween(gx, plotT, gx, plotB)
      g.lineBetween(plotL, gy, plotR, gy)
    }
    g.lineStyle(1.5, PAL.line, 1)
    g.lineBetween(plotL, plotT, plotL, plotB)
    g.lineBetween(plotL, plotB, plotR, plotB)
    c.add(g)

    c.add(this.mkText((plotL + plotR) / 2, plotT - 4, 'FSC vs SSC', 11, PAL.cream, 0.5, 1))
    c.add(this.mkText((plotL + plotR) / 2, plotB + 4, 'FSC (size) →', 9, PAL.muted, 0.5, 0))
    c.add(this.scene.add.text(plotL - 10, (plotT + plotB) / 2, 'SSC (granularity) →', { fontFamily: FONT, fontSize: '9px', color: css(PAL.muted) }).setOrigin(0.5, 1).setDepth(6).setAngle(-90))

    // cluster hints (blasts are named by the gate below)
    c.add(this.mkText(this.sizeToX(0.42), this.granToY(0.3) + 12, 'lymphocytes', 9, PAL.scrub, 0.5, 0))
    c.add(this.mkText(this.sizeToX(0.15) + 2, this.granToY(0.18) + 12, 'debris', 9, PAL.muted, 0, 0))

    // dashed GATE around the CD19+ blast cluster (revealed on the last beat)
    const gx0 = this.sizeToX(0.6)
    const gx1 = this.sizeToX(0.9)
    const gy0 = this.granToY(0.62)
    const gy1 = this.granToY(0.3)
    this.gateG = s.add.graphics().setDepth(8).setAlpha(0)
    this.gateG.lineStyle(2, PAL.nk, 0.95)
    this.dashLine(this.gateG, gx0, gy0, gx1, gy0)
    this.dashLine(this.gateG, gx1, gy0, gx1, gy1)
    this.dashLine(this.gateG, gx1, gy1, gx0, gy1)
    this.dashLine(this.gateG, gx0, gy1, gx0, gy0)
    c.add(this.gateG)
    this.gateLabel = this.mkText((gx0 + gx1) / 2, Math.max(this.plotT + 8, gy0 - 6), 'CD19+ blasts', 10, PAL.nk, 0.5, 1).setAlpha(0)
    c.add(this.gateLabel)
  }

  private dashLine(g: Phaser.GameObjects.Graphics, ax: number, ay: number, bx: number, by: number, dash = 6, gap = 4): void {
    const dx = bx - ax
    const dy = by - ay
    const len = Math.hypot(dx, dy)
    if (len < 0.001) return
    const ux = dx / len
    const uy = dy / len
    let d = 0
    while (d < len) {
      const e = Math.min(d + dash, len)
      g.lineBetween(ax + ux * d, ay + uy * d, ax + ux * e, ay + uy * e)
      d += dash + gap
    }
  }

  // ---- cells ---------------------------------------------------------------
  private spawnCells(): void {
    const c = this.content
    if (!c) return
    const s = this.scene
    const flat: (typeof SPECS)[number][] = []
    SPECS.forEach((sp) => {
      for (let i = 0; i < sp.count; i++) flat.push(sp)
    })
    const n = flat.length
    const half = this.resW / 2
    flat.forEach((sp, i) => {
      const r = 3.5 + sp.size * 7
      const glow = s.add.circle(0, 0, r * 2.0, PAL.nk, 1).setAlpha(0).setDepth(4)
      const body = s.add.circle(0, 0, r, sp.color, 0.95).setStrokeStyle(1.4, PAL.cream, 0.5).setDepth(5)
      const nuc = s.add.circle(0, 0, r * 0.4, PAL.ink, 0.45).setDepth(5)
      const cont = s.add.container(this.fcx, this.resTop, [glow, body, nuc]).setDepth(6)
      c.add(cont)
      const cell: FlowCell = {
        cont,
        glow,
        type: sp.type,
        color: sp.color,
        cd19: sp.cd19,
        size: sp.size,
        gran: sp.gran,
        r,
        lane: Phaser.Math.FloatBetween(-1, 1) * (half - r - 6),
        phase: Phaser.Math.FloatBetween(0, TAU),
        y: this.resTop + (i / n) * this.span,
        prevY: 0,
        fired: false,
        glowLevel: 0,
      }
      cell.prevY = cell.y
      this.cells.push(cell)
    })
  }

  private focusAt(yy: number): number {
    if (yy <= this.resBot) return 1
    if (yy >= this.funnelBot) return 0
    return 1 - (yy - this.resBot) / (this.funnelBot - this.resBot)
  }

  // ---- per-frame driver ----------------------------------------------------
  private onUpdate = (time: number, delta: number): void => {
    if (!this.running || !this.content) return
    const dt = Math.min(delta, 50)
    const { fcx, fcy, resTop, botY } = this

    for (const cell of this.cells) {
      cell.y += this.speed * dt
      if (cell.y > this.exitY) {
        cell.y -= this.span
        cell.fired = false
        cell.prevY = cell.y
      }
      const focus = this.focusAt(cell.y)
      const jig = Math.sin(time * 0.005 + cell.phase) * 3 * focus
      cell.cont.setPosition(fcx + cell.lane * focus + jig, cell.y)

      let a = 1
      if (cell.y < resTop + 14) a = Phaser.Math.Clamp((cell.y - resTop) / 14, 0, 1)
      if (cell.y > botY) a = Phaser.Math.Clamp(1 - (cell.y - botY) / 16, 0, 1)
      cell.cont.setAlpha(a)

      if (!cell.fired && cell.prevY < fcy && cell.y >= fcy) {
        this.interrogate(cell, time)
        cell.fired = true
      }
      cell.prevY = cell.y

      cell.glowLevel = Math.max(0, cell.glowLevel - dt * 0.0016)
      cell.glow.setAlpha(0.85 * cell.glowLevel).setScale(1 + 0.7 * cell.glowLevel)
    }

    // laser flash decay + gauge decay
    this.laserFlash = Math.max(0, this.laserFlash - dt * 0.004)
    this.beam?.setAlpha(0.22 + 0.78 * this.laserFlash)
    this.beamGlow?.setAlpha(0.12 + 0.4 * this.laserFlash)
    this.fscLevel = Math.max(0, this.fscLevel - dt * 0.0009)
    this.sscLevel = Math.max(0, this.sscLevel - dt * 0.0009)
    if (this.fscFill) this.fscFill.scaleX = Math.max(0.001, this.fscLevel)
    if (this.sscFill) this.sscFill.scaleX = Math.max(0.001, this.sscLevel)

    // transient sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i]
      sp.life -= dt
      if (sp.life <= 0) {
        sp.o.destroy()
        this.sparks.splice(i, 1)
        continue
      }
      sp.o.x += sp.vx * dt
      sp.o.y += sp.vy * dt
      sp.o.setAlpha(Math.max(0, sp.life / sp.maxLife))
    }

    // floating labels
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const fl = this.floats[i]
      fl.life -= dt
      if (fl.life <= 0) {
        fl.o.destroy()
        this.floats.splice(i, 1)
        continue
      }
      fl.o.y -= 0.02 * dt
      fl.o.setAlpha(Math.max(0, fl.life / fl.maxLife))
    }

    // dot pop-in
    for (const d of this.dots) {
      const age = time - d.spawnT
      if (age < 180) d.cont.setScale(0.3 + 0.7 * (age / 180))
      else if (d.cont.scaleX !== 1) d.cont.setScale(1)
    }
  }

  // ---- the interrogation event ---------------------------------------------
  private interrogate(cell: FlowCell, time: number): void {
    if (!this.content) return
    this.laserFlash = 1
    this.fscLevel = cell.size
    this.sscLevel = cell.gran
    if (cell.cd19) {
      cell.glowLevel = 1
      this.spawnFloat(cell.cont.x, this.fcy - cell.r - 8, 'CD19+', PAL.nk)
    }

    // forward scatter: amber sparks streaming rightward (small angle)
    for (let i = 0; i < 5; i++) this.spawnSpark(this.fcx + cell.r, this.fcy, Phaser.Math.FloatBetween(-0.35, 0.35), PAL.warn)
    // side scatter: teal sparks fanning up + down (perpendicular)
    for (let i = 0; i < 6; i++) {
      const base = i % 2 === 0 ? Math.PI / 2 : -Math.PI / 2
      this.spawnSpark(this.fcx, this.fcy, base + Phaser.Math.FloatBetween(-0.5, 0.5), PAL.antigen)
    }

    this.addDot(cell, time)
  }

  private spawnSpark(px: number, py: number, ang: number, color: number): void {
    if (!this.content) return
    const spd = Phaser.Math.FloatBetween(0.05, 0.11)
    const life = Phaser.Math.Between(260, 420)
    const o = this.scene.add.circle(px, py, Phaser.Math.FloatBetween(1.6, 2.6), color, 0.95).setDepth(7)
    this.content.add(o)
    this.sparks.push({ o, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life, maxLife: life })
  }

  private spawnFloat(px: number, py: number, str: string, color: number): void {
    if (!this.content) return
    const o = this.mkText(px, py, str, 11, color, 0.5, 0.5).setDepth(9)
    this.content.add(o)
    this.floats.push({ o, life: 900, maxLife: 900 })
  }

  private addDot(cell: FlowCell, time: number): void {
    if (!this.content) return
    const s = this.scene
    const sx = this.sizeToX(cell.size + Phaser.Math.FloatBetween(-0.045, 0.045))
    const sy = this.granToY(cell.gran + Phaser.Math.FloatBetween(-0.045, 0.045))
    const cont = s.add.container(sx, sy).setDepth(7)
    const children: Phaser.GameObjects.GameObject[] = []
    if (cell.cd19) children.push(s.add.circle(0, 0, 4.4, PAL.nk, 0).setStrokeStyle(1.4, PAL.nk, 0.9))
    children.push(s.add.circle(0, 0, cell.type === 'debris' ? 2 : 2.8, cell.color, 0.9))
    cont.add(children)
    cont.setScale(0.3)
    this.content.add(cont)
    this.dots.push({ cont, spawnT: time })
    if (this.dots.length > MAX_DOTS) {
      const old = this.dots.shift()
      old?.cont.destroy()
    }
  }

  // ---- caption / phase timeline --------------------------------------------
  private startStory(): void {
    if (!this.running) return
    // reset timers so the loop stays bounded
    this.timers.forEach((t) => t.remove(false))
    this.timers = []
    this.gateG?.setAlpha(0)
    this.gateLabel?.setAlpha(0)

    const beats: { tag: string; cap: string; dur: number; gate?: boolean }[] = [
      { tag: 'FLUIDICS', cap: 'Sheath fluid hydrodynamically focuses a mixed sample into a single-file stream', dur: 4600 },
      { tag: 'INTERROGATE', cap: 'Each cell crosses the laser - forward scatter (FSC) reads size, side scatter (SSC) reads granularity', dur: 4600 },
      { tag: 'CD19 / FITC', cap: 'A fluorescent anti-CD19 antibody tags B-lineage cells - they glow green (FITC)', dur: 4600 },
      { tag: 'SCATTER PLOT', cap: 'Every event is plotted FSC vs SSC - the populations separate into distinct clusters', dur: 4600 },
      { tag: 'GATE', cap: 'Gate the target cluster: large, low-SSC, CD19+ events are B-lymphoblasts', dur: 5200, gate: true },
    ]
    let t = 0
    for (const b of beats) {
      this.timers.push(
        this.scene.time.delayedCall(t, () => {
          this.setPhase(b.tag)
          this.setCaption(b.cap)
          if (b.gate) this.revealGate()
        }),
      )
      t += b.dur
    }
    this.timers.push(this.scene.time.delayedCall(t, () => this.startStory()))
  }

  private setPhase(str: string): void {
    this.phaseTag?.setText(str)
  }

  private setCaption(str: string): void {
    if (!this.caption) return
    this.caption.setText(str)
    this.caption.setAlpha(0.25)
    this.track(this.scene.tweens.add({ targets: this.caption, alpha: 1, duration: 260 }))
  }

  private revealGate(): void {
    if (!this.gateG) return
    const targets: Phaser.GameObjects.GameObject[] = [this.gateG]
    if (this.gateLabel) targets.push(this.gateLabel)
    this.track(this.scene.tweens.add({ targets, alpha: 1, duration: 420 }))
    this.track(this.scene.tweens.add({ targets: this.gateG, alpha: { from: 1, to: 0.55 }, duration: 520, yoyo: true, repeat: 3, delay: 420 }))
  }
}
