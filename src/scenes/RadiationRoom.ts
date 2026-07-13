// External-beam radiotherapy minigame — an aiming / beam-convergence puzzle (design mandate:
// mechanism = mechanic, and the mechanic must be genuinely fun, not a meter to babysit).
// Mechanism → mechanic:
//   • A gantry ROTATES around the body cross-section. Each beam is a straight line that fires from
//     the gantry edge THROUGH the tumour (isocentre) to the far surface — depositing dose along its
//     whole path (entrance AND exit), with the highest dose where beams cross: the tumour.
//   • CONVERGE beams from many different angles so the tumour dose SUMS toward target, while any one
//     organ-at-risk (spinal cord / kidney / bowel) is crossed by only a few beams and stays under its
//     tolerance. Thread the beams through the gaps between OARs.
//   • Firing repeatedly from the same direction stacks ENTRANCE dose on the skin at that arc — spread
//     your angles or the skin burns. (This is the real reason plans use many beams.)
//   • The tumour has a HYPOXIC CORE that is radioresistant: it absorbs dose slower and clears last.
//   • Win: tumour hits target dose with every OAR (and skin) under tolerance. Lose: an OAR over-doses
//     (dose-limiting toxicity).
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'
import { PatientVitals } from '../systems/PatientVitals'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { Audio } from '../systems/audio'

const CASE_ID = 'pancreatic_rt'

// ---- geometry (isocentre = tumour = body centre) ----
const TX = 396
const TY = 276
const BR = 162 // body radius (cross-section)
const GR = 190 // gantry orbit radius
const TR = 30 // tumour radius
const CR = 13 // hypoxic core radius
const BEAM_HALF = 15 // beam half-width used for OAR crossing test

// ---- dose tuning ----
const TARGET = 100 // tumour target dose
const TUMOR_GAIN = 15 // tumour dose per beam (rim clears in ~7 beams)
const CORE_ABSORB = 0.6 // the hypoxic core absorbs less per beam (radioresistant)
const CORE_GAIN = TUMOR_GAIN * CORE_ABSORB // = 9
const CORE_TARGET = 72 // core needs ~8 beams → it lingers a beam past the rim
const FIRE_CD = 0.24 // s between beams

// ---- skin (entrance-dose) ring ----
const NARC = 36
const SKIN_TOL = 100
const SKIN_ENTRY = 33 // entrance dose to the skin arc the beam enters through
const SKIN_EXIT = 21 // lower exit dose on the far side (beam attenuates through tissue)
const SKIN_SPREAD = 0.4 // fraction bled to each neighbouring arc

const ROT_SPEED = 2.2 // rad/s gantry rotation

// right-hand readout column
const COLX = 704
const COLW = 232

type OarKey = 'cord' | 'kidney' | 'bowel'

interface OarSpec {
  key: OarKey
  name: string
  sub: string
  dx: number
  dy: number
  r: number
  tol: number
  cross: number
  tint: number
}

// Three OARs placed so their "forbidden" beam angles sit ~60° apart (mod 180°) — leaving three
// narrow clean lanes the player must find and spread beams across. The spinal cord is a serial organ
// with the lowest tolerance (spare it hardest).
const OAR_SPECS: OarSpec[] = [
  { key: 'cord', name: 'Spinal cord', sub: 'serial · low tolerance', dx: 0, dy: 96, r: 13, tol: 45, cross: 34, tint: PAL.antibody },
  { key: 'kidney', name: 'Kidney', sub: 'parallel organ', dx: -100, dy: -58, r: 22, tol: 100, cross: 44, tint: PAL.decoyA },
  { key: 'bowel', name: 'Bowel', sub: 'GI mucosa', dx: 100, dy: -58, r: 20, tol: 105, cross: 42, tint: PAL.nk },
]

interface Oar extends OarSpec {
  x: number
  y: number
  dose: number
  body: Phaser.GameObjects.Arc
  ring: Phaser.GameObjects.Arc
  barFill: Phaser.GameObjects.Rectangle
  barTxt: Phaser.GameObjects.Text
}

