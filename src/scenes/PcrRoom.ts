// qPCR minigame (CML case - detecting the BCR-ABL1 fusion / Philadelphia chromosome). This is the
// DIAGNOSTIC that precedes the TKI: a quantitative PCR that confirms the fusion kinase a TKI targets.
// Two beats, and the mechanic IS the biology:
//
//   BEAT 1 - THERMOCYCLING (a light, forgiving rhythm). A pointer sweeps a 3-phase wheel:
//     Denature (95C) -> Anneal (60C) -> Extend (72C). Press CYCLE (E / click / button) while the
//     pointer sits in the current phase's glowing zone. A clean hit advances the phase; catching all
//     three finishes one CYCLE and DOUBLES the amplicon - a live copy count 1 -> 2 -> 4 -> 8 -> 16...
//     and a rising amplification bar (this is exponential amplification, made visible). A mistimed
//     press just stalls that phase for a beat - no harsh punishment, because it is a diagnostic.
//
//   BEAT 2 - THE READOUT (the qPCR curve). As cycles accumulate, a fluorescence amplification curve
//     climbs on the graph at right, over a dashed THRESHOLD line. Because the sample carries BCR-ABL1,
//     the fusion-specific primers make product, so the PATIENT lane rises and crosses threshold at a
//     cycle number = the Ct. A no-template CONTROL lane stays flat (specificity). Crossing = POSITIVE.
//
// WIN when enough clean cycles push the curve across threshold and the player reads the positive call.
// Self-contained + replayable; scene key 'PcrRoom'. Writes NOTHING to State (prototype). No i18n.

import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { Audio } from '../systems/audio'
import { type LaunchData, leaveRoom, exitLabel, isPractice } from '../systems/practice'
import { State } from '../state/GameState'

// ---- thermocycler wheel geometry ----
const WX = 262
const WY = 248
const WHEEL_R = 92
const OMEGA = 2.1 // rad/s the pointer sweeps (a full lap ~3s - a gentle rhythm)
const HALF = Math.PI / 3 // half-width of each 120-degree phase sector (the forgiving hit band)
const STALL = 0.4 // s a mistimed press stalls before you can try again

// ---- the three thermal phases (visited in order as the pointer sweeps clockwise) ----
const PHASES = [
  { name: 'DENATURE', temp: '95°C', tempC: 95, color: PAL.bad, center: -Math.PI / 2 }, // top
  { name: 'ANNEAL', temp: '60°C', tempC: 60, color: PAL.scrub, center: Math.PI / 6 }, // lower-right
  { name: 'EXTEND', temp: '72°C', tempC: 72, color: PAL.good, center: (5 * Math.PI) / 6 }, // lower-left
] as const

// ---- amplification / cycle economy ----
const BLOCK = 4 // PCR cycles the plotted run advances per completed gameplay cycle
const MAX_CYCLES = 8 // safety cap on gameplay cycles
const PCR_MAX = 40 // x-axis extent of the qPCR plot (a full 40-cycle run)
const REVEAL_SPEED = 24 // PCR cycles/s the curve animates open toward the run so far

// ---- fluorescence model: a logistic in PCR-cycle number (the classic qPCR sigmoid) ----
const F_BASE = 0.03
const F_MAX = 0.95
const F_MID = 27
const F_K = 0.35
const THRESH = 0.25 // the dashed detection threshold (normalised fluorescence / delta-Rn)
const fluor = (p: number): number => F_BASE + F_MAX / (1 + Math.exp(-F_K * (p - F_MID)))
const ctrl = (p: number): number => F_BASE + 0.018 + 0.012 * Math.sin(p * 0.6) // no-template control: flat
function computeCrossing(): number {
  for (let p = 0; p <= PCR_MAX; p += 0.05) if (fluor(p) >= THRESH) return p
  return PCR_MAX
}
const CROSS_PCR = computeCrossing() // ~23.6
const CT = Math.round(CROSS_PCR) // the Ct we report (~24)
const CROSS_CYCLE = Math.ceil(CROSS_PCR / BLOCK) // gameplay cycles needed to cross (~6)

// ---- qPCR plot rectangle ----
const PX0 = 520
const PY0 = 112
const PX1 = 908
const PY1 = 356
const PW = PX1 - PX0
const PH = PY1 - PY0

