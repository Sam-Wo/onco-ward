// Chemotherapy minigame — design doc §4. Mechanism = mechanic: a DOSE slider drives a shared
// cytotoxic hit — higher dose = more tumour kill but more toxicity to every fast-dividing tissue.
// INTEGRATION (main agent): scene key 'ChemoRoom'; Case 4 (CRC/HCC) first-line; new texture keys
// ['chemo_cell','chemo_spark','chemo_knob']; wire a Hub door + case gate. CASE4_ID below is a
// placeholder ('crc_hcc') — swap for the real Case-4 id if it differs.

import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'

const CASE4_ID = 'crc_hcc'

// ---- Tuning (a clean dose-70 + S-phase-timed run clears in ~4 cycles; slamming max dose risks
// maxing marrow around cycle 5). ----
const START_BURDEN = 100
const WIN_THRESHOLD = 15 // clear the tumour below this to win
const MAX_CYCLES = 7

const KILL_BASE = 26 // kill at dose 100, fresh drug (efflux = 1.0), no timing bonus
const S_PHASE_BONUS = 10 // flat extra kill for hitting the S-phase window (no toxicity cost)

const MARROW_RATE = 30 // toxicity gained per cycle at dose 100 (non-specific: driven by dose)
const GUT_RATE = 24
const HAIR_RATE = 20
const MARROW_REC = 14 // partial between-cycle recovery
const GUT_REC = 12
const HAIR_REC = 6 // alopecia lingers — hair recovers slowest

const EFF_DECAY = 0.8 // efflux pumps (ABCB1/MRP1) upregulate → kill-per-dose decays each cycle
const EFF_MIN = 0.12

const UNDERDOSE = 35 // below this, the tumour regrows a little (under-treated)
const REGROWTH = 7

const DOSE_CUT = 20 // forced dose reduction when a toxicity maxes
const DOSE_FLOOR = 40
const SETBACK_SETTLE = 55 // the maxed tissue recovers to here while the drug is held

const CYCLE_PERIOD = 2.0 // seconds for one sweep of the cell-cycle bar
const S_START = 0.32 // S-phase window as a fraction of the cell-cycle bar
const S_END = 0.58

// meter geometry
const TUM_X = 320
const TUM_Y = 94
const TUM_W = 400
const TOX_LABEL_X = 320
const TOX_X = 452
const TOX_W = 268
const CC_X = 320
const CC_Y = 330
const CC_W = 400
const CC_H = 28
// dose slider geometry
const SLIDE_X = 810
const SLIDE_TOP = 112
const SLIDE_BOT = 392

interface ClusterCell {
  img: Phaser.GameObjects.Image
  x: number
  y: number
  alive: boolean
}

export default class ChemoRoom extends Phaser.Scene {
  // model
  private burden = START_BURDEN
  private dose = 40
  private maxDose = 100
  private marrow = 0
  private gut = 0
  private hair = 0
  private killEff = 1
  private cycle = 0
  private setbacks = 0

  // flow
  private playing = false
  private busy = false
  private done = false
  private sweepT = 0

  // view refs
  private burdenFill!: Phaser.GameObjects.Rectangle
  private burdenTxt!: Phaser.GameObjects.Text
  private marrowFill!: Phaser.GameObjects.Rectangle
  private marrowTxt!: Phaser.GameObjects.Text
  private gutFill!: Phaser.GameObjects.Rectangle
  private gutTxt!: Phaser.GameObjects.Text
  private hairFill!: Phaser.GameObjects.Rectangle
  private hairTxt!: Phaser.GameObjects.Text
  private effluxFill!: Phaser.GameObjects.Rectangle
  private effluxTxt!: Phaser.GameObjects.Text

  private knob!: Phaser.GameObjects.Image
  private doseFill!: Phaser.GameObjects.Rectangle
  private doseTxt!: Phaser.GameObjects.Text
  private ceilingLine!: Phaser.GameObjects.Rectangle
  private sweeper!: Phaser.GameObjects.Rectangle
  private cycleTxt!: Phaser.GameObjects.Text
  private giveBtn!: Button

  private cluster: ClusterCell[] = []
  private clusterCX = 168
  private clusterCY = 250