export default class RadiationRoom extends Phaser.Scene {
  // gameplay state
  private gantryAngle = -Math.PI / 2
  private tumorDose = 0
  private coreDose = 0
  private oars: Oar[] = []
  private skin: number[] = []
  private skinMax = 0
  private beamsFired = 0
  private fireCd = 0
  private coreLingered = false
  private overdoseAlarmed = false
  private playing = false
  private done = false
  private winPending = false
  private outcome: '' | 'win' | 'cord' | 'kidney' | 'bowel' | 'skin' = ''

  // display objects
  private beamsG!: Phaser.GameObjects.Graphics
  private previewG!: Phaser.GameObjects.Graphics
  private skinG!: Phaser.GameObjects.Graphics
  private gantry!: Phaser.GameObjects.Container
  private tumorShape!: Phaser.GameObjects.Arc
  private convergeGlow!: Phaser.GameObjects.Arc
  private coreShape!: Phaser.GameObjects.Arc
  private coreRing!: Phaser.GameObjects.Arc
  private coreTag?: Phaser.GameObjects.Text
  private tumorFill!: Phaser.GameObjects.Rectangle
  private tumorTxt!: Phaser.GameObjects.Text
  private coreFill!: Phaser.GameObjects.Rectangle
  private coreBarTxt!: Phaser.GameObjects.Text
  private skinFill!: Phaser.GameObjects.Rectangle
  private skinTxt!: Phaser.GameObjects.Text
  private beamTxt!: Phaser.GameObjects.Text
  private patient!: PatientVitals

  // input
  private keyFire!: Phaser.Input.Keyboard.Key
  private keyL!: Phaser.Input.Keyboard.Key
  private keyR!: Phaser.Input.Keyboard.Key
  private keyA!: Phaser.Input.Keyboard.Key
  private keyD!: Phaser.Input.Keyboard.Key
  private launch: LaunchData = {}