// ---- temperature gauge (vertical thermometer) ----
const THX = 52
const THTOP = 150
const THBOT = 352
const AMPX = 96
const AMPY = 410
const AMPW = 332

export default class PcrRoom extends Phaser.Scene {
  // ---- headless-test-visible-ish state ----
  private launch: LaunchData = {}
  private playing = false
  private done = false
  private crossed = false
  private phaseIndex = 0
  private cyclesDone = 0
  private copies = 1
  private pcrRun = 0
  private revealPcr = 0
  private ptrAngle = -Math.PI / 2
  private cooldown = 0
  private ct = 0

  // ---- display objects ----
  private wheelG!: Phaser.GameObjects.Graphics
  private graphG!: Phaser.GameObjects.Graphics
  private thermoG!: Phaser.GameObjects.Graphics
  private centerTempTxt!: Phaser.GameObjects.Text
  private centerPhaseTxt!: Phaser.GameObjects.Text
  private copyTxt!: Phaser.GameObjects.Text
  private cycleCountTxt!: Phaser.GameObjects.Text
  private ampFill!: Phaser.GameObjects.Rectangle
  private statusTxt!: Phaser.GameObjects.Text
  private ctLabel!: Phaser.GameObjects.Text
  private sectorLabels: Phaser.GameObjects.Text[] = []
  private wells: Phaser.GameObjects.Arc[] = []
  private curBanner?: Phaser.GameObjects.Text
  private readBtn?: Button

  constructor() {
    super('PcrRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    // reset (scenes are reused across restarts)
    this.playing = false
    this.done = false
    this.crossed = false
    this.phaseIndex = 0
    this.cyclesDone = 0
    this.copies = 1
    this.pcrRun = 0
    this.revealPcr = 0
    this.ptrAngle = -Math.PI / 2
    this.cooldown = 0
    this.ct = 0
    this.sectorLabels = []
    this.wells = []
    this.curBanner = undefined
    this.readBtn = undefined

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 20, 'PCR LAB - qPCR ASSAY (BCR-ABL1)', 18, PAL.scrub)
    label(this, GAME_W / 2, 42, 'Run the thermocycler to amplify the fusion transcript, then watch the curve cross threshold.', 11, PAL.muted)

    this.buildLeft()
    this.buildGraph()
    this.buildHud()
    this.buildQuit()
    this.setupInput()

    this.refreshPhase()
    this.updateReadout()
    this.showIntro()
  }

