// External-beam radiotherapy minigame - an aiming + TIMING puzzle (design mandate: mechanism =
// mechanic, and the mechanic must be a genuinely fun, proven archetype - here, rhythm/timing).
// Mechanism → mechanic:
//   • A gantry ROTATES around the body cross-section. Each beam is a straight line that fires from
//     the gantry edge THROUGH the fixed planning isocenter to the far surface - depositing dose along
//     its whole path (entrance AND exit); the summed dose peaks where the beams cross: the isocenter.
//   • The pancreas is an ABDOMINAL organ, so the tumor AND the organs-at-risk DRIFT on the patient's
//     RESPIRATORY cycle - the diaphragm sweeps the whole upper abdomen up and out with every breath.
//     The isocenter was planned at end-exhale, so the tumor only sits ON it (in the high-dose crossfire)
//     for part of each breath. Firing is therefore a GATING skill: shoot only when the tumor has
//     drifted back into the gate. Off-gate the tumor is out of the crossfire (dose wasted) and the
//     drifted OARs crowd into your beam (toxicity). This is respiratory gating - a real RT technique.
//   • CONVERGE beams from many different angles so the tumor dose SUMS toward target, while any one
//     organ-at-risk (spinal cord / kidney / bowel) is crossed by only a few beams and stays under its
//     tolerance. Firing repeatedly from the same arc stacks ENTRANCE dose on the skin - spread angles.
//   • The tumor has a HYPOXIC CORE that is radioresistant: it absorbs dose slower and clears last.
//   • Win: tumor hits target dose with every OAR (and skin) under tolerance. Lose: an OAR over-doses
//     (dose-limiting toxicity) - which sloppy off-gate timing walks you straight into.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'
import { howToCard } from '../ui/howto'
import { PatientVitals } from '../systems/PatientVitals'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { Audio } from '../systems/audio'
import { caseById } from '../data/campaign'
import { patientTalk } from '../data/patients'

// Default case is pancreatic RT; the sarcoma recurrence reuses this room via launch.caseId (deep sarcoma
// in the surgical bed, so the same abdominal organs-at-risk apply). The bridge sets caseId to complete it.
const CASE_ID = 'pancreatic_rt'

// ---- geometry (isocenter = planning center = gantry orbit center; the tumor drifts around it) ----
const TX = 396
const TY = 276
const BR = 162 // body radius (cross-section)
const GR = 190 // gantry orbit radius
const TR = 30 // tumor radius
const CR = 13 // hypoxic core radius
const BEAM_HALF = 15 // beam half-width used for OAR crossing test

// ---- dose tuning ----
const TARGET = 100 // tumor target dose
const TUMOR_GAIN = 15 // tumor dose per fully-gated beam (rim clears in ~7 beams)
const CORE_ABSORB = 0.6 // the hypoxic core absorbs less per beam (radioresistant)
const CORE_GAIN = TUMOR_GAIN * CORE_ABSORB // = 9
const CORE_TARGET = 72 // core needs ~8 beams → it lingers a beam past the rim
const FIRE_CD = 0.24 // s between beams

// ---- skin (entrance-dose) ring ----
const NARC = 36
const SKIN_TOL = 100
const SKIN_ENTRY = 30 // entrance dose to the skin arc the beam enters through
const SKIN_EXIT = 19 // lower exit dose on the far side (beam attenuates through tissue)
const SKIN_SPREAD = 0.4 // fraction bled to each neighboring arc

const ROT_SPEED = 2.2 // rad/s gantry rotation

// ---- respiratory motion + gating (the new timing skill) ----
const BREATH_PERIOD = 3.6 // s per breath - gentle enough to time deliberately
const BREATH_AMP = 42 // px peak abdominal excursion at full inhale
const BREATH_SHAPE = 1.4 // >1 makes the breath DWELL near end-exhale (a longer, fairer gate window)
const GATE_RADIUS = 12 // tumor within this of the isocenter = solidly IN the gate (full dose)
const GATE_FALLOFF = 26 // beyond the gate, tumor dose ramps to zero over this drift
// diaphragm motion is mostly cranio-caudal (down/out) with a little lateral sway - normalized below
const _BD = Math.hypot(0.26, 1)
const BREATH_DX = 0.26 / _BD
const BREATH_DY = 1 / _BD
const GATE_LEVEL = GATE_RADIUS / BREATH_AMP // breath level (0..1) at which the gate closes

