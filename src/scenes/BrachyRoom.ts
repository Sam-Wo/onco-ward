// Interstitial BRACHYTHERAPY minigame - salvage treatment of a RECURRENT soft-tissue sarcoma in the
// old surgical bed. Deliberately DISTINCT from the external-beam RadiationRoom (a rotating-gantry
// beam-aiming/gating game): this is a SPATIAL DOSE-COVERAGE puzzle. Mechanism = mechanic.
//
//   THE BIOLOGY -> THE MECHANIC
//   - You implant a small number of sealed radioactive SOURCES (seeds / catheter dwell points) INTO the
//     tumour bed. Each source emits a dose "cloud" that is intense right beside it and falls off SHARPLY
//     with distance (inverse-square, softened near the source): dose = A / (r^2 + s0^2).
//   - Because summed dose is what matters, you overlap clouds to blanket the whole shaded bed to at least
//     the prescription isodose (>= 95% coverage: no cold spots), while sparing the organs-at-risk that sit
//     just outside the bed - the SKIN surface, a NERVE, a blood VESSEL - each of which must stay UNDER its
//     tolerance dose. A source dropped too close to an organ cooks it (the bar goes red).
//   - The optimisation: a handful of seeds (<= 6), arranged so their overlapping clouds fill the bed
//     without a cold gap AND without over-dosing anything. The rapid falloff is exactly why this WORKS:
//     a seed can push the bed edge to full dose while an organ a short distance further sits well below
//     tolerance - a sharper gradient than external beam, which is why brachytherapy suits a small,
//     well-defined recurrence bed (and re-irradiation of a field that already had external beam).
//
//   Win = bed covered to prescription AND every organ under tolerance. Live readouts show coverage %,
//   each organ as a % of its tolerance, and seeds used. A heat-map draws the summed dose field.
//
// PROTOTYPE: writes NOTHING to State (standalone, unwired) - just a result card + Leave / Retry.
// Scene key 'BrachyRoom'. Registration handled separately (main.ts + DevMenu).
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { Audio } from '../systems/audio'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { State } from '../state/GameState'

// ---- dose model (tuned in a standalone sim so a valid >=95% plan provably exists) ------------------
const A0 = 2800 // base source strength
const S0 = 22 // softening radius (px) - keeps the near-source dose finite
const S02 = S0 * S0
const RX = 1.0 // prescription isodose (100%): a bed point is COVERED when summed dose >= RX
const TOL = 1.5 // organ-at-risk tolerance, as a multiple of RX (over this = toxicity)
const MAX_SOURCES = 6
const COVERAGE_TARGET = 0.95 // >= 95% of the bed must reach RX to deliver

// ---- geometry ----
const FL = { x: 24, y: 64, w: 604, h: 440 } // play field
const PN = { x: 648, y: 64, w: 288, h: 440 } // readout panel
const PX = PN.x + 16
const PW = PN.w - 32

// tumour bed ellipse (the shaded target region)
const BX = 330
const BY = 298
const RX_A = 156
const RY_A = 84

const SAMPLE_STEP = 10 // grid step for coverage / cold-spot detection (matches the solvability sim)
const HEAT_STEP = 8 // grid step for the dose heat-map render
const GRAB_R = 15 // pointer pick radius for selecting/dragging a seed

// seed dwell-strength steps (the optional optimisation lever)
const STRENGTHS = [0.6, 0.8, 1.0, 1.2, 1.4]
const STR_DEFAULT = 2 // index of 1.0

interface Source {
  x: number
  y: number
  str: number // dwell strength multiplier (STRENGTHS value)
}

interface OarDef {
  key: string
  name: string
  sub: string
  color: number
  ax: number
  ay: number
  bx: number
  by: number
  w: number // draw width of the tube
}

// Organs-at-risk: localized structures just OUTSIDE the bed edges, so only the nearest seed or two
// dominate their dose (that is what makes rapid falloff able to spare them). Positions verified against
// the bed ellipse in the tuning sim: a careless even spread over-doses the nerve and vessel; a plan that
// pulls seeds slightly inward from those edges covers the bed and keeps every organ under tolerance.
const OAR_DEFS: OarDef[] = [
  { key: 'skin', name: 'Skin surface', sub: 'necrosis risk', color: PAL.skin, ax: 280, ay: 190, bx: 380, by: 190, w: 9 },
  { key: 'nerve', name: 'Nerve', sub: 'neuropathy', color: PAL.decoyA, ax: 206, ay: 350, bx: 250, by: 378, w: 8 },
  { key: 'vessel', name: 'Blood vessel', sub: 'haemorrhage', color: PAL.decoyB, ax: 496, ay: 266, bx: 504, by: 330, w: 10 },
]