  // keys
  private keyUp!: Phaser.Input.Keyboard.Key
  private keyDown!: Phaser.Input.Keyboard.Key
  private keyW!: Phaser.Input.Keyboard.Key
  private keyS!: Phaser.Input.Keyboard.Key
  private keySpace!: Phaser.Input.Keyboard.Key

  constructor() {
    super('ChemoRoom')
  }

  create(): void {
    // reset (scenes can restart)
    this.burden = START_BURDEN
    this.dose = 40
    this.maxDose = 100
    this.marrow = this.gut = this.hair = 0
    this.killEff = 1
    this.cycle = 0
    this.setbacks = 0
    this.playing = false
    this.busy = false
    this.done = false
    this.sweepT = 0
    this.cluster = []

    this.makeTextures()

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 24, 'PATIENT ROOM — CYTOTOXIC CHEMOTHERAPY', 18, PAL.scrub)
    label(this, GAME_W / 2, 46, 'Push the dose to kill the tumour — but the same drug hits marrow, gut and hair. Mind the therapeutic window.', 12, PAL.muted)

    this.buildTumourMeter()
    this.buildToxMeters()
    this.buildEfflux()
    this.buildCellCycle()
    this.buildCluster()
    this.buildDoseSlider()
    this.buildHud()
    this.setupKeys()

    this.refreshMeters(false)
    this.refreshTumourCluster(true)
    this.updateDoseSlider()

