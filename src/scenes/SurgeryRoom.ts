// Surgery minigame (Case 6, soft-tissue sarcoma of the thigh - wide local excision, patient Mara T.).
// A TRAUMA-CENTER-STYLE operation where the SEQUENCE is the game: five gated steps, each unlocking the
// next, all under one BLEEDING CLOCK (blood-loss meter climbs; maxing out = LOSE - the intra-operative
// dose-limiting event). Crucially the clock is CAUSAL and rewards good surgical ORDER, not speed:
//   STEP 1 INCISE & EXPOSE - drag the scalpel along the dashed incision, then place two self-retaining
//           retractors to open the field and REVEAL the anatomy (fat → muscle → tumor + pseudocapsule,
//           neurovascular bundle along one edge).
//   STEP 2 CONTROL THE BLOOD SUPPLY - clip each feeding vessel. Every clip DROPS the bleed rate; every
//           un-ligated feeder makes the dissection bleed faster. (Control inflow BEFORE you dissect.)
//   STEP 3 DISSECT THE MARGIN - trace around the tumor keeping WITHIN the margin band (a cuff outside
//           the pseudocapsule), sparing the neurovascular bundle. In-band → clean R0 arc; into the
//           capsule → POSITIVE margin (R1, residual disease); into the bundle → complication (big bleed).
//           A clean path genuinely exists for a careful, slow, precise trace - R0 is achievable.
//   STEP 4 EXCISE & INSPECT - lift the specimen; its margin rim is color-coded green (R0) / red (R1).
//   STEP 5 HEMOSTASIS & CLOSE - cauterize the bleeding points to bring the rate to zero, then trace the
//           closure. WIN = specimen out + closed + blood loss controlled. R0 if no positive margins.
// Any positive margins run the RESISTANCE beat (residual disease → local recurrence risk) before the win.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'
import { howToCard } from '../ui/howto'
import { PatientVitals } from '../systems/PatientVitals'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { Audio } from '../systems/audio'

const CASE_ID = 'sarcoma_surgery'
const TAU = Math.PI * 2

// ---- operative field geometry ----
const FX = 24
const FY = 64
const FW = 648
const FH = 410
const TX = 336 // field / tumor center
const TY = 286
const WOUND_W = 524 // elliptical fenestration
const WOUND_H = 360
const OPEN = 186 // how far each skin flap slides on retraction

const TUMOR_R = 60 // visual tumor radius
const CAP_R = 68 // pseudocapsule outer
const MARGIN_IN = 80 // band inner edge (just outside the capsule) - inside this = POSITIVE margin
const MARGIN_OUT = 114 // band outer edge - beyond this you leave the plane (collateral)
const BAND_R = 97 // band midline (the dashed guide)
const OUT_SLACK = 16 // a little slack past the outer edge before it's pure collateral
const FIELD_R = 150 // dissect active zone

const N_SEG = 30 // margin loop segments
const NL = 28 // incision / closure trace samples
const INC_H = 135 // half-length of the vertical incision
const SPAN_STEP = 5 // px between interpolated drag samples
const TRACE_TOL = 30 // how near the line a drag must be to "paint" it
const STRAY_TOL = 46 // beyond this from the line while dragging = a straying nick

// right column
const COLX = 692
const COLW = 248

// ---- bleeding clock tuning (all %/s unless noted) ----
const BASE_OOZE = 0.5 // ambient ooze while the wound is open (a correct operation bleeds slowly)
const FEEDER_OOZE = 0.45 // per un-ligated feeder DURING step 2 (clip them to drop the rate now)
const FEEDER_DISSECT = 1.4 // per un-ligated feeder DURING dissection (intact inflow bleeds much faster)
const BLEEDER_RATE = 0.9 // per un-cauterized bleeding point in step 5
const STRAY_BLEED = 0.6 // one-off, when the blade strays off the incision line (throttled)
const POS_BLEED = 1.6 // one-off, cutting into the capsule (a positive margin)
const COLLAT = 0.4 // one-off, straying just outside the band
const NV_HIT = 16 // one-off SPIKE, nicking the neurovascular bundle
const NV_CD = 0.45 // s between bundle strikes

// muted tissue tones (kept near the palette; the semantic colors - tumor, blood, nerve, clean margin - 
// all pull from PAL below)
const T_DRAPE = 0x14313a
const T_DRAPE2 = 0x1c4450
const T_MUSCLE = 0x7a2828
const T_CAPSULE = 0xe7c6da
const T_CAVITY = 0x3a0f10
const T_METAL = 0xb9c2cc
const T_METAL_HI = 0xe4ecf2
const T_INCISION = 0x8a241c
const BETADINE = 0xb98a3f

type Phase =
  | 'intro'
  | 'incise'
  | 'retract'
  | 'ligate'
  | 'dissect'
  | 'excise'
  | 'inspect'
  | 'hemostasis'
  | 'close'
  | 'ending'

interface Seg {
  cut: boolean
  positive: boolean
}
interface Feeder {
  x: number
  y: number
  angle: number
  main: boolean
  ligated: boolean
  ooze?: Phaser.GameObjects.Arc
  clip?: Phaser.GameObjects.Graphics
}
interface Retractor {
  x: number
  y: number
  placed: boolean
  marker?: Phaser.GameObjects.Container
}
interface Bleeder {
  x: number
  y: number
  done: boolean
  dot?: Phaser.GameObjects.Arc
}

const PHASE_STEP: Record<Phase, number> = {
  intro: 1,
  incise: 1,
  retract: 1,
  ligate: 2,
  dissect: 3,
  excise: 4,
  inspect: 4,
  hemostasis: 5,
  close: 5,
  ending: 5,
}
const STEP_TITLE = ['Incise & expose', 'Control the blood supply', 'Dissect the margin', 'Excise & inspect', 'Hemostasis & close']
const PHASE_PROMPT: Record<Phase, string> = {
  intro: '',
  incise: 'Drag the scalpel along the dashed incision line',
  retract: 'Place both retractors - click each mark to open the field',
  ligate: 'Clip each feeding vessel - control inflow before you dissect',
  dissect: 'Trace the margin: stay in the green band, spare the bundle',
  excise: 'Lift out the specimen',
  inspect: 'Reviewing the specimen margins…',
  hemostasis: 'Cauterize each bleeding point in the wound bed',
  close: 'Trace the closure to suture the wound',
  ending: '',
}
const PHASE_TOOL: Record<Phase, string> = {
  intro: '',
  incise: 'SCALPEL',
  retract: 'RETRACTOR',
  ligate: 'CLIP APPLIER',
  dissect: 'DISSECTOR',
  excise: 'FORCEPS',
  inspect: 'FORCEPS',
  hemostasis: 'CAUTERY',
  close: 'NEEDLE DRIVER',
  ending: '',
}

export default class SurgeryRoom extends Phaser.Scene {
  // headless-test-visible state
  public playing = false
  public done = false
  public outcome: '' | 'win' | 'bleeding' = ''

  private phase: Phase = 'intro'
  private bloodLoss = 0
  private bleedRate = 0
  private nvCd = 0

  // step 1
  private lineVisited: boolean[] = []
  private inciseProgress = 0
  private strayCd = 0
  private retractors: Retractor[] = []
  private revealed = false

  // step 2
  private feeders: Feeder[] = []
  private proceedBtn?: Button

  // step 3
  private segs: Seg[] = []
  private cutCount = 0
  private positiveCount = 0
  private complications = 0
  private dragging = false
  private lastX = 0
  private lastY = 0

  // step 4
  private specimenLifted = false

  // step 5
  private bleeders: Bleeder[] = []
  private cauterized = 0
  private closeProgress = 0
  private specimenScrim?: Phaser.GameObjects.Rectangle
  private specimenCont?: Phaser.GameObjects.Container
  private specimenBtn?: Button

  // pointer / cursor
  private px = TX
  private py = TY

  // display objects
  private launch: LaunchData = {}
  private patient!: PatientVitals
  private coverL!: Phaser.GameObjects.Graphics
  private coverR!: Phaser.GameObjects.Graphics
  private incisionMarkG!: Phaser.GameObjects.Graphics // dashed line on the closed skin
  private incisionOpenG!: Phaser.GameObjects.Graphics // the red opening as it is cut
  private marginGuideG!: Phaser.GameObjects.Graphics
  private ringG!: Phaser.GameObjects.Graphics
  private sutureG!: Phaser.GameObjects.Graphics
  private tumorImg!: Phaser.GameObjects.Image
  private capsuleG!: Phaser.GameObjects.Graphics
  private cavityG!: Phaser.GameObjects.Graphics
  private bundleG!: Phaser.GameObjects.Graphics
  private bundleLabel!: Phaser.GameObjects.Text
  private retractorG!: Phaser.GameObjects.Graphics
  private bloodPool!: Phaser.GameObjects.Graphics
  private bleedHaze!: Phaser.GameObjects.Rectangle
  private cursorG!: Phaser.GameObjects.Graphics