  constructor() {
    super('RadiationRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    // reset every field so scene.restart() is clean
    this.gantryAngle = -Math.PI / 2
    this.tumorDose = 0
    this.coreDose = 0
    this.oars = []
    this.skin = new Array(NARC).fill(0)
    this.skinMax = 0
    this.beamsFired = 0
    this.fireCd = 0
    this.coreLingered = false
    this.overdoseAlarmed = false
    this.playing = false
    this.done = false
    this.winPending = false
    this.outcome = ''
    this.coreTag = undefined

    this.makeTextures()
    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 22, 'PATIENT ROOM — RADIATION THERAPY', 18, PAL.scrub)
    label(this, GAME_W / 2, 44, 'Rotate the gantry and fire beams that cross on the tumour — spare the spinal cord, kidney and bowel.', 11, PAL.muted)

    this.buildBody()
    this.buildOars()
    this.buildTumour()
    this.buildGantry()
    this.buildRightColumn()
    this.patient = new PatientVitals(this, GAME_W - 232, 64, 216, 'Tomas K., 63', ['fatigue', 'rash'])
    this.patient.setVital('OAR dose', '0%', 'good')
    this.buildHud()
    this.setupInput()

    this.beamTxt = this.add.text(24, 60, 'BEAMS: 0', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(20)

    this.updateMeters()
    this.showIntro()
  }

  private makeTextures(): void {
    const g = this.add.graphics()
    if (!this.textures.exists('rad_spark')) {
      g.clear()
      g.fillStyle(0xffffff, 0.35).fillCircle(6, 6, 6)
      g.fillStyle(0xffffff, 1).fillCircle(6, 6, 2.5)
      g.generateTexture('rad_spark', 12, 12)
    }
    g.destroy()
  }

  // ---- body cross-section ----
  private buildBody(): void {
    // tissue disc + skin rim
    this.add.circle(TX, TY, BR, PAL.panel, 0.55).setStrokeStyle(2, PAL.line).setDepth(1)
    this.add.circle(TX, TY, BR - 4, PAL.panelHi, 0.25).setDepth(1)
    this.add.circle(TX, TY, BR, PAL.skin, 0).setStrokeStyle(3, PAL.skin, 0.4).setDepth(2)
    // gantry orbit guide
    this.add.circle(TX, TY, GR, PAL.line, 0).setStrokeStyle(1, PAL.line, 0.35).setDepth(1)
    this.skinG = this.add.graphics().setDepth(2)
    this.beamsG = this.add.graphics().setDepth(6) // (beams draw onto their own gfx; this stays empty)
    this.previewG = this.add.graphics().setDepth(10)
  }

  private buildOars(): void {
    for (const s of OAR_SPECS) {
      const x = TX + s.dx
      const y = TY + s.dy
      const body = this.add.circle(x, y, s.r, s.tint, 0.55).setDepth(4)
      const ring = this.add.circle(x, y, s.r + 4, s.tint, 0).setStrokeStyle(3, PAL.good, 0.5).setDepth(5)
      this.add
        .text(x, y + s.r + 6, s.name.toUpperCase(), { fontFamily: FONT, fontSize: '9px', color: css(PAL.muted) })
        .setOrigin(0.5, 0)
        .setDepth(5)
      this.oars.push({
        ...s,
        x,
        y,
        dose: 0,
        body,
        ring,
        barFill: undefined as unknown as Phaser.GameObjects.Rectangle,
        barTxt: undefined as unknown as Phaser.GameObjects.Text,
      })
    }
  }

  private buildTumour(): void {
    this.convergeGlow = this.add.circle(TX, TY, TR + 14, PAL.antigen, 0).setDepth(7)
    this.tumorShape = this.add.circle(TX, TY, TR, PAL.tumor, 1).setStrokeStyle(2, PAL.cream, 0.25).setDepth(8)
    this.tweens.add({ targets: this.tumorShape, scale: 1.06, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    // hypoxic (radioresistant) core
    this.coreShape = this.add.circle(TX, TY, CR, PAL.tumorLo, 1).setDepth(9)
    this.coreRing = this.add.circle(TX, TY, CR + 3, PAL.tumorLo, 0).setStrokeStyle(2, PAL.muted, 0.7).setDepth(9)
    label(this, TX, TY - TR - 14, 'TUMOUR (isocentre)', 9, PAL.muted)
  }

  private buildGantry(): void {
    const base = this.add.rectangle(-9, 0, 22, 30, PAL.scrub).setStrokeStyle(2, PAL.cream)
    const barrel = this.add.rectangle(11, 0, 22, 11, PAL.cream)
    const muzzle = this.add.circle(23, 0, 4, PAL.antigen)
    this.gantry = this.add.container(TX, TY - GR, [base, barrel, muzzle]).setDepth(11)
    this.gantry.setRotation(this.gantryAngle + Math.PI) // local +X points inward, toward the tumour
  }

  // ---- right-hand readouts ----
  private buildRightColumn(): void {
    // tumour dose
    label(this, COLX, 198, 'TUMOUR DOSE', 11, PAL.cream, 0)
    this.tumorTxt = this.add.text(COLX + COLW, 198, '0%', { fontFamily: FONT, fontSize: '12px', color: css(PAL.good) }).setOrigin(1, 0)
    this.add.rectangle(COLX, 214, COLW, 14, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.tumorFill = this.add.rectangle(COLX, 214, 0, 14, PAL.tumor).setOrigin(0)

    // hypoxic core
    label(this, COLX, 240, 'HYPOXIC CORE', 11, PAL.cream, 0)
    label(this, COLX + 92, 241, 'radioresistant', 9, PAL.muted, 0)
    this.coreBarTxt = this.add.text(COLX + COLW, 240, '0%', { fontFamily: FONT, fontSize: '12px', color: css(PAL.warn) }).setOrigin(1, 0)
    this.add.rectangle(COLX, 254, COLW, 12, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.coreFill = this.add.rectangle(COLX, 254, 0, 12, PAL.tumorLo).setOrigin(0)

    label(this, COLX, 282, 'ORGANS AT RISK — tolerance', 11, PAL.antigen, 0)

    OAR_SPECS.forEach((s, i) => {
      const y = 300 + i * 30
      const oar = this.oars[i]
      label(this, COLX, y, s.name, 12, PAL.cream, 0)
      label(this, COLX + 96, y + 1, s.sub, 9, PAL.muted, 0)
      oar.barTxt = this.add.text(COLX + COLW, y, '0%', { fontFamily: FONT, fontSize: '12px', color: css(PAL.good) }).setOrigin(1, 0)
      this.add.rectangle(COLX, y + 15, COLW, 11, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
      oar.barFill = this.add.rectangle(COLX, y + 15, 0, 11, PAL.good).setOrigin(0)
      this.add.rectangle(COLX + COLW - 2, y + 12, 3, 17, PAL.bad).setOrigin(0) // dose-limit cap
    })

    // skin (entrance dose)
    const sy = 390
    label(this, COLX, sy, 'Skin', 12, PAL.cream, 0)
    label(this, COLX + 40, sy + 1, 'entrance dose · spread beams', 9, PAL.muted, 0)
    this.skinTxt = this.add.text(COLX + COLW, sy, '0%', { fontFamily: FONT, fontSize: '12px', color: css(PAL.good) }).setOrigin(1, 0)
    this.add.rectangle(COLX, sy + 15, COLW, 11, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.skinFill = this.add.rectangle(COLX, sy + 15, 0, 11, PAL.good).setOrigin(0)
    this.add.rectangle(COLX + COLW - 2, sy + 12, 3, 17, PAL.bad).setOrigin(0)
  }

  private buildHud(): void {
    this.add.rectangle(0, GAME_H - 60, GAME_W, 60, PAL.ink).setOrigin(0).setStrokeStyle(1, PAL.line)
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H - 30,
      w: 240,
      h: 44,
      label: '☢ FIRE BEAM (Space)',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => this.fire(),
    }).setDepth(20)
    label(this, 24, GAME_H - 30, 'Rotate: ◄ ► or A / D (or move the mouse).\nFire the beam through a gap between organs.', 11, PAL.muted, 0)
    label(this, GAME_W - 24, GAME_H - 30, 'Beams SUM on the tumour; cross it from\nmany angles to spare each organ & the skin.', 11, PAL.muted, 1)
  }

  private setupInput(): void {
    const kb = this.input.keyboard!
    this.keyFire = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE)
    this.keyL = kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT)
    this.keyR = kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT)
    this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A)
    this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D)
    // mouse: hover the body to aim the gantry, click to fire
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.playing || this.done) return
      const d = Phaser.Math.Distance.Between(TX, TY, p.x, p.y)
      if (p.y < GAME_H - 60 && d > TR + 8 && d < GR + 70) this.gantryAngle = Phaser.Math.Angle.Between(TX, TY, p.x, p.y)
    })
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!this.playing || this.done) return
      if (Phaser.Math.Distance.Between(TX, TY, p.x, p.y) < GR + 60 && p.y < GAME_H - 60) this.fire()
    })
  }

  // ---- main loop ----
  update(_t: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05)
    if (this.fireCd > 0) this.fireCd -= dt
    if (this.playing && !this.done) {
      const rot = ROT_SPEED * dt
      if (this.keyL.isDown || this.keyA.isDown) this.gantryAngle -= rot
      if (this.keyR.isDown || this.keyD.isDown) this.gantryAngle += rot
      if (Phaser.Input.Keyboard.JustDown(this.keyFire)) this.fire()
    }
    // gantry follows the angle
    this.gantry.setPosition(TX + Math.cos(this.gantryAngle) * GR, TY + Math.sin(this.gantryAngle) * GR)
    this.gantry.setRotation(this.gantryAngle + Math.PI)
    this.redrawPreview()
    this.redrawSkin()
  }

  // beam's-eye preview: dotted line through the tumour + warnings on any OAR it would cross
  private redrawPreview(): void {
    const g = this.previewG
    g.clear()
    if (!this.playing || this.done) return
    const a = this.gantryAngle
    const dx = Math.cos(a)
    const dy = Math.sin(a)

    let crosses = false
    let danger = false
    for (const o of this.oars) {
      const f = this.oarFactor(o, a)
      if (f > 0) {
        crosses = true
        if (o.dose + o.cross * f >= o.tol) danger = true
      }
    }
    const col = danger ? PAL.bad : crosses ? PAL.warn : PAL.antigen

    // dotted chord across the body, plus the external stub from the gantry muzzle
    for (let d = -BR; d <= GR - 6; d += 11) {
      const alpha = d > BR ? 0.35 : 0.85
      g.fillStyle(col, alpha).fillCircle(TX + dx * d, TY + dy * d, d > BR ? 1.4 : 2)
    }
    // ring each OAR the beam would clip
    for (const o of this.oars) {
      if (this.oarFactor(o, a) > 0) {
        g.lineStyle(2, col, 0.95).strokeCircle(o.x, o.y, o.r + 7)
      }
    }
  }

  // heat ring: entrance dose smeared around the body surface
  private redrawSkin(): void {
    const g = this.skinG
    g.clear()
    const step = (Math.PI * 2) / NARC
    for (let i = 0; i < NARC; i++) {
      const h = this.skin[i]
      if (h < 1.5) continue
      const frac = Phaser.Math.Clamp(h / SKIN_TOL, 0, 1)
      const col = frac >= 0.85 ? PAL.bad : frac >= 0.55 ? PAL.warn : PAL.decoyA
      const a0 = i * step - step / 2
      g.lineStyle(7, col, 0.3 + frac * 0.6)
      g.beginPath()
      g.arc(TX, TY, BR + 6, a0, a0 + step, false)
      g.strokePath()
    }
  }

  private oarFactor(o: Oar, a: number): number {
    // perpendicular distance from the beam line (through the centre) to the OAR centre
    const perp = Math.abs(o.dx * Math.sin(a) - o.dy * Math.cos(a))
    const thr = BEAM_HALF + o.r
    return Phaser.Math.Clamp(1 - perp / thr, 0, 1) // 1 = dead-centre hit, 0 = clean miss
  }

  // ---- firing ----
  fire(force = false): void {
    if (this.done) return
    if (!force && (!this.playing || this.fireCd > 0)) return
    this.fireCd = FIRE_CD
    Audio.sfx('fire')
    this.beamsFired++
    const a = this.gantryAngle
    const dx = Math.cos(a)
    const dy = Math.sin(a)

    // tumour + resistant core accumulate (every beam passes through the isocentre)
    this.tumorDose = Math.min(TARGET * 1.4, this.tumorDose + TUMOR_GAIN)
    this.coreDose = Math.min(CORE_TARGET * 1.4, this.coreDose + CORE_GAIN)

    // entrance / exit dose to organs along the path
    for (const o of this.oars) {
      const f = this.oarFactor(o, a)
      if (f > 0) {
        o.dose += o.cross * f
        if (f > 0.2) {
          this.spark(o.x, o.y, PAL.bad)
          this.floatTag(o.x, o.y - o.r - 12, `+${Math.round(o.cross * f)}`, PAL.bad)
        }
      }
    }

    // entrance dose to the skin (both surfaces the chord crosses)
    this.addSkin(a, SKIN_ENTRY)
    this.addSkin(a + Math.PI, SKIN_EXIT)

    this.drawBeam(dx, dy)
    this.convergeFx()
    this.updateMeters()

    if (this.checkLimits()) return
    this.checkProgress()
  }

  private addSkin(a: number, amount: number): void {
    const step = (Math.PI * 2) / NARC
    const bin = ((Math.floor((((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / step)) % NARC + NARC) % NARC
    this.skin[bin] += amount
    this.skin[(bin + 1) % NARC] += amount * SKIN_SPREAD
    this.skin[(bin - 1 + NARC) % NARC] += amount * SKIN_SPREAD
  }

  private drawBeam(dx: number, dy: number): void {
    const g = this.add.graphics().setDepth(6)
    const x1 = TX + dx * GR
    const y1 = TY + dy * GR // from the gantry
    const x2 = TX - dx * BR
    const y2 = TY - dy * BR // to the far surface
    g.lineStyle(11, PAL.antigen, 0.16)
    g.beginPath()
    g.moveTo(x1, y1)
    g.lineTo(x2, y2)
    g.strokePath()
    g.lineStyle(3, PAL.scrub, 0.95)
    g.beginPath()
    g.moveTo(x1, y1)
    g.lineTo(x2, y2)
    g.strokePath()
    // fade the fresh beam down to a faint resting trace so the beam arrangement builds visibly
    this.tweens.add({ targets: g, alpha: { from: 1, to: 0.22 }, duration: 520, ease: 'Quad.out' })
  }

  private convergeFx(): void {
    this.cameras.main.flash(70, 40, 70, 80)
    const ring = this.add.circle(TX, TY, TR, PAL.cream, 0).setStrokeStyle(3, PAL.antigen, 0.9).setDepth(10)
    this.tweens.add({ targets: ring, radius: TR + 16, alpha: 0, duration: 300, onComplete: () => ring.destroy() })
    const burst = this.add.particles(TX, TY, 'rad_spark', {
      speed: { min: 30, max: 110 },
      lifespan: 360,
      scale: { start: 0.8, end: 0 },
      quantity: 8,
      tint: PAL.antigen,
      blendMode: 'ADD',
      emitting: false,
    })
    burst.explode(8)
    this.time.delayedCall(400, () => burst.destroy())
  }

  private checkLimits(): boolean {
    for (const o of this.oars) {
      if (o.dose >= o.tol) {
        this.lose(o.key)
        return true
      }
    }
    if (this.skinMax >= SKIN_TOL) {
      this.lose('skin')
      return true
    }
    return false
  }

  private checkProgress(): void {
    // rim reached target but the hypoxic core still lags → radioresistance beat begins live
    if (this.tumorDose >= TARGET && this.coreDose < CORE_TARGET && !this.coreLingered && !this.done) {
      this.coreLingered = true
      this.spotlightCore()
    }
    if (this.tumorDose >= TARGET && this.coreDose >= CORE_TARGET && !this.winPending && !this.done) {
      this.winPending = true
      this.playing = false
      if (this.coreLingered) this.revealHypoxia(() => this.win())
      else this.win()
    }
  }

  private spotlightCore(): void {
    this.coreRing.setStrokeStyle(3, PAL.warn, 1)
    this.tweens.add({ targets: this.coreRing, scale: { from: 1, to: 2.1 }, alpha: { from: 1, to: 0.2 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    this.coreTag = this.add
      .text(TX, TY + TR + 16, 'hypoxic core — radioresistant', { fontFamily: FONT, fontSize: '11px', color: css(PAL.warn), backgroundColor: css(PAL.ink) })
      .setOrigin(0.5, 0)
      .setPadding(6, 3, 6, 3)
      .setDepth(12)
  }

  private revealHypoxia(then: () => void): void {
    const banner = this.add
      .text(GAME_W / 2, 108, '☢ Hypoxic core — radioresistant: it took the extra dose to clear', {
        fontFamily: FONT,
        fontSize: '16px',
        color: css(PAL.warn),
        backgroundColor: css(PAL.ink),
      })
      .setOrigin(0.5)
      .setPadding(9, 5, 9, 5)
      .setDepth(46)
      .setAlpha(0)
    this.tweens.add({ targets: banner, alpha: 1, duration: 300 })
    this.tweens.add({ targets: this.coreShape, scale: 0, alpha: 0, duration: 900, delay: 900, ease: 'Back.in' })
    this.time.delayedCall(2100, () => {
      banner.destroy()
      then()
    })
  }

  // ---- meters ----
  private updateMeters(): void {
    this.skinMax = Math.max(...this.skin)

    const tf = Phaser.Math.Clamp(this.tumorDose / TARGET, 0, 1)
    this.tumorFill.width = tf * COLW
    this.tumorTxt.setText(`${Math.round(tf * 100)}%`)
    this.tumorTxt.setColor(css(tf >= 1 ? PAL.good : PAL.cream))
    this.convergeGlow.setFillStyle(PAL.antigen, tf * 0.5)
    this.tumorShape.setAlpha(1 - 0.45 * tf)

    const cf = Phaser.Math.Clamp(this.coreDose / CORE_TARGET, 0, 1)
    this.coreFill.width = cf * COLW
    this.coreFill.setFillStyle(cf >= 1 ? PAL.good : PAL.tumorLo)
    this.coreBarTxt.setText(`${Math.round(cf * 100)}%`)
    this.coreShape.setAlpha(1 - 0.5 * cf)

    let worst = 0
    for (const o of this.oars) {
      const f = Phaser.Math.Clamp(o.dose / o.tol, 0, 1)
      worst = Math.max(worst, f)
      o.barFill.width = f * COLW
      const tone = f >= 0.85 ? PAL.bad : f >= 0.55 ? PAL.warn : PAL.good
      o.barFill.setFillStyle(tone)
      o.barTxt.setText(`${Math.round(f * 100)}%`)
      o.barTxt.setColor(css(tone))
      // dose heat on the organ itself
      o.body.setFillStyle(this.lerpColor(o.tint, PAL.bad, f), 0.4 + f * 0.45)
      o.ring.setStrokeStyle(3, tone, 0.4 + f * 0.6)
    }

    const sf = Phaser.Math.Clamp(this.skinMax / SKIN_TOL, 0, 1)
    worst = Math.max(worst, sf)
    // an OAR / skin dose entered the red overdose-warning band — alarm once
    if (worst >= 0.85 && !this.overdoseAlarmed && !this.done) {
      this.overdoseAlarmed = true
      Audio.sfx('alarm')
    }
    this.skinFill.width = sf * COLW
    const stone = sf >= 0.85 ? PAL.bad : sf >= 0.55 ? PAL.warn : PAL.good
    this.skinFill.setFillStyle(stone)
    this.skinTxt.setText(`${Math.round(sf * 100)}%`)
    this.skinTxt.setColor(css(stone))

    this.beamTxt.setText(`BEAMS: ${this.beamsFired}`)

    // patient reflects the worst dose-limiting organ
    this.patient.setDistress(worst)
    this.patient.setVital('OAR dose', `${Math.round(worst * 100)}%`, worst >= 0.85 ? 'bad' : worst >= 0.55 ? 'warn' : 'good')
    this.patient.setEffect('fatigue', this.beamsFired >= 3, worst >= 0.85 ? 'bad' : 'warn')
    this.patient.setEffect('rash', sf >= 0.5, sf >= 0.85 ? 'bad' : 'warn')
  }

  private lerpColor(a: number, b: number, frac: number): number {
    const c = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(a),
      Phaser.Display.Color.ValueToColor(b),
      100,
      Math.round(Phaser.Math.Clamp(frac, 0, 1) * 100),
    )
    return Phaser.Display.Color.GetColor(c.r, c.g, c.b)
  }

  // ---- intro ----
  private showIntro(): void {
    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 668, 320, PAL.panel).setStrokeStyle(2, PAL.scrub)
    const tag = this.add.text(0, -134, 'TREATMENT — EXTERNAL-BEAM RADIOTHERAPY', { fontFamily: FONT, fontSize: '12px', color: css(PAL.scrub) }).setOrigin(0.5)
    const title = this.add.text(0, -106, 'Cross-fire the tumour', { fontFamily: FONT, fontSize: '22px', color: css(PAL.cream) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -72,
        'A gantry rotates around the patient. Every beam fires straight through the tumour and out the far side — ' +
          'dumping dose along its whole path. Cross beams from MANY angles so the dose adds up at the tumour, while any ' +
          'one organ-at-risk (spinal cord, kidney, bowel) is crossed only a few times and stays under tolerance.\n\n' +
          'Aim with ◄ ► / A-D or the mouse; SPACE / click / FIRE to shoot. The dotted line is your beam — it turns amber ' +
          'over an organ, red if that beam would over-dose it. Firing from one direction burns the skin, so spread out. ' +
          'The hypoxic tumour core is radioresistant and clears last.',
        { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: 606 }, lineSpacing: 4 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    const start = new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 128,
      w: 240,
      h: 46,
      label: '▶ Begin treatment',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => {
        scrim.destroy()
        cont.destroy()
        start.destroy()
        this.begin()
      },
    })
    start.setDepth(62)
  }

  // public so a headless test can skip the modal
  begin(): void {
    this.playing = true
  }

  setGantryAngle(a: number): void {
    this.gantryAngle = a
  }

  // ---- endings ----
  private win(): void {
    if (this.done) return
    Audio.sfx('win')
    this.done = true
    this.outcome = 'win'
    if (!isPractice(this.launch)) {
      const c = State.case(CASE_ID)
      if (!c.roomsCleared.includes('radiation')) c.roomsCleared.push('radiation')
      c.complete = true
      if (!c.resistance.includes('hypoxia')) c.resistance.push('hypoxia')
      State.save()
    }

    if (this.coreTag) this.coreTag.destroy()
    const worst = Math.round(Math.max(this.skinMax / SKIN_TOL, ...this.oars.map((o) => o.dose / o.tol)) * 100)

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 672, 344, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -150, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -122, 'Tumour dose delivered — organs spared', { fontFamily: FONT, fontSize: '21px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -88,
        `Target dose reached in ${this.beamsFired} beams with the worst organ at ${worst}% of tolerance — and the ` +
          'radioresistant hypoxic core took the extra dose to clear.\n\n' +
          'Real-world grounding: external-beam radiotherapy fires photon beams from a gantry that rotates around the ' +
          'patient. Each beam deposits entrance AND exit dose along its whole path, so no single beam can cure without ' +
          'harming healthy tissue. 3D-conformal / IMRT planning crosses many beams from different angles so their dose ' +
          'SUMS at the tumour (the isocentre) while each organ-at-risk — spinal cord, kidney, bowel — is crossed by only ' +
          'a few and stays under its tolerance; exceed it and you get dose-limiting toxicity (e.g. myelitis). Treatment is ' +
          'split into daily FRACTIONS so normal tissue repairs between sessions, and a HYPOXIC core is radioresistant — ' +
          'low oxygen blunts the DNA damage, so it needs extra dose and clears last.',
        { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: 612 }, lineSpacing: 4 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 148,
      w: 240,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, `Radiotherapy: target dose delivered, organs spared (worst ${worst}%). ✓`),
    }).setDepth(62)
  }

  private lose(reason: 'cord' | 'kidney' | 'bowel' | 'skin'): void {
    if (this.done) return
    Audio.sfx('lose')
    this.done = true
    this.outcome = reason
    this.playing = false
    const organ =
      reason === 'cord'
        ? 'the spinal cord (radiation myelitis)'
        : reason === 'kidney'
          ? 'the kidney'
          : reason === 'bowel'
            ? 'the bowel (mucosal breakdown)'
            : 'the skin (confluent moist desquamation)'

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 616, 268, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add.text(0, -98, 'Dose-limiting toxicity', { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -60,
        `You exceeded the tolerance of ${organ} — the toxicity that caps the plan. Too many beams shared a path through ` +
          'it. Spread your beams across more angles so their dose only piles up on the tumour, and thread each beam ' +
          'through the gaps between organs — watch the preview line turn red before it over-doses one.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 552 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, title, body])
    new Button(this, { x: GAME_W / 2 - 132, y: GAME_H / 2 + 98, w: 214, h: 46, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(62)
    new Button(this, {
      x: GAME_W / 2 + 132,
      y: GAME_H / 2 + 98,
      w: 214,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'Radiotherapy: dose-limiting toxicity — spread the beams and try again.'),
    }).setDepth(62)
  }

  // ---- fx helpers ----
  private spark(x: number, y: number, color: number): void {
    const p = this.add.circle(x, y, 4, color, 0.9).setDepth(12)
    this.tweens.add({ targets: p, scale: 2.4, alpha: 0, duration: 240, onComplete: () => p.destroy() })
  }

  private floatTag(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '12px', color: css(color) }).setOrigin(0.5).setDepth(12)
    this.tweens.add({ targets: t, y: y - 20, alpha: 0, duration: 700, onComplete: () => t.destroy() })
  }
}