  // ======================================================== left column: thermocycler + gauge + wheel
  private buildLeft(): void {
    this.add.rectangle(24, 64, 404, 408, PAL.panel, 0.4).setOrigin(0).setStrokeStyle(1, PAL.line)
    label(this, 226, 80, 'THERMOCYCLER BLOCK', 11, PAL.muted)

    // sample wells - retinted to the current phase's temperature colour (the block heats/cools)
    for (let i = 0; i < 8; i++) {
      const wx = 76 + i * 44
      this.add.circle(wx, 100, 8, PAL.ink).setStrokeStyle(1, PAL.line)
      this.wells.push(this.add.circle(wx, 100, 6, PAL.scrub, 0.85))
    }

    this.buildThermoStatic()
    this.thermoG = this.add.graphics().setDepth(9)

    // the interactive wheel hit-zone (click near the wheel = a Cycle press)
    this.add
      .circle(WX, WY, WHEEL_R + 18, 0xffffff, 0.001)
      .setDepth(6)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        Audio.unlock()
        this.onCycle()
      })

    this.wheelG = this.add.graphics().setDepth(10)

    // sector labels (name + temp) sit just outside the ring
    PHASES.forEach((p, i) => {
      const lx = WX + Math.cos(p.center) * (WHEEL_R + 30)
      const ly = WY + Math.sin(p.center) * (WHEEL_R + 30)
      this.sectorLabels.push(
        this.add
          .text(lx, ly, `${p.name}\n${p.temp}`, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted), align: 'center' })
          .setOrigin(0.5)
          .setDepth(12),
      )
    })

    // wheel centre: current target phase + temperature readout
    label(this, WX, 218, 'TARGET', 9, PAL.muted).setDepth(12)
    this.centerTempTxt = this.add.text(WX, 244, '', { fontFamily: FONT, fontSize: '26px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(12)
    this.centerPhaseTxt = this.add.text(WX, 270, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(12)

    // readouts below the wheel: copy count + amplification bar + cycle count
    label(this, WX, 360, 'AMPLICON COPIES', 11, PAL.muted).setDepth(12)
    this.copyTxt = this.add.text(WX, 384, '', { fontFamily: FONT, fontSize: '22px', color: css(PAL.antigen) }).setOrigin(0.5).setDepth(12)
    label(this, AMPX, 400, 'amplification', 9, PAL.muted, 0).setDepth(12)
    this.add.rectangle(AMPX, AMPY, AMPW, 14, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.ampFill = this.add.rectangle(AMPX, AMPY, 0, 14, PAL.antigen).setOrigin(0)
    this.cycleCountTxt = this.add.text(WX, 436, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setOrigin(0.5).setDepth(12)
    label(this, WX, 456, 'press CYCLE when the pointer is in the glowing phase zone', 9, PAL.muted).setDepth(12)
  }

  private buildThermoStatic(): void {
    label(this, THX, THTOP - 18, '°C', 10, PAL.muted)
    // tube outline + bulb
    const g = this.add.graphics().setDepth(8)
    g.fillStyle(PAL.ink, 1).fillRoundedRect(THX - 8, THTOP, 16, THBOT - THTOP, 5)
    g.lineStyle(1, PAL.line, 1).strokeRoundedRect(THX - 8, THTOP, 16, THBOT - THTOP, 5)
    g.fillStyle(PAL.ink, 1).fillCircle(THX, THBOT + 10, 12)
    g.lineStyle(1, PAL.line, 1).strokeCircle(THX, THBOT + 10, 12)
    // ticks at the three phase temperatures
    for (const v of [60, 72, 95]) {
      const y = this.tempToY(v)
      this.add.rectangle(THX + 10, y, 8, 2, PAL.line).setOrigin(0, 0.5)
      this.add.text(THX + 22, y, `${v}`, { fontFamily: FONT, fontSize: '9px', color: css(PAL.muted) }).setOrigin(0, 0.5)
    }
  }

  private tempToY(t: number): number {
    return THBOT - ((t - 55) / 45) * (THBOT - THTOP)
  }

  // ======================================================== right column: the qPCR amplification plot
  private buildGraph(): void {
    this.add.rectangle(440, 64, 496, 408, PAL.panel, 0.4).setOrigin(0).setStrokeStyle(1, PAL.line)
    label(this, 688, 80, 'qPCR AMPLIFICATION - fluorescence vs PCR cycle', 11, PAL.muted)

    const gS = this.add.graphics().setDepth(4)
    // axes
    gS.lineStyle(1.5, PAL.line, 1)
    gS.lineBetween(PX0, PY0 - 6, PX0, PY1) // y-axis
    gS.lineBetween(PX0, PY1, PX1, PY1) // x-axis
    // x ticks + labels (PCR cycle number)
    for (let c = 0; c <= PCR_MAX; c += 10) {
      const x = this.xForPcr(c)
      gS.lineStyle(1, PAL.line, 0.8).lineBetween(x, PY1, x, PY1 + 4)
      this.add.text(x, PY1 + 6, `${c}`, { fontFamily: FONT, fontSize: '9px', color: css(PAL.muted) }).setOrigin(0.5, 0)
    }
    // y ticks
    for (const f of [0, 0.5, 1]) {
      const y = this.yForF(f)
      gS.lineStyle(1, PAL.line, 0.8).lineBetween(PX0 - 4, y, PX0, y)
      this.add.text(PX0 - 8, y, `${f.toFixed(1)}`, { fontFamily: FONT, fontSize: '9px', color: css(PAL.muted) }).setOrigin(1, 0.5)
    }
    this.add.text(PX0 - 8, PY0 - 8, 'ΔRn', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setOrigin(1, 0.5)
    this.add.text(PX1, PY1 + 6, 'PCR cycle', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setOrigin(1, 0)

    // dashed detection threshold
    const ty = this.yForF(THRESH)
    gS.lineStyle(1.5, PAL.warn, 0.9)
    for (let x = PX0; x < PX1; x += 10) gS.lineBetween(x, ty, Math.min(x + 6, PX1), ty)
    this.add.text(PX1 - 2, ty - 10, 'threshold', { fontFamily: FONT, fontSize: '9px', color: css(PAL.warn) }).setOrigin(1, 1)

    // legend
    this.add.rectangle(PX0 + 6, 388, 16, 4, PAL.antigen).setOrigin(0, 0.5)
    this.add.text(PX0 + 28, 388, 'Patient - BCR-ABL1 primers', { fontFamily: FONT, fontSize: '11px', color: css(PAL.cream) }).setOrigin(0, 0.5)
    this.add.rectangle(PX0 + 6, 408, 16, 4, PAL.muted).setOrigin(0, 0.5)
    this.add.text(PX0 + 28, 408, 'No-template control', { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setOrigin(0, 0.5)

    // Ct callout (hidden until the crossing)
    this.ctLabel = this.add
      .text(0, 0, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.antigen) })
      .setOrigin(0, 1)
      .setDepth(12)
      .setVisible(false)

    // running status line
    this.statusTxt = this.add
      .text(688, 436, 'Amplifying - waiting for the patient curve to cross threshold', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) })
      .setOrigin(0.5)

    this.graphG = this.add.graphics().setDepth(6)
  }

  private xForPcr(p: number): number {
    return PX0 + (Phaser.Math.Clamp(p, 0, PCR_MAX) / PCR_MAX) * PW
  }

  private yForF(f: number): number {
    return PY1 - Phaser.Math.Clamp(f, 0, 1) * PH
  }

  // ======================================================== HUD / quit / input
  private buildHud(): void {
    this.add.rectangle(0, GAME_H - 52, GAME_W, 52, PAL.ink).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(15)
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H - 26,
      w: 240,
      h: 40,
      label: '▶ CYCLE (E)',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => this.onCycle(),
    }).setDepth(20)
    label(this, 20, GAME_H - 26, 'Press when the pointer sits in\nthe glowing phase zone.', 10, PAL.muted, 0).setDepth(20)
    label(this, GAME_W - 20, GAME_H - 26, 'Each full cycle DOUBLES the\namplicon. Cross threshold to call it.', 10, PAL.muted, 1).setDepth(20)
  }

  private buildQuit(): void {
    new Button(this, {
      x: 86,
      y: 22,
      w: 150,
      h: 30,
      label: exitLabel(this.launch),
      color: PAL.panel,
      textColor: PAL.muted,
      onClick: () => leaveRoom(this, this.launch),
    }).setDepth(550)
  }

  private setupInput(): void {
    const key = (ev: KeyboardEvent): void => {
      if (ev.repeat) return
      Audio.unlock()
      this.onCycle()
    }
    this.input.keyboard?.on('keydown-E', key)
    this.input.keyboard?.on('keydown-SPACE', key)
  }

  // ======================================================== self-contained intro overlay
  private showIntro(): void {
    const objs: Phaser.GameObjects.GameObject[] = []
    const cx = GAME_W / 2
    const cy = GAME_H / 2
    const cw = 640
    const ch = 384
    const left = cx - cw / 2
    const top = cy - ch / 2
    const pad = 30
    const x0 = left + pad

    objs.push(this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.85).setOrigin(0).setDepth(500).setInteractive())
    objs.push(this.add.rectangle(cx, cy, cw, ch, PAL.panel).setStrokeStyle(2, PAL.antigen).setDepth(501))
    objs.push(this.add.text(x0, top + pad, 'MOLECULAR DIAGNOSTICS', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(502))
    objs.push(
      this.add
        .text(x0, top + pad + 20, 'qPCR - Detecting BCR-ABL1', { fontFamily: FONT, fontSize: '22px', color: css(PAL.antigen), fontStyle: 'bold', wordWrap: { width: cw - pad * 2 } })
        .setDepth(502),
    )
    objs.push(this.add.rectangle(x0, top + pad + 58, 120, 2, PAL.antigen).setOrigin(0).setDepth(502))

    const rows: [string, string][] = [
      ['WHY', 'This CML patient may carry the Philadelphia chromosome: the BCR-ABL1 fusion that builds a hyperactive tyrosine kinase. Fusion-specific primers amplify it only if it is present.'],
      ['DO', 'Press CYCLE (E / click / the button) when the pointer sits in the glowing phase zone - Denature 95, Anneal 60, Extend 72. Each full cycle DOUBLES the DNA copies.'],
      ['GOAL', 'Amplify until the fluorescence curve crosses the dashed threshold. The patient lane rises, the control stays flat. A crossing means BCR-ABL1 POSITIVE - read the Ct.'],
    ]
    let ry = top + pad + 80
    for (const [lab, body] of rows) {
      objs.push(this.add.text(x0, ry, lab, { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen), fontStyle: 'bold' }).setDepth(502))
      const b = this.add.text(x0 + 56, ry - 1, body, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), wordWrap: { width: cw - pad * 2 - 56 }, lineSpacing: 4 }).setDepth(502)
      objs.push(b)
      ry += Math.max(b.height, 18) + 14
    }

    const begin = (): void => {
      objs.forEach((o) => o.destroy())
      this.start()
    }
    objs.push(
      new Button(this, { x: cx + cw / 2 - 96, y: cy + ch / 2 - 34, w: 152, h: 40, label: 'Begin ▸', color: PAL.antigen, textColor: PAL.ink, onClick: begin }).setDepth(503),
    )
  }

  private start(): void {
    this.playing = true
    this.refreshPhase()
    this.banner('LOAD SAMPLE - amplify the fusion transcript', PAL.antigen)
  }

  // ======================================================== main loop
  update(_t: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05)

    // the pointer sweeps continuously (the field is alive even under the intro)
    this.ptrAngle = Phaser.Math.Angle.Wrap(this.ptrAngle + OMEGA * dt)
    this.drawWheel()

    if (this.cooldown > 0) this.cooldown -= dt

    // animate the curve open toward the run completed so far
    if (this.revealPcr < this.pcrRun) this.revealPcr = Math.min(this.pcrRun, this.revealPcr + REVEAL_SPEED * dt)
    this.drawGraph()

    // the moment the revealed patient curve passes the crossing point, call it
    if (!this.crossed && this.cyclesDone > 0 && this.revealPcr >= CROSS_PCR) this.crossThreshold()
  }

  private onCycle(): void {
    if (!this.playing || this.done || this.crossed) return
    if (this.cooldown > 0) return
    const target = PHASES[this.phaseIndex]
    const hit = Math.abs(Phaser.Math.Angle.Wrap(this.ptrAngle - target.center)) <= HALF + 0.001
    if (hit) {
      Audio.sfx('confirm')
      this.pingPointer(target.color)
      this.floatText(WX, 140, `${target.name} locked`, target.color)
      this.phaseIndex++
      if (this.phaseIndex >= PHASES.length) {
        this.phaseIndex = 0
        this.completeCycle()
      }
      this.refreshPhase()
    } else {
      Audio.sfx('back')
      this.cooldown = STALL
      this.floatText(WX, 140, `hold - wait for ${target.name}`, PAL.muted)
    }
  }

  // one full Denature->Anneal->Extend cycle finished: the amplicon doubles and the run advances
  private completeCycle(): void {
    if (this.done || this.crossed) return
    if (this.cyclesDone >= MAX_CYCLES) return
    this.cyclesDone++
    const before = this.copies
    this.copies = Math.pow(2, this.cyclesDone)
    this.pcrRun = Math.min(PCR_MAX, this.cyclesDone * BLOCK)
    Audio.sfx('bind')
    this.floatText(WX, 384, `×2   ${before} → ${this.copies}`, PAL.antigen)
    this.updateReadout()
  }

  // the patient lane crossed threshold -> POSITIVE. Freeze the rhythm and offer the read.
  private crossThreshold(): void {
    if (this.crossed) return
    this.crossed = true
    this.playing = false
    this.ct = CT
    this.pcrRun = PCR_MAX // let the curve reveal fully so the plateau shows above the line
    Audio.sfx('win')
    const xc = this.xForPcr(CROSS_PCR)
    const yc = this.yForF(THRESH)
    this.ctLabel.setText(`Ct = ${CT}`).setPosition(xc + 6, yc - 6).setVisible(true)
    this.statusTxt.setText(`THRESHOLD CROSSED - POSITIVE (Ph+) - Ct = ${CT}`).setColor(css(PAL.antigen))
    this.banner(`Patient lane crossed threshold - POSITIVE (Ct = ${CT})`, PAL.antigen)
    this.time.delayedCall(900, () => {
      if (!this.done) this.showReadResult()
    })
  }

  private showReadResult(): void {
    if (this.done || this.readBtn) return
    this.readBtn = new Button(this, {
      x: GAME_W / 2,
      y: GAME_H - 26,
      w: 280,
      h: 40,
      label: 'Read the result ▸',
      color: PAL.antigen,
      textColor: PAL.ink,
      onClick: () => this.win(),
    }).setDepth(30)
  }

  // ======================================================== drawing
  private drawWheel(): void {
    const g = this.wheelG
    g.clear()
    g.lineStyle(3, PAL.line, 0.8).strokeCircle(WX, WY, WHEEL_R)
    PHASES.forEach((p, i) => {
      const active = i === this.phaseIndex && this.playing && !this.crossed
      g.lineStyle(active ? 16 : 11, p.color, active ? 0.95 : 0.4)
      g.beginPath()
      g.arc(WX, WY, WHEEL_R, p.center - HALF, p.center + HALF)
      g.strokePath()
    })
    g.lineStyle(1, PAL.line, 0.5).strokeCircle(WX, WY, WHEEL_R - 24)
    // pointer - turns cyan when it is inside the current target zone (press now)
    const onTarget = this.playing && !this.crossed && Math.abs(Phaser.Math.Angle.Wrap(this.ptrAngle - PHASES[this.phaseIndex].center)) <= HALF
    const tipX = WX + Math.cos(this.ptrAngle) * (WHEEL_R - 4)
    const tipY = WY + Math.sin(this.ptrAngle) * (WHEEL_R - 4)
    g.lineStyle(4, onTarget ? PAL.antigen : PAL.cream, 1)
    g.beginPath()
    g.moveTo(WX, WY)
    g.lineTo(tipX, tipY)
    g.strokePath()
    g.fillStyle(onTarget ? PAL.antigen : PAL.cream, 1).fillCircle(tipX, tipY, 7)
    g.fillStyle(PAL.ink, 1).fillCircle(WX, WY, 10)
    g.lineStyle(2, PAL.line, 1).strokeCircle(WX, WY, 10)
  }

  private drawGraph(): void {
    const g = this.graphG
    g.clear()
    // no-template control (flat) - revealed alongside the patient lane
    g.lineStyle(2.5, PAL.muted, 0.85)
    this.plotCurve(g, ctrl)
    // patient (BCR-ABL1) - the cyan lane that rises and crosses
    g.lineStyle(3, PAL.antigen, 1)
    this.plotCurve(g, fluor)
    // Ct crossing marker
    if (this.crossed) {
      const xc = this.xForPcr(CROSS_PCR)
      const yc = this.yForF(THRESH)
      g.fillStyle(PAL.antigen, 1).fillCircle(xc, yc, 5)
      g.lineStyle(1.5, PAL.antigen, 0.7)
      for (let y = yc; y < PY1; y += 8) g.lineBetween(xc, y, xc, Math.min(y + 4, PY1))
    }
  }

  private plotCurve(g: Phaser.GameObjects.Graphics, fn: (p: number) => number): void {
    const end = this.revealPcr
    if (end <= 0) return
    g.beginPath()
    let started = false
    for (let p = 0; p <= end + 0.0001; p += 0.5) {
      const x = this.xForPcr(p)
      const y = this.yForF(fn(p))
      if (!started) {
        g.moveTo(x, y)
        started = true
      } else g.lineTo(x, y)
    }
    g.strokePath()
  }

  // ======================================================== small state refreshers
  private refreshPhase(): void {
    const p = PHASES[this.phaseIndex]
    this.centerPhaseTxt.setText(p.name).setColor(css(p.color))
    this.centerTempTxt.setText(p.temp).setColor(css(p.color))
    this.sectorLabels.forEach((t, i) => t.setColor(css(i === this.phaseIndex && this.playing && !this.crossed ? PHASES[i].color : PAL.muted)))
    this.wells.forEach((w) => w.setFillStyle(p.color, 0.85))
    this.updateThermo()
  }

  private updateThermo(): void {
    const g = this.thermoG
    g.clear()
    const p = PHASES[this.phaseIndex]
    const y = this.tempToY(p.tempC)
    g.fillStyle(p.color, 0.9).fillRoundedRect(THX - 6, y, 12, THBOT - y, 4)
    g.fillStyle(p.color, 1).fillCircle(THX, THBOT + 10, 9)
    g.lineStyle(2, PAL.cream, 0.9).lineBetween(THX - 12, y, THX + 12, y)
  }

  private updateReadout(): void {
    this.copyTxt.setText(`${this.copies.toLocaleString()} ${this.copies === 1 ? 'copy' : 'copies'}`)
    this.ampFill.width = Math.min(1, this.cyclesDone / CROSS_CYCLE) * AMPW
    this.cycleCountTxt.setText(`Cycle ${this.cyclesDone} / ${CROSS_CYCLE}`)
  }

  // ======================================================== fx helpers
  private pingPointer(color: number): void {
    const tipX = WX + Math.cos(this.ptrAngle) * (WHEEL_R - 4)
    const tipY = WY + Math.sin(this.ptrAngle) * (WHEEL_R - 4)
    const c = this.add.circle(tipX, tipY, 8).setStrokeStyle(3, color, 0.9).setDepth(30)
    this.tweens.add({ targets: c, radius: 26, alpha: 0, duration: 320, onComplete: () => c.destroy() })
  }

  private floatText(x: number, y: number, txt: string, color: number): void {
    const t = this.add.text(x, y, txt, { fontFamily: FONT, fontSize: '13px', color: css(color) }).setOrigin(0.5).setDepth(40)
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 820, onComplete: () => t.destroy() })
  }

  private banner(text: string, color: number): void {
    this.curBanner?.destroy()
    const t = this.add.text(GAME_W / 2, 70, text, { fontFamily: FONT, fontSize: '17px', color: css(color), align: 'center' }).setOrigin(0.5).setDepth(45).setAlpha(0)
    this.curBanner = t
    this.tweens.add({ targets: t, alpha: 1, y: 62, duration: 200 })
    this.time.delayedCall(1600, () =>
      this.tweens.add({
        targets: t,
        alpha: 0,
        duration: 400,
        onComplete: () => {
          t.destroy()
          if (this.curBanner === t) this.curBanner = undefined
        },
      }),
    )
  }

  // ======================================================== win
  private win(): void {
    if (this.done) return
    this.done = true
    this.playing = false
    this.crossed = true
    // Campaign run (from the Lab): record the diagnosis so Ravi's bedside unlocks (presentation → lab → treat).
    if (!isPractice(this.launch)) {
      const c = State.case('cml_tki')
      if (!c.roomsCleared.includes('pcr')) c.roomsCleared.push('pcr')
      State.save()
    }
    Audio.sfx('win')
    const ct = this.ct || CT

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(600).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(601)
    const bg = this.add.rectangle(0, 0, 700, 360, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -158, 'MOLECULAR DIAGNOSTICS', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -132, 'BCR-ABL1 detected - Ph positive', { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -100,
        `BCR-ABL1 fusion detected (Ph+). Ct = ${ct}. Chronic myeloid leukemia confirmed - a tyrosine-kinase inhibitor plugs this fusion kinase's ATP pocket, ` +
          `starving it of ATP so the constitutive proliferation signal switches off.\n\n` +
          `The no-template control stayed flat, so the signal is specific to the fusion transcript, not contamination. ` +
          `And qPCR does more than detect it: the same assay quantifies BCR-ABL1 over time, so treatment response is tracked ` +
          `as a log reduction toward a major molecular response (MR3).`,
        { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: 636 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 150, w: 210, h: 46, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(602)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 150,
      w: 210,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, `qPCR: BCR-ABL1 POSITIVE (Ph+), Ct ${ct}. CML confirmed. ✓`),
    }).setDepth(602)
  }

  // ======================================================== headless test hook
  // Run enough clean cycles to cross the threshold and show the POSITIVE result, with no input.
  public autoWinForTest(): void {
    if (this.done) return
    this.playing = true
    let guard = 0
    while (this.cyclesDone * BLOCK < CROSS_PCR && guard++ < 50) this.completeCycle()
    this.revealPcr = Math.max(this.revealPcr, CROSS_PCR, this.pcrRun)
    if (!this.crossed) this.crossThreshold()
    this.win()
  }
}