// ---- respiratory-gate panel (left column) ----
const GP_X = 14
const GP_Y = 210
const GP_W = 212
const GP_H = 202
const WAVE_X = GP_X + 16
const WAVE_Y = GP_Y + 74
const WAVE_W = GP_W - 32
const WAVE_H = 56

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
  resp: number // how much this organ moves with the breath (spinal cord is nearly fixed to the spine)
  tint: number
}

interface Oar extends OarSpec {
  x: number // live position (planned offset + respiratory drift)
  y: number
  dose: number
  body: Phaser.GameObjects.Arc
  ring: Phaser.GameObjects.Arc
  lbl: Phaser.GameObjects.Text
  barFill: Phaser.GameObjects.Rectangle
  barTxt: Phaser.GameObjects.Text
}

// Three OARs placed so their "forbidden" beam angles sit ~60° apart (mod 180°) - leaving three
// narrow clean lanes the player must find and spread beams across. The spinal cord is a serial organ
// with the lowest tolerance (spare it hardest) and, being fixed to the vertebral column, barely moves
// with the breath; the kidney and bowel ride the diaphragm and swing the most.
const OAR_SPECS: OarSpec[] = [
  { key: 'cord', name: 'Spinal cord', sub: 'serial · low tolerance', dx: 0, dy: 96, r: 13, tol: 45, cross: 34, resp: 0.12, tint: PAL.antibody },
  { key: 'kidney', name: 'Kidney', sub: 'parallel organ', dx: -100, dy: -58, r: 22, tol: 100, cross: 44, resp: 0.9, tint: PAL.decoyA },
  { key: 'bowel', name: 'Bowel', sub: 'GI mucosa', dx: 100, dy: -58, r: 20, tol: 105, cross: 42, resp: 1.0, tint: PAL.nk },
]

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

  // respiratory motion
  private breathT = 0
  private breathPhaseV = 0 // 0..1 position within the current breath
  private breathLevelV = 0 // 0 = end-exhale (gate), 1 = full inhale
  private offMag = 0 // current tumor drift from the isocenter (px)

  // display objects
  private beamsG!: Phaser.GameObjects.Graphics
  private previewG!: Phaser.GameObjects.Graphics
  private skinG!: Phaser.GameObjects.Graphics
  private gantry!: Phaser.GameObjects.Container
  private tumorShape!: Phaser.GameObjects.Arc
  private tumorLabel!: Phaser.GameObjects.Text
  private convergeGlow!: Phaser.GameObjects.Arc
  private coreShape!: Phaser.GameObjects.Arc
  private coreRing!: Phaser.GameObjects.Arc
  private coreTag?: Phaser.GameObjects.Text
  private gateRing!: Phaser.GameObjects.Arc // reticle at the fixed isocenter - glows when the tumor is in the gate
  private tumorFill!: Phaser.GameObjects.Rectangle
  private tumorTxt!: Phaser.GameObjects.Text
  private coreFill!: Phaser.GameObjects.Rectangle
  private coreBarTxt!: Phaser.GameObjects.Text
  private skinFill!: Phaser.GameObjects.Rectangle
  private skinTxt!: Phaser.GameObjects.Text
  private beamTxt!: Phaser.GameObjects.Text
  private gateStatus!: Phaser.GameObjects.Text
  private gateOnTgt!: Phaser.GameObjects.Text
  private gateWaveG!: Phaser.GameObjects.Graphics
  private patient!: PatientVitals
  private caseId: string = CASE_ID // which campaign case this run writes to (pancreatic default; sarcoma via bridge)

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
    this.caseId = this.launch.caseId ?? CASE_ID
    addExitHatch(this, this.launch)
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
    this.breathT = 0
    this.breathPhaseV = 0
    this.breathLevelV = 0
    this.offMag = 0

    this.makeTextures()
    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 22, 'PATIENT ROOM - RADIATION THERAPY', 18, PAL.scrub)
    label(this, GAME_W / 2, 44, 'The abdomen drifts as the patient breathes - fire only when the tumor is back in the gate, threading a gap between organs.', 11, PAL.muted)

    this.buildBody()
    this.buildOars()
    this.buildTumor()
    this.buildGantry()
    this.buildGatePanel()
    this.buildRightColumn()
    const vLabel = this.caseId === CASE_ID ? 'Tomas K., 63' : caseById(this.caseId)?.patient ?? ''
    const vPortrait = this.caseId === CASE_ID ? 'portrait_tomas' : patientTalk(this.caseId)?.portrait ?? 'portrait_tomas'
    this.patient = new PatientVitals(this, GAME_W - 232, 64, 216, vLabel, ['fatigue', 'rash'], vPortrait)
    this.patient.setVital('OAR dose', '0%', 'good')
    this.buildHud()
    this.setupInput()

    this.beamTxt = this.add.text(24, 60, 'BEAMS: 0', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(20)

    this.applyBreath()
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
      const lbl = this.add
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
        lbl,
        barFill: undefined as unknown as Phaser.GameObjects.Rectangle,
        barTxt: undefined as unknown as Phaser.GameObjects.Text,
      })
    }
  }

  private buildTumor(): void {
    this.convergeGlow = this.add.circle(TX, TY, TR + 14, PAL.antigen, 0).setDepth(7)
    this.tumorShape = this.add.circle(TX, TY, TR, PAL.tumor, 1).setStrokeStyle(2, PAL.cream, 0.25).setDepth(8)
    this.tweens.add({ targets: this.tumorShape, scale: 1.06, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    // hypoxic (radioresistant) core
    this.coreShape = this.add.circle(TX, TY, CR, PAL.tumorLo, 1).setDepth(9)
    this.coreRing = this.add.circle(TX, TY, CR + 3, PAL.tumorLo, 0).setStrokeStyle(2, PAL.muted, 0.7).setDepth(9)
    this.tumorLabel = label(this, TX, TY - TR - 14, 'TUMOR - drifts with the breath', 9, PAL.muted)

    // fixed planning isocenter: crosshair + gate reticle. The tumor must drift back INTO this ring
    // (end-exhale) for a beam to land dose - that's the gate.
    const cg = this.add.graphics().setDepth(12)
    cg.lineStyle(1.5, PAL.muted, 0.7)
    cg.lineBetween(TX - 10, TY, TX - 4, TY)
    cg.lineBetween(TX + 4, TY, TX + 10, TY)
    cg.lineBetween(TX, TY - 10, TX, TY - 4)
    cg.lineBetween(TX, TY + 4, TX, TY + 10)
    this.gateRing = this.add.circle(TX, TY, GATE_RADIUS, 0, 0).setStrokeStyle(2.5, PAL.good, 0.9).setDepth(12)
  }

  private buildGantry(): void {
    const base = this.add.rectangle(-9, 0, 22, 30, PAL.scrub).setStrokeStyle(2, PAL.cream)
    const barrel = this.add.rectangle(11, 0, 22, 11, PAL.cream)
    const muzzle = this.add.circle(23, 0, 4, PAL.antigen)
    this.gantry = this.add.container(TX, TY - GR, [base, barrel, muzzle]).setDepth(11)
    this.gantry.setRotation(this.gantryAngle + Math.PI) // local +X points inward, toward the isocenter
  }

  // ---- respiratory-gate panel (left column): the breath waveform + a live IN GATE / OUT OF GATE cue ----
  private buildGatePanel(): void {
    this.add.rectangle(GP_X, GP_Y, GP_W, GP_H, PAL.panel, 0.94).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(15)
    this.add.text(GP_X + 12, GP_Y + 10, 'RESPIRATORY GATE', { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) }).setDepth(16)
    this.gateStatus = this.add.text(GP_X + 12, GP_Y + 28, '', { fontFamily: FONT, fontSize: '17px', color: css(PAL.good) }).setDepth(16)
    this.add.text(GP_X + 12, GP_Y + 58, 'breath', { fontFamily: FONT, fontSize: '9px', color: css(PAL.muted) }).setDepth(16)
    this.add.text(WAVE_X + WAVE_W, GP_Y + 58, 'inhale ↑  exhale ↓', { fontFamily: FONT, fontSize: '9px', color: css(PAL.muted) }).setOrigin(1, 0).setDepth(16)
    this.gateWaveG = this.add.graphics().setDepth(16)
    this.gateOnTgt = this.add.text(GP_X + 12, GP_Y + 142, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(16)
    this.add
      .text(GP_X + 12, GP_Y + 164, 'Green band = gate: the tumor is back on the ◉ isocenter. Fire there; off-gate wastes the beam and lets organs drift into it.', {
        fontFamily: FONT,
        fontSize: '10px',
        color: css(PAL.muted),
        wordWrap: { width: GP_W - 24 },
        lineSpacing: 2,
      })
      .setDepth(16)
  }

  // ---- right-hand readouts ----
  private buildRightColumn(): void {
    // tumor dose
    label(this, COLX, 198, 'TUMOR DOSE', 11, PAL.cream, 0)
    this.tumorTxt = this.add.text(COLX + COLW, 198, '0%', { fontFamily: FONT, fontSize: '12px', color: css(PAL.good) }).setOrigin(1, 0)
    this.add.rectangle(COLX, 214, COLW, 14, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.tumorFill = this.add.rectangle(COLX, 214, 0, 14, PAL.tumor).setOrigin(0)

    // hypoxic core
    label(this, COLX, 240, 'HYPOXIC CORE', 11, PAL.cream, 0)
    label(this, COLX + 92, 241, 'radioresistant', 9, PAL.muted, 0)
    this.coreBarTxt = this.add.text(COLX + COLW, 240, '0%', { fontFamily: FONT, fontSize: '12px', color: css(PAL.warn) }).setOrigin(1, 0)
    this.add.rectangle(COLX, 254, COLW, 12, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.coreFill = this.add.rectangle(COLX, 254, 0, 12, PAL.tumorLo).setOrigin(0)

    label(this, COLX, 282, 'ORGANS AT RISK - tolerance', 11, PAL.antigen, 0)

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
    label(this, 24, GAME_H - 30, 'Rotate: ◄ ► or A / D (or move the mouse).\nTime the shot to the gate - fire on end-exhale.', 11, PAL.muted, 0)
    label(this, GAME_W - 24, GAME_H - 30, 'Beams SUM on the tumor; cross it from\nmany angles to spare each organ & the skin.', 11, PAL.muted, 1)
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
      this.breathT += dt
      const rot = ROT_SPEED * dt
      if (this.keyL.isDown || this.keyA.isDown) this.gantryAngle -= rot
      if (this.keyR.isDown || this.keyD.isDown) this.gantryAngle += rot
      if (Phaser.Input.Keyboard.JustDown(this.keyFire)) this.fire()
    }
    this.applyBreath()
    // gantry follows the angle
    this.gantry.setPosition(TX + Math.cos(this.gantryAngle) * GR, TY + Math.sin(this.gantryAngle) * GR)
    this.gantry.setRotation(this.gantryAngle + Math.PI)
    this.updateGate()
    this.redrawPreview()
    this.redrawSkin()
  }

  // ---- respiratory drift: move the tumor + OARs along the breath, and cache the gate state ----
  private breathLevelAt(p: number): number {
    const raw = 0.5 - 0.5 * Math.cos(2 * Math.PI * p) // 0 at end-exhale, 1 at full inhale
    return Math.pow(raw, BREATH_SHAPE) // dwell near exhale → a longer, fairer gate
  }

  private applyBreath(): void {
    const p = (this.breathT / BREATH_PERIOD) % 1
    const level = this.breathLevelAt(p)
    this.breathPhaseV = p
    this.breathLevelV = level
    this.offMag = BREATH_AMP * level
    const ox = BREATH_DX * this.offMag
    const oy = BREATH_DY * this.offMag

    // tumor (rides the diaphragm fully)
    const tx = TX + ox
    const ty = TY + oy
    this.tumorShape.setPosition(tx, ty)
    this.convergeGlow.setPosition(tx, ty)
    this.coreShape.setPosition(tx, ty)
    this.coreRing.setPosition(tx, ty)
    this.tumorLabel.setPosition(tx, ty - TR - 14)
    if (this.coreTag) this.coreTag.setPosition(tx, ty + TR + 16)

    // OARs (each by its own respiratory amplitude - the cord barely moves)
    for (const o of this.oars) {
      o.x = TX + o.dx + ox * o.resp
      o.y = TY + o.dy + oy * o.resp
      o.body.setPosition(o.x, o.y)
      o.ring.setPosition(o.x, o.y)
      o.lbl.setPosition(o.x, o.y + o.r + 6)
    }
  }

  private alignAt(offMag: number): number {
    if (offMag <= GATE_RADIUS) return 1
    return Phaser.Math.Clamp(1 - (offMag - GATE_RADIUS) / GATE_FALLOFF, 0, 1)
  }

  private inGate(): boolean {
    return this.offMag <= GATE_RADIUS
  }

  // gate reticle + status + breath waveform
  private updateGate(): void {
    const gate = this.inGate()
    const align = this.alignAt(this.offMag)
    this.gateRing.setStrokeStyle(2.5, gate ? PAL.good : PAL.line, gate ? 1 : 0.45).setScale(gate ? 1.12 : 1)
    if (!this.done) {
      this.gateStatus.setText(gate ? '◉ IN GATE - fire' : '◯ out of gate').setColor(css(gate ? PAL.good : PAL.warn))
      this.gateOnTgt.setText(`Tumor on target ${Math.round(align * 100)}%`).setColor(css(align >= 0.99 ? PAL.good : align >= 0.5 ? PAL.warn : PAL.muted))
    }
    this.redrawWave(gate)
  }

  private redrawWave(gate: boolean): void {
    const g = this.gateWaveG
    g.clear()
    // gate band (bottom of the plot = end-exhale = the gate)
    const bandH = WAVE_H * GATE_LEVEL
    g.fillStyle(PAL.good, gate ? 0.26 : 0.15)
    g.fillRect(WAVE_X, WAVE_Y + WAVE_H - bandH, WAVE_W, bandH)
    g.lineStyle(1, PAL.good, 0.6)
    g.lineBetween(WAVE_X, WAVE_Y + WAVE_H - bandH, WAVE_X + WAVE_W, WAVE_Y + WAVE_H - bandH)
    // frame
    g.lineStyle(1, PAL.line, 0.6).strokeRect(WAVE_X, WAVE_Y, WAVE_W, WAVE_H)
    // breath curve (exhale low, inhale high)
    g.lineStyle(2, PAL.scrub, 0.9)
    g.beginPath()
    for (let i = 0; i <= WAVE_W; i += 3) {
      const lvl = this.breathLevelAt(i / WAVE_W)
      const x = WAVE_X + i
      const y = WAVE_Y + WAVE_H * (1 - lvl)
      if (i === 0) g.moveTo(x, y)
      else g.lineTo(x, y)
    }
    g.strokePath()
    // playhead + current-phase dot
    const px = WAVE_X + this.breathPhaseV * WAVE_W
    const cy = WAVE_Y + WAVE_H * (1 - this.breathLevelV)
    g.lineStyle(1.5, PAL.cream, 0.5).lineBetween(px, WAVE_Y, px, WAVE_Y + WAVE_H)
    g.fillStyle(gate ? PAL.good : PAL.warn, 1).fillCircle(px, cy, 4)
  }

  // beam's-eye preview: dotted line through the isocenter + warnings on any OAR it would cross NOW
  private redrawPreview(): void {
    const g = this.previewG
    g.clear()
    if (!this.playing || this.done) return
    const a = this.gantryAngle
    const dx = Math.cos(a)
    const dy = Math.sin(a)
    const gate = this.inGate()

    let crosses = false
    let danger = false
    for (const o of this.oars) {
      const f = this.oarFactor(o, a)
      if (f > 0) {
        crosses = true
        if (o.dose + o.cross * f >= o.tol) danger = true
      }
    }
    // red = would over-dose an organ; amber = clips one; teal = clean & in gate; gray = clean but off-gate (wasted)
    const col = danger ? PAL.bad : crosses ? PAL.warn : gate ? PAL.antigen : PAL.muted

    // dotted chord across the body, plus the external stub from the gantry muzzle
    for (let d = -BR; d <= GR - 6; d += 11) {
      const alpha = d > BR ? 0.35 : gate || crosses ? 0.85 : 0.5
      g.fillStyle(col, alpha).fillCircle(TX + dx * d, TY + dy * d, d > BR ? 1.4 : 2)
    }
    // ring each OAR the beam would clip (at its current, moving position)
    for (const o of this.oars) {
      if (this.oarFactor(o, a) > 0) {
        g.lineStyle(2, col, 0.95).strokeCircle(o.x, o.y, o.r + 7)
      }
    }
  }

  // heat ring: entrance dose smeared around the (fixed) body surface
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

  // perpendicular distance from the beam line (through the isocenter) to the OAR's LIVE center
  private oarFactor(o: Oar, a: number): number {
    const dx = o.x - TX
    const dy = o.y - TY
    const perp = Math.abs(dx * Math.sin(a) - dy * Math.cos(a))
    const thr = BEAM_HALF + o.r
    return Phaser.Math.Clamp(1 - perp / thr, 0, 1) // 1 = dead-center hit, 0 = clean miss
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
    const gate = this.inGate()
    const align = this.alignAt(this.offMag) // how much of the crossfire actually lands on the (moving) tumor

    // tumor + resistant core accumulate - but only the GATED fraction lands (off-gate is wasted dose)
    this.tumorDose = Math.min(TARGET * 1.4, this.tumorDose + TUMOR_GAIN * align)
    this.coreDose = Math.min(CORE_TARGET * 1.4, this.coreDose + CORE_GAIN * align)

    // entrance / exit dose to organs along the path - at their CURRENT (drifted) positions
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

    // entrance dose to the skin (both surfaces the chord crosses) - fixed geometry of the arc
    this.addSkin(a, SKIN_ENTRY)
    this.addSkin(a + Math.PI, SKIN_EXIT)

    this.drawBeam(dx, dy)
    this.convergeFx(align)
    if (!gate) {
      this.floatTag(this.tumorShape.x, this.tumorShape.y - TR - 4, 'off-gate - dose wasted', PAL.warn)
    }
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

  // fx at the isocenter (where the beams cross); a well-gated beam bursts brighter than a wasted one
  private convergeFx(align: number): void {
    this.cameras.main.flash(70, 40, 70, 80)
    const ring = this.add.circle(TX, TY, TR, PAL.cream, 0).setStrokeStyle(3, PAL.antigen, 0.6 + 0.4 * align).setDepth(10)
    this.tweens.add({ targets: ring, radius: TR + 16, alpha: 0, duration: 300, onComplete: () => ring.destroy() })
    const n = Math.max(2, Math.round(8 * align))
    const burst = this.add.particles(TX, TY, 'rad_spark', {
      speed: { min: 30, max: 110 },
      lifespan: 360,
      scale: { start: 0.8, end: 0 },
      quantity: n,
      tint: PAL.antigen,
      blendMode: 'ADD',
      emitting: false,
    })
    burst.explode(n)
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
      .text(this.tumorShape.x, this.tumorShape.y + TR + 16, 'hypoxic core - radioresistant', { fontFamily: FONT, fontSize: '11px', color: css(PAL.warn), backgroundColor: css(PAL.ink) })
      .setOrigin(0.5, 0)
      .setPadding(6, 3, 6, 3)
      .setDepth(12)
  }

  private revealHypoxia(then: () => void): void {
    const banner = this.add
      .text(GAME_W / 2, 108, '☢ Hypoxic core - radioresistant: it took the extra dose to clear', {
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
    // an OAR / skin dose entered the red overdose-warning band - alarm once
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
    howToCard(this, 'radiation', () => this.begin())
  }

  // public so a headless test can skip the modal
  begin(): void {
    this.playing = true
    // Arm delay: the click/keypress that dismisses the intro sits over the play field, and the
    // pointerdown handler fires a beam on any play-area click. Seed the cooldown so that first
    // input can't loose a stray beam (which, at the default gantry angle, runs through the cord).
    this.fireCd = 0.2
  }

  setGantryAngle(a: number): void {
    this.gantryAngle = a
  }

  // ---- headless-test hooks (positions move now, so expose the gate + the currently-clean lanes) ----
  isInGate(): boolean {
    return this.inGate()
  }

  // centers of the beam angles (0..π) that clear every OAR at their CURRENT positions - a test can
  // cycle these (to spread the skin) and fire whenever isInGate() is true.
  cleanLaneAngles(): number[] {
    const N = 180
    const clean: boolean[] = new Array(N)
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI
      let ok = true
      for (const o of this.oars) {
        if (this.oarFactor(o, a) > 0) {
          ok = false
          break
        }
      }
      clean[i] = ok
    }
    const centers: number[] = []
    const seen = new Array(N).fill(false)
    for (let i = 0; i < N; i++) {
      if (!clean[i] || seen[i]) continue
      const idxs: number[] = []
      let j = i
      while (clean[j % N] && !seen[j % N] && idxs.length < N) {
        seen[j % N] = true
        idxs.push(j % N)
        j++
      }
      const mid = idxs[Math.floor(idxs.length / 2)]
      centers.push((mid / N) * Math.PI)
    }
    return centers
  }

  // ---- endings ----
  private win(): void {
    if (this.done) return
    Audio.sfx('win')
    this.done = true
    this.outcome = 'win'
    if (!isPractice(this.launch)) {
      const c = State.case(this.caseId)
      if (!c.roomsCleared.includes('radiation')) c.roomsCleared.push('radiation')
      c.complete = true
      if (this.caseId === CASE_ID && !c.resistance.includes('hypoxia')) c.resistance.push('hypoxia')
      State.save()
    }

    if (this.coreTag) this.coreTag.destroy()
    const worst = Math.round(Math.max(this.skinMax / SKIN_TOL, ...this.oars.map((o) => o.dose / o.tol)) * 100)

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 680, 360, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -158, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -130, 'Tumor dose delivered - organs spared', { fontFamily: FONT, fontSize: '21px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -96,
        `Target dose reached in ${this.beamsFired} beams with the worst organ at ${worst}% of tolerance - you gated each ` +
          'shot to end-exhale, and the radioresistant hypoxic core took the extra dose to clear.\n\n' +
          'Real-world grounding: external-beam radiotherapy fires photon beams from a gantry that rotates around the ' +
          'patient. Each beam deposits entrance AND exit dose along its whole path, so no single beam can cure without ' +
          'harming healthy tissue. 3D-conformal / IMRT planning crosses many beams from different angles so their dose ' +
          'SUMS at the tumor (the isocenter) while each organ-at-risk - spinal cord, kidney, bowel - is crossed by only ' +
          'a few and stays under its tolerance; exceed it and you get dose-limiting toxicity (e.g. cord myelitis). ' +
          'Abdominal tumors MOVE with breathing, so RESPIRATORY GATING triggers the beam only in a chosen breath phase ' +
          '(usually end-exhale) - hitting the moving target while the drifting organs stay clear. Treatment is split into ' +
          'daily FRACTIONS so normal tissue repairs between sessions, and a HYPOXIC core is radioresistant - low oxygen ' +
          'blunts the DNA damage, so it needs extra dose and clears last.',
        { fontFamily: FONT, fontSize: '12.5px', color: css(PAL.cream), align: 'center', wordWrap: { width: 620 }, lineSpacing: 4 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 152,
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
    const bg = this.add.rectangle(0, 0, 624, 284, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add.text(0, -106, 'Dose-limiting toxicity', { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -68,
        reason === 'skin'
          ? 'You burned the skin - too many beams entered through the same arc. Spread your beams across more angles so ' +
              'their entrance dose only piles up on the tumor, not on one patch of skin.'
          : `You exceeded the tolerance of ${organ} - the toxicity that caps the plan. Firing off-gate is the usual culprit: ` +
              'as the patient breathes IN, the abdominal organs swing into your beam. Wait for the gate (end-exhale), thread ' +
              'each beam through the gaps, and watch the preview line turn red before it over-doses one.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 560 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, title, body])
    new Button(this, { x: GAME_W / 2 - 132, y: GAME_H / 2 + 106, w: 214, h: 46, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(62)
    new Button(this, {
      x: GAME_W / 2 + 132,
      y: GAME_H / 2 + 106,
      w: 214,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'Radiotherapy: dose-limiting toxicity - gate the beam and spread the arcs.'),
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