interface Oar extends OarDef {
  pts: Array<[number, number]> // sampled points along the tube (dose read as the hottest of these)
  dose: number
  barFill: Phaser.GameObjects.Rectangle
  barTxt: Phaser.GameObjects.Text
  nameTxt: Phaser.GameObjects.Text
}

export default class BrachyRoom extends Phaser.Scene {
  private launch: LaunchData = {}
  private playing = false
  private done = false

  // plan state
  private sources: Source[] = []
  private selected = -1
  private dragIndex = -1

  // precomputed grids
  private bedSamples: Array<[number, number]> = []
  private candidateGrid: Array<[number, number]> = []

  // live metrics
  private coverage = 0
  private coldCount = 0
  private oars: Oar[] = []

  // graphics layers
  private heatGfx!: Phaser.GameObjects.Graphics
  private coldGfx!: Phaser.GameObjects.Graphics
  private bedGfx!: Phaser.GameObjects.Graphics
  private oarGfx!: Phaser.GameObjects.Graphics
  private sourceGfx!: Phaser.GameObjects.Graphics

  // readouts
  private covFill!: Phaser.GameObjects.Rectangle
  private covTxt!: Phaser.GameObjects.Text
  private srcTxt!: Phaser.GameObjects.Text
  private feedback!: Phaser.GameObjects.Text

  // selected-seed controls
  private selHeader!: Phaser.GameObjects.Text
  private strTxt!: Phaser.GameObjects.Text
  private strMinus!: Button
  private strPlus!: Button
  private removeBtn!: Button

  // deliver
  private deliverBtn!: Button
  private deliverGlow!: Phaser.GameObjects.Rectangle

  constructor() {
    super('BrachyRoom')
  }

  // ================================================================ lifecycle
  create(data?: LaunchData): void {
    this.launch = data ?? {}
    // reset (scenes are reused across restarts)
    this.playing = false
    this.done = false
    this.sources = []
    this.selected = -1
    this.dragIndex = -1
    this.coverage = 0
    this.coldCount = 0
    this.oars = []

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 20, 'PATIENT ROOM - BRACHYTHERAPY (sarcoma recurrence)', 18, PAL.scrub)
    label(this, GAME_W / 2, 43, "Implant seeds into the tumour bed. Each seed's dose falls off sharply - blanket the bed, keep every organ under tolerance.", 11, PAL.muted)

    addExitHatch(this, this.launch)

    this.buildGrids()
    this.buildField()
    this.buildPanel()
    this.setupInput()