    this.showIntro()
  }

  // ---------------------------------------------------------------- textures
  private makeTextures(): void {
    const g = this.add.graphics()
    if (!this.textures.exists('chemo_cell')) {
      g.clear()
      g.fillStyle(0x000000, 0.15).fillEllipse(24, 40, 34, 9)
      g.fillStyle(0xffffff, 1).fillCircle(24, 22, 17)
      g.fillStyle(0xffffff, 0.9).fillCircle(18, 16, 5)
      g.generateTexture('chemo_cell', 48, 48)
    }
    if (!this.textures.exists('chemo_spark')) {
      g.clear()
      g.fillStyle(0xffffff, 0.35).fillCircle(6, 6, 6)
      g.fillStyle(0xffffff, 1).fillCircle(6, 6, 2.5)
      g.generateTexture('chemo_spark', 12, 12)
    }
    if (!this.textures.exists('chemo_knob')) {
      g.clear()
      g.fillStyle(0x000000, 0.2).fillRoundedRect(4, 6, 40, 30, 8)
      g.fillStyle(0xffffff, 1).fillRoundedRect(3, 3, 40, 30, 8)
      g.fillStyle(0x000000, 0.14).fillRect(12, 13, 22, 2).fillRect(12, 18, 22, 2).fillRect(12, 23, 22, 2)
      g.generateTexture('chemo_knob', 48, 40)
    }
    g.destroy()
  }

  // ---------------------------------------------------------------- meters
  private buildTumourMeter(): void {
    label(this, TUM_X, 74, 'TUMOUR BURDEN', 13, PAL.cream, 0)
    this.add.rectangle(TUM_X, TUM_Y, TUM_W, 28, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.burdenFill = this.add.rectangle(TUM_X, TUM_Y, 0, 28, PAL.tumor).setOrigin(0)
    // win-threshold marker
    const mx = TUM_X + (WIN_THRESHOLD / 100) * TUM_W
    this.add.rectangle(mx, TUM_Y - 4, 2, 36, PAL.good).setOrigin(0)
    label(this, mx, TUM_Y + 34, 'clear below here', 10, PAL.good)
    this.burdenTxt = this.add
      .text(TUM_X + TUM_W + 10, TUM_Y + 14, '', { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) })
      .setOrigin(0, 0.5)
  }

  private buildToxMeters(): void {
    label(this, TOX_X, 132, 'TOXICITIES  ·  marrow & gut are dose-limiting (max → forced dose reduction)', 11, PAL.muted, 0)
    this.marrowFill = this.toxRow(150, 'Marrow', 'myelosuppression · DLT')
    this.gutFill = this.toxRow(188, 'Gut', 'mucositis · DLT')
    this.hairFill = this.toxRow(226, 'Hair', 'alopecia · reversible')
  }

  private toxRow(y: number, name: string, sub: string): Phaser.GameObjects.Rectangle {
    label(this, TOX_LABEL_X, y + 9, name, 13, PAL.cream, 0)
    label(this, TOX_LABEL_X, y + 24, sub, 9, PAL.muted, 0)
    this.add.rectangle(TOX_X, y, TOX_W, 18, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    const fill = this.add.rectangle(TOX_X, y, 0, 18, PAL.good).setOrigin(0)
    // MAX danger cap at the right edge
    this.add.rectangle(TOX_X + TOX_W - 2, y - 3, 3, 24, PAL.bad).setOrigin(0)
    const txt = this.add
      .text(TOX_X + TOX_W + 8, y + 9, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) })
      .setOrigin(0, 0.5)
    // stash the value text on the fill for refresh
    fill.setData('txt', txt)
    if (name === 'Marrow') this.marrowTxt = txt
    else if (name === 'Gut') this.gutTxt = txt
    else this.hairTxt = txt
    return fill
  }

  private buildEfflux(): void {
    const y = 268
    label(this, TOX_LABEL_X, y + 8, 'Kill / dose', 12, PAL.antigen, 0)
    label(this, TOX_LABEL_X, y + 23, 'efflux pumps', 9, PAL.muted, 0)
    this.add.rectangle(TOX_X, y, TOX_W, 16, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.effluxFill = this.add.rectangle(TOX_X, y, TOX_W, 16, PAL.antigen).setOrigin(0)
    this.effluxTxt = this.add
      .text(TOX_X + TOX_W + 8, y + 8, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) })
      .setOrigin(0, 0.5)
  }

  private buildCellCycle(): void {
    label(this, CC_X, CC_Y - 16, 'CELL CYCLE — give during S-phase for bonus kill (cell-cycle specificity)', 11, PAL.muted, 0)
    this.add.rectangle(CC_X, CC_Y, CC_W, CC_H, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    // S-phase window highlight
    const sx = CC_X + S_START * CC_W
    const sw = (S_END - S_START) * CC_W
    this.add.rectangle(sx, CC_Y, sw, CC_H, PAL.good, 0.28).setOrigin(0)
    this.add.rectangle(sx, CC_Y, sw, CC_H, PAL.good, 0).setOrigin(0).setStrokeStyle(2, PAL.good, 0.9)
    // phase labels
    const phases: [string, number][] = [['G1', 0.16], ['S', 0.45], ['G2', 0.70], ['M', 0.91]]
    for (const [nm, f] of phases) label(this, CC_X + f * CC_W, CC_Y + CC_H / 2, nm, 11, nm === 'S' ? PAL.good : PAL.muted)
    // the sweeping marker (a replicating cell moving through the cycle)
    this.sweeper = this.add.rectangle(CC_X, CC_Y - 3, 4, CC_H + 6, PAL.cream).setOrigin(0.5, 0).setDepth(5)
    // clicking the bar gives a cycle (timing read from the sweeper) — "click inside the window"
    this.add
      .rectangle(CC_X, CC_Y, CC_W, CC_H, 0xffffff, 0.001)
      .setOrigin(0)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.giveCycle())
  }

  // ---------------------------------------------------------------- tumour cluster (feedback)
  private buildCluster(): void {
    this.add.rectangle(40, 118, 256, 262, PAL.panel, 0.5).setOrigin(0).setStrokeStyle(1, PAL.line)
    label(this, 168, 132, 'the tumour', 11, PAL.muted)
    const n = 22
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const r = Math.sqrt(Math.random()) * 96
      const x = this.clusterCX + Math.cos(a) * r
      const y = this.clusterCY + Math.sin(a) * r * 0.82
      const img = this.add
        .image(x, y, 'chemo_cell')
        .setDisplaySize(30, 30)
        .setTint(PAL.tumor)
        .setDepth(3)
      this.tweens.add({ targets: img, scale: img.scale * 1.05, duration: 1300 + i * 40, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
      this.cluster.push({ img, x, y, alive: true })
    }
  }

  private refreshTumourCluster(instant = false): void {
    const want = Phaser.Math.Clamp(Math.round((this.burden / 100) * this.cluster.length), 0, this.cluster.length)
    let aliveNow = this.cluster.filter((c) => c.alive).length
    if (aliveNow > want) {
      for (const c of this.cluster) {
        if (aliveNow <= want) break
        if (!c.alive) continue
        c.alive = false
        aliveNow--
        this.killClusterCell(c, instant)
      }
    } else if (aliveNow < want) {
      for (const c of this.cluster) {
        if (aliveNow >= want) break
        if (c.alive) continue
        c.alive = true
        aliveNow++
        this.tweens.killTweensOf(c.img)
        c.img.setVisible(true).setAlpha(1)
        this.tweens.add({ targets: c.img, displayWidth: 30, displayHeight: 30, duration: 240, ease: 'Back.out' })
      }
    }
  }

  private killClusterCell(c: ClusterCell, instant: boolean): void {
    this.tweens.killTweensOf(c.img)
    if (!instant) {
      const burst = this.add.particles(c.x, c.y, 'chemo_spark', {
        speed: { min: 30, max: 110 },
        lifespan: 360,
        scale: { start: 0.9, end: 0 },
        quantity: 7,
        tint: PAL.warn,
        blendMode: 'ADD',
        emitting: false,
      })
      burst.explode(7)
      this.time.delayedCall(420, () => burst.destroy())
    }
    this.tweens.add({
      targets: c.img,
      displayWidth: 0,
      displayHeight: 0,
      alpha: 0,
      duration: instant ? 0 : 260,
      ease: 'Back.in',
      onComplete: () => c.img.setVisible(false),
    })
  }

  // ---------------------------------------------------------------- dose slider
  private buildDoseSlider(): void {
    label(this, SLIDE_X, 92, 'DOSE', 14, PAL.cream)
    const midY = (SLIDE_TOP + SLIDE_BOT) / 2
    const h = SLIDE_BOT - SLIDE_TOP
    this.add.rectangle(SLIDE_X, midY, 26, h, PAL.panel).setStrokeStyle(1, PAL.line)
    this.doseFill = this.add.rectangle(SLIDE_X, SLIDE_BOT, 26, 0, PAL.good).setOrigin(0.5, 1)
    // maxDose ceiling marker (drops on a forced dose reduction)
    this.ceilingLine = this.add.rectangle(SLIDE_X, this.doseToY(this.maxDose), 46, 3, PAL.bad).setDepth(6)
    // draggable knob
    this.knob = this.add.image(SLIDE_X, this.doseToY(this.dose), 'chemo_knob').setDisplaySize(46, 38).setTint(PAL.scrub).setDepth(7)
    this.knob.setInteractive({ draggable: true, useHandCursor: true })
    this.doseTxt = this.add.text(SLIDE_X, SLIDE_BOT + 16, '', { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) }).setOrigin(0.5, 0)

    this.input.setDraggable(this.knob)
    this.input.on('drag', (_p: Phaser.Input.Pointer, obj: Phaser.GameObjects.GameObject, _dx: number, dy: number) => {
      if (obj !== this.knob || !this.playing) return
      this.setDose(this.yToDose(dy))
    })
    // click the track to jump the dose
    this.add
      .rectangle(SLIDE_X, midY, 40, h, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', (p: Phaser.Input.Pointer) => {
        if (this.playing) this.setDose(this.yToDose(p.y))
      })
  }

  private doseToY(d: number): number {
    return SLIDE_BOT - (d / 100) * (SLIDE_BOT - SLIDE_TOP)
  }
  private yToDose(y: number): number {
    return ((SLIDE_BOT - y) / (SLIDE_BOT - SLIDE_TOP)) * 100
  }

  private setDose(v: number): void {
    this.dose = Phaser.Math.Clamp(v, 0, this.maxDose)
    this.updateDoseSlider()
  }

  private updateDoseSlider(): void {
    const y = this.doseToY(this.dose)
    this.knob.setY(y)
    const col = this.dose < 40 ? PAL.good : this.dose < 70 ? PAL.warn : PAL.bad
    this.doseFill.setFillStyle(col)
    this.doseFill.height = (this.dose / 100) * (SLIDE_BOT - SLIDE_TOP)
    this.ceilingLine.setY(this.doseToY(this.maxDose))
    this.doseTxt.setText(`${Math.round(this.dose)}${this.maxDose < 100 ? '  (cap ' + Math.round(this.maxDose) + ')' : ''}`)
  }

  // ---------------------------------------------------------------- HUD strip (bottom ~60px)
  private buildHud(): void {
    this.add.rectangle(0, GAME_H - 60, GAME_W, 60, PAL.ink).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.cycleTxt = this.add.text(24, GAME_H - 46, '', { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream) }).setOrigin(0, 0.5)
    this.giveBtn = new Button(this, {
      x: GAME_W / 2,
      y: GAME_H - 30,
      w: 250,
      h: 44,
      label: '▶ Give cycle (Space)',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => this.giveCycle(),
    })
    this.giveBtn.setDepth(20)
    label(this, GAME_W - 24, GAME_H - 30, 'Dose: drag knob or ▲ ▼ / W S     Give: Space, button, or click S-phase', 11, PAL.muted, 1)
    this.updateHud()
  }

  private updateHud(): void {
    this.cycleTxt.setText(`Cycle ${Math.min(this.cycle + 1, MAX_CYCLES)} / ${MAX_CYCLES}`)
  }

  // ---------------------------------------------------------------- keyboard
  private setupKeys(): void {
    const kb = this.input.keyboard!
    this.keyUp = kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP)
    this.keyDown = kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN)
    this.keyW = kb.addKey(Phaser.Input.Keyboard.KeyCodes.W)
    this.keyS = kb.addKey(Phaser.Input.Keyboard.KeyCodes.S)
    this.keySpace = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE)
  }

  update(_t: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05)
    // cell-cycle sweeper runs continuously
    this.sweepT = (this.sweepT + dt / CYCLE_PERIOD) % 1
    if (this.sweeper) {
      this.sweeper.setX(CC_X + this.sweepT * CC_W)
      this.sweeper.setFillStyle(this.inSPhase() ? PAL.good : PAL.cream)
    }
    if (!this.playing || this.done || this.busy) return
    // dose keys
    const rate = 62 * dt
    if (this.keyUp.isDown || this.keyW.isDown) this.setDose(this.dose + rate)
    if (this.keyDown.isDown || this.keyS.isDown) this.setDose(this.dose - rate)
    if (Phaser.Input.Keyboard.JustDown(this.keySpace)) this.giveCycle()
  }

  private inSPhase(): boolean {
    return this.sweepT >= S_START && this.sweepT <= S_END
  }

  // ---------------------------------------------------------------- the cycle
  private giveCycle(): void {
    if (!this.playing || this.busy || this.done) return
    this.busy = true

    const dose = this.dose
    const inWindow = this.inSPhase()
    const bonus = inWindow ? S_PHASE_BONUS : 0
    const kill = Math.max(0, (dose / 100) * KILL_BASE * this.killEff + bonus)

    // 1) tumour kill
    this.burden = Math.max(0, this.burden - kill)
    // 2) toxicities spike — NON-SPECIFIC: every fast-dividing tissue is hit in proportion to dose
    const peakMarrow = Phaser.Math.Clamp(this.marrow + (dose / 100) * MARROW_RATE, 0, 100)
    const peakGut = Phaser.Math.Clamp(this.gut + (dose / 100) * GUT_RATE, 0, 100)
    const peakHair = Phaser.Math.Clamp(this.hair + (dose / 100) * HAIR_RATE, 0, 100)
    this.marrow = peakMarrow
    this.gut = peakGut
    this.hair = peakHair
    // 3) RESISTANCE: efflux pumps upregulate → the same dose will kill less next time
    this.killEff = Math.max(EFF_MIN, this.killEff * EFF_DECAY)
    this.cycle++

    // feedback
    this.cameras.main.flash(120, 40, 60, 70)
    this.flash(this.clusterCX, this.clusterCY - 70, `−${Math.round(kill)} kill`, PAL.good)
    if (inWindow) this.flash(CC_X + CC_W / 2, CC_Y - 30, 'S-PHASE ✓  +bonus kill', PAL.good)
    this.refreshTumourCluster()
    this.refreshMeters(true)
    this.updateHud()

    // Only marrow (myelosuppression) and gut (mucositis) are dose-limiting; alopecia is reversible and never caps dose.
    const maxed = peakMarrow >= 100 || peakGut >= 100

    this.time.delayedCall(560, () => {
      if (maxed) {
        this.applySetback()
      } else {
        // between-cycle partial recovery
        this.marrow = Phaser.Math.Clamp(this.marrow - MARROW_REC, 0, 100)
        this.gut = Phaser.Math.Clamp(this.gut - GUT_REC, 0, 100)
        this.hair = Phaser.Math.Clamp(this.hair - HAIR_REC, 0, 100)
        // under-dosing lets the tumour regrow
        if (dose < UNDERDOSE && this.burden > WIN_THRESHOLD) {
          this.burden = Math.min(100, this.burden + REGROWTH)
          this.flash(this.clusterCX, this.clusterCY + 78, 'regrew (under-dosed)', PAL.warn)
          this.refreshTumourCluster()
        }
        this.refreshMeters(true)
      }
      this.time.delayedCall(380, () => this.afterCycle())
    })
  }

  private applySetback(): void {
    this.setbacks++
    // dose-limiting toxicity forces a dose reduction; the maxed tissue recovers while the drug is held
    this.maxDose = Math.max(DOSE_FLOOR, this.maxDose - DOSE_CUT)
    if (this.marrow >= 100) this.marrow = SETBACK_SETTLE
    if (this.gut >= 100) this.gut = SETBACK_SETTLE
    if (this.hair >= 100) this.hair = SETBACK_SETTLE
    this.marrow = Phaser.Math.Clamp(this.marrow - MARROW_REC, 0, 100)
    this.gut = Phaser.Math.Clamp(this.gut - GUT_REC, 0, 100)
    this.hair = Phaser.Math.Clamp(this.hair - HAIR_REC, 0, 100)
    this.setDose(Math.min(this.dose, this.maxDose))
    this.refreshMeters(true)
    this.banner('DOSE-LIMITING TOXICITY — dose reduced', PAL.bad)
  }

  private afterCycle(): void {
    this.busy = false
    this.updateHud()
    if (this.burden <= WIN_THRESHOLD) {
      this.win()
    } else if (this.cycle >= MAX_CYCLES) {
      this.progression()
    }
  }

  private refreshMeters(tween: boolean): void {
    const set = (fill: Phaser.GameObjects.Rectangle, txt: Phaser.GameObjects.Text, val: number, w: number, color?: number) => {
      const target = (val / 100) * w
      if (color !== undefined) fill.setFillStyle(color)
      if (tween) this.tweens.add({ targets: fill, width: target, duration: 300, ease: 'Cubic.out' })
      else fill.width = target
      txt.setText(`${Math.round(val)}`)
    }
    set(this.burdenFill, this.burdenTxt, this.burden, TUM_W, PAL.tumor)
    set(this.marrowFill, this.marrowTxt, this.marrow, TOX_W, this.toxColor(this.marrow))
    set(this.gutFill, this.gutTxt, this.gut, TOX_W, this.toxColor(this.gut))
    set(this.hairFill, this.hairTxt, this.hair, TOX_W, this.toxColor(this.hair))
    // efflux (kill per dose) — shrinks as resistance rises
    const ew = this.killEff * TOX_W
    if (tween) this.tweens.add({ targets: this.effluxFill, width: ew, duration: 300, ease: 'Cubic.out' })
    else this.effluxFill.width = ew
    this.effluxTxt.setText(`${Math.round(this.killEff * 100)}%`)
  }

  private toxColor(v: number): number {
    return v >= 85 ? PAL.bad : v >= 60 ? PAL.warn : PAL.good
  }

  // ---------------------------------------------------------------- overlays
  private showIntro(): void {
    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(50).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, 640, 300, PAL.panel).setStrokeStyle(2, PAL.scrub)
    const tag = this.add.text(0, -128, 'CASE 4 — COLORECTAL / HEPATOCELLULAR', { fontFamily: FONT, fontSize: '12px', color: css(PAL.scrub) }).setOrigin(0.5)
    const title = this.add.text(0, -100, 'Cytotoxic chemotherapy', { fontFamily: FONT, fontSize: '22px', color: css(PAL.cream) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -68,
        'No clean molecular target here — we reach for a classic cytotoxic. It kills dividing cells, so it ' +
          'hits the tumour AND fast-turnover tissues: bone marrow, gut lining, hair follicles.\n\n' +
          'Set the DOSE, then GIVE each cycle. Push kill high enough to clear the tumour, but do not max any ' +
          'toxicity. Time your dose to S-phase for free extra kill — and watch efflux pumps blunt the drug over time.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 580 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    const start = new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 118,
      w: 240,
      h: 46,
      label: '▶ Begin treatment',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => {
        scrim.destroy()
        cont.destroy()
        start.destroy()
        this.playing = true
      },
    })
    start.setDepth(52)
  }

  private banner(text: string, color: number): void {
    const t = this.add.text(GAME_W / 2, 92, text, { fontFamily: FONT, fontSize: '18px', color: css(color), backgroundColor: css(PAL.ink) }).setOrigin(0.5).setPadding(10, 6, 10, 6).setDepth(48)
    this.tweens.add({ targets: t, y: 70, alpha: 0, duration: 1400, ease: 'Cubic.in', onComplete: () => t.destroy() })
  }

  private win(): void {
    if (this.done) return
    this.done = true
    const c = State.case(CASE4_ID)
    if (!c.roomsCleared.includes('chemo')) c.roomsCleared.push('chemo')
    if (!c.resistance.includes('efflux')) c.resistance.push('efflux')
    c.complete = true
    State.save()

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.75).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 660, 328, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -140, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -112, 'Response achieved', { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const cleanly = this.setbacks === 0
    const body = this.add
      .text(
        0,
        -78,
        `You cleared the tumour in ${this.cycle} cycle${this.cycle === 1 ? '' : 's'}` +
          (cleanly ? ' with no dose-limiting toxicity — a clean therapeutic window.' : `, absorbing ${this.setbacks} forced dose reduction${this.setbacks === 1 ? '' : 's'} along the way.`) +
          '\n\nBecause cytotoxic chemo hits ALL rapidly dividing cells, its dose is capped by dose-limiting toxicities — ' +
          'marrow and gut (alopecia comes too, but is reversible and never caps dose). The gap between the dose that helps ' +
          'and the dose that harms is the THERAPEUTIC WINDOW, and as efflux pumps (ABCB1/MRP1) pump the drug out, the same ' +
          'dose kills less — forcing escalation right into that ceiling.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 600 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 132,
      w: 240,
      h: 46,
      label: 'Return to ward →',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => {
        this.registry.set('hubFlash', `Chemo: tumour cleared in ${this.cycle} cycles${cleanly ? ' — clean run ✓' : ` (${this.setbacks} dose reduction${this.setbacks === 1 ? '' : 's'})`}.`)
        this.cameras.main.fadeOut(200, 0, 0, 0)
        this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Hub'))
      },
    }).setDepth(62)
  }

  private progression(): void {
    if (this.done) return
    this.done = true
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 640, 300, PAL.panel).setStrokeStyle(2, PAL.warn)
    const tag = this.add.text(0, -128, 'PROGRESSION', { fontFamily: FONT, fontSize: '13px', color: css(PAL.warn) }).setOrigin(0.5)
    const title = this.add.text(0, -100, 'The tumour outran the drug', { fontFamily: FONT, fontSize: '22px', color: css(PAL.cream) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -66,
        `${MAX_CYCLES} cycles in, ${Math.round(this.burden)}% burden remains. Efflux-pump resistance (ABCB1/MRP1) ` +
          'blunted each dose, and you could not escalate without maxing a toxicity — the vice of a narrow therapeutic index.\n\n' +
          'Try again: use the S-phase timing bonus for extra kill without extra dose, and let toxicities recover between cycles ' +
          'rather than slamming max dose every time.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 580 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, {
      x: GAME_W / 2 - 130,
      y: GAME_H / 2 + 116,
      w: 210,
      h: 46,
      label: '↻ Retry',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => {
        this.cameras.main.fadeOut(160, 0, 0, 0)
        this.cameras.main.once('camerafadeoutcomplete', () => this.scene.restart())
      },
    }).setDepth(62)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 116,
      w: 210,
      h: 46,
      label: 'Return to ward →',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => {
        this.registry.set('hubFlash', 'Chemo: tumour progressed on therapy — resistance won this round.')
        this.cameras.main.fadeOut(200, 0, 0, 0)
        this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Hub'))
      },
    }).setDepth(62)
  }

  private flash(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '14px', color: css(color) }).setOrigin(0.5).setDepth(45)
    this.tweens.add({ targets: t, y: y - 24, alpha: 0, duration: 850, onComplete: () => t.destroy() })
  }
}