  // HUD
  private stepTitleTxt!: Phaser.GameObjects.Text
  private stepNumTxt!: Phaser.GameObjects.Text
  private stepDots: Phaser.GameObjects.Arc[] = []
  private bloodFill!: Phaser.GameObjects.Rectangle
  private bloodTxt!: Phaser.GameObjects.Text
  private rateTxt!: Phaser.GameObjects.Text
  private taskTxt!: Phaser.GameObjects.Text
  private promptTxt!: Phaser.GameObjects.Text
  private toolTxt!: Phaser.GameObjects.Text
  private progFill!: Phaser.GameObjects.Rectangle
  private introObjs: Phaser.GameObjects.GameObject[] = []

  constructor() {
    super('SurgeryRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    addExitHatch(this, this.launch)
    this.playing = false
    this.done = false
    this.outcome = ''
    this.phase = 'intro'
    this.bloodLoss = 0
    this.bleedRate = 0
    this.nvCd = 0
    this.lineVisited = new Array(NL).fill(false)
    this.inciseProgress = 0
    this.strayCd = 0
    this.retractors = []
    this.revealed = false
    this.feeders = []
    this.segs = []
    this.cutCount = 0
    this.positiveCount = 0
    this.complications = 0
    this.dragging = false
    this.specimenLifted = false
    this.bleeders = []
    this.cauterized = 0
    this.closeProgress = 0
    this.px = TX
    this.py = TY
    this.stepDots = []
    this.introObjs = []
    this.proceedBtn = undefined
    this.specimenScrim = undefined
    this.specimenCont = undefined
    this.specimenBtn = undefined

    this.makeTextures()
    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 22, 'PATIENT ROOM - WIDE LOCAL EXCISION', 18, PAL.scrub)
    label(this, GAME_W / 2, 44, 'A five-step operation on one bleeding clock - work in order: expose, control inflow, dissect a clean margin, excise, close.', 10.5, PAL.muted)

    this.buildField()
    this.buildRightColumn()
    this.patient = new PatientVitals(this, COLX, 64, COLW, 'Mara T., 54', ['fatigue', 'nausea'], 'portrait_mara')
    this.patient.setVital('Blood loss', '0%', 'good')
    this.buildBottomHud()
    this.setupInput()
    this.setPhaseVisibility('intro')
    this.updateMeters()
    this.showIntro()
  }

  // ---- procedural textures (muscle bed + lobulated tumor + blood drop) ----
  private makeTextures(): void {
    const g = this.add.graphics()

    if (!this.textures.exists('surg_muscle')) {
      const mw = FW
      const mh = FH
      g.clear()
      g.fillStyle(T_MUSCLE, 1).fillRect(0, 0, mw, mh)
      g.fillStyle(0x611d1d, 0.42)
      for (let i = 0; i < 10; i++) g.fillEllipse(Phaser.Math.Between(40, mw - 40), Phaser.Math.Between(40, mh - 40), Phaser.Math.Between(140, 280), Phaser.Math.Between(80, 170))
      g.fillStyle(0x963a3c, 0.32)
      for (let i = 0; i < 8; i++) g.fillEllipse(Phaser.Math.Between(40, mw - 40), Phaser.Math.Between(40, mh - 40), Phaser.Math.Between(120, 220), Phaser.Math.Between(70, 130))
      const slope = 0.12
      for (let y0 = -40; y0 < mh + 40; y0 += 5) {
        const lighter = Math.floor((y0 + 40) / 5) % 2 === 0
        g.lineStyle(lighter ? 1.4 : 1, lighter ? 0xa2413f : 0x551818, lighter ? 0.38 : 0.5)
        g.beginPath()
        let first = true
        for (let x = 0; x <= mw; x += 18) {
          const yy = y0 + x * slope + Math.sin(x * 0.02 + y0 * 0.05) * 5
          if (first) {
            g.moveTo(x, yy)
            first = false
          } else g.lineTo(x, yy)
        }
        g.strokePath()
      }
      g.fillStyle(0xffffff, 0.035)
      for (let i = 0; i < 7; i++) g.fillEllipse(Phaser.Math.Between(40, mw - 40), Phaser.Math.Between(40, mh - 40), Phaser.Math.Between(60, 140), Phaser.Math.Between(24, 60))
      g.generateTexture('surg_muscle', mw, mh)
    }

    if (!this.textures.exists('surg_tumor')) {
      const sz = 176
      const c = 88
      g.clear()
      g.fillStyle(0x000000, 0.16).fillEllipse(c, c + 22, 152, 46)
      this.lobulePath(g, c, c, 70, 7)
      g.fillStyle(T_CAPSULE, 0.95).fillPath()
      this.lobulePath(g, c, c, 62, 7)
      g.fillStyle(PAL.tumor, 1).fillPath()
      g.fillStyle(PAL.tumorLo, 0.7).fillCircle(c - 6, c + 4, 27)
      g.fillStyle(0x5c3a58, 0.5).fillCircle(c + 15, c - 12, 12).fillCircle(c - 19, c + 18, 10)
      g.lineStyle(1.5, 0x8f3a7c, 0.5)
      g.beginPath()
      g.moveTo(c - 30, c - 20)
      g.lineTo(c - 8, c - 4)
      g.lineTo(c + 6, c + 20)
      g.strokePath()
      g.fillStyle(0xffffff, 0.1).fillCircle(c - 20, c - 20, 18)
      g.generateTexture('surg_tumor', sz, sz)
    }

    if (!this.textures.exists('surg_drop')) {
      g.clear()
      g.fillStyle(0xffffff, 0.9).fillCircle(6, 6, 5)
      g.fillStyle(0xffffff, 1).fillCircle(4.5, 4.5, 2)
      g.generateTexture('surg_drop', 12, 12)
    }
    g.destroy()
  }