    this.recompute()
    this.showIntro()
  }

  // ---- precompute the bed sample set (coverage metric) and the placement candidate grid (autoWin) ----
  private buildGrids(): void {
    this.bedSamples = []
    for (let x = BX - RX_A; x <= BX + RX_A; x += SAMPLE_STEP)
      for (let y = BY - RY_A; y <= BY + RY_A; y += SAMPLE_STEP) if (this.inBed(x, y)) this.bedSamples.push([x, y])
    this.candidateGrid = []
    for (let x = BX - RX_A; x <= BX + RX_A; x += 8)
      for (let y = BY - RY_A; y <= BY + RY_A; y += 8) if (this.inBed(x, y)) this.candidateGrid.push([x, y])
  }

  // ================================================================ dose maths
  private inBed(x: number, y: number): boolean {
    const dx = (x - BX) / RX_A
    const dy = (y - BY) / RY_A
    return dx * dx + dy * dy <= 1
  }

  private doseAt(x: number, y: number, srcs: Source[]): number {
    let d = 0
    for (const s of srcs) d += (A0 * s.str) / ((x - s.x) ** 2 + (y - s.y) ** 2 + S02)
    return d
  }

  private coverageOf(srcs: Source[]): number {
    if (!this.bedSamples.length) return 0
    let c = 0
    for (const [x, y] of this.bedSamples) if (this.doseAt(x, y, srcs) >= RX) c++
    return c / this.bedSamples.length
  }

  private oarDose(o: Oar, srcs: Source[]): number {
    let m = 0
    for (const [x, y] of o.pts) m = Math.max(m, this.doseAt(x, y, srcs))
    return m
  }

  private oarsOk(srcs: Source[]): boolean {
    for (const o of this.oars) if (this.oarDose(o, srcs) > TOL) return false
    return true
  }

  // ================================================================ field build (static art + layers)
  private buildField(): void {
    // soft-tissue backdrop
    this.add.rectangle(FL.x, FL.y, FL.w, FL.h, PAL.panel, 0.35).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(1)
    this.add.text(FL.x + 12, FL.y + 10, 'RESECTION BED - axial view', { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setDepth(2)

    this.heatGfx = this.add.graphics().setDepth(3)
    this.coldGfx = this.add.graphics().setDepth(4)
    this.bedGfx = this.add.graphics().setDepth(5)
    this.oarGfx = this.add.graphics().setDepth(6)
    this.sourceGfx = this.add.graphics().setDepth(9)

    // bed outline (drawn once - it does not move) + label
    this.drawBed()
    label(this, BX, BY - RY_A - 16, 'TUMOUR BED (recurrence)', 11, PAL.tumor).setDepth(7)

    // organs-at-risk: sample their tubes, build the readout name tags, keep display refs
    for (const def of OAR_DEFS) {
      const pts = this.sampleSeg(def.ax, def.ay, def.bx, def.by, 8)
      const nameTxt = this.add
        .text((def.ax + def.bx) / 2, (def.ay + def.by) / 2 - def.w - 8, def.name.toUpperCase(), { fontFamily: FONT, fontSize: '9px', color: css(PAL.muted) })
        .setOrigin(0.5)
        .setDepth(7)
      this.oars.push({ ...def, pts, dose: 0, nameTxt, barFill: undefined as unknown as Phaser.GameObjects.Rectangle, barTxt: undefined as unknown as Phaser.GameObjects.Text })
    }

    // isodose legend (bottom of the field)
    this.buildLegend()
  }

  private sampleSeg(ax: number, ay: number, bx: number, by: number, step: number): Array<[number, number]> {
    const out: Array<[number, number]> = []
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step))
    for (let i = 0; i <= n; i++) out.push([ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n])
    return out
  }

  private drawBed(): void {
    const g = this.bedGfx
    g.clear()
    g.fillStyle(PAL.tumor, 0.06).fillEllipse(BX, BY, RX_A * 2, RY_A * 2)
    // dashed planning-target outline
    g.lineStyle(2, PAL.tumor, 0.85)
    const dash = 0.16
    const gap = 0.12
    for (let a = 0; a < Math.PI * 2; a += dash + gap) {
      g.beginPath()
      g.moveTo(BX + Math.cos(a) * RX_A, BY + Math.sin(a) * RY_A)
      g.lineTo(BX + Math.cos(a + dash) * RX_A, BY + Math.sin(a + dash) * RY_A)
      g.strokePath()
    }
  }

  private buildLegend(): void {
    const y = FL.y + FL.h - 20
    let x = FL.x + 14
    const chip = (col: number, alpha: number, txt: string, sq = true): void => {
      const g = this.add.graphics().setDepth(7)
      g.fillStyle(col, alpha)
      if (sq) g.fillRect(x, y - 6, 12, 12)
      else g.fillRoundedRect(x, y - 4, 16, 8, 3)
      this.add.text(x + 20, y, txt, { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setOrigin(0, 0.5).setDepth(7)
      x += 20 + txt.length * 5.4 + 24
    }
    chip(PAL.good, 0.5, 'covered (>=Rx)')
    chip(PAL.warn, 0.5, 'hot')
    chip(PAL.scrub, 0.7, 'cold spot')
    chip(PAL.antibody, 1, 'seed', false)
  }

  // ================================================================ right readout panel
  private buildPanel(): void {
    this.add.rectangle(PN.x, PN.y, PN.w, PN.h, PAL.panel, 0.3).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(1)
    this.add.text(PX, PN.y + 14, 'TREATMENT PLAN', { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) }).setDepth(2)

    // coverage
    this.add.text(PX, PN.y + 40, 'Bed coverage', { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream) }).setDepth(2)
    this.covTxt = this.add.text(PX + PW, PN.y + 40, '0%', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(1, 0).setDepth(2)
    this.add.rectangle(PX, PN.y + 60, PW, 14, PAL.ink).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(1)
    this.covFill = this.add.rectangle(PX, PN.y + 60, 0, 14, PAL.good).setOrigin(0).setDepth(2)
    // 95% target marker
    this.add.rectangle(PX + COVERAGE_TARGET * PW, PN.y + 57, 2, 20, PAL.cream, 0.8).setOrigin(0).setDepth(3)
    this.add.text(PX + COVERAGE_TARGET * PW, PN.y + 78, 'target 95%', { fontFamily: FONT, fontSize: '9px', color: css(PAL.muted) }).setOrigin(0.5, 0).setDepth(2)

    // seeds used
    this.srcTxt = this.add.text(PX, PN.y + 94, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(2)

    // organs-at-risk
    this.add.text(PX, PN.y + 118, 'ORGANS AT RISK - keep under tolerance', { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) }).setDepth(2)
    this.oars.forEach((o, i) => {
      const y = PN.y + 140 + i * 40
      o.nameTxt = o.nameTxt // (field tag already exists)
      this.add.text(PX, y, o.name, { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream) }).setDepth(2)
      this.add.text(PX + 96, y + 1, o.sub, { fontFamily: FONT, fontSize: '9px', color: css(PAL.muted) }).setDepth(2)
      o.barTxt = this.add.text(PX + PW, y, '0%', { fontFamily: FONT, fontSize: '12px', color: css(PAL.good) }).setOrigin(1, 0).setDepth(2)
      this.add.rectangle(PX, y + 16, PW, 11, PAL.ink).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(1)
      o.barFill = this.add.rectangle(PX, y + 16, 0, 11, PAL.good).setOrigin(0).setDepth(2)
      this.add.rectangle(PX + PW - 2, y + 13, 3, 17, PAL.bad).setOrigin(0).setDepth(3) // tolerance cap
    })

    // selected-seed controls
    this.add.rectangle(PX, PN.y + 268, PW, 1, PAL.line).setOrigin(0).setDepth(2)
    this.selHeader = this.add.text(PX, PN.y + 278, 'SELECTED SEED', { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) }).setDepth(2)
    this.add.text(PX, PN.y + 296, 'dwell strength', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setDepth(2)
    this.strMinus = new Button(this, { x: PX + 24, y: PN.y + 328, w: 34, h: 30, label: '-', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.stepStrength(-1) })
    this.strMinus.setDepth(3)
    this.strTxt = this.add.text(PX + 120, PN.y + 328, '1.0x', { fontFamily: FONT, fontSize: '16px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(3)
    this.strPlus = new Button(this, { x: PX + 216, y: PN.y + 328, w: 34, h: 30, label: '+', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.stepStrength(1) })
    this.strPlus.setDepth(3)
    this.removeBtn = new Button(this, { x: PX + PW / 2, y: PN.y + 366, w: 180, h: 30, label: 'Remove seed', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.removeSelected() })
    this.removeBtn.setDepth(3)

    // deliver
    this.deliverGlow = this.add.rectangle(PN.x + PN.w / 2, PN.y + PN.h - 26, 252, 48, PAL.good, 0).setDepth(2)
    this.deliverBtn = new Button(this, { x: PN.x + PN.w / 2, y: PN.y + PN.h - 26, w: 244, h: 44, label: 'Deliver plan', color: PAL.scrub, textColor: PAL.ink, onClick: () => this.deliver() })
    this.deliverBtn.setDepth(3)

    // shared feedback line (under the field)
    this.feedback = this.add
      .text(FL.x + FL.w / 2, FL.y + FL.h + 14, '', { fontFamily: FONT, fontSize: '12.5px', color: css(PAL.muted), align: 'center', wordWrap: { width: FL.w } })
      .setOrigin(0.5, 0)
      .setDepth(10)

    this.refreshSelectionUi()
  }

  // ================================================================ input
  private setupInput(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      Audio.unlock()
      if (!this.playing || this.done) return
      if (!this.inField(p.x, p.y)) return
      // pick an existing seed to select + drag, else drop a new one
      const hit = this.pickSource(p.x, p.y)
      if (hit >= 0) {
        this.selected = hit
        this.dragIndex = hit
        this.refreshSelectionUi()
        this.drawSources()
        return
      }
      if (this.sources.length >= MAX_SOURCES) {
        this.setFeedback(`All ${MAX_SOURCES} seeds placed. Move or remove one, or select a seed to lower its strength.`, PAL.warn)
        Audio.sfx('back')
        return
      }
      this.sources.push({ x: this.clampFX(p.x), y: this.clampFY(p.y), str: STRENGTHS[STR_DEFAULT] })
      this.selected = this.sources.length - 1
      this.dragIndex = this.selected
      Audio.sfx('bind')
      this.refreshSelectionUi()
      this.recompute()
    })

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.dragIndex < 0 || this.done) return
      this.sources[this.dragIndex].x = this.clampFX(p.x)
      this.sources[this.dragIndex].y = this.clampFY(p.y)
      this.recompute()
    })

    this.input.on('pointerup', () => {
      this.dragIndex = -1
    })

    this.input.keyboard?.on('keydown-DELETE', () => this.removeSelected())
    this.input.keyboard?.on('keydown-BACKSPACE', () => this.removeSelected())
  }

  private inField(x: number, y: number): boolean {
    return x >= FL.x && x <= FL.x + FL.w && y >= FL.y + 24 && y <= FL.y + FL.h - 28
  }
  private clampFX(x: number): number {
    return Phaser.Math.Clamp(x, FL.x + 8, FL.x + FL.w - 8)
  }
  private clampFY(y: number): number {
    return Phaser.Math.Clamp(y, FL.y + 26, FL.y + FL.h - 30)
  }

  private pickSource(x: number, y: number): number {
    let best = -1
    let bestD = GRAB_R * GRAB_R
    for (let i = 0; i < this.sources.length; i++) {
      const d = (this.sources[i].x - x) ** 2 + (this.sources[i].y - y) ** 2
      if (d <= bestD) {
        bestD = d
        best = i
      }
    }
    return best
  }

  private stepStrength(dir: number): void {
    if (this.selected < 0) return
    const cur = STRENGTHS.indexOf(this.sources[this.selected].str)
    const next = Phaser.Math.Clamp((cur < 0 ? STR_DEFAULT : cur) + dir, 0, STRENGTHS.length - 1)
    this.sources[this.selected].str = STRENGTHS[next]
    Audio.sfx('click')
    this.refreshSelectionUi()
    this.recompute()
  }

  private removeSelected(): void {
    if (this.selected < 0 || this.done || !this.playing) return
    this.sources.splice(this.selected, 1)
    this.selected = -1
    this.dragIndex = -1
    Audio.sfx('back')
    this.refreshSelectionUi()
    this.recompute()
  }

  private refreshSelectionUi(): void {
    const has = this.selected >= 0 && this.selected < this.sources.length
    this.selHeader.setText(has ? `SELECTED SEED  #${this.selected + 1}` : 'SELECTED SEED')
    this.strTxt.setText(has ? `${this.sources[this.selected].str.toFixed(1)}x` : '-').setColor(css(has ? PAL.cream : PAL.muted))
    this.strMinus.setDisabled(!has)
    this.strPlus.setDisabled(!has)
    this.removeBtn.setDisabled(!has)
  }

  // ================================================================ recompute + render
  private recompute(): void {
    this.coverage = this.coverageOf(this.sources)
    this.coldCount = 0
    for (const [x, y] of this.bedSamples) if (this.doseAt(x, y, this.sources) < RX) this.coldCount++
    for (const o of this.oars) o.dose = this.oarDose(o, this.sources)

    this.drawHeat()
    this.drawCold()
    this.drawOars()
    this.drawSources()
    this.updateReadouts()
  }

  private heatColor(d: number): { color: number; alpha: number } | null {
    if (d < 0.15) return null
    if (d < RX) return { color: PAL.scrub, alpha: 0.06 + 0.16 * (d / RX) } // building up (cool)
    if (d < 2) return { color: PAL.good, alpha: 0.3 } // prescription shell
    if (d < 3.2) return { color: PAL.warn, alpha: 0.34 } // hot
    return { color: PAL.bad, alpha: 0.42 } // very hot (near a seed)
  }

  private drawHeat(): void {
    const g = this.heatGfx
    g.clear()
    const x0 = Math.max(FL.x + 2, BX - RX_A - 70)
    const x1 = Math.min(FL.x + FL.w - 2, BX + RX_A + 70)
    const y0 = Math.max(FL.y + 24, BY - RY_A - 70)
    const y1 = Math.min(FL.y + FL.h - 26, BY + RY_A + 70)
    for (let x = x0; x <= x1; x += HEAT_STEP) {
      for (let y = y0; y <= y1; y += HEAT_STEP) {
        const c = this.heatColor(this.doseAt(x, y, this.sources))
        if (!c) continue
        g.fillStyle(c.color, c.alpha)
        g.fillRect(x - HEAT_STEP / 2, y - HEAT_STEP / 2, HEAT_STEP, HEAT_STEP)
      }
    }
  }

  private drawCold(): void {
    const g = this.coldGfx
    g.clear()
    if (!this.sources.length) return // before any seed, "cold" everywhere is just noise
    for (const [x, y] of this.bedSamples) {
      if (this.doseAt(x, y, this.sources) < RX) {
        g.fillStyle(PAL.scrub, 0.7).fillRect(x - 3, y - 3, 6, 6)
        g.lineStyle(1, PAL.cream, 0.35).strokeRect(x - 3, y - 3, 6, 6)
      }
    }
  }

  private drawOars(): void {
    const g = this.oarGfx
    g.clear()
    for (const o of this.oars) {
      const frac = o.dose / TOL
      const over = o.dose > TOL
      const hot = frac >= 0.85
      const col = over ? PAL.bad : hot ? PAL.warn : o.color
      // the tube
      g.lineStyle(o.w + (over ? 4 : 0), col, over ? 1 : 0.95)
      g.beginPath()
      g.moveTo(o.ax, o.ay)
      g.lineTo(o.bx, o.by)
      g.strokePath()
      // rounded caps
      g.fillStyle(col, over ? 1 : 0.95)
      g.fillCircle(o.ax, o.ay, o.w / 2)
      g.fillCircle(o.bx, o.by, o.w / 2)
      // a danger halo when over tolerance
      if (over) {
        g.lineStyle(2, PAL.bad, 0.6)
        for (const [x, y] of o.pts) g.strokeCircle(x, y, o.w)
      }
      this.oarNameColor(o, over ? PAL.bad : hot ? PAL.warn : PAL.muted)
    }
  }

  private oarNameColor(o: Oar, col: number): void {
    o.nameTxt.setColor(css(col))
  }

  private drawSources(): void {
    const g = this.sourceGfx
    g.clear()
    this.sources.forEach((s, i) => {
      const sel = i === this.selected
      // seed capsule (metallic) with a bright core
      g.fillStyle(PAL.ink, 0.9).fillRoundedRect(s.x - 8, s.y - 4, 16, 8, 3)
      g.fillStyle(PAL.antibody, 1).fillRoundedRect(s.x - 7, s.y - 3, 14, 6, 3)
      g.fillStyle(PAL.cream, 1).fillCircle(s.x, s.y, 1.6)
      // strength ticks (bigger dwell = a wider bright band)
      const half = 2 + (STRENGTHS.indexOf(s.str) >= 0 ? STRENGTHS.indexOf(s.str) : STR_DEFAULT)
      g.fillStyle(PAL.antigen, 0.9).fillRect(s.x - half, s.y - 1, half * 2, 2)
      if (sel) {
        g.lineStyle(2, PAL.antigen, 1).strokeCircle(s.x, s.y, 13)
      }
    })
  }

  private updateReadouts(): void {
    // coverage
    this.covFill.width = Phaser.Math.Clamp(this.coverage, 0, 1) * PW
    const covOk = this.coverage >= COVERAGE_TARGET
    this.covFill.setFillStyle(covOk ? PAL.good : PAL.warn)
    this.covTxt.setText(`${Math.round(this.coverage * 100)}%`).setColor(css(covOk ? PAL.good : PAL.cream))
    this.srcTxt.setText(`Seeds used: ${this.sources.length} / ${MAX_SOURCES}   -   cold spots: ${this.coldCount}`)

    // organs
    let anyOver = false
    for (const o of this.oars) {
      const frac = o.dose / TOL
      const tone = frac >= 1 ? PAL.bad : frac >= 0.85 ? PAL.warn : PAL.good
      if (frac >= 1) anyOver = true
      o.barFill.width = Phaser.Math.Clamp(frac, 0, 1) * PW
      o.barFill.setFillStyle(tone)
      o.barTxt.setText(`${Math.round(frac * 100)}%`).setColor(css(tone))
    }

    // deliver readiness (glow only; the button text always invites a press for coaching)
    const ready = this.coverage >= COVERAGE_TARGET && !anyOver
    this.deliverBtn.setLabel(ready ? 'Deliver plan  >' : 'Deliver plan')
    if (!ready) this.deliverGlow.setFillStyle(PAL.good, 0)
  }

  // ================================================================ deliver / evaluate
  private deliver(): void {
    if (!this.playing || this.done) return
    const over = this.oars.filter((o) => o.dose > TOL)
    if (over.length) {
      const worst = over.reduce((a, b) => (b.dose > a.dose ? b : a))
      Audio.sfx('lose')
      this.cameras.main.shake(130, 0.004)
      this.setFeedback(`${worst.name} is over tolerance (${Math.round((worst.dose / TOL) * 100)}% of the limit). Pull the nearest seed back or lower its strength - dose falls off fast, so a little distance spares it.`, PAL.bad)
      return
    }
    if (this.coverage < COVERAGE_TARGET) {
      Audio.sfx('back')
      this.setFeedback(`Cold spots remain - coverage ${Math.round(this.coverage * 100)}% (need ${Math.round(COVERAGE_TARGET * 100)}%). The blue cells are under-dosed; add a seed or nudge one to overlap them.`, PAL.warn)
      return
    }
    this.win()
  }

  private setFeedback(msg: string, color: number = PAL.muted): void {
    this.feedback.setText(msg).setColor(css(color))
  }

  // ================================================================ self-contained how-to intro
  private showIntro(): void {
    const objs: Phaser.GameObjects.GameObject[] = []
    const cw = 648
    const ch = 372
    const cx = GAME_W / 2
    const cy = GAME_H / 2
    const left = cx - cw / 2
    const top = cy - ch / 2
    const pad = 30
    const x0 = left + pad

    objs.push(this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.85).setOrigin(0).setDepth(500).setInteractive())
    objs.push(this.add.rectangle(cx, cy, cw, ch, PAL.panel).setStrokeStyle(2, PAL.scrub).setDepth(501))
    objs.push(this.add.text(x0, top + pad, 'RADIATION ONCOLOGY', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(502))
    objs.push(
      this.add
        .text(x0, top + pad + 20, 'Brachytherapy - Dose Coverage', { fontFamily: FONT, fontSize: '22px', color: css(PAL.scrub), fontStyle: 'bold', wordWrap: { width: cw - pad * 2 } })
        .setDepth(502),
    )
    objs.push(this.add.rectangle(x0, top + pad + 58, 130, 2, PAL.scrub).setOrigin(0).setDepth(502))

    const rows: [string, string][] = [
      ['WHY', "The sarcoma has recurred in the old surgical bed, which already had external beam. Brachytherapy implants sealed sources INSIDE the bed: dose falls off with the square of distance, so it treats the bed hard while sparing tissue a short step away - ideal for a small re-irradiation target."],
      ['DO', 'Click inside the bed to drop a seed (up to 6); drag to reposition; select one to tune its dwell strength or remove it. Overlap the clouds to paint the whole bed green.'],
      ['GOAL', 'Cover >= 95% of the bed to the prescription isodose (no cold spots) while keeping the skin, nerve, and vessel each UNDER tolerance. Then deliver.'],
    ]
    let ry = top + pad + 80
    for (const [lab, body] of rows) {
      objs.push(this.add.text(x0, ry, lab, { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub), fontStyle: 'bold' }).setDepth(502))
      const b = this.add.text(x0 + 56, ry - 1, body, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), wordWrap: { width: cw - pad * 2 - 56 }, lineSpacing: 4 }).setDepth(502)
      objs.push(b)
      ry += Math.max(b.height, 18) + 12
    }

    const begin = new Button(this, {
      x: cx + cw / 2 - 96,
      y: cy + ch / 2 - 34,
      w: 152,
      h: 40,
      label: 'Begin  >',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => {
        objs.forEach((o) => o.destroy())
        begin.destroy()
        this.start()
      },
    })
    begin.setDepth(503)
  }

  private start(): void {
    this.playing = true
    this.setFeedback('Click inside the dashed bed to implant your first seed.', PAL.muted)
  }

  // ================================================================ main loop (light polish only)
  update(time: number): void {
    if (this.done) return
    // pulse the deliver glow when the plan is valid, and throb any over-tolerance organ
    const anyOver = this.oars.some((o) => o.dose > TOL)
    const ready = this.playing && this.coverage >= COVERAGE_TARGET && !anyOver
    this.deliverGlow.setFillStyle(PAL.good, ready ? 0.25 + 0.2 * Math.sin(time / 200) : 0)
  }

  // ================================================================ win
  private win(): void {
    if (this.done) return
    this.done = true
    this.playing = false
    Audio.sfx('win')
    // Campaign run (Mara's sarcoma salvage, launched from the recurrence bridge): complete the case.
    // Practice runs (#BrachyRoom, Dev Menu) write nothing.
    if (!isPractice(this.launch)) {
      const c = State.case('sarcoma_surgery')
      if (!c.roomsCleared.includes('brachy')) c.roomsCleared.push('brachy')
      c.complete = true
      State.save()
    }

    const worst = Math.max(0, ...this.oars.map((o) => Math.round((o.dose / TOL) * 100)))

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(620).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(621)
    const bg = this.add.rectangle(0, 0, 700, 372, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -166, 'RADIATION ONCOLOGY - PLAN APPROVED', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -140, 'Bed covered, organs spared', { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -108,
        `Prescription isodose covers ${Math.round(this.coverage * 100)}% of the recurrence bed with ${this.sources.length} seed${this.sources.length === 1 ? '' : 's'}, and the hottest organ sits at ${worst}% of tolerance.\n\n` +
          'You overlapped the sources so their summed dose blankets the bed with no cold spot, yet the skin, nerve, and vessel just outside it stay under tolerance. That is only possible because the dose falls off with the SQUARE of distance: a seed can drive the bed edge to full dose while a structure a short step further already sits far below it.\n\n' +
          'Real-world grounding: interstitial / HDR brachytherapy places sealed sources (or catheter dwell positions) directly in the target. The steep inverse-square gradient gives a far more conformal, tightly bounded high-dose region than external beam - which is exactly why it suits a small, well-defined recurrence bed and RE-IRRADIATION of a field that already received external-beam radiotherapy, where sparing the surrounding tissue is paramount.',
        { fontFamily: FONT, fontSize: '12.5px', color: css(PAL.cream), align: 'center', wordWrap: { width: 636 }, lineSpacing: 4 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 156, w: 210, h: 44, label: 'Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(622)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 156,
      w: 210,
      h: 44,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'Brachytherapy: recurrence bed covered to prescription, organs spared. Salvage plan approved.'),
    }).setDepth(622)
  }

  // ================================================================ headless test hook
  // Drives a full WIN with no pointer input: a deterministic greedy that adds the seed which most
  // improves bed coverage without tripping any organ, until coverage clears the target (the tuning sim
  // proves a valid plan exists), then delivers. Mirrors the on-screen constraints exactly.
  public autoWinForTest(): void {
    this.playing = true
    this.done = false
    this.sources = []
    this.selected = -1
    this.dragIndex = -1
    for (let n = 0; n < MAX_SOURCES; n++) {
      let best: Source | null = null
      let bestCov = this.coverageOf(this.sources)
      for (const [x, y] of this.candidateGrid) {
        const trial = this.sources.concat([{ x, y, str: 1 }])
        if (!this.oarsOk(trial)) continue
        const cov = this.coverageOf(trial)
        if (cov > bestCov + 1e-6) {
          bestCov = cov
          best = { x, y, str: 1 }
        }
      }
      if (!best) break
      this.sources.push(best)
      if (this.coverageOf(this.sources) >= COVERAGE_TARGET) break
    }
    this.recompute()
    this.deliver()
  }
}
