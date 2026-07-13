// Surgery minigame — a "slice the margin" precision game (design mandate: a fun, distinct arcade
// mechanic where mechanism = mechanic). Surgery is the curative-intent treatment for LOCALIZED
// disease, and the whole game is the surgical margin:
//   • A tumour mass sits in healthy tissue, ringed by a faint RESECTION-MARGIN band — the ideal cut
//     zone, a little outside the tumour edge. Nearby run organs-at-risk (OARs): a blood vessel and a
//     nerve that must NOT be cut.
//   • SLICE with mouse-drag strokes (Fruit-Ninja style). Each blade point is scored by where it lands:
//       – in the margin band            → clean cut, resects that arc (negative margin).
//       – INTO the tumour (too tight)   → POSITIVE MARGIN (residual disease → the resistance beat).
//       – out in healthy tissue         → collateral damage (blood loss).
//       – across a vessel / nerve       → complication (big bleed / dose-limiting).
//   • Resect all the way around to finish. WIN = tumour resected, OARs intact. LOSE = blood-loss meter
//     maxes out (the intra-operative dose-limiting toxicity).
//   • Resistance beat: any positive margins are spotlit as residual disease ("local recurrence risk")
//     for ~2s before the epilogue — positive margins ARE the resistance.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'
import { PatientVitals } from '../systems/PatientVitals'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { Audio } from '../systems/audio'

const CASE_ID = 'sarcoma_surgery'

// ---- geometry / tuning ----
const TAU = Math.PI * 2
const N_SEG = 30 // arcs the margin loop is split into (resect all → done)
const STEP = 6 // px between blade samples along a stroke

// operative field
const FX = 24
const FY = 64
const FW = 648
const FH = 410
const TX = 336 // tumour / field centre
const TY = 270
const TUMOR_R = 66 // visual tumour radius
const MARGIN_IN = 82 // band inner edge (just outside the tumour)
const MARGIN_OUT = 112 // band outer edge
const BAND_R = (MARGIN_IN + MARGIN_OUT) / 2 // 97
const BAND_W = MARGIN_OUT - MARGIN_IN // 30
const FIELD_R = 156 // beyond this the blade is out of the operative field (inert)

// right column
const COLX = 692
const COLW = 248

// scoring
const OAR_HIT_R = 11 // blade-to-OAR distance that counts as a laceration
const OAR_HIT = 20 // blood loss per OAR strike
const OAR_CD = 0.4 // s between OAR strikes
const COLLAT = 0.7 // blood loss per healthy-tissue blade sample
const BLOOD_DECAY = 2.5 // /s haemostasis recovery
const TRAIL_LIFE = 0.16 // s the slash trail lingers

interface Seg {
  cut: boolean
  positive: boolean
}
interface Oar {
  name: string
  color: number
  pts: { x: number; y: number }[]
  hitR: number
}
interface TrailPt {
  x: number
  y: number
  t: number
}

export default class SurgeryRoom extends Phaser.Scene {
  // gameplay state (public where a headless test wants to read it)
  public playing = false
  public done = false
  public outcome: '' | 'win' | 'bleeding' = ''
  private winPending = false

  private segs: Seg[] = []
  private oars: Oar[] = []
  private cutCount = 0
  private positiveCount = 0
  private complications = 0
  private bloodLoss = 0
  private oarCd = 0
  private lastPosMsg = 0

  // slicing
  private slicing = false
  private lastX = 0
  private lastY = 0
  private trail: TrailPt[] = []

  // display objects
  private bandGuideG!: Phaser.GameObjects.Graphics
  private ringG!: Phaser.GameObjects.Graphics
  private slashG!: Phaser.GameObjects.Graphics
  private resFill!: Phaser.GameObjects.Rectangle
  private resTxt!: Phaser.GameObjects.Text
  private bloodFill!: Phaser.GameObjects.Rectangle
  private posTxt!: Phaser.GameObjects.Text
  private oarTxt!: Phaser.GameObjects.Text
  private hudProgress!: Phaser.GameObjects.Text
  private patient!: PatientVitals
  private introObjs: Phaser.GameObjects.GameObject[] = []
  private launch: LaunchData = {}