  private lobulePath(g: Phaser.GameObjects.Graphics, cx: number, cy: number, baseR: number, lobes: number): void {
    const steps = lobes * 8
    g.beginPath()
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * TAU
      const r = baseR + Math.sin(a * lobes) * baseR * 0.11 + Math.sin(a * lobes * 2 + 1) * baseR * 0.045
      const x = cx + Math.cos(a) * r
      const y = cy + Math.sin(a) * r
      if (i === 0) g.moveTo(x, y)
      else g.lineTo(x, y)
    }
    g.closePath()
  }

  // ---- build the operative field ----
  private buildField(): void {
    // surgical drape framing the exposure
    const drape = this.add.graphics().setDepth(0)
    drape.fillStyle(T_DRAPE, 1).fillRect(FX, FY, FW, FH)
    drape.fillStyle(T_DRAPE2, 0.55)
    for (let i = 0; i < 9; i++) drape.fillRect(FX, FY + 18 + i * 46, FW, 6)
    drape.fillStyle(0x0f2830, 0.5)
    for (let i = 0; i < 8; i++) drape.fillRect(FX, FY + 42 + i * 46, FW, 4)
    drape.lineStyle(1, PAL.line, 0.5).strokeRect(FX, FY, FW, FH)
    // fenestration shadow ring
    drape.lineStyle(6, 0x0a1c22, 0.55).strokeEllipse(TX, TY, WOUND_W + 10, WOUND_H + 10)

    // ANATOMY under the wound (revealed on retraction). Everything below is masked to the fenestration.
    const woundMask = this.make.graphics({ x: 0, y: 0 })
    woundMask.fillEllipse(TX, TY, WOUND_W, WOUND_H)
    const mask = woundMask.createGeometryMask()

    const muscle = this.add.image(TX, TY, 'surg_muscle').setDepth(1)
    muscle.setMask(mask)

    const sheen = this.add.graphics().setDepth(2)
    sheen.fillStyle(0x3a0f10, 0.3).fillEllipse(TX, TY + 40, WOUND_W * 0.64, WOUND_H * 0.46)
    sheen.fillStyle(0xffffff, 0.04).fillEllipse(TX - 44, TY - 54, 170, 92)
    sheen.setMask(mask)

    this.drawFatBand()
    this.drawSkinRim()

    // neurovascular bundle running down the RIGHT edge (vessel = red, nerve = amber). Sits just OUTSIDE
    // the margin band, so a careful in-band trace has a genuinely clean path past it.
    this.bundleG = this.add.graphics().setDepth(7)
    this.drawBundle()
    this.bundleLabel = this.add
      .text(TX + 176, TY - 150, 'NEUROVASCULAR\nBUNDLE - spare it', { fontFamily: FONT, fontSize: '9px', color: css(PAL.decoyA), backgroundColor: css(PAL.ink), align: 'center' })
      .setOrigin(0.5)
      .setPadding(4, 3, 4, 3)
      .setLineSpacing(1)
      .setDepth(20)

    // feeding vessels entering the tumor (step 2 targets)
    const angs = [90, 150, 210, 300]
    const feedG = this.add.graphics().setDepth(6)
    for (let i = 0; i < angs.length; i++) {
      const a = (angs[i] / 360) * TAU
      const main = i === 0
      const cx = TX + Math.cos(a) * 100
      const cy = TY + Math.sin(a) * 100
      this.drawFeederVessel(feedG, a, main)
      const ooze = this.add.circle(cx, cy, main ? 7 : 5, PAL.bad, 0.95).setDepth(8)
      this.tweens.add({ targets: ooze, scale: { from: 0.75, to: 1.35 }, alpha: { from: 0.95, to: 0.55 }, duration: main ? 620 : 780, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
      this.feeders.push({ x: cx, y: cy, angle: a, main, ligated: false, ooze })
    }

    // margin band guide + cut ring (dissect)
    this.marginGuideG = this.add.graphics().setDepth(5)
    this.drawMarginGuide()
    this.ringG = this.add.graphics().setDepth(9)
    for (let i = 0; i < N_SEG; i++) this.segs.push({ cut: false, positive: false })

    // tumor + pseudocapsule
    this.capsuleG = this.add.graphics().setDepth(5)
    this.capsuleG.lineStyle(4, T_CAPSULE, 0.9).strokeCircle(TX, TY, CAP_R)
    this.tumorImg = this.add.image(TX, TY, 'surg_tumor').setDisplaySize(TUMOR_R * 2.5, TUMOR_R * 2.5).setDepth(6)
    this.tweens.add({ targets: this.tumorImg, scale: this.tumorImg.scale * 1.03, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' })

    // the empty cavity left after excision (hidden until step 4)
    this.cavityG = this.add.graphics().setDepth(4)
    this.cavityG.fillStyle(T_CAVITY, 0.9).fillCircle(TX, TY, CAP_R + 4)
    this.cavityG.fillStyle(0x160406, 0.9).fillCircle(TX, TY, CAP_R - 14)
    this.cavityG.setVisible(false)

    // sutures drawn during closure
    this.sutureG = this.add.graphics().setDepth(12)

    // dynamic blood pooling that grows with blood loss
    this.bloodPool = this.add.graphics().setDepth(3)
    this.bloodPool.setMask(mask)
    this.bleedHaze = this.add.rectangle(FX, FY, FW, FH, PAL.bad, 0).setOrigin(0).setDepth(13)

    // retractor blades (drawn on reveal)
    this.retractorG = this.add.graphics().setDepth(15)

    // CLOSED SKIN COVERS - two flaps filling the fenestration, masked to it; slide apart on retraction.
    this.coverL = this.add.graphics().setDepth(16)
    this.coverR = this.add.graphics().setDepth(16)
    this.paintCover(this.coverL, -1)
    this.paintCover(this.coverR, +1)
    this.coverL.setMask(mask)
    this.coverR.setMask(mask)

    // the dashed planned incision on the closed skin, and the red opening as it is traced
    this.incisionMarkG = this.add.graphics().setDepth(17)
    this.incisionMarkG.lineStyle(2, T_INCISION, 0.9)
    for (let i = 0; i < NL; i += 2) {
      const y0 = TY - INC_H + (i / (NL - 1)) * (INC_H * 2)
      const y1 = TY - INC_H + ((i + 1) / (NL - 1)) * (INC_H * 2)
      this.incisionMarkG.lineBetween(TX, y0, TX, y1)
    }
    this.incisionOpenG = this.add.graphics().setDepth(17)

    // the moving instrument (custom cursor)
    this.cursorG = this.add.graphics().setDepth(40)
  }

  // one skin flap: side = -1 (left) or +1 (right). Filled a little past the center so the seam is hidden.
  private paintCover(g: Phaser.GameObjects.Graphics, side: number): void {
    const x0 = side < 0 ? TX - WOUND_W / 2 - 20 : TX - 8
    const w = WOUND_W / 2 + 28
    g.clear()
    g.fillStyle(PAL.skin, 1).fillRect(x0, TY - WOUND_H / 2 - 10, w, WOUND_H + 20)
    g.fillStyle(BETADINE, 0.18).fillRect(x0, TY - WOUND_H / 2 - 10, w, WOUND_H + 20) // betadine prep tint
    g.fillStyle(PAL.skin2, 0.22)
    for (let i = 0; i < 5; i++) g.fillEllipse(x0 + 30 + i * 40, TY - 60 + (i % 2) * 120, 90, 40)
    g.fillStyle(0xffffff, 0.06).fillEllipse(TX + side * 90, TY - 70, 150, 90) // sheen
  }

  private drawFatBand(): void {
    const g = this.add.graphics().setDepth(2)
    const rx = WOUND_W / 2 - 12
    const ry = WOUND_H / 2 - 12
    const n = 58
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU
      const jr = i % 2 === 0 ? 0 : 9
      const x = TX + Math.cos(a) * (rx - jr)
      const y = TY + Math.sin(a) * (ry - jr)
      const rr = 7 + (i % 3) * 2
      g.fillStyle(0xcbb26e, 0.9).fillCircle(x, y, rr + 1)
      g.fillStyle(0xe9d48f, 0.95).fillCircle(x, y, rr)
      g.fillStyle(0xf6ecc0, 0.7).fillCircle(x - 2, y - 2, rr * 0.45)
    }
  }

  private drawSkinRim(): void {
    const g = this.add.graphics().setDepth(3)
    g.lineStyle(9, PAL.skin, 0.95).strokeEllipse(TX, TY, WOUND_W, WOUND_H)
    g.lineStyle(3, PAL.skin2, 0.7).strokeEllipse(TX, TY, WOUND_W - 9, WOUND_H - 9)
    g.lineStyle(2.5, 0xc76b63, 0.8).strokeEllipse(TX, TY, WOUND_W + 6, WOUND_H + 6)
  }

  private bundlePts(): { x: number; y: number }[] {
    return [
      { x: TX + 150, y: TY - 120 },
      { x: TX + 138, y: TY - 42 },
      { x: TX + 140, y: TY + 30 },
      { x: TX + 152, y: TY + 118 },
    ]
  }

  private drawBundle(): void {
    const g = this.bundleG
    g.clear()
    const pts = this.bundlePts()
    // vessel (red, thick)
    g.lineStyle(26, 0x8f2a1f, 1)
    this.strokePolyline(g, pts, -7, 0)
    g.lineStyle(17, PAL.bad, 1)
    this.strokePolyline(g, pts, -7, 0)
    g.lineStyle(5, 0xf4a48d, 0.85)
    this.strokePolyline(g, pts, -9, 0)
    // nerve (amber cord, alongside)
    g.lineStyle(20, 0xe7dbac, 1)
    this.strokePolyline(g, pts, 12, 0)
    g.lineStyle(12, PAL.decoyA, 1)
    this.strokePolyline(g, pts, 12, 0)
    g.lineStyle(1.4, 0xa8853a, 0.8)
    this.strokePolyline(g, pts, 8, 0)
    this.strokePolyline(g, pts, 16, 0)
  }

  private drawFeederVessel(g: Phaser.GameObjects.Graphics, a: number, main: boolean): void {
    const x0 = TX + Math.cos(a) * 150
    const y0 = TY + Math.sin(a) * 150
    const x1 = TX + Math.cos(a) * 64
    const y1 = TY + Math.sin(a) * 64
    g.lineStyle(main ? 14 : 9, 0x8f2a1f, 1).lineBetween(x0, y0, x1, y1)
    g.lineStyle(main ? 8 : 5, PAL.bad, 1).lineBetween(x0, y0, x1, y1)
  }

  private drawMarginGuide(): void {
    const g = this.marginGuideG
    g.clear()
    // faint clean-margin band (the target cuff) tinted green
    g.lineStyle(MARGIN_OUT - MARGIN_IN, PAL.good, 0.1)
    g.beginPath()
    g.arc(TX, TY, BAND_R, 0, TAU)
    g.strokePath()
    // inner limit (into capsule = positive) and outer limit
    this.dashedCircle(g, MARGIN_IN, PAL.tumor, 0.5)
    this.dashedCircle(g, MARGIN_OUT, PAL.good, 0.55)
    // the dashed midline the surgeon aims for
    this.dashedCircle(g, BAND_R, PAL.scrub, 0.7)
  }

  private dashedCircle(g: Phaser.GameObjects.Graphics, r: number, color: number, alpha: number): void {
    g.lineStyle(1.5, color, alpha)
    const n = 54
    for (let i = 0; i < n; i += 2) {
      g.beginPath()
      g.arc(TX, TY, r, (i / n) * TAU, ((i + 1) / n) * TAU)
      g.strokePath()
    }
  }

  private strokePolyline(g: Phaser.GameObjects.Graphics, pts: { x: number; y: number }[], dx = 0, dy = 0): void {
    g.beginPath()
    g.moveTo(pts[0].x + dx, pts[0].y + dy)
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x + dx, pts[i].y + dy)
    g.strokePath()
  }

  // ---- right column HUD ----
  private buildRightColumn(): void {
    // STEP indicator
    this.add.rectangle(COLX, 206, COLW, 58, PAL.panel, 0.94).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.stepNumTxt = this.add.text(COLX + 10, 214, 'STEP 1 / 5', { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) })
    this.stepTitleTxt = this.add.text(COLX + 10, 228, STEP_TITLE[0], { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) })
    for (let i = 0; i < 5; i++) {
      const dot = this.add.circle(COLX + 12 + i * 16, 254, 5, PAL.line).setStrokeStyle(1, PAL.line)
      this.stepDots.push(dot)
    }

    // BLOOD LOSS meter (the clock)
    label(this, COLX, 280, 'BLOOD LOSS', 12, PAL.cream, 0)
    label(this, COLX + 96, 281, 'the bleeding clock', 9, PAL.muted, 0)
    this.add.rectangle(COLX, 296, COLW, 16, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.add.rectangle(COLX + COLW - 3, 296, 3, 16, PAL.bad).setOrigin(0) // hemorrhage cap
    this.bloodFill = this.add.rectangle(COLX, 296, 0, 16, PAL.good).setOrigin(0)
    this.bloodTxt = this.add.text(COLX + COLW, 280, '0%', { fontFamily: FONT, fontSize: '12px', color: css(PAL.good) }).setOrigin(1, 0)

    // bleed-rate readout
    label(this, COLX, 320, 'BLEED RATE', 12, PAL.cream, 0)
    this.rateTxt = this.add.text(COLX + COLW, 320, '0.0 %/s', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setOrigin(1, 0)

    // task text (per step)
    this.taskTxt = this.add.text(COLX, 348, '', { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted), wordWrap: { width: COLW }, lineSpacing: 3 })

    // legend
    const ly = 452
    this.add.circle(COLX + 5, ly + 5, 5, PAL.good)
    label(this, COLX + 16, ly, 'clean margin (R0)', 10, PAL.muted, 0)
    this.add.circle(COLX + 5, ly + 21, 5, PAL.tumor)
    label(this, COLX + 16, ly + 16, 'positive margin (R1)', 10, PAL.muted, 0)
    this.add.circle(COLX + 5, ly + 37, 5, PAL.decoyA)
    label(this, COLX + 16, ly + 32, 'spare the nerve & vessel', 10, PAL.muted, 0)
  }

  private buildBottomHud(): void {
    this.add.rectangle(0, GAME_H - 56, GAME_W, 56, PAL.ink).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.toolTxt = label(this, 20, GAME_H - 28, '', 12, PAL.scrub, 0)
    this.promptTxt = label(this, GAME_W / 2, GAME_H - 34, '', 15, PAL.cream)
    // step progress bar
    this.add.rectangle(GAME_W / 2 - 150, GAME_H - 16, 300, 8, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.progFill = this.add.rectangle(GAME_W / 2 - 150, GAME_H - 16, 0, 8, PAL.good).setOrigin(0)
    label(this, GAME_W - 20, GAME_H - 28, 'Blood loss 0%', 12, PAL.muted, 1).setName('blHud')
  }

  // ---- input dispatch by phase ----
  private setupInput(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!this.playing || this.done || p.y >= GAME_H - 56) return
      this.px = p.x
      this.py = p.y
      this.onDown(p.x, p.y)
    })
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      this.px = p.x
      this.py = p.y
      if (!this.playing || this.done) return
      if (this.dragging) this.onDrag(this.lastX, this.lastY, p.x, p.y)
      this.lastX = p.x
      this.lastY = p.y
    })
    this.input.on('pointerup', () => {
      this.dragging = false
    })
  }

  private onDown(x: number, y: number): void {
    this.lastX = x
    this.lastY = y
    switch (this.phase) {
      case 'incise':
      case 'close':
        this.dragging = true
        Audio.sfx('hit')
        this.traceLineAt(x, y)
        break
      case 'retract':
        this.tryPlaceRetractor(x, y)
        break
      case 'ligate':
        this.tryLigate(x, y)
        break
      case 'dissect':
        this.dragging = true
        this.dissectAt(x, y)
        break
      case 'excise':
        this.tryLift(x, y)
        break
      case 'hemostasis':
        this.tryCauterize(x, y)
        break
      default:
        break
    }
  }

  private onDrag(x0: number, y0: number, x1: number, y1: number): void {
    if (this.phase === 'incise' || this.phase === 'close') {
      this.forEachSpanPoint(x0, y0, x1, y1, (x, y) => this.traceLineAt(x, y))
    } else if (this.phase === 'dissect') {
      this.forEachSpanPoint(x0, y0, x1, y1, (x, y) => this.dissectAt(x, y))
    }
  }

  // ---- STEP 1a: incise (and STEP 5b: closure - same guided trace along the vertical line) ----
  private traceLineAt(x: number, y: number): void {
    const dxLine = Math.abs(x - TX)
    // paint the nearest unvisited sample if we're on the line and within the vertical extent
    if (y >= TY - INC_H - 12 && y <= TY + INC_H + 12 && dxLine <= TRACE_TOL) {
      const t = (y - (TY - INC_H)) / (INC_H * 2)
      const idx = Phaser.Math.Clamp(Math.round(t * (NL - 1)), 0, NL - 1)
      if (!this.lineVisited[idx]) {
        this.lineVisited[idx] = true
        if (this.phase === 'close') this.drawSuture(idx)
        else if (Phaser.Math.Between(0, 3) === 0) this.drop(TX, TY - INC_H + t * INC_H * 2)
      }
    } else if (dxLine > STRAY_TOL && this.strayCd <= 0) {
      // straying off the line nicks the skin - a little blood
      this.strayCd = 0.25
      this.bloodLoss = Math.min(100, this.bloodLoss + STRAY_BLEED)
      this.drop(x, y)
    }
    const visited = this.lineVisited.filter(Boolean).length
    const prog = visited / NL
    if (this.phase === 'close') this.closeProgress = prog
    else {
      this.inciseProgress = prog
      this.redrawIncisionOpen(prog)
    }
    if (prog >= 0.86) {
      if (this.phase === 'close') this.onCloseComplete()
      else this.onInciseComplete()
    }
  }

  private redrawIncisionOpen(prog: number): void {
    const g = this.incisionOpenG
    g.clear()
    const y1 = TY - INC_H + prog * INC_H * 2
    g.lineStyle(7, T_INCISION, 0.95).lineBetween(TX, TY - INC_H, TX, y1)
    g.lineStyle(3, 0x2a0c0c, 0.9).lineBetween(TX, TY - INC_H, TX, y1)
    g.lineStyle(1.5, 0xd98a70, 0.7).lineBetween(TX - 2, TY - INC_H, TX - 2, y1)
  }

  private onInciseComplete(): void {
    if (this.phase !== 'incise') return
    // fill the last few samples so it reads as fully cut
    this.lineVisited.fill(true)
    this.redrawIncisionOpen(1)
    this.setPhase('retract')
    this.showRetractorMarks()
    this.flash(TX, TY - INC_H - 14, 'incision complete', PAL.good)
  }

  // ---- STEP 1b: place two retractors, then reveal ----
  private showRetractorMarks(): void {
    this.retractors = [
      { x: TX - 96, y: TY, placed: false },
      { x: TX + 96, y: TY, placed: false },
    ]
    for (const r of this.retractors) {
      const ring = this.add.circle(0, 0, 15).setStrokeStyle(3, PAL.scrub, 1)
      const cross = this.add.text(0, 0, '+', { fontFamily: FONT, fontSize: '20px', color: css(PAL.scrub) }).setOrigin(0.5)
      const cont = this.add.container(r.x, r.y, [ring, cross]).setDepth(18)
      this.tweens.add({ targets: ring, scale: { from: 0.8, to: 1.3 }, alpha: { from: 1, to: 0.3 }, duration: 800, yoyo: true, repeat: -1 })
      r.marker = cont
    }
  }

  private tryPlaceRetractor(x: number, y: number): void {
    for (const r of this.retractors) {
      if (!r.placed && Math.hypot(x - r.x, y - r.y) < 26) {
        r.placed = true
        r.marker?.destroy()
        Audio.sfx('click')
        this.spark(r.x, r.y, PAL.scrub)
        break
      }
    }
    if (this.retractors.every((r) => r.placed) && !this.revealed) this.reveal()
  }

  // slide the skin flaps apart, draw the retractor blades, expose the anatomy → step 2
  private reveal(): void {
    if (this.revealed) return
    this.revealed = true
    Audio.sfx('confirm')
    this.incisionMarkG.setVisible(false)
    this.tweens.add({ targets: this.coverL, x: -OPEN, duration: 520, ease: 'Cubic.out' })
    this.tweens.add({ targets: this.coverR, x: OPEN, duration: 520, ease: 'Cubic.out' })
    this.tweens.add({ targets: this.incisionOpenG, alpha: 0, duration: 400, onComplete: () => this.incisionOpenG.setVisible(false) })
    this.drawRetractorBlades()
    this.time.delayedCall(240, () => this.setPhase('ligate'))
  }

  private drawRetractorBlades(): void {
    const g = this.retractorG
    g.clear()
    for (const side of [-1, 1]) {
      const bx = TX + side * (OPEN - 30)
      g.fillStyle(T_METAL, 1)
      g.fillRoundedRect(bx - 6, TY - 120, 12, 240, 4) // shaft
      g.fillStyle(T_METAL_HI, 0.9).fillRect(bx - 5, TY - 120, 3, 240) // highlight
      // three retracting hooks pulling the flap
      for (const hy of [-80, 0, 80]) {
        g.fillStyle(T_METAL, 1).fillRoundedRect(bx - side * 18, TY + hy - 5, 20, 10, 3)
        g.fillStyle(T_METAL_HI, 0.9).fillRect(bx - side * 18, TY + hy - 5, 20, 2)
      }
    }
  }

  // ---- STEP 2: ligate feeding vessels ----
  private tryLigate(x: number, y: number): void {
    for (const f of this.feeders) {
      if (!f.ligated && Math.hypot(x - f.x, y - f.y) < 22) {
        f.ligated = true
        if (f.ooze) {
          this.tweens.killTweensOf(f.ooze)
          f.ooze.setVisible(false)
        }
        // draw a metal clip across the vessel
        const clip = this.add.graphics().setDepth(8)
        const nx = -Math.sin(f.angle)
        const ny = Math.cos(f.angle)
        clip.lineStyle(6, T_METAL, 1).lineBetween(f.x - nx * 9, f.y - ny * 9, f.x + nx * 9, f.y + ny * 9)
        clip.lineStyle(2, T_METAL_HI, 0.9).lineBetween(f.x - nx * 9, f.y - ny * 9, f.x + nx * 9, f.y + ny * 9)
        f.clip = clip
        Audio.sfx('bind')
        this.spark(f.x, f.y, PAL.scrub)
        const remaining = this.feeders.filter((v) => !v.ligated).length
        this.flash(f.x, f.y - 16, remaining === 0 ? 'inflow controlled' : `clipped - bleed rate ↓`, PAL.good)
        this.updateMeters()
        if (f.main || this.feeders.every((v) => v.ligated)) this.showProceed()
        break
      }
    }
  }

  private showProceed(): void {
    if (this.proceedBtn || this.phase !== 'ligate') return
    this.proceedBtn = new Button(this, {
      x: TX,
      y: FY + FH - 26,
      w: 236,
      h: 38,
      label: '▶ Begin dissection',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.toDissect(),
    })
    this.proceedBtn.setDepth(22)
  }

  private toDissect(): void {
    if (this.phase !== 'ligate') return
    this.proceedBtn?.destroy()
    this.proceedBtn = undefined
    this.setPhase('dissect')
  }

  // ---- STEP 3: dissect the margin ----
  private dissectAt(x: number, y: number): void {
    const dx = x - TX
    const dy = y - TY
    const d = Math.hypot(dx, dy)
    if (d > FIELD_R + 12) return

    // the neurovascular bundle takes priority - nicking it is a complication
    if (this.distToPolyline(x, y, this.bundlePts()) < 13) {
      this.strikeBundle(x, y)
      return
    }

    let a = Math.atan2(dy, dx)
    if (a < 0) a += TAU
    const seg = Math.min(N_SEG - 1, Math.floor((a / TAU) * N_SEG))
    const S = this.segs[seg]
    if (S.cut) return

    if (d < MARGIN_IN) {
      // into the pseudocapsule / tumor - a POSITIVE margin (residual disease)
      S.cut = true
      S.positive = true
      this.cutCount++
      this.positiveCount++
      this.bloodLoss = Math.min(100, this.bloodLoss + POS_BLEED)
      const p = this.segPos(seg)
      this.spark(p.px, p.py, PAL.tumor)
      this.drop(p.px, p.py)
      Audio.sfx('pulse')
      this.updateMeters()
      if (this.bloodLoss >= 100) return this.lose('bleeding')
    } else if (d <= MARGIN_OUT) {
      // clean cuff - negative (R0) arc
      S.cut = true
      this.cutCount++
      const p = this.segPos(seg)
      this.spark(p.px, p.py, PAL.good)
      if (Phaser.Math.Between(0, 3) === 0) this.drop(p.px, p.py)
      if (this.strayCd <= 0) {
        this.strayCd = 0.05
        Audio.sfx('hit')
      }
    } else if (d <= MARGIN_OUT + OUT_SLACK) {
      // just outside the band - a little collateral ooze, but don't resect (nudge back in)
      if (this.strayCd <= 0) {
        this.strayCd = 0.2
        this.bloodLoss = Math.min(100, this.bloodLoss + COLLAT)
        if (Phaser.Math.Between(0, 2) === 0) this.drop(x, y)
      }
    }
    this.redrawRing()
    if (this.cutCount >= N_SEG) this.onDissectComplete()
  }

  private strikeBundle(x: number, y: number): void {
    if (this.nvCd > 0) return
    this.nvCd = NV_CD
    this.complications++
    this.bloodLoss = Math.min(100, this.bloodLoss + NV_HIT)
    this.spatter(x, y)
    Audio.sfx('alarm')
    this.cameras.main.shake(150, 0.008)
    this.cameras.main.flash(120, 90, 20, 20)
    this.flash(x, y - 16, 'bundle nicked!', PAL.bad)
    this.updateMeters()
    if (this.bloodLoss >= 100) this.lose('bleeding')
  }

  private onDissectComplete(): void {
    if (this.phase !== 'dissect') return
    this.setPhase('excise')
    this.tweens.add({ targets: this.tumorImg, scale: { from: this.tumorImg.scale, to: this.tumorImg.scale * 1.08 }, duration: 500, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    this.flash(TX, TY - CAP_R - 16, 'margin dissected - lift the specimen', PAL.good)
  }

  // ---- STEP 4: excise + inspect ----
  private tryLift(x: number, y: number): void {
    if (this.specimenLifted) return
    if (Math.hypot(x - TX, y - TY) < CAP_R + 24) this.liftSpecimen()
  }

  private liftSpecimen(): void {
    if (this.specimenLifted) return
    this.specimenLifted = true
    Audio.sfx('confirm')
    this.tweens.killTweensOf(this.tumorImg)
    this.cavityG.setVisible(true)
    this.capsuleG.setVisible(false)
    this.marginGuideG.setVisible(false)
    this.ringG.setVisible(false)
    // hide any surviving feeder clips inside the bed for clarity
    this.tweens.add({
      targets: this.tumorImg,
      y: TY - 70,
      x: TX,
      scale: this.tumorImg.scale * 0.7,
      duration: 500,
      ease: 'Cubic.out',
      onComplete: () => this.showSpecimenTray(),
    })
  }

  private showSpecimenTray(): void {
    this.setPhase('inspect')
    const scrim = this.add.rectangle(FX, FY, FW, FH, PAL.bg, 0.72).setOrigin(0).setDepth(41).setInteractive()
    const cont = this.add.container(TX, TY - 6).setDepth(42)
    const bg = this.add.rectangle(0, 0, 420, 300, PAL.panel).setStrokeStyle(2, PAL.line)
    const tag = this.add.text(0, -128, 'SPECIMEN - WIDE LOCAL EXCISION', { fontFamily: FONT, fontSize: '12px', color: css(PAL.antigen) }).setOrigin(0.5)
    // specimen: tumor with a color-coded margin rim
    const spec = this.add.image(0, -14, 'surg_tumor').setDisplaySize(120, 120)
    const rim = this.add.graphics()
    const RR = 74
    for (let i = 0; i < N_SEG; i++) {
      const a0 = (i / N_SEG) * TAU - 0.004
      const a1 = ((i + 1) / N_SEG) * TAU + 0.004
      rim.lineStyle(12, this.segs[i].positive ? PAL.tumor : PAL.good, 0.95)
      rim.beginPath()
      rim.arc(0, -14, RR, a0, a1)
      rim.strokePath()
    }
    const r0 = this.positiveCount === 0
    const readout = this.add
      .text(
        0,
        86,
        r0
          ? 'Specimen margins: NEGATIVE all round (R0)'
          : `Specimen margins: ${this.positiveCount} of ${N_SEG} POSITIVE (R1)`,
        { fontFamily: FONT, fontSize: '13px', color: css(r0 ? PAL.good : PAL.tumor), align: 'center', wordWrap: { width: 380 } },
      )
      .setOrigin(0.5)
    cont.add([bg, tag, spec, rim, readout])
    const btn = new Button(this, {
      x: TX,
      y: TY + 128,
      w: 220,
      h: 40,
      label: '▶ Proceed to closure',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => this.proceedToClose(),
    })
    btn.setDepth(43)
    this.specimenScrim = scrim
    this.specimenCont = cont
    this.specimenBtn = btn
  }

  // ---- STEP 5: hemostasis + closure ----
  private toHemostasis(): void {
    this.setPhase('hemostasis')
    const spots = [
      { x: TX - 26, y: TY - 8 },
      { x: TX + 22, y: TY + 18 },
      { x: TX + 2, y: TY - 30 },
    ]
    for (const s of spots) {
      const dot = this.add.circle(s.x, s.y, 6, PAL.bad, 0.95).setDepth(10)
      this.tweens.add({ targets: dot, scale: { from: 0.7, to: 1.4 }, alpha: { from: 0.95, to: 0.5 }, duration: 520, yoyo: true, repeat: -1 })
      this.bleeders.push({ x: s.x, y: s.y, done: false, dot })
    }
  }

  private tryCauterize(x: number, y: number): void {
    for (const b of this.bleeders) {
      if (!b.done && Math.hypot(x - b.x, y - b.y) < 20) {
        b.done = true
        this.cauterized++
        if (b.dot) {
          this.tweens.killTweensOf(b.dot)
          b.dot.setFillStyle(0x2a1410).setScale(1).setAlpha(0.9)
        }
        Audio.sfx('fire')
        this.spark(b.x, b.y, PAL.warn)
        this.updateMeters()
        this.flash(b.x, b.y - 14, 'cauterized - bleed rate ↓', PAL.good)
        break
      }
    }
    if (this.bleeders.every((b) => b.done)) this.onHemostasisDone()
  }

  private onHemostasisDone(): void {
    if (this.phase !== 'hemostasis') return
    this.setPhase('close')
    this.lineVisited = new Array(NL).fill(false)
    this.closeProgress = 0
    this.cavityG.setVisible(false)
    // show the closure line to trace (reuse the incision guide, dashed)
    this.incisionMarkG.setVisible(true).clear()
    this.incisionMarkG.lineStyle(2, PAL.scrub, 0.6)
    for (let i = 0; i < NL; i += 2) {
      const y0 = TY - INC_H + (i / (NL - 1)) * (INC_H * 2)
      const y1 = TY - INC_H + ((i + 1) / (NL - 1)) * (INC_H * 2)
      this.incisionMarkG.lineBetween(TX, y0, TX, y1)
    }
    this.flash(TX, TY - INC_H - 14, 'bleeding controlled - close the wound', PAL.good)
  }

  private drawSuture(idx: number): void {
    const t = idx / (NL - 1)
    const y = TY - INC_H + t * INC_H * 2
    this.sutureG.lineStyle(2.5, 0x1a1a1a, 0.9)
    this.sutureG.lineBetween(TX - 12, y - 4, TX + 12, y + 4)
    this.sutureG.lineStyle(1.5, PAL.cream, 0.5)
    this.sutureG.lineBetween(TX - 12, y - 4, TX + 12, y + 4)
  }

  private onCloseComplete(): void {
    if (this.phase !== 'close') return
    for (let i = 0; i < NL; i++) if (!this.lineVisited[i]) this.drawSuture(i)
    this.win()
  }

  // ---- phase visibility + HUD ----
  private setPhase(p: Phase): void {
    this.phase = p
    this.setPhaseVisibility(p)
    this.updateStepHud()
  }

  private setPhaseVisibility(p: Phase): void {
    const dissectView = p === 'dissect'
    this.marginGuideG.setVisible(dissectView && !this.specimenLifted)
    this.bundleG.setVisible(this.revealed)
    this.bundleLabel.setVisible(this.revealed && (p === 'dissect' || p === 'ligate'))
    this.updateStepHud()
  }

  private updateStepHud(): void {
    const step = PHASE_STEP[this.phase]
    this.stepNumTxt.setText(`STEP ${step} / 5`)
    this.stepTitleTxt.setText(STEP_TITLE[step - 1])
    for (let i = 0; i < this.stepDots.length; i++) {
      this.stepDots[i].setFillStyle(i < step - 1 ? PAL.good : i === step - 1 ? PAL.scrub : PAL.line)
    }
    this.promptTxt.setText(PHASE_PROMPT[this.phase])
    this.toolTxt.setText(PHASE_TOOL[this.phase] ? `▸ ${PHASE_TOOL[this.phase]}` : '')
    this.taskTxt.setText(this.taskLine())
  }

  private taskLine(): string {
    switch (this.phase) {
      case 'incise':
        return 'Follow the dashed line with the scalpel. Straying off the line nicks the skin and bleeds.'
      case 'retract':
        return 'Click both marks to seat the self-retaining retractors and open the field.'
      case 'ligate':
        return 'Clip every feeding vessel. Each clip lowers the bleed rate for the dissection to come.'
      case 'dissect':
        return 'Keep the blade in the green cuff - outside the pale capsule, clear of the bundle. Slow and precise wins R0.'
      case 'excise':
        return 'Lift the specimen free of the wound bed.'
      case 'inspect':
        return 'The pathologist inks the specimen margins.'
      case 'hemostasis':
        return 'Cauterize each bleeder to bring the bleed rate to zero.'
      case 'close':
        return 'Run the suture line down the closure to finish the operation.'
      default:
        return ''
    }
  }

  // ---- main loop ----
  update(_t: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05)
    if (this.nvCd > 0) this.nvCd -= dt
    if (this.strayCd > 0) this.strayCd -= dt
    this.drawCursor()
    if (!this.playing || this.done) return
    this.bleedRate = this.computeBleedRate()
    this.bloodLoss = Math.min(100, this.bloodLoss + this.bleedRate * dt)
    this.updateMeters()
    if (this.bloodLoss >= 100) this.lose('bleeding')
  }

  private computeBleedRate(): number {
    if (this.phase === 'intro' || this.phase === 'ending') return 0
    let r = BASE_OOZE
    const openFeeders = this.feeders.filter((f) => !f.ligated).length
    if (this.phase === 'ligate') r += openFeeders * FEEDER_OOZE
    else if (this.phase === 'dissect' || this.phase === 'excise' || this.phase === 'inspect') r += openFeeders * FEEDER_DISSECT
    if (this.phase === 'hemostasis' || this.phase === 'close') r += this.bleeders.filter((b) => !b.done).length * BLEEDER_RATE
    return r
  }

  private updateMeters(): void {
    const bl = Math.round(this.bloodLoss)
    this.bloodFill.width = (this.bloodLoss / 100) * COLW
    const tone = this.bloodLoss >= 70 ? PAL.bad : this.bloodLoss >= 40 ? PAL.warn : PAL.good
    this.bloodFill.setFillStyle(tone)
    this.bloodTxt.setText(`${bl}%`).setColor(css(tone))
    this.rateTxt.setText(`${this.bleedRate.toFixed(1)} %/s`).setColor(css(this.bleedRate >= 3 ? PAL.bad : this.bleedRate >= 1.5 ? PAL.warn : PAL.good))

    const hud = this.children.getByName('blHud') as Phaser.GameObjects.Text | null
    hud?.setText(`Blood loss ${bl}%`).setColor(css(tone))

    // blood pool + haze grow with loss
    this.redrawBloodPool()
    this.bleedHaze.setFillStyle(this.bloodLoss >= 60 ? PAL.bad : PAL.warn).setAlpha((this.bloodLoss / 100) * 0.2)

    // step progress bar
    this.progFill.width = this.getProgress() * 300
    this.progFill.setFillStyle(this.phase === 'dissect' && this.positiveCount > 0 ? PAL.warn : PAL.good)

    this.patient.setDistress(this.bloodLoss / 100)
    this.patient.setVital('Blood loss', `${bl}%`, this.bloodLoss >= 70 ? 'bad' : this.bloodLoss >= 40 ? 'warn' : 'good')
    this.patient.setEffect('fatigue', this.bloodLoss >= 35, this.bloodLoss >= 70 ? 'bad' : 'warn')
    this.patient.setEffect('nausea', this.complications > 0, 'warn')
  }

  private getProgress(): number {
    switch (this.phase) {
      case 'incise':
        return this.inciseProgress
      case 'retract':
        return this.retractors.filter((r) => r.placed).length / 2
      case 'ligate':
        return this.feeders.filter((f) => f.ligated).length / this.feeders.length
      case 'dissect':
        return this.cutCount / N_SEG
      case 'excise':
      case 'inspect':
        return this.specimenLifted ? 1 : 0
      case 'hemostasis':
        return this.bleeders.length ? this.cauterized / this.bleeders.length : 0
      case 'close':
        return this.closeProgress
      case 'ending':
        return 1
      default:
        return 0
    }
  }

  private redrawBloodPool(): void {
    const g = this.bloodPool
    g.clear()
    if (this.bloodLoss < 3) return
    const f = this.bloodLoss / 100
    g.fillStyle(0x5a0f10, 0.35 + f * 0.4)
    g.fillEllipse(TX, TY + 30, WOUND_W * (0.3 + f * 0.5), WOUND_H * (0.22 + f * 0.4))
    g.fillStyle(0x7a1518, 0.3 + f * 0.3)
    g.fillEllipse(TX + 10, TY + 44, WOUND_W * (0.2 + f * 0.35), WOUND_H * (0.14 + f * 0.28))
  }

  private redrawRing(): void {
    const g = this.ringG
    g.clear()
    const bandW = MARGIN_OUT - MARGIN_IN
    for (let i = 0; i < N_SEG; i++) {
      const S = this.segs[i]
      if (!S.cut) continue
      const a0 = (i / N_SEG) * TAU - 0.006
      const a1 = ((i + 1) / N_SEG) * TAU + 0.006
      if (S.positive) {
        g.lineStyle(bandW, PAL.tumor, 0.5)
        g.beginPath()
        g.arc(TX, TY, BAND_R, a0, a1)
        g.strokePath()
        g.lineStyle(bandW * 0.55, 0x7a2f6a, 0.9)
        g.beginPath()
        g.arc(TX, TY, BAND_R, a0, a1)
        g.strokePath()
      } else {
        g.lineStyle(bandW, PAL.good, 0.42) // clean cuff glows green
        g.beginPath()
        g.arc(TX, TY, BAND_R, a0, a1)
        g.strokePath()
        g.lineStyle(bandW * 0.5, 0x8a241c, 0.75) // fresh incision line in the middle
        g.beginPath()
        g.arc(TX, TY, BAND_R, a0, a1)
        g.strokePath()
      }
    }
  }

  private drawCursor(): void {
    const g = this.cursorG
    g.clear()
    if (!this.playing || this.done || this.phase === 'intro') return
    const x = this.px
    const y = this.py
    if (x > FX + FW + 4 || y > GAME_H - 56) return
    switch (this.phase) {
      case 'incise':
        // scalpel: handle + blade, tip at pointer
        g.lineStyle(4, T_METAL, 1).lineBetween(x + 16, y - 18, x + 3, y - 3)
        g.fillStyle(T_METAL_HI, 1).fillTriangle(x, y, x + 8, y - 10, x + 2, y - 12)
        break
      case 'retract':
        g.lineStyle(3, PAL.scrub, 1).strokeCircle(x, y, 9)
        g.fillStyle(PAL.scrub, 1).fillRect(x - 1, y - 13, 2, 26).fillRect(x - 13, y - 1, 26, 2)
        break
      case 'ligate':
        // clip applier jaws
        g.lineStyle(3, T_METAL, 1).lineBetween(x, y, x + 12, y - 16).lineBetween(x, y, x + 4, y - 18)
        g.fillStyle(T_METAL_HI, 1).fillCircle(x, y, 3)
        break
      case 'dissect':
        // dissector (metzenbaum scissors) - two crossed blades meeting at the tip
        g.lineStyle(3, T_METAL, 1).lineBetween(x, y, x + 15, y - 10).lineBetween(x, y, x + 10, y - 16)
        g.lineStyle(2, T_METAL_HI, 1).lineBetween(x + 13, y - 13, x + 20, y - 6)
        g.fillStyle(T_METAL, 1).fillCircle(x + 14, y - 11, 2.4)
        break
      case 'excise':
      case 'inspect':
        // forceps pinching at the tip
        g.lineStyle(3, T_METAL, 1).lineBetween(x, y, x + 14, y - 16).lineBetween(x + 2, y, x + 16, y - 14)
        break
      case 'hemostasis':
        // cautery pen with a hot tip
        g.lineStyle(4, T_METAL, 1).lineBetween(x + 4, y - 4, x + 18, y - 18)
        g.fillStyle(PAL.warn, 1).fillCircle(x, y, 4)
        g.fillStyle(PAL.cream, 0.8).fillCircle(x, y, 1.6)
        break
      case 'close':
        // needle driver holding a curved needle
        g.lineStyle(3, T_METAL, 1).lineBetween(x + 6, y - 6, x + 18, y - 16)
        g.lineStyle(2, T_METAL_HI, 1).beginPath()
        g.arc(x, y, 7, Math.PI * 0.2, Math.PI * 1.1)
        g.strokePath()
        break
      default:
        break
    }
  }

  // ---- fx ----
  private spark(x: number, y: number, color: number): void {
    const p = this.add.circle(x, y, 4, color, 0.9).setDepth(11)
    this.tweens.add({ targets: p, scale: 2.4, alpha: 0, duration: 240, onComplete: () => p.destroy() })
  }

  private drop(x: number, y: number): void {
    const d = this.add.image(x, y, 'surg_drop').setTint(PAL.bad).setDisplaySize(8, 8).setDepth(11).setAlpha(0.9)
    this.tweens.add({ targets: d, y: y + Phaser.Math.Between(8, 22), alpha: 0, duration: 500, onComplete: () => d.destroy() })
  }

  private spatter(x: number, y: number): void {
    const burst = this.add
      .particles(x, y, 'surg_drop', {
        speed: { min: 60, max: 220 },
        lifespan: 620,
        scale: { start: 1.0, end: 0.2 },
        quantity: 14,
        tint: PAL.bad,
        gravityY: 220,
        emitting: false,
      })
      .setDepth(11)
    burst.explode(14)
    this.time.delayedCall(680, () => burst.destroy())
  }

  private flash(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '12px', color: css(color), backgroundColor: css(PAL.ink) }).setOrigin(0.5).setPadding(4, 2, 4, 2).setDepth(46)
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 900, onComplete: () => t.destroy() })
  }

  private segPos(seg: number): { px: number; py: number } {
    const a = ((seg + 0.5) / N_SEG) * TAU
    return { px: TX + Math.cos(a) * BAND_R, py: TY + Math.sin(a) * BAND_R }
  }

  private distToPolyline(px: number, py: number, pts: { x: number; y: number }[]): number {
    let best = Infinity
    for (let i = 1; i < pts.length; i++) best = Math.min(best, this.distToSeg(px, py, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y))
    return best
  }

  private distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
    const dx = bx - ax
    const dy = by - ay
    const l2 = dx * dx + dy * dy
    let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0
    t = Phaser.Math.Clamp(t, 0, 1)
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
  }

  private forEachSpanPoint(x0: number, y0: number, x1: number, y1: number, fn: (x: number, y: number) => void): void {
    const dist = Math.hypot(x1 - x0, y1 - y0)
    const steps = Math.max(1, Math.ceil(dist / SPAN_STEP))
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      fn(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)
    }
  }

  // ---- resistance beat + endings ----
  private revealResidual(then: () => void): void {
    const positives: number[] = []
    for (let i = 0; i < N_SEG; i++) if (this.segs[i].positive) positives.push(i)
    if (positives.length === 0) return then()
    const banner = this.add
      .text(GAME_W / 2, 116, '⚠ Residual tumor at the margin - local recurrence risk', {
        fontFamily: FONT,
        fontSize: '16px',
        color: css(PAL.tumor),
        backgroundColor: css(PAL.ink),
      })
      .setOrigin(0.5)
      .setPadding(9, 5, 9, 5)
      .setDepth(48)
      .setAlpha(0)
    this.tweens.add({ targets: banner, alpha: 1, duration: 300 })
    for (const i of positives) {
      const { px, py } = this.segPos(i)
      const blob = this.add.image(px, py, 'surg_tumor').setDisplaySize(22, 22).setDepth(47)
      const ring = this.add.circle(px, py, 12).setStrokeStyle(3, PAL.tumor, 1).setDepth(47)
      this.tweens.add({ targets: [blob, ring], scale: { from: 0.8, to: 1.35 }, duration: 560, yoyo: true, repeat: 2, ease: 'Sine.inOut' })
    }
    this.time.delayedCall(2200, () => {
      banner.destroy()
      then()
    })
  }

  private win(): void {
    if (this.done) return
    this.done = true
    this.playing = false
    this.phase = 'ending'
    this.outcome = 'win'
    const r0 = this.positiveCount === 0
    if (!isPractice(this.launch)) {
      const c = State.case(CASE_ID)
      if (!c.roomsCleared.includes('surgery')) c.roomsCleared.push('surgery')
      // Act 1 of a two-act case: the tumor is out, but the sarcoma recurs locally in the surgical bed a
      // day later (matured on resistanceDay) and is re-presented at the board → salvage radiotherapy, which
      // completes the case. A positive margin (R1) makes recurrence more expected; we script it either way.
      c.complete = false
      c.survivors = this.positiveCount
      if (!r0 && !c.resistance.includes('positive_margin')) c.resistance.push('positive_margin')
      State.save()
    }
    this.revealResidual(() => {
      Audio.sfx('win')
      this.showWinCard(r0)
    })
  }

  private showWinCard(r0: boolean): void {
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 668, 356, PAL.panel).setStrokeStyle(2, r0 ? PAL.good : PAL.warn)
    const tag = this.add.text(0, -150, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add
      .text(0, -122, r0 ? 'R0 resection - negative margins' : 'Tumor out - but margins came back positive', {
        fontFamily: FONT,
        fontSize: '21px',
        color: css(r0 ? PAL.good : PAL.warn),
      })
      .setOrigin(0.5)
    const summary = r0
      ? 'Clean (negative) margins, R0. '
      : `${this.positiveCount} margin${this.positiveCount === 1 ? '' : 's'} came back POSITIVE (R1) - residual disease at the edge. `
    const body = this.add
      .text(
        0,
        -88,
        `${summary}Blood loss ${Math.round(this.bloodLoss)}%, ${this.complications} neurovascular strike${this.complications === 1 ? '' : 's'}.\n\n` +
          'Real-world grounding: a wide local excision cures a LOCALIZED sarcoma by taking the tumor with a cuff of normal ' +
          'tissue - an R0 (negative) margin. The order is the operation: expose, then CONTROL THE INFLOW (ligate the feeders) ' +
          'so the field is dry before you dissect, then take a clean margin while sparing the neurovascular bundle, then close. ' +
          'Cut too tight and you leave a POSITIVE margin (R1) - microscopic residual disease that drives local recurrence and ' +
          'often forces re-excision or radiation. Intra-operative blood loss is the dose-limiting event: control it and the ' +
          'careful, unhurried dissection is exactly what wins a clean margin.',
        { fontFamily: FONT, fontSize: '13.5px', color: css(PAL.cream), align: 'center', wordWrap: { width: 608 }, lineSpacing: 5 },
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
      onClick: () => leaveRoom(this, this.launch, r0 ? 'Surgery: R0 resection - clean margins, bundle intact. ✓' : `Surgery: tumor out, but ${this.positiveCount} positive margin${this.positiveCount === 1 ? '' : 's'} (recurrence risk).`),
    }).setDepth(62)
  }

  private lose(reason: 'bleeding'): void {
    if (this.done) return
    Audio.sfx('lose')
    this.done = true
    this.playing = false
    this.phase = 'ending'
    this.outcome = reason
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 604, 300, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add.text(0, -114, 'Uncontrolled hemorrhage', { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) }).setOrigin(0.5)
    const cause =
      this.complications > 0
        ? `Blood loss maxed out - ${this.complications} neurovascular strike${this.complications === 1 ? '' : 's'}, and the field bled faster than it could be controlled.`
        : 'Blood loss maxed out - the field bled faster than it was controlled. Ligate the feeders BEFORE dissecting so the plane stays dry.'
    const body = this.add
      .text(
        0,
        -76,
        `${cause}\n\n` +
          'Real-world grounding: intra-operative blood loss is the dose-limiting toxicity of surgery. The sequence protects the ' +
          'patient: control the inflow first (every un-ligated feeder makes the dissection bleed faster), keep the blade off ' +
          'the neurovascular bundle, and take the margin in a slow, deliberate plane. Surgery is curative-intent for localized ' +
          'disease - but only if the patient comes off the table.',
        { fontFamily: FONT, fontSize: '13.5px', color: css(PAL.cream), align: 'center', wordWrap: { width: 548 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, title, body])
    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 116, w: 210, h: 46, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(62)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 116,
      w: 210,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'Surgery: uncontrolled bleeding - control the inflow and spare the bundle.'),
    }).setDepth(62)
  }

  // ---- intro ----
  private showIntro(): void {
    howToCard(this, 'surgery', () => this.startPlay())
  }

  private startPlay(): void {
    if (this.playing || this.done) return
    for (const o of this.introObjs) o.destroy()
    this.introObjs = []
    this.playing = true
    this.setPhase('incise')
  }

  // ---- public headless-test hooks (drive the real flow) ----
  /** Dismiss the intro and start step 1. */
  public beginOperation(): void {
    this.startPlay()
  }
  /** Complete the incision trace. */
  public doIncise(): void {
    if (this.phase !== 'incise') return
    this.lineVisited.fill(true)
    this.inciseProgress = 1
    this.onInciseComplete()
  }
  /** Seat both retractors → reveal the anatomy → step 2. */
  public placeRetractors(): void {
    if (this.phase !== 'retract') return
    for (const r of this.retractors) {
      r.placed = true
      r.marker?.destroy()
    }
    this.reveal()
  }
  /** Ligate only the main pedicle (leaves the smaller feeders bleeding for step 3). */
  public ligateMain(): void {
    const m = this.feeders.find((f) => f.main)
    if (m) this.tryLigate(m.x, m.y)
  }
  /** Ligate every feeding vessel (dry field). */
  public ligateAll(): void {
    for (const f of this.feeders) if (!f.ligated) this.tryLigate(f.x, f.y)
  }
  /** Proceed from step 2 to the dissection. */
  public beginDissection(): void {
    this.toDissect()
  }
  /** Trace the whole margin. tight=true cuts into the capsule → positive margins (R1). */
  public traceMargin(tight = false): void {
    if (this.phase !== 'dissect') return
    for (let i = 0; i < N_SEG; i++) {
      const a = ((i + 0.5) / N_SEG) * TAU
      const r = tight ? MARGIN_IN - 12 : BAND_R
      this.dissectAt(TX + Math.cos(a) * r, TY + Math.sin(a) * r)
    }
  }
  /** Lift the specimen → inspect. */
  public liftSpecimenNow(): void {
    if (this.phase === 'excise') this.liftSpecimen()
  }
  /** Advance past the specimen inspection to hemostasis (also the tray button's action). */
  public proceedToClose(): void {
    if (this.phase !== 'inspect') return
    this.specimenScrim?.destroy()
    this.specimenCont?.destroy()
    this.specimenBtn?.destroy()
    this.specimenScrim = undefined
    this.specimenCont = undefined
    this.specimenBtn = undefined
    this.tumorImg.setVisible(false)
    this.toHemostasis()
  }
  /** Cauterize every bleeding point. */
  public cauterizeAll(): void {
    for (const b of this.bleeders) if (!b.done) this.tryCauterize(b.x, b.y)
  }
  /** Complete the closure suture → win. */
  public closeWound(): void {
    if (this.phase !== 'close') return
    this.lineVisited.fill(true)
    this.closeProgress = 1
    this.onCloseComplete()
  }
  /** Drive a full clean (R0) operation to WIN. Cosmetic tweens are skipped; state is set directly. */
  public runClean(): void {
    this.beginOperation()
    this.doIncise()
    this.placeRetractors()
    this.ligateAll()
    this.beginDissection()
    this.traceMargin(false)
    this.liftSpecimenNow()
    // liftSpecimen shows the tray after a 500ms tween; drive the rest directly
    this.time.delayedCall(560, () => {
      this.proceedToClose()
      this.cauterizeAll()
      this.closeWound()
    })
  }
  /** Force the losing hemorrhage path. */
  public floodBloodLoss(): void {
    if (!this.playing) this.startPlay()
    this.bloodLoss = 100
    this.lose('bleeding')
  }
  public getStep(): number {
    return PHASE_STEP[this.phase]
  }
  public getPhase(): string {
    return this.phase
  }
  public getProgressValue(): number {
    return this.getProgress()
  }
  public getBloodLoss(): number {
    return this.bloodLoss
  }
  public getBleedRate(): number {
    return this.bleedRate
  }
  public getPositiveMargins(): number {
    return this.positiveCount
  }
  public getComplications(): number {
    return this.complications
  }
}
