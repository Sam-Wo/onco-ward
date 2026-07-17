// Febrile-neutropenic sepsis EMERGENCY (supportive care, standalone). Arun is neutropenic after his
// chemotherapy and spikes a fever overnight -> febrile neutropenia, a true oncologic emergency. This is a
// GOLDEN-HOUR TRIAGE, not a checklist: four vitals drift toward shock on a clock and you must run the
// Sepsis Six before the patient tips into septic shock.
//
// What makes it a game (not "press every button once"):
//   • ONE PAIR OF HANDS - every action takes real time to perform, and vitals keep sliding while you're
//     busy. So you must PRIORITIZE: what do you do first while everything worsens?
//   • Antibiotics are the single hero action - they collapse the infection driver and bend every vital,
//     but only after the ~2.4s it takes to draw up and hang them. Give them within the hour.
//   • Fluids are TITRATED, not poured: each bolus rescues BP but adds to a fluid load; past a few boluses
//     you flood the lungs and the sats fall. Over-resuscitating actively hurts.
//   • Pressors work only after a fluid challenge (fluid-refractory shock) - reach for them too early and
//     they underperform.
//   • Live deterioration events (a desaturation, a pressure dip) fire on a timer and demand the RIGHT
//     response, right now.
//   • WIN: antibiotics running and all four vitals pulled back and held. LOSE: any vital hits shock.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { howToCard } from '../ui/howto'
import { PatientVitals } from '../systems/PatientVitals'
import { type LaunchData, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { Audio } from '../systems/audio'
import { t } from '../i18n'

type VKey = 'temp' | 'hr' | 'bp' | 'spo2'
type TaskKind = 'cultures' | 'abx' | 'fluids' | 'oxygen' | 'labs' | 'escalate'
type EvKind = 'desat' | 'hypo'

// ---- tuning (severity is normalized 0 = healthy .. 1 = septic shock) ----
const MIN_PER_SEC = 0.75 // game-minutes per real second (60 min golden hour ~ 80 real seconds)
const START: Record<VKey, number> = { temp: 0.3, hr: 0.28, bp: 0.32, spo2: 0.26 } // already unwell overnight
const BASE: Record<VKey, number> = { temp: 0.024, bp: 0.026, spo2: 0.018, hr: 0 } // per-sec drift at full infection
const INF_FLOOR = 0.1 // infection factor once antibiotics take hold
const INF_CRISIS = 1.5 // infection factor after the golden hour lapses with no antibiotics
const ABX_CLEAR = 0.34 // per-sec collapse of the infection factor after antibiotics
const ABX_FEVER = 0.06 // antibiotics actively break the fever
const O2_REC = 0.05 // sats recovery PER oxygen level
const O2_MAX = 3 // nasal -> mask -> high-flow
const VASO_BP = 0.1 // vasopressor rescue on BP (at full effect)
const VASO_EARLY = 0.4 // fraction of that effect if given before a fluid challenge (< 2 boluses)
const FLUID_PULSE = 0.12 // BP recovery each fluid bolus adds
const FLUID_CAP = 0.18
const FLUID_TAU = 3.2 // s - a bolus's effect fades, so refractory hypotension needs escalation
const OVERLOAD_KNEE = 3 // boluses of fluid load before pulmonary edema starts
const OVERLOAD_RATE = 0.02 // per-sec sats worsening per unit of fluid load over the knee
const LOAD_DECAY = 0.05 // per-sec decay of the fluid load
const HR_RATE = 1.0 // how fast HR chases its driver (fever + hypotension)
const CRIT = 0.66 // a vital this high is critical (alarm + red pulse)
const STABLE = 0.18 // a vital below this reads as recovered
const WIN_HOLD = 0.8 // s all-green must hold to count as recovery
const TASK_DUR: Record<TaskKind, number> = { cultures: 1.8, abx: 2.4, fluids: 1.2, oxygen: 1.1, labs: 1.3, escalate: 2.2 }
const EV_FIRST = 11 // first deterioration event (real s)
const EV_GAP = 15 // min gap between events (real s)
const EV_KICK = 0.17 // severity jump an event lands on its vital

interface Vital {
  key: VKey
  name: string
  valueUp: boolean // does the clinical number rise as things worsen? (temp/hr yes, bp/spo2 no)
  sev: number
  prevSev: number
  nameTxt: Phaser.GameObjects.Text
  valueTxt: Phaser.GameObjects.Text
  arrowTxt: Phaser.GameObjects.Text
  barBg: Phaser.GameObjects.Rectangle
  fill: Phaser.GameObjects.Rectangle
}

export default class SepsisRoom extends Phaser.Scene {
  private launch: LaunchData = {}
  private playing = false
  private done = false
  private elapsed = 0 // real seconds since play began
  private stableT = 0
  private alarmT = 0
  private infF = 1

  // one-pair-of-hands task
  private busyT = 0
  private busyDur = 0
  private busyKind: TaskKind | null = null
  private onBusyDone: (() => void) | null = null

  // interventions
  private culturesDone = false
  private culturesBeforeAbx = false
  private labsDone = false
  private abxGiven = false
  private abxTimeMin = 0
  private o2Level = 0
  private vasoOn = false
  private fluidBoluses = 0
  private fluidRec = 0
  private fluidLoad = 0
  private lactate = 0

  // deterioration events
  private evTimer = EV_FIRST
  private evKind: EvKind | null = null
  private evT = 0

  private vitals: Vital[] = []
  private patient!: PatientVitals

  // clock strip
  private clockTxt!: Phaser.GameObjects.Text
  private ghFill!: Phaser.GameObjects.Rectangle
  private ghW = 360
  private abxStatusTxt!: Phaser.GameObjects.Text
  private pastBanner!: Phaser.GameObjects.Text

  // task strip
  private taskLabel!: Phaser.GameObjects.Text
  private taskBarBg!: Phaser.GameObjects.Rectangle
  private taskBar!: Phaser.GameObjects.Rectangle
  private taskW = 300
  private eventTxt!: Phaser.GameObjects.Text

  // right column
  private riskFill!: Phaser.GameObjects.Rectangle
  private riskW = 270
  private lactateTxt!: Phaser.GameObjects.Text
  private abxClockTxt!: Phaser.GameObjects.Text

  // action buttons
  private btnCultures!: Button
  private btnAbx!: Button
  private btnFluids!: Button
  private btnO2!: Button
  private btnLabs!: Button
  private btnEscalate!: Button

  constructor() {
    super('SepsisRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    // reset (scene.restart re-runs create; clear all state)
    this.playing = false
    this.done = false
    this.elapsed = 0
    this.stableT = 0
    this.alarmT = 0
    this.infF = 1
    this.busyT = this.busyDur = 0
    this.busyKind = null
    this.onBusyDone = null
    this.culturesDone = this.culturesBeforeAbx = this.labsDone = this.abxGiven = this.vasoOn = false
    this.abxTimeMin = 0
    this.o2Level = 0
    this.fluidBoluses = 0
    this.fluidRec = 0
    this.fluidLoad = 0
    this.lactate = 0
    this.evTimer = EV_FIRST
    this.evKind = null
    this.evT = 0
    this.vitals = []

    addExitHatch(this, this.launch)
    this.cameras.main.fadeIn(180, 0, 0, 0)

    // painted night ward backdrop (reused), dimmed hard so the clinical UI reads over it
    if (this.textures.exists('bg_ward')) {
      this.add.image(0, 0, 'bg_ward').setOrigin(0).setDisplaySize(GAME_W, GAME_H).setDepth(-10)
      this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.86).setOrigin(0).setDepth(-9)
    } else {
      this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    }

    label(this, GAME_W / 2, 22, t('sepsis.title'), 18, PAL.bad)
    label(this, GAME_W / 2, 40, t('sepsis.subtitle'), 11, PAL.muted)

    this.buildClockStrip()
    this.buildVitals()
    this.buildPatient()
    this.buildRightColumn()
    this.buildActions()

    this.renderAll()
    howToCard(this, 'sepsis', () => this.begin(), PAL.bad)
  }

  private begin(): void {
    this.playing = true
    Audio.sfx('alarm') // the overnight fever alarm - the clock is running
  }

  // ---- golden-hour clock strip ----
  private buildClockStrip(): void {
    const y = 54
    this.add.rectangle(0, y, GAME_W, 50, PAL.ink, 0.9).setOrigin(0).setStrokeStyle(1, PAL.line)
    label(this, 24, y + 12, t('sepsis.goldenHour'), 11, PAL.warn, 0)
    this.clockTxt = this.add.text(24, y + 26, '', { fontFamily: FONT, fontSize: '18px', color: css(PAL.cream) }).setOrigin(0, 0.5)

    const bx = 190
    const by = y + 25
    this.add.rectangle(bx, by, this.ghW, 16, PAL.panel).setOrigin(0, 0.5).setStrokeStyle(1, PAL.line)
    this.ghFill = this.add.rectangle(bx, by, 0, 16, PAL.warn).setOrigin(0, 0.5)
    this.add.rectangle(bx + this.ghW + 2, by, 3, 22, PAL.bad).setOrigin(0, 0.5) // 60-min deadline cap
    label(this, bx, y + 6, t('sepsis.ghHint'), 9, PAL.muted, 0)

    label(this, GAME_W - 24, y + 12, t('sepsis.abxStatus'), 11, PAL.antigen, 1)
    this.abxStatusTxt = this.add.text(GAME_W - 24, y + 30, t('sepsis.abxNotGiven'), { fontFamily: FONT, fontSize: '15px', color: css(PAL.bad) }).setOrigin(1, 0.5)

    this.pastBanner = this.add
      .text(bx + this.ghW / 2, by, t('sepsis.pastHour'), { fontFamily: FONT, fontSize: '12px', color: css(PAL.bad), fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(6)
      .setVisible(false)
  }

  // ---- vitals dashboard ----
  private buildVitals(): void {
    const specs: { key: VKey; name: string; valueUp: boolean }[] = [
      { key: 'temp', name: t('sepsis.vTemp'), valueUp: true },
      { key: 'hr', name: t('sepsis.vHr'), valueUp: true },
      { key: 'bp', name: t('sepsis.vBp'), valueUp: false },
      { key: 'spo2', name: t('sepsis.vSpo2'), valueUp: false },
    ]
    const VX = 24
    const VY = 118
    const ROWH = 68
    const barX = VX + 178
    const barW = 402
    label(this, VX + 4, VY - 14, t('sepsis.vitalsTitle'), 11, PAL.antigen, 0)
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i]
      const top = VY + i * ROWH
      this.add.rectangle(VX, top, 604, ROWH - 10, PAL.panel, 0.55).setOrigin(0).setStrokeStyle(1, PAL.line)
      const nameTxt = this.add.text(VX + 14, top + 10, s.name, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) })
      const valueTxt = this.add.text(VX + 14, top + 28, '', { fontFamily: FONT, fontSize: '21px', color: css(PAL.good) })
      const barBg = this.add.rectangle(barX, top + 30, barW, 20, PAL.ink).setOrigin(0, 0.5).setStrokeStyle(1, PAL.line)
      const fill = this.add.rectangle(barX, top + 30, 0, 20, PAL.good).setOrigin(0, 0.5)
      this.add.rectangle(barX + barW - 3, top + 30, 3, 24, PAL.bad).setOrigin(0, 0.5) // shock line
      const arrowTxt = this.add.text(barX + barW + 12, top + 30, '', { fontFamily: FONT, fontSize: '16px', color: css(PAL.muted) }).setOrigin(0, 0.5)
      this.vitals.push({ key: s.key, name: s.name, valueUp: s.valueUp, sev: START[s.key], prevSev: START[s.key], nameTxt, valueTxt, arrowTxt, barBg, fill })
    }
  }

  private buildPatient(): void {
    // Arun (chemo patient) has no derived distress portraits, so PatientVitals tints the base bust toward
    // flushed as he deteriorates (its fallback when no strained/flushed textures are supplied).
    this.patient = new PatientVitals(this, 648, 118, 296, t('sepsis.patientName'), ['fever', 'chills', 'fatigue'], 'portrait_arun')
    this.patient.setVital(t('sepsis.vTemp'), '', 'warn')
  }

  // ---- right-hand workup readout ----
  private buildRightColumn(): void {
    const x = 648
    const y = 262
    this.add.rectangle(x, y, 296, 150, PAL.panel, 0.85).setOrigin(0).setStrokeStyle(1, PAL.line)
    label(this, x + 14, y + 14, t('sepsis.statusTitle'), 11, PAL.antigen, 0)

    label(this, x + 14, y + 40, t('sepsis.shockRisk'), 11, PAL.muted, 0)
    this.add.rectangle(x + 14, y + 58, this.riskW, 14, PAL.ink).setOrigin(0, 0.5).setStrokeStyle(1, PAL.line)
    this.riskFill = this.add.rectangle(x + 14, y + 58, 0, 14, PAL.good).setOrigin(0, 0.5)

    label(this, x + 14, y + 82, t('sepsis.lactateLabel'), 11, PAL.muted, 0)
    this.lactateTxt = this.add.text(x + 296 - 14, y + 82, t('sepsis.lactatePending'), { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) }).setOrigin(1, 0)

    label(this, x + 14, y + 108, t('sepsis.abxTimeLabel'), 11, PAL.muted, 0)
    this.abxClockTxt = this.add.text(x + 296 - 14, y + 108, '-', { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) }).setOrigin(1, 0)
  }

  // ---- task strip + Sepsis Six action bar ----
  private buildActions(): void {
    this.add.rectangle(0, 424, GAME_W, GAME_H - 424, PAL.ink, 0.92).setOrigin(0).setStrokeStyle(1, PAL.line)

    // one-pair-of-hands task strip (what you're doing right now)
    const ty = 438
    label(this, 24, ty, t('sepsis.taskDoing'), 10, PAL.antigen, 0)
    const tbx = 92
    this.taskBarBg = this.add.rectangle(tbx, ty + 6, this.taskW, 12, PAL.panel).setOrigin(0, 0.5).setStrokeStyle(1, PAL.line)
    this.taskBar = this.add.rectangle(tbx, ty + 6, 0, 12, PAL.scrub).setOrigin(0, 0.5)
    this.taskLabel = this.add.text(tbx + this.taskW + 12, ty + 6, t('sepsis.taskIdle'), { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setOrigin(0, 0.5)
    // live deterioration-event banner (right side of the task strip)
    this.eventTxt = this.add.text(GAME_W - 24, ty + 6, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.bad), fontStyle: 'bold' }).setOrigin(1, 0.5).setDepth(6)

    const y = 484
    const w = 146
    const step = 155
    const x0 = 92
    this.btnCultures = new Button(this, { x: x0, y, w, h: 42, label: t('sepsis.actCultures'), color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.doCultures() })
    this.btnAbx = new Button(this, { x: x0 + step, y, w, h: 42, label: t('sepsis.actAbx'), color: PAL.scrub, textColor: PAL.ink, onClick: () => this.doAbx() })
    this.btnFluids = new Button(this, { x: x0 + step * 2, y, w, h: 42, label: t('sepsis.actFluids'), color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.doFluids() })
    this.btnO2 = new Button(this, { x: x0 + step * 3, y, w, h: 42, label: t('sepsis.actOxygen'), color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.doOxygen() })
    this.btnLabs = new Button(this, { x: x0 + step * 4, y, w, h: 42, label: t('sepsis.actLabs'), color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.doLabs() })
    this.btnEscalate = new Button(this, { x: x0 + step * 5, y, w, h: 42, label: t('sepsis.actEscalate'), color: PAL.warn, textColor: PAL.ink, onClick: () => this.doEscalate() })

    label(this, GAME_W / 2, 520, t('sepsis.hint'), 11, PAL.muted)

    // keyboard shortcuts for speed (this is a race, not a menu)
    const kb = this.input.keyboard
    kb?.on('keydown-C', () => this.doCultures())
    kb?.on('keydown-A', () => this.doAbx())
    kb?.on('keydown-F', () => this.doFluids())
    kb?.on('keydown-O', () => this.doOxygen())
    kb?.on('keydown-L', () => this.doLabs())
    kb?.on('keydown-E', () => this.doEscalate())
  }

  // ---- task system (one pair of hands) ----
  private canAct(): boolean {
    return this.playing && !this.done
  }

  // Try to start a timed task. Rejected (with a nudge) if the hands are already full.
  private startTask(kind: TaskKind, done: () => void): boolean {
    if (!this.canAct()) return false
    if (this.busyKind) {
      this.flash(GAME_W / 2, 462, t('sepsis.taskBusy'), PAL.warn)
      return false
    }
    this.busyKind = kind
    this.busyDur = TASK_DUR[kind]
    this.busyT = TASK_DUR[kind]
    this.onBusyDone = done
    Audio.sfx('confirm')
    return true
  }

  // ---- interventions (effects land when the task COMPLETES) ----
  private doCultures(): void {
    if (this.culturesDone) return
    this.startTask('cultures', () => {
      this.culturesDone = true
      if (!this.abxGiven) this.culturesBeforeAbx = true
      this.btnCultures.setLabel(t('sepsis.doneCultures')).setDisabled(true)
      this.flash(this.btnCultures.x, 462, t('sepsis.flashCultures'), PAL.antigen)
    })
  }

  private doAbx(): void {
    if (this.abxGiven) return
    this.startTask('abx', () => {
      this.abxGiven = true
      this.abxTimeMin = Math.max(1, Math.round(this.elapsedMin()))
      Audio.sfx('bind')
      this.cameras.main.flash(140, 40, 90, 70)
      this.btnAbx.setLabel(t('sepsis.doneAbx')).setDisabled(true)
      this.abxStatusTxt.setText(t('sepsis.abxGivenAt', { min: this.abxTimeMin })).setColor(css(PAL.good))
      this.pastBanner.setVisible(false)
      this.flash(this.btnAbx.x, 462, t('sepsis.flashAbx'), PAL.good)
    })
  }

  private doFluids(): void {
    this.startTask('fluids', () => {
      this.fluidBoluses++
      this.fluidRec = Math.min(FLUID_CAP, this.fluidRec + FLUID_PULSE)
      this.fluidLoad += 1
      this.btnFluids.setLabel(t('sepsis.fluidsCount', { n: this.fluidBoluses }))
      const overloaded = this.fluidLoad > OVERLOAD_KNEE
      this.flash(this.btnFluids.x, 462, overloaded ? t('sepsis.flashOverload') : t('sepsis.flashFluids'), overloaded ? PAL.bad : PAL.antibody)
    })
  }

  private doOxygen(): void {
    if (this.o2Level >= O2_MAX) return
    this.startTask('oxygen', () => {
      this.o2Level = Math.min(O2_MAX, this.o2Level + 1)
      this.btnO2.setLabel(t('sepsis.doneOxygen', { lvl: this.o2Level }))
      if (this.o2Level >= O2_MAX) this.btnO2.setDisabled(true)
      this.flash(this.btnO2.x, 462, t('sepsis.flashOxygen'), PAL.antibody)
    })
  }

  private doLabs(): void {
    this.startTask('labs', () => {
      this.labsDone = true
      this.lactate = this.currentLactate()
      this.flash(this.btnLabs.x, 462, t('sepsis.flashReassess', { read: this.reassessRead() }), PAL.antigen)
    })
  }

  private doEscalate(): void {
    if (this.vasoOn) return
    // pressors before a fluid challenge underperform - nudge toward fluids first, but still allow it
    if (this.fluidBoluses < 2 && !this.vasoOn) this.flash(this.btnEscalate.x, 462, t('sepsis.flashPressorsEarly'), PAL.warn)
    this.startTask('escalate', () => {
      this.vasoOn = true
      this.btnEscalate.setLabel(t('sepsis.doneEscalate')).setDisabled(true)
      this.flash(this.btnEscalate.x, 462, t('sepsis.flashEscalate'), PAL.warn)
    })
  }

  private reassessRead(): string {
    const bp = this.get('bp')
    const spo2 = this.get('spo2')
    const temp = this.get('temp')
    if (!this.abxGiven) return t('sepsis.readAbx')
    if (bp.sev >= 0.4) return t('sepsis.readBp')
    if (spo2.sev >= 0.4) return t('sepsis.readSpo2')
    if (temp.sev >= 0.5) return t('sepsis.readTemp')
    return t('sepsis.readOk')
  }

  private elapsedMin(): number {
    return this.elapsed * MIN_PER_SEC
  }

  private currentLactate(): number {
    const avg = this.vitals.reduce((a, v) => a + v.sev, 0) / this.vitals.length
    return 1.0 + avg * 5
  }

  private get(k: VKey): Vital {
    return this.vitals.find((v) => v.key === k)!
  }

  // ---- simulation ----
  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.05)
    if (this.playing && !this.done) {
      this.elapsed += dt
      this.tickTask(dt)
      this.tickEvents(dt)
      this.stepSim(dt)
    }
    this.renderAll()
  }

  private tickTask(dt: number): void {
    if (!this.busyKind) return
    this.busyT -= dt
    if (this.busyT <= 0) {
      const done = this.onBusyDone
      this.busyKind = null
      this.busyT = this.busyDur = 0
      this.onBusyDone = null
      if (done) done()
    }
  }

  private tickEvents(dt: number): void {
    // don't harass a patient who's clearly recovering
    const recovering = this.abxGiven && this.vitals.every((v) => v.sev < 0.3)
    if (this.evKind) {
      this.evT -= dt
      const target = this.get(this.evKind === 'desat' ? 'spo2' : 'bp')
      if (target.sev < 0.4) {
        // pulled back in time
        this.eventTxt.setText('')
        this.flash(GAME_W - 90, 462, t('sepsis.evCaught'), PAL.good)
        this.evKind = null
      } else if (this.evT <= 0) {
        this.eventTxt.setText('')
        this.evKind = null
      }
      return
    }
    if (recovering) return
    this.evTimer -= dt
    if (this.evTimer <= 0) {
      this.evTimer = EV_GAP + (this.elapsed % 5) // small deterministic jitter (no RNG - keeps replays stable)
      this.evKind = this.get('bp').sev >= this.get('spo2').sev ? 'desat' : 'hypo' // hit whichever is currently healthier, to spread pressure
      this.evT = 6
      const target = this.get(this.evKind === 'desat' ? 'spo2' : 'bp')
      target.sev = Phaser.Math.Clamp(target.sev + EV_KICK, 0, 0.95)
      this.eventTxt.setText(this.evKind === 'desat' ? t('sepsis.evDesat') : t('sepsis.evHypo'))
      Audio.sfx('alarm')
    }
  }

  private stepSim(dt: number): void {
    const pastHour = this.elapsedMin() >= 60 && !this.abxGiven
    // infection factor: full while untreated (crisis once the hour lapses), collapses once abx run
    if (this.abxGiven) {
      const clear = ABX_CLEAR * (1 + (this.culturesBeforeAbx ? 0.4 : 0) + (this.labsDone ? 0.25 : 0))
      this.infF = Math.max(INF_FLOOR, this.infF - clear * dt)
    } else {
      this.infF = pastHour ? INF_CRISIS : 1
    }
    if (pastHour && !this.pastBanner.visible) {
      this.pastBanner.setVisible(true)
      Audio.sfx('alarm')
    }

    // fluid bolus effect fades; the accumulated fluid load slowly clears
    this.fluidRec = this.fluidRec > 0.0005 ? this.fluidRec * Math.exp(-dt / FLUID_TAU) : 0
    this.fluidLoad = Math.max(0, this.fluidLoad - LOAD_DECAY * dt)

    const temp = this.get('temp')
    const bp = this.get('bp')
    const spo2 = this.get('spo2')
    const hr = this.get('hr')

    // pulmonary edema from over-resuscitation, blunted by oxygen support
    const edema = Math.max(0, this.fluidLoad - OVERLOAD_KNEE) * OVERLOAD_RATE * Math.max(0.3, 1 - this.o2Level * 0.25)
    const vaso = this.vasoOn ? VASO_BP * (this.fluidBoluses >= 2 ? 1 : VASO_EARLY) : 0

    temp.sev += (BASE.temp * this.infF - (this.abxGiven ? ABX_FEVER : 0)) * dt
    bp.sev += (BASE.bp * this.infF - this.fluidRec - vaso) * dt
    spo2.sev += (BASE.spo2 * this.infF + edema - this.o2Level * O2_REC) * dt
    // tachycardia tracks its drivers (fever + hypotension), so HR recovers as they do
    const hrTarget = Phaser.Math.Clamp(0.1 + 0.5 * bp.sev + 0.45 * temp.sev, 0, 1.2)
    hr.sev += (hrTarget - hr.sev) * Math.min(1, dt * HR_RATE)

    for (const v of this.vitals) v.sev = Phaser.Math.Clamp(v.sev, 0, 1.06)

    // live lactate rises until the sample is drawn (then it is frozen at draw time)
    if (!this.labsDone) this.lactate = this.currentLactate()

    // lose: a vital crosses into shock
    for (const v of this.vitals) {
      if (v.sev >= 1) {
        this.lose(v)
        return
      }
    }

    // alarm cadence while anything is critical
    const anyCrit = this.vitals.some((v) => v.sev >= CRIT)
    if (anyCrit) {
      if (this.alarmT <= 0) {
        Audio.sfx('alarm')
        this.alarmT = 2.0
      }
      this.alarmT -= dt
    } else {
      this.alarmT = 0
    }

    // win: antibiotics running and every vital pulled back, held briefly
    if (this.abxGiven && this.vitals.every((v) => v.sev < STABLE)) {
      this.stableT += dt
      if (this.stableT >= WIN_HOLD) this.win()
    } else {
      this.stableT = 0
    }
  }

  // ---- rendering ----
  private renderAll(): void {
    this.renderVitals()
    this.renderClock()
    this.renderTask()
    this.renderPatient()
    this.renderRight()
  }

  private toneFor(sev: number): number {
    return sev >= CRIT ? PAL.bad : sev >= 0.4 ? PAL.warn : PAL.good
  }

  private displayValue(v: Vital): string {
    const s = v.sev
    switch (v.key) {
      case 'temp':
        return `${(38.0 + s * 3.0).toFixed(1)} °C`
      case 'hr':
        return `${Math.round(95 + s * 70)} bpm`
      case 'bp':
        return `${Math.round(120 - s * 62)} mmHg`
      case 'spo2':
        return `${Math.round(98 - s * 20)} %`
    }
  }

  private renderVitals(): void {
    const barW = 402
    for (const v of this.vitals) {
      const tone = this.toneFor(v.sev)
      v.valueTxt.setText(this.displayValue(v)).setColor(css(tone))
      v.fill.width = Phaser.Math.Clamp(v.sev, 0, 1) * barW
      v.fill.setFillStyle(tone)
      // critical pulse
      if (v.sev >= CRIT) {
        v.fill.setAlpha(0.6 + 0.4 * Math.abs(Math.sin(this.time.now / 140)))
        v.barBg.setStrokeStyle(2, PAL.bad)
      } else {
        v.fill.setAlpha(1)
        v.barBg.setStrokeStyle(1, PAL.line)
      }
      // trend arrow reflects the clinical number's direction
      const d = v.sev - v.prevSev
      const worsening = d > 0.0004
      const improving = d < -0.0004
      let arrow = '–'
      let acol: number = PAL.muted
      if (worsening) {
        arrow = v.valueUp ? '▲' : '▼'
        acol = PAL.bad
      } else if (improving) {
        arrow = v.valueUp ? '▼' : '▲'
        acol = PAL.good
      }
      v.arrowTxt.setText(arrow).setColor(css(acol))
      v.prevSev = v.sev
    }
  }

  private renderClock(): void {
    const min = Math.floor(this.elapsedMin())
    this.clockTxt.setText(t('sepsis.minLabel', { min }))
    this.ghFill.width = Phaser.Math.Clamp(this.elapsedMin() / 60, 0, 1) * this.ghW
    this.ghFill.setFillStyle(this.elapsedMin() >= 60 ? PAL.bad : this.elapsedMin() >= 45 ? PAL.warn : PAL.good)
  }

  private renderTask(): void {
    if (this.busyKind) {
      const p = this.busyDur > 0 ? 1 - this.busyT / this.busyDur : 0
      this.taskBar.width = Phaser.Math.Clamp(p, 0, 1) * this.taskW
      this.taskBar.setFillStyle(PAL.scrub)
      this.taskLabel.setText(this.busyLabel()).setColor(css(PAL.cream))
    } else {
      this.taskBar.width = 0
      this.taskLabel.setText(t('sepsis.taskIdle')).setColor(css(PAL.muted))
    }
  }

  private busyLabel(): string {
    switch (this.busyKind) {
      case 'cultures': return t('sepsis.actCultures')
      case 'abx': return t('sepsis.actAbx')
      case 'fluids': return t('sepsis.actFluids')
      case 'oxygen': return t('sepsis.actOxygen')
      case 'labs': return t('sepsis.actLabs')
      case 'escalate': return t('sepsis.actEscalate')
      default: return ''
    }
  }

  private renderPatient(): void {
    const worst = Math.max(...this.vitals.map((v) => v.sev))
    this.patient.setDistress(worst)
    const temp = this.get('temp')
    this.patient.setVital(t('sepsis.vTemp'), this.displayValue(temp), this.toneFor(temp.sev) === PAL.good ? 'good' : this.toneFor(temp.sev) === PAL.warn ? 'warn' : 'bad')
    this.patient.setEffect('fever', temp.sev > 0.3, temp.sev >= CRIT ? 'bad' : 'warn')
    this.patient.setEffect('chills', this.get('hr').sev > 0.4, this.get('hr').sev >= CRIT ? 'bad' : 'warn')
    this.patient.setEffect('fatigue', this.get('bp').sev > 0.4 || this.get('spo2').sev > 0.4, worst >= CRIT ? 'bad' : 'warn')
  }

  private renderRight(): void {
    const worst = Math.max(...this.vitals.map((v) => v.sev))
    this.riskFill.width = Phaser.Math.Clamp(worst, 0, 1) * this.riskW
    this.riskFill.setFillStyle(this.toneFor(worst))
    if (this.labsDone) this.lactateTxt.setText(t('sepsis.lactateVal', { val: this.lactate.toFixed(1) })).setColor(css(this.lactate >= 4 ? PAL.bad : this.lactate >= 2 ? PAL.warn : PAL.good))
    this.abxClockTxt.setText(this.abxGiven ? t('sepsis.abxTimeVal', { min: this.abxTimeMin }) : '-').setColor(css(this.abxGiven ? PAL.good : PAL.muted))
  }

  // ---- end states ----
  private win(): void {
    if (this.done) return
    this.done = true
    this.playing = false
    Audio.sfx('win')

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 664, 320, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -138, t('sepsis.winTag'), { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -110, t('sepsis.winTitle'), { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(0, -76, t('sepsis.winBody', { min: this.abxTimeMin }), {
        fontFamily: FONT,
        fontSize: '14px',
        color: css(PAL.cream),
        align: 'center',
        wordWrap: { width: 606 },
        lineSpacing: 5,
      })
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 130,
      w: 240,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, t('sepsis.flashWin', { min: this.abxTimeMin })),
    }).setDepth(62)
  }

  private lose(culprit: Vital): void {
    if (this.done) return
    this.done = true
    this.playing = false
    Audio.sfx('lose')

    const body = this.abxGiven ? t('sepsis.loseLate', { min: this.abxTimeMin, vital: culprit.name.toLowerCase() }) : t('sepsis.loseNoAbx', { vital: culprit.name.toLowerCase() })
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 620, 280, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add.text(0, -104, t('sepsis.loseTitle'), { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) }).setOrigin(0.5)
    const bodyTxt = this.add
      .text(0, -66, body, { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 560 }, lineSpacing: 5 })
      .setOrigin(0.5, 0)
    cont.add([bg, title, bodyTxt])
    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 104, w: 210, h: 46, label: t('sepsis.retry'), color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(62)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 104,
      w: 210,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, t('sepsis.flashLose')),
    }).setDepth(62)
  }

  private flash(x: number, y: number, text: string, color: number): void {
    const tx = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '13px', color: css(color), backgroundColor: css(PAL.ink) }).setOrigin(0.5).setPadding(6, 3, 6, 3).setDepth(45)
    this.tweens.add({ targets: tx, y: y - 22, alpha: 0, duration: 900, onComplete: () => tx.destroy() })
  }
}