  constructor() {
    super('SurgeryRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    this.playing = false
    this.done = false
    this.outcome = ''
    this.winPending = false
    this.segs = []
    this.oars = []
    this.cutCount = 0
    this.positiveCount = 0
    this.complications = 0
    this.bloodLoss = 0
    this.oarCd = 0
    this.lastPosMsg = 0
    this.slicing = false
    this.trail = []
    this.introObjs = []

    this.makeTextures()
    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 22, 'PATIENT ROOM — SURGICAL RESECTION', 18, PAL.scrub)
    label(this, GAME_W / 2, 44, 'Slice along the resection margin to remove the tumour — spare the vessel and nerve.', 11, PAL.muted)

    this.buildField()
    this.buildRightColumn()
    this.patient = new PatientVitals(this, COLX, 64, COLW, 'Mara T., 54', ['fatigue', 'nausea'])
    this.patient.setVital('Blood loss', '0%', 'good')
    this.buildHud()
    this.setupInput()
    this.updateMeters()
    this.showIntro()
  }

  private makeTextures(): void {
    const g = this.add.graphics()
    if (!this.textures.exists('surg_tumor')) {
      const sz = 160
      const c = 80
      g.clear()
      g.fillStyle(0x000000, 0.18).fillEllipse(c, c + 20, 150, 44) // shadow
      // lumpy magenta mass
      g.fillStyle(PAL.tumor, 1)
      const n = 18
      g.beginPath()
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU
        const r = 58 + Math.sin(i * 2.3) * 4 + Phaser.Math.Between(-3, 3)
        const x = c + Math.cos(a) * r
        const y = c + Math.sin(a) * r
        if (i === 0) g.moveTo(x, y)
        else g.lineTo(x, y)
      }
      g.closePath()
      g.fillPath()
      g.fillStyle(PAL.tumorLo, 0.7).fillCircle(c - 4, c + 2, 30) // necrotic core
      g.fillStyle(PAL.tumorLo, 0.5).fillCircle(c + 16, c - 10, 10).fillCircle(c - 20, c + 16, 8) // lumps
      g.fillStyle(0xffffff, 0.12).fillCircle(c - 18, c - 18, 16) // sheen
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

  // ---- the operative field ----
  private buildField(): void {
    this.add.rectangle(FX, FY, FW, FH, PAL.panel, 0.4).setOrigin(0).setStrokeStyle(1, PAL.line)
    // healthy tissue disc + its boundary (blade is inert past here)
    this.add.circle(TX, TY, FIELD_R, PAL.panelHi, 0.35).setStrokeStyle(1, PAL.line, 0.6).setDepth(1)

    // margin-band guide (faint annulus + dashed inner/outer edges)
    this.bandGuideG = this.add.graphics().setDepth(2)
    const bg = this.bandGuideG
    bg.lineStyle(BAND_W, PAL.good, 0.09)
    bg.beginPath()
    bg.arc(TX, TY, BAND_R, 0, TAU)
    bg.strokePath()
    this.dashedCircle(bg, MARGIN_IN, PAL.good, 0.45)
    this.dashedCircle(bg, MARGIN_OUT, PAL.good, 0.45)

    // tumour mass
    const tumor = this.add.image(TX, TY, 'surg_tumor').setDisplaySize(160, 160).setDepth(4)
    this.tweens.add({ targets: tumor, scale: tumor.scale * 1.03, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' })

    // segment state + the cut-progress ring
    for (let i = 0; i < N_SEG; i++) this.segs.push({ cut: false, positive: false })
    this.ringG = this.add.graphics().setDepth(6)

    // organs-at-risk: a blood vessel (right) and a nerve (lower-left), each crossing the band once
    this.oars = [
      { name: 'VESSEL', color: PAL.decoyB, hitR: OAR_HIT_R, pts: [{ x: TX + 178, y: TY - 78 }, { x: TX + 96, y: TY - 4 }, { x: TX + 140, y: TY + 92 }] },
      { name: 'NERVE', color: PAL.warn, hitR: OAR_HIT_R, pts: [{ x: TX - 168, y: TY + 118 }, { x: TX - 74, y: TY + 66 }, { x: TX - 14, y: TY + 128 }] },
    ]
    for (const o of this.oars) this.drawOar(o)

    // slash trail sits above everything in the field
    this.slashG = this.add.graphics().setDepth(12)

    label(
      this,
      TX,
      FY + 8,
      'Click-drag to slice. Trace the dashed MARGIN band — magenta core = tumour (too tight), red vessel & amber nerve = do NOT cut.',
      10,
      PAL.muted,
    )
  }

  private dashedCircle(g: Phaser.GameObjects.Graphics, r: number, color: number, alpha: number): void {
    g.lineStyle(1.5, color, alpha)
    const n = 48
    for (let i = 0; i < n; i += 2) {
      g.beginPath()
      g.arc(TX, TY, r, (i / n) * TAU, ((i + 1) / n) * TAU)
      g.strokePath()
    }
  }

  private drawOar(o: Oar): void {
    const g = this.add.graphics().setDepth(5)
    g.lineStyle(o.hitR * 1.7, o.color, 0.9)
    g.beginPath()
    g.moveTo(o.pts[0].x, o.pts[0].y)
    for (let i = 1; i < o.pts.length; i++) g.lineTo(o.pts[i].x, o.pts[i].y)
    g.strokePath()
    g.lineStyle(o.hitR * 0.5, PAL.cream, 0.22) // vessel/nerve sheen
    g.beginPath()
    g.moveTo(o.pts[0].x, o.pts[0].y)
    for (let i = 1; i < o.pts.length; i++) g.lineTo(o.pts[i].x, o.pts[i].y)
    g.strokePath()
    const end = o.pts[o.pts.length === 3 ? 0 : o.pts.length - 1] // label the outer end
    label(this, end.x, end.y - 12, o.name, 10, o.color)
  }

  // ---- right column: meters ----
  private buildRightColumn(): void {
    this.resFill = this.meterRow(214, 'RESECTION', 'margin loop', PAL.good)
    this.resTxt = this.add.text(COLX + COLW, 214, '0%', { fontFamily: FONT, fontSize: '12px', color: css(PAL.good) }).setOrigin(1, 0)

    this.bloodFill = this.meterRow(258, 'BLOOD LOSS', 'dose-limiting', PAL.bad)
    this.add.rectangle(COLX + COLW - 2, 270, 3, 20, PAL.bad).setOrigin(0) // haemorrhage cap

    this.posTxt = this.add.text(COLX, 306, 'Positive margins: 0', { fontFamily: FONT, fontSize: '12px', color: css(PAL.tumor) })
    this.oarTxt = this.add.text(COLX, 328, 'OAR strikes: 0', { fontFamily: FONT, fontSize: '12px', color: css(PAL.bad) })

    label(this, COLX, 358, 'Trace the dashed band all the\nway around to resect. Get a\nclean (negative) margin.', 11, PAL.muted, 0)
  }

  private meterRow(y: number, name: string, sub: string, color: number): Phaser.GameObjects.Rectangle {
    label(this, COLX, y, name, 12, PAL.cream, 0)
    label(this, COLX + 92, y + 1, sub, 9, PAL.muted, 0)
    this.add.rectangle(COLX, y + 15, COLW, 14, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    return this.add.rectangle(COLX, y + 15, 0, 14, color).setOrigin(0)
  }

  private buildHud(): void {
    this.add.rectangle(0, GAME_H - 60, GAME_W, 60, PAL.ink).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.hudProgress = label(this, GAME_W / 2, GAME_H - 30, 'RESECTION 0%', 18, PAL.good)
    label(this, 24, GAME_H - 30, 'Click-drag to slice along the\nmargin band. Cut all the way around.', 11, PAL.muted, 0)
    label(this, GAME_W - 24, GAME_H - 30, 'Stay out of the tumour and off the\nvessel/nerve. Watch the blood loss.', 11, PAL.muted, 1)
  }

  private setupInput(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!this.playing || this.done || p.y >= GAME_H - 60) return
      this.slicing = true
      Audio.sfx('hit') // one blade stroke = one slice
      this.lastX = p.x
      this.lastY = p.y
      this.pushTrail(p.x, p.y)
      this.cutAt(p.x, p.y)
    })
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.slicing || !this.playing || this.done) return
      this.sliceSegment(this.lastX, this.lastY, p.x, p.y)
      this.pushTrail(p.x, p.y)
      this.lastX = p.x
      this.lastY = p.y
    })
    this.input.on('pointerup', () => {
      this.slicing = false
    })
  }

  // ---- loop ----
  update(_t: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05)
    if (this.oarCd > 0) this.oarCd -= dt
    this.ageTrail(dt)
    this.redrawTrail()
    this.redrawRing()
    if (!this.playing || this.done) return
    this.bloodLoss = Math.max(0, this.bloodLoss - BLOOD_DECAY * dt) // haemostasis
    this.updateMeters()
  }

  // ---- slicing ----
  private pushTrail(x: number, y: number): void {
    this.trail.push({ x, y, t: 0 })
  }

  private ageTrail(dt: number): void {
    for (const p of this.trail) p.t += dt
    if (this.trail.length && this.trail[0].t >= TRAIL_LIFE) this.trail = this.trail.filter((p) => p.t < TRAIL_LIFE)
  }

  private redrawTrail(): void {
    const g = this.slashG
    g.clear()
    if (this.trail.length < 2) return
    for (let i = 1; i < this.trail.length; i++) {
      const p0 = this.trail[i - 1]
      const p1 = this.trail[i]
      const a = 1 - p1.t / TRAIL_LIFE
      if (a <= 0) continue
      g.lineStyle(9 * a + 2, PAL.scrub, 0.25 * a) // glow
      g.beginPath()
      g.moveTo(p0.x, p0.y)
      g.lineTo(p1.x, p1.y)
      g.strokePath()
      g.lineStyle(5 * a + 1, PAL.cream, 0.75 * a) // blade
      g.beginPath()
      g.moveTo(p0.x, p0.y)
      g.lineTo(p1.x, p1.y)
      g.strokePath()
    }
  }

  private sliceSegment(x0: number, y0: number, x1: number, y1: number): void {
    const dx = x1 - x0
    const dy = y1 - y0
    const dist = Math.hypot(dx, dy)
    const steps = Math.max(1, Math.ceil(dist / STEP))
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      this.cutAt(x0 + dx * t, y0 + dy * t)
    }
  }

  // classify a single blade point and apply its effect
  private cutAt(x: number, y: number): void {
    if (!this.playing || this.done) return
    const dx = x - TX
    const dy = y - TY
    const d = Math.hypot(dx, dy)
    if (d > FIELD_R) return // outside the operative field — just moving the mouse

    // OARs take priority — nicking one is a complication regardless of where the tissue zone falls
    for (const o of this.oars) {
      if (this.distToPolyline(x, y, o.pts) < o.hitR) {
        this.strikeOar(o, x, y)
        return
      }
    }

    let a = Math.atan2(dy, dx)
    if (a < 0) a += TAU
    const seg = Math.min(N_SEG - 1, Math.floor((a / TAU) * N_SEG))
    const S = this.segs[seg]

    if (d <= MARGIN_IN) {
      // cutting into the tumour — too tight → positive margin (residual disease)
      if (!S.cut) {
        S.cut = true
        S.positive = true
        this.cutCount++
        this.positiveCount++
        this.onPositive(seg)
      }
    } else if (d <= MARGIN_OUT) {
      // clean cut through the margin band → negative margin
      if (!S.cut) {
        S.cut = true
        this.cutCount++
        this.onClean(seg)
      }
    } else {
      // out in healthy tissue → collateral bleeding
      this.addCollateral(x, y)
    }

    if (this.cutCount >= N_SEG) this.checkWin()
  }

  private segPos(seg: number): { px: number; py: number } {
    const a = ((seg + 0.5) / N_SEG) * TAU
    return { px: TX + Math.cos(a) * BAND_R, py: TY + Math.sin(a) * BAND_R }
  }

  private onClean(seg: number): void {
    const { px, py } = this.segPos(seg)
    this.spark(px, py, PAL.good)
  }

  private onPositive(seg: number): void {
    const { px, py } = this.segPos(seg)
    this.spark(px, py, PAL.tumor)
    const now = this.time.now
    if (now - this.lastPosMsg > 260) {
      this.lastPosMsg = now
      this.flash(px, py - 18, 'positive margin!', PAL.tumor)
    }
  }

  private addCollateral(x: number, y: number): void {
    this.bloodLoss = Math.min(100, this.bloodLoss + COLLAT)
    if (Phaser.Math.Between(0, 4) === 0) this.drop(x, y)
    if (this.bloodLoss >= 100) this.lose('bleeding')
  }

  private strikeOar(o: Oar, x: number, y: number): void {
    if (this.oarCd > 0) return
    this.oarCd = OAR_CD
    this.complications++
    this.bloodLoss = Math.min(100, this.bloodLoss + OAR_HIT)
    this.spatter(x, y)
    Audio.sfx('alarm') // vessel/nerve laceration — bleeding warning
    this.cameras.main.shake(150, 0.008)
    this.cameras.main.flash(120, 90, 20, 20)
    this.flash(x, y - 16, o.name === 'VESSEL' ? 'vessel cut!' : 'nerve cut!', PAL.bad)
    this.updateMeters()
    if (this.bloodLoss >= 100) this.lose('bleeding')
  }

  private checkWin(): void {
    if (this.winPending || this.done || this.cutCount < N_SEG) return
    this.winPending = true
    this.playing = false // freeze for the resistance beat
    this.revealResidual(() => this.win())
  }

  private updateMeters(): void {
    const prog = this.cutCount / N_SEG
    this.resFill.width = prog * COLW
    this.resTxt.setText(`${Math.round(prog * 100)}%`)
    this.hudProgress.setText(`RESECTION ${Math.round(prog * 100)}%`)

    this.bloodFill.width = (this.bloodLoss / 100) * COLW
    this.bloodFill.setFillStyle(this.bloodLoss >= 55 ? PAL.bad : PAL.warn)

    this.posTxt.setText(`Positive margins: ${this.positiveCount}`)
    this.oarTxt.setText(`OAR strikes: ${this.complications}`)

    this.patient.setDistress(this.bloodLoss / 100)
    this.patient.setVital('Blood loss', `${Math.round(this.bloodLoss)}%`, this.bloodLoss >= 70 ? 'bad' : this.bloodLoss >= 40 ? 'warn' : 'good')
    this.patient.setEffect('fatigue', this.bloodLoss >= 35, this.bloodLoss >= 70 ? 'bad' : 'warn')
    this.patient.setEffect('nausea', this.complications > 0, 'warn')
  }

  private redrawRing(): void {
    const g = this.ringG
    g.clear()
    for (let i = 0; i < N_SEG; i++) {
      const S = this.segs[i]
      if (!S.cut) continue
      const a0 = (i / N_SEG) * TAU - 0.004
      const a1 = ((i + 1) / N_SEG) * TAU + 0.004
      g.lineStyle(BAND_W, S.positive ? PAL.tumor : PAL.good, S.positive ? 0.85 : 0.9)
      g.beginPath()
      g.arc(TX, TY, BAND_R, a0, a1)
      g.strokePath()
    }
  }

  // ---- resistance beat + endings ----
  private revealResidual(then: () => void): void {
    const positives: number[] = []
    for (let i = 0; i < N_SEG; i++) if (this.segs[i].positive) positives.push(i)
    if (positives.length === 0) {
      then()
      return
    }
    const banner = this.add
      .text(GAME_W / 2, 116, '⚠ Residual tumour at the margin — local recurrence risk', {
        fontFamily: FONT,
        fontSize: '16px',
        color: css(PAL.tumor),
        backgroundColor: css(PAL.ink),
      })
      .setOrigin(0.5)
      .setPadding(9, 5, 9, 5)
      .setDepth(46)
      .setAlpha(0)
    this.tweens.add({ targets: banner, alpha: 1, duration: 300 })
    for (const i of positives) {
      const { px, py } = this.segPos(i)
      const blob = this.add.image(px, py, 'surg_tumor').setDisplaySize(24, 24).setDepth(45)
      const ring = this.add.circle(px, py, 13).setStrokeStyle(3, PAL.tumor, 1).setDepth(45)
      this.tweens.add({ targets: [blob, ring], scale: { from: 0.8, to: 1.35 }, duration: 560, yoyo: true, repeat: 2, ease: 'Sine.inOut' })
    }
    this.time.delayedCall(2200, () => {
      banner.destroy()
      then()
    })
  }

  private win(): void {
    if (this.done) return
    Audio.sfx('win')
    this.done = true
    this.outcome = 'win'
    const r0 = this.positiveCount === 0
    if (!isPractice(this.launch)) {
      const c = State.case(CASE_ID)
      if (!c.roomsCleared.includes('surgery')) c.roomsCleared.push('surgery')
      c.complete = true
      c.survivors = this.positiveCount
      if (!r0 && !c.resistance.includes('positive_margin')) c.resistance.push('positive_margin')
      State.save()
    }

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 664, 344, PAL.panel).setStrokeStyle(2, r0 ? PAL.good : PAL.warn)
    const tag = this.add.text(0, -142, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add
      .text(0, -114, r0 ? 'R0 resection — negative margins' : 'Tumour out — but margins came back positive', {
        fontFamily: FONT,
        fontSize: '21px',
        color: css(r0 ? PAL.good : PAL.warn),
      })
      .setOrigin(0.5)
    const summary = r0
      ? 'Clean (negative) margins, R0. '
      : `${this.positiveCount} margin${this.positiveCount === 1 ? '' : 's'} came back POSITIVE (R1) — residual disease at the edge. `
    const body = this.add
      .text(
        0,
        -80,
        `${summary}Blood loss ${Math.round(this.bloodLoss)}%, ${this.complications} organ-at-risk strike${this.complications === 1 ? '' : 's'}.\n\n` +
          'Real-world grounding: surgery is the curative-intent treatment for LOCALIZED solid tumours, and the goal is an ' +
          'R0 resection — the pathologist finds no tumour cells at the inked specimen margin (a negative margin). Cut too ' +
          'close and you leave a POSITIVE margin (R1): microscopic residual disease that drives local recurrence and often ' +
          'forces re-excision or adjuvant radiation. Organs-at-risk — major vessels and nerves — bound how wide a margin ' +
          'you can take; sparing them can force a tighter, riskier cut. Getting the margin right in one pass is the whole game.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 604 }, lineSpacing: 5 },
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
      onClick: () => leaveRoom(this, this.launch, r0 ? 'Surgery: R0 resection — clean margins, OARs intact. ✓' : `Surgery: tumour out, but ${this.positiveCount} positive margin${this.positiveCount === 1 ? '' : 's'} (recurrence risk).`),
    }).setDepth(62)
  }

  private lose(reason: 'bleeding'): void {
    if (this.done) return
    Audio.sfx('lose')
    this.done = true
    this.outcome = reason
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 600, 272, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add.text(0, -100, 'Uncontrolled haemorrhage', { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -62,
        `Blood loss maxed out after ${this.complications} organ-at-risk strike${this.complications === 1 ? '' : 's'} — the case ended on the table.\n\n` +
          'Real-world grounding: intra-operative blood loss is the dose-limiting toxicity of surgery — nick a major vessel ' +
          'and the operation can be lost. Trace the margin band precisely, keep the blade off the vessel and nerve, and stay ' +
          'out of both the tumour (positive margin) and the surrounding healthy tissue. Surgery is curative-intent for ' +
          'localized disease — but only if the patient comes off the table with clean margins.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 544 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, title, body])
    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 104, w: 210, h: 46, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(62)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 104,
      w: 210,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'Surgery: uncontrolled bleeding — spare the vessel/nerve and try again.'),
    }).setDepth(62)
  }

  // ---- intro ----
  private showIntro(): void {
    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(50).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, 660, 324, PAL.panel).setStrokeStyle(2, PAL.scrub)
    const tag = this.add.text(0, -138, 'OPERATING ROOM — RESECTION', { fontFamily: FONT, fontSize: '12px', color: css(PAL.scrub) }).setOrigin(0.5)
    const title = this.add.text(0, -110, 'Slice the margin', { fontFamily: FONT, fontSize: '22px', color: css(PAL.cream) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -76,
        'Surgery cures LOCALIZED cancer by cutting the tumour out with a rim of normal tissue around it — a clean, ' +
          'negative margin. Click-drag to SLICE (Fruit-Ninja style) and resect the tumour all the way around the dashed ' +
          'MARGIN band.\n\n' +
          'Cut INTO the tumour and you leave a POSITIVE margin (residual disease → recurrence). Cut too far out, or across ' +
          'the vessel or nerve, and you bleed — blood loss is the thing that can end the operation. Get all the way around ' +
          'with clean margins and the organs-at-risk intact.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 600 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    const start = new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 128,
      w: 240,
      h: 46,
      label: '▶ Begin operation',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.startPlay(),
    })
    start.setDepth(52)
    this.introObjs = [scrim, cont, start]
  }

  private startPlay(): void {
    if (this.playing || this.done) return
    for (const o of this.introObjs) o.destroy()
    this.introObjs = []
    this.playing = true
  }

  // ---- fx helpers ----
  private spark(x: number, y: number, color: number): void {
    const p = this.add.circle(x, y, 4, color, 0.9).setDepth(9)
    this.tweens.add({ targets: p, scale: 2.4, alpha: 0, duration: 240, onComplete: () => p.destroy() })
  }

  private drop(x: number, y: number): void {
    const d = this.add.image(x, y, 'surg_drop').setTint(PAL.decoyB).setDisplaySize(8, 8).setDepth(7).setAlpha(0.9)
    this.tweens.add({ targets: d, y: y + Phaser.Math.Between(8, 22), alpha: 0, duration: 500, onComplete: () => d.destroy() })
  }

  private spatter(x: number, y: number): void {
    const burst = this.add
      .particles(x, y, 'surg_drop', {
        speed: { min: 60, max: 220 },
        lifespan: 620,
        scale: { start: 1.0, end: 0.2 },
        quantity: 14,
        tint: PAL.decoyB,
        gravityY: 220,
        emitting: false,
      })
      .setDepth(8)
    burst.explode(14)
    this.time.delayedCall(680, () => burst.destroy())
  }

  private flash(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '12px', color: css(color) }).setOrigin(0.5).setDepth(45)
    this.tweens.add({ targets: t, y: y - 20, alpha: 0, duration: 700, onComplete: () => t.destroy() })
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

  // ---- public hooks for headless tests ----
  /** Skip the intro modal and start play. */
  public beginOperation(): void {
    this.startPlay()
  }
  /** Simulate one drag stroke from (x0,y0) to (x1,y1) in scene coordinates. */
  public sliceStroke(x0: number, y0: number, x1: number, y1: number): void {
    if (!this.playing) this.startPlay()
    this.cutAt(x0, y0)
    this.sliceSegment(x0, y0, x1, y1)
  }
  /** Drive a full, winning resection along the band (segments blocked by an OAR are cut tighter,
   *  yielding a positive margin — i.e. this reliably reaches a win, R1 when OARs are in the way). */
  public traceMargin(): void {
    if (!this.playing) this.startPlay()
    for (let i = 0; i < N_SEG; i++) {
      const a = ((i + 0.5) / N_SEG) * TAU
      let px = TX + Math.cos(a) * BAND_R
      let py = TY + Math.sin(a) * BAND_R
      if (this.oars.some((o) => this.distToPolyline(px, py, o.pts) < o.hitR)) {
        px = TX + Math.cos(a) * (MARGIN_IN - 8) // dodge the OAR by cutting a hair tighter
        py = TY + Math.sin(a) * (MARGIN_IN - 8)
      }
      this.cutAt(px, py)
    }
  }
  /** Force the losing haemorrhage path (for testing lose()). */
  public floodBloodLoss(): void {
    if (!this.playing) this.startPlay()
    this.bloodLoss = 100
    this.lose('bleeding')
  }
  public getResectionProgress(): number {
    return this.cutCount / N_SEG
  }
  public getPositiveMargins(): number {
    return this.positiveCount
  }
  public getBloodLoss(): number {
    return this.bloodLoss
  }
  public getComplications(): number {
    return this.complications
  }
}
