// Febrile-neutropenic sepsis EMERGENCY - "frantic bedside" (Overcooked-style). Arun is neutropenic after
// chemo and spikes a fever overnight -> febrile neutropenia, a true oncologic emergency. Instead of a
// button dashboard, you RUN the room: fetch a supply from its station, carry it to the bedside, and apply
// it - one pair of hands, while four vitals slide toward shock on the golden-hour clock. The clinical
// model (the Sepsis Six + fluid/pressor titration) is unchanged; the input is now physical and spatial.
//   • ONE PAIR OF HANDS: you carry ONE thing at a time. Running + grabbing + hanging all cost real time,
//     and the vitals keep sliding while you're moving. So you PRIORITIZE and route efficiently.
//   • Antibiotics are the hero action - they collapse the infection driver and bend every vital - but the
//     fridge is across the room, so getting them hung fast (within the hour) is the whole race.
//   • Fluids are TITRATED: each bolus rescues BP but adds fluid load; past a few you flood the lungs and
//     the sats fall. Pressors work only after a fluid challenge. Oxygen steps up nasal -> mask -> high-flow.
//   • Live deterioration events (a desat, a pressure dip, a rigor) fire on a timer and demand the right
//     supply, right now.
//   • WIN: antibiotics running and all four vitals pulled back and held. LOSE: any vital hits shock.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { howToCard } from '../ui/howto'
import { type LaunchData, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { Audio } from '../systems/audio'
import { t } from '../i18n'

type VKey = 'temp' | 'hr' | 'bp' | 'spo2'
type TaskKind = 'cultures' | 'abx' | 'fluids' | 'oxygen' | 'labs' | 'escalate'
type EvKind = 'desat' | 'hypo' | 'rigor'

// ---- tuning (severity normalized 0 = healthy .. 1 = septic shock) - ported from the dashboard version ----
const MIN_PER_SEC = 0.5 // game-minutes per real second (you spend a lot of time running, so give more runway)
const START: Record<VKey, number> = { temp: 0.28, hr: 0.26, bp: 0.26, spo2: 0.24 }
// Gentle drift: a running player services one vital at a time, so no single vital may crash within the
// time it takes to fetch + hang the next thing. Antibiotics then clear the infection and everything eases.
const BASE: Record<VKey, number> = { temp: 0.013, bp: 0.016, spo2: 0.013, hr: 0 }
// Distributive (septic) shock: a persistent hypotensive driver that does NOT resolve the instant antibiotics
// go in - source control lags. Fluid boluses only BRIDGE it (they fade), so holding BP through the window
// needs PRESSORS. It lifts once antibiotics have been running for SHOCK_RESOLVE seconds.
const SHOCK_BP = 0.022
const SHOCK_RESOLVE = 7 // s after antibiotics before the distributive shock lifts
const REFRACTORY_SEV = 0.5 // bp this low despite a fluid challenge = fluid-refractory shock (needs pressors)
const INF_FLOOR = 0.1
const INF_CRISIS = 1.5
const ABX_CLEAR = 0.5 // once antibiotics are in, the infection factor collapses briskly -> vitals ease
const ABX_FEVER = 0.06
const O2_REC = 0.06
const O2_MAX = 3
const VASO_BP = 0.1
const VASO_EARLY = 0.4
const FLUID_PULSE = 0.15
const FLUID_CAP = 0.2
const FLUID_TAU = 3.2
const OVERLOAD_KNEE = 3
const OVERLOAD_RATE = 0.02
const LOAD_DECAY = 0.05
const HR_RATE = 1.0
const CRIT = 0.66
const STABLE = 0.18
const WIN_HOLD = 0.8
const EV_FIRST = 18
const EV_GAP = 19
const EV_KICK = 0.11

// ---- movement / interaction ----
const CHAR_H = 104
const SPEED = 225 // brisk - you cover the room fast
const GRAB_DUR = 0.25 // brief pause to pick a supply up
const APPLY_DUR = 0.4 // brief pause to hang/apply it at the bedside
const REACH = 52 // how close you must be to a station / the bedside to act

// The bedside (where you apply) + the vitals monitor sit by Arun's bed (upper right of the painted room).
const BED = { x: 618, y: 300 }
const MON = { x: 762, y: 96, w: 196, h: 150 }
// Floor band the doctor is confined to (in front of the painted beds).
const FLOOR = { x: 70, y: 320, w: 820, h: 176 }

interface StationSpec {
  kind: TaskKind
  x: number
  y: number
  icon: string
  color: number
}
// Supply stations around the room. Antibiotics sit far left on purpose: the hero action costs the longest run.
const STATIONS: StationSpec[] = [
  { kind: 'abx', x: 108, y: 352, icon: '💊', color: PAL.scrub },
  { kind: 'fluids', x: 120, y: 470, icon: '💧', color: PAL.antibody },
  { kind: 'oxygen', x: 300, y: 484, icon: '💨', color: PAL.antigen },
  { kind: 'cultures', x: 470, y: 486, icon: '🧪', color: PAL.nk },
  { kind: 'labs', x: 700, y: 476, icon: '🩸', color: PAL.warn },
  { kind: 'escalate', x: 858, y: 372, icon: '⚡', color: PAL.bad },
]

interface Vital {
  key: VKey
  name: string
  valueUp: boolean
  sev: number
  nameTxt: Phaser.GameObjects.Text
  valueTxt: Phaser.GameObjects.Text
  fill: Phaser.GameObjects.Rectangle
  barBg: Phaser.GameObjects.Rectangle
}

interface StationObj extends StationSpec {
  glow: Phaser.GameObjects.Ellipse
  plate: Phaser.GameObjects.Container
  badge?: Phaser.GameObjects.Text // level/count on the pad (O2 level, fluid boluses)
}

export default class SepsisRoom extends Phaser.Scene {
  private launch: LaunchData = {}
  private playing = false
  private done = false
  private elapsed = 0
  private stableT = 0
  private alarmT = 0
  private infF = 1

  // interventions
  private culturesDone = false
  private culturesBeforeAbx = false
  private labsDone = false
  private abxGiven = false
  private abxTimeMin = 0
  private abxAt = 0 // elapsed (real s) when antibiotics were hung - the distributive shock lifts SHOCK_RESOLVE later
  private o2Level = 0
  private vasoOn = false
  private sawRefractory = false // BP went fluid-refractory at some point -> pressors are required to win
  private fluidBoluses = 0
  private fluidRec = 0
  private fluidLoad = 0
  private lactate = 0

  // deterioration events
  private evTimer = EV_FIRST
  private evKind: EvKind | null = null
  private evT = 0

  // one-pair-of-hands: carry + brief grab/apply pauses
  private carrying: TaskKind | null = null
  private busyT = 0
  private busyKind: 'grab' | 'apply' | null = null

  private vitals: Vital[] = []
  private stations: StationObj[] = []
  private checkRows: { key: string; txt: Phaser.GameObjects.Text; label: string }[] = []

  // actors
  private doc!: Phaser.Physics.Arcade.Sprite
  private docScale = 1
  private carryIcon!: Phaser.GameObjects.Text
  private busyRing!: Phaser.GameObjects.Graphics
  private arun!: Phaser.GameObjects.Container
  private arunHead!: Phaser.GameObjects.Arc

  // input
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys
  private keyWASD!: Record<string, Phaser.Input.Keyboard.Key>
  private keyE!: Phaser.Input.Keyboard.Key

  // HUD
  private clockTxt!: Phaser.GameObjects.Text
  private ghFill!: Phaser.GameObjects.Rectangle
  private ghW = 300
  private abxStatusTxt!: Phaser.GameObjects.Text
  private promptTxt!: Phaser.GameObjects.Text
  private eventTxt!: Phaser.GameObjects.Text
  private pastBanner!: Phaser.GameObjects.Text

  constructor() {
    super('SepsisRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    this.playing = false
    this.done = false
    this.elapsed = 0
    this.stableT = 0
    this.alarmT = 0
    this.infF = 1
    this.culturesDone = this.culturesBeforeAbx = this.labsDone = this.abxGiven = this.vasoOn = false
    this.sawRefractory = false
    this.abxTimeMin = 0
    this.abxAt = 0
    this.o2Level = 0
    this.fluidBoluses = 0
    this.fluidRec = 0
    this.fluidLoad = 0
    this.lactate = 0
    this.evTimer = EV_FIRST
    this.evKind = null
    this.evT = 0
    this.carrying = null
    this.busyT = 0
    this.busyKind = null
    this.vitals = []
    this.stations = []

    addExitHatch(this, this.launch)
    this.cameras.main.fadeIn(200, 0, 0, 0)

    // painted patient room, pushed to a cold night-emergency tone
    if (this.textures.exists('bg_patient_room')) {
      this.add.image(0, 0, 'bg_patient_room').setOrigin(0).setDisplaySize(GAME_W, GAME_H).setDepth(-10)
      this.add.rectangle(0, 0, GAME_W, GAME_H, 0x0a1730, 0.62).setOrigin(0).setDepth(-9) // night wash
    } else {
      this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    }

    label(this, GAME_W / 2, 18, t('sepsis.title'), 17, PAL.bad).setDepth(30)
    label(this, GAME_W / 2, 36, t('sepsis.subtitle'), 10.5, PAL.muted).setDepth(30)

    this.buildBed()
    this.buildMonitor()
    this.buildClockStrip()
    this.buildChecklist()
    this.buildStations()
    this.buildDoctor()
    this.buildHud()
    this.setupInput()

    this.renderAll()
    howToCard(this, 'sepsis', () => this.begin(), PAL.bad)
  }

  private begin(): void {
    this.playing = true
    Audio.sfx('alarm')
  }

  // ---- Arun on the bed (a covered figure + head that flushes as he deteriorates) ----
  private buildBed(): void {
    const c = this.add.container(BED.x + 6, BED.y - 66).setDepth(4)
    const blanket = this.add.rectangle(0, 34, 116, 128, PAL.panelHi, 0.9).setStrokeStyle(2, PAL.line)
    const pillow = this.add.rectangle(0, -34, 84, 30, PAL.cream, 0.9).setStrokeStyle(1, PAL.line)
    const head = this.add.circle(0, -40, 20, 0xd9a679).setStrokeStyle(2, PAL.line) // skin; tinted by distress
    this.arunHead = head
    const name = this.add.text(0, 74, t('sepsis.patientName'), { fontFamily: FONT, fontSize: '11px', color: css(PAL.cream) }).setOrigin(0.5)
    c.add([blanket, pillow, head, name])
    this.arun = c
    // faint breathing
    this.tweens.add({ targets: c, scaleY: { from: 1, to: 1.01 }, duration: 2000, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
  }

  // ---- bedside vitals monitor (diegetic) ----
  private buildMonitor(): void {
    this.add.rectangle(MON.x, MON.y, MON.w, MON.h, PAL.ink, 0.92).setOrigin(0).setDepth(20).setStrokeStyle(2, PAL.line)
    label(this, MON.x + 10, MON.y + 12, t('sepsis.vitalsTitle'), 10, PAL.antigen, 0).setDepth(21)
    const specs: { key: VKey; name: string; valueUp: boolean }[] = [
      { key: 'temp', name: t('sepsis.vTemp'), valueUp: true },
      { key: 'hr', name: t('sepsis.vHr'), valueUp: true },
      { key: 'bp', name: t('sepsis.vBp'), valueUp: false },
      { key: 'spo2', name: t('sepsis.vSpo2'), valueUp: false },
    ]
    const rowH = 30
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i]
      const ry = MON.y + 30 + i * rowH
      const nameTxt = this.add.text(MON.x + 10, ry, s.name, { fontFamily: FONT, fontSize: '9.5px', color: css(PAL.muted) }).setDepth(21)
      const valueTxt = this.add.text(MON.x + MON.w - 10, ry - 1, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.good) }).setOrigin(1, 0).setDepth(21)
      const barBg = this.add.rectangle(MON.x + 10, ry + 17, MON.w - 20, 6, PAL.panel).setOrigin(0, 0.5).setDepth(21).setStrokeStyle(1, PAL.line)
      const fill = this.add.rectangle(MON.x + 10, ry + 17, 0, 6, PAL.good).setOrigin(0, 0.5).setDepth(22)
      this.vitals.push({ key: s.key, name: s.name, valueUp: s.valueUp, sev: START[s.key], nameTxt, valueTxt, fill, barBg })
    }
  }

  // ---- golden-hour clock strip (top) ----
  private buildClockStrip(): void {
    const y = 52
    this.add.rectangle(0, y, 470, 30, PAL.ink, 0.88).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(20)
    label(this, 14, y + 15, t('sepsis.goldenHour'), 10, PAL.warn, 0).setDepth(21)
    this.clockTxt = this.add.text(150, y + 15, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0, 0.5).setDepth(21)
    const bx = 250
    this.add.rectangle(bx, y + 15, this.ghW, 12, PAL.panel).setOrigin(0, 0.5).setStrokeStyle(1, PAL.line).setDepth(21)
    this.ghFill = this.add.rectangle(bx, y + 15, 0, 12, PAL.warn).setOrigin(0, 0.5).setDepth(22)
    this.add.rectangle(bx + this.ghW + 1, y + 15, 3, 18, PAL.bad).setOrigin(0, 0.5).setDepth(22)
    this.pastBanner = this.add.text(bx + this.ghW / 2, y + 15, t('sepsis.pastHour'), { fontFamily: FONT, fontSize: '10px', color: css(PAL.bad), fontStyle: 'bold' }).setOrigin(0.5).setDepth(23).setVisible(false)

    // antibiotics status (top-right)
    this.add.rectangle(GAME_W - 214, y, 214, 30, PAL.ink, 0.88).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(20)
    this.abxStatusTxt = this.add.text(GAME_W - 12, y + 15, t('sepsis.abxNotGiven'), { fontFamily: FONT, fontSize: '12px', color: css(PAL.bad) }).setOrigin(1, 0.5).setDepth(21)
  }

  // ---- Sepsis Six checklist (what the win still needs) ----
  private buildChecklist(): void {
    const x = 14
    const y = 90
    this.add.rectangle(x, y, 176, 138, PAL.ink, 0.82).setOrigin(0).setDepth(20).setStrokeStyle(1, PAL.line)
    label(this, x + 10, y + 12, t('sepsis.sixTitle'), 10, PAL.antigen, 0).setDepth(21)
    const items: [string, string][] = [
      ['cultures', t('sepsis.sixCultures')],
      ['labs', t('sepsis.sixLactate')],
      ['abx', t('sepsis.sixAbx')],
      ['fluids', t('sepsis.sixFluids')],
      ['oxygen', t('sepsis.sixOxygen')],
      ['pressors', t('sepsis.sixPressors')],
    ]
    items.forEach(([key, lbl], i) => {
      const txt = this.add.text(x + 10, y + 30 + i * 17, `○  ${lbl}`, { fontFamily: FONT, fontSize: '10.5px', color: css(PAL.muted) }).setDepth(21)
      this.checkRows.push({ key, txt, label: lbl })
    })
  }

  private renderChecklist(): void {
    const st: Record<string, { done: boolean; needed: boolean }> = {
      cultures: { done: this.culturesDone, needed: true },
      labs: { done: this.labsDone, needed: true },
      abx: { done: this.abxGiven, needed: true },
      fluids: { done: this.fluidBoluses >= 1, needed: true },
      oxygen: { done: this.o2Level >= 1, needed: true },
      pressors: { done: this.vasoOn, needed: this.sawRefractory },
    }
    for (const r of this.checkRows) {
      const s = st[r.key]
      const mark = s.done ? '✓' : s.needed ? '○' : '·'
      const col = s.done ? PAL.good : s.needed ? PAL.cream : PAL.muted
      r.txt.setText(`${mark}  ${r.label}`).setColor(css(col))
    }
  }

  // ---- supply stations ----
  private buildStations(): void {
    for (const s of STATIONS) {
      const glow = this.add.ellipse(s.x, s.y, 58, 30, s.color, 0.16).setStrokeStyle(2, s.color, 0.7).setDepth(2)
      this.tweens.add({ targets: glow, scaleX: 1.1, scaleY: 1.1, alpha: 0.3, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
      const plate = this.add.container(s.x, s.y - 30).setDepth(6)
      const nm = this.stationLabel(s.kind)
      const icon = this.add.text(-nm.length * 3 - 12, 0, s.icon, { fontFamily: FONT, fontSize: '14px' }).setOrigin(0.5)
      const txt = this.add.text(6, 0, nm, { fontFamily: FONT, fontSize: '10px', color: css(PAL.cream) }).setOrigin(0.5)
      const bg = this.add.rectangle(0, 0, Math.max(txt.width + 30, 60), 18, PAL.ink, 0.9).setStrokeStyle(1, s.color)
      plate.add([bg, icon, txt])
      const badge = this.add.text(s.x + 26, s.y - 4, '', { fontFamily: FONT, fontSize: '11px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(7)
      this.stations.push({ ...s, glow, plate, badge })
    }
  }

  private stationLabel(kind: TaskKind): string {
    switch (kind) {
      case 'cultures': return t('sepsis.actCultures')
      case 'abx': return t('sepsis.actAbx')
      case 'fluids': return t('sepsis.actFluids')
      case 'oxygen': return t('sepsis.actOxygen')
      case 'labs': return t('sepsis.actLabs')
      case 'escalate': return t('sepsis.actEscalate')
    }
  }

  // ---- the doctor (walks; reuses the shared walk sheet) ----
  private buildDoctor(): void {
    const animated = this.anims.exists('player_walk')
    this.doc = this.physics.add.sprite(430, 452, animated ? 'player_walk' : 'player', 0).setDepth(10)
    this.docScale = CHAR_H / this.doc.height
    this.doc.setScale(this.docScale)
    this.doc.setCollideWorldBounds(true)
    const body = this.doc.body as Phaser.Physics.Arcade.Body
    if (animated) body.setSize(22, 16).setOffset(21, 44)
    else body.setSize(16, 12).setOffset(16, 42)
    this.physics.world.setBounds(FLOOR.x, FLOOR.y, FLOOR.w, FLOOR.h)

    // what the doctor is carrying (icon above the head) + a grab/apply progress ring
    this.carryIcon = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '18px' }).setOrigin(0.5).setDepth(12).setVisible(false)
    this.busyRing = this.add.graphics().setDepth(12)
  }

  private buildHud(): void {
    this.promptTxt = this.add.text(GAME_W / 2, GAME_H - 20, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(30)
    this.eventTxt = this.add.text(GAME_W / 2, 78, '', { fontFamily: FONT, fontSize: '15px', color: css(PAL.bad), fontStyle: 'bold' }).setOrigin(0.5).setDepth(30)
  }

  private setupInput(): void {
    this.cursors = this.input.keyboard!.createCursorKeys()
    this.keyWASD = this.input.keyboard!.addKeys('W,A,S,D') as Record<string, Phaser.Input.Keyboard.Key>
    this.keyE = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.E)
    this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE).on('down', () => this.tryInteract())
    this.keyE.on('down', () => this.tryInteract())
  }

  // ---- interaction ----
  private nearestStation(): StationObj | null {
    let best: StationObj | null = null
    let bd = REACH
    for (const s of this.stations) {
      const d = Phaser.Math.Distance.Between(this.doc.x, this.doc.y, s.x, s.y)
      if (d < bd) {
        bd = d
        best = s
      }
    }
    return best
  }

  private atBedside(): boolean {
    return Phaser.Math.Distance.Between(this.doc.x, this.doc.y, BED.x, BED.y + 40) < REACH + 16
  }

  private tryInteract(): void {
    if (!this.playing || this.done || this.busyKind) return
    if (this.carrying) {
      if (this.atBedside()) this.startApply()
      else this.flash(this.doc.x, this.doc.y - 74, t('sepsis.toBed'), PAL.warn)
      return
    }
    const st = this.nearestStation()
    if (st) this.startGrab(st.kind)
  }

  private startGrab(kind: TaskKind): void {
    // reject grabs that would do nothing (already maxed), with a nudge
    if (kind === 'oxygen' && this.o2Level >= O2_MAX) return void this.flash(this.doc.x, this.doc.y - 74, t('sepsis.o2Max'), PAL.muted)
    if (kind === 'abx' && this.abxGiven) return void this.flash(this.doc.x, this.doc.y - 74, t('sepsis.abxDone'), PAL.muted)
    if (kind === 'cultures' && this.culturesDone) return void this.flash(this.doc.x, this.doc.y - 74, t('sepsis.cxDone'), PAL.muted)
    if (kind === 'escalate' && this.vasoOn) return void this.flash(this.doc.x, this.doc.y - 74, t('sepsis.pressorsOn'), PAL.muted)
    this.busyKind = 'grab'
    this.busyT = GRAB_DUR
    this.carrying = kind
    Audio.sfx('click')
  }

  private startApply(): void {
    this.busyKind = 'apply'
    this.busyT = APPLY_DUR
    Audio.sfx('confirm')
  }

  private finishBusy(): void {
    const kind = this.busyKind
    this.busyKind = null
    this.busyT = 0
    if (kind === 'grab') {
      this.carryIcon.setText(this.iconFor(this.carrying!)).setVisible(true)
    } else if (kind === 'apply' && this.carrying) {
      this.applyIntervention(this.carrying)
      this.carrying = null
      this.carryIcon.setVisible(false)
    }
  }

  private iconFor(kind: TaskKind): string {
    return STATIONS.find((s) => s.kind === kind)!.icon
  }

  // ---- intervention effects (fire when the supply is applied at the bedside) ----
  private applyIntervention(kind: TaskKind): void {
    switch (kind) {
      case 'cultures':
        this.culturesDone = true
        if (!this.abxGiven) this.culturesBeforeAbx = true
        this.flash(BED.x, BED.y - 70, t('sepsis.flashCultures'), PAL.antigen)
        break
      case 'abx':
        this.abxGiven = true
        this.abxTimeMin = Math.max(1, Math.round(this.elapsedMin()))
        this.abxAt = this.elapsed
        Audio.sfx('bind')
        this.cameras.main.flash(140, 40, 90, 70)
        this.abxStatusTxt.setText(t('sepsis.abxGivenAt', { min: this.abxTimeMin })).setColor(css(PAL.good))
        this.pastBanner.setVisible(false)
        this.flash(BED.x, BED.y - 70, t('sepsis.flashAbx'), PAL.good)
        break
      case 'fluids': {
        this.fluidBoluses++
        this.fluidRec = Math.min(FLUID_CAP, this.fluidRec + FLUID_PULSE)
        this.fluidLoad += 1
        const overloaded = this.fluidLoad > OVERLOAD_KNEE
        this.flash(BED.x, BED.y - 70, overloaded ? t('sepsis.flashOverload') : t('sepsis.flashFluids'), overloaded ? PAL.bad : PAL.antibody)
        break
      }
      case 'oxygen':
        this.o2Level = Math.min(O2_MAX, this.o2Level + 1)
        this.flash(BED.x, BED.y - 70, t('sepsis.flashOxygen'), PAL.antibody)
        break
      case 'labs':
        this.labsDone = true
        this.lactate = this.currentLactate()
        this.flash(BED.x, BED.y - 70, t('sepsis.flashReassess', { read: this.reassessRead() }), PAL.antigen)
        break
      case 'escalate':
        if (this.fluidBoluses < 2) this.flash(BED.x, BED.y - 92, t('sepsis.flashPressorsEarly'), PAL.warn)
        this.vasoOn = true
        this.flash(BED.x, BED.y - 70, t('sepsis.flashEscalate'), PAL.warn)
        break
    }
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

  // ---- main loop ----
  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.05)
    if (this.playing && !this.done) {
      this.elapsed += dt
      this.tickBusy(dt)
      this.moveDoctor()
      this.tickEvents(dt)
      this.stepSim(dt)
    }
    this.renderAll()
  }

  private tickBusy(dt: number): void {
    if (!this.busyKind) return
    this.busyT -= dt
    if (this.busyT <= 0) this.finishBusy()
  }

  private moveDoctor(): void {
    const b = this.doc.body as Phaser.Physics.Arcade.Body
    b.setVelocity(0)
    if (this.busyKind) {
      // frozen while grabbing / applying
      if (this.anims.exists('player_walk') && this.doc.anims.isPlaying) {
        this.doc.anims.stop()
        this.doc.setFrame(0)
      }
      return
    }
    const left = this.cursors.left.isDown || this.keyWASD.A.isDown
    const right = this.cursors.right.isDown || this.keyWASD.D.isDown
    const up = this.cursors.up.isDown || this.keyWASD.W.isDown
    const down = this.cursors.down.isDown || this.keyWASD.S.isDown
    if (left) b.setVelocityX(-SPEED)
    else if (right) b.setVelocityX(SPEED)
    if (up) b.setVelocityY(-SPEED)
    else if (down) b.setVelocityY(SPEED)
    b.velocity.normalize().scale(SPEED)
    if (right) this.doc.setFlipX(false)
    if (left) this.doc.setFlipX(true)
    const moving = left || right || up || down
    if (this.anims.exists('player_walk')) {
      if (moving) this.doc.anims.play('player_walk', true)
      else if (this.doc.anims.isPlaying) {
        this.doc.anims.stop()
        this.doc.setFrame(0)
      }
    }
  }

  private tickEvents(dt: number): void {
    const recovering = this.abxGiven && this.vitals.every((v) => v.sev < 0.3)
    if (this.evKind) {
      this.evT -= dt
      const key: VKey = this.evKind === 'desat' ? 'spo2' : this.evKind === 'hypo' ? 'bp' : 'temp'
      if (this.get(key).sev < 0.4) {
        this.eventTxt.setText('')
        this.flash(GAME_W / 2, 100, t('sepsis.evCaught'), PAL.good)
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
      this.evTimer = EV_GAP + (this.elapsed % 5)
      // hit whichever defended vital is currently healthiest, to spread the pressure; a rigor spikes temp
      const roll = Math.floor(this.elapsed) % 3
      this.evKind = roll === 2 ? 'rigor' : this.get('bp').sev >= this.get('spo2').sev ? 'desat' : 'hypo'
      this.evT = 6
      const key: VKey = this.evKind === 'desat' ? 'spo2' : this.evKind === 'hypo' ? 'bp' : 'temp'
      this.get(key).sev = Phaser.Math.Clamp(this.get(key).sev + EV_KICK, 0, 0.95)
      this.eventTxt.setText(this.evKind === 'desat' ? t('sepsis.evDesat') : this.evKind === 'hypo' ? t('sepsis.evHypo') : t('sepsis.evRigor'))
      Audio.sfx('alarm')
    }
  }

  private stepSim(dt: number): void {
    const pastHour = this.elapsedMin() >= 60 && !this.abxGiven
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

    this.fluidRec = this.fluidRec > 0.0005 ? this.fluidRec * Math.exp(-dt / FLUID_TAU) : 0
    this.fluidLoad = Math.max(0, this.fluidLoad - LOAD_DECAY * dt)

    const temp = this.get('temp')
    const bp = this.get('bp')
    const spo2 = this.get('spo2')
    const hr = this.get('hr')

    const edema = Math.max(0, this.fluidLoad - OVERLOAD_KNEE) * OVERLOAD_RATE * Math.max(0.3, 1 - this.o2Level * 0.25)
    const vaso = this.vasoOn ? VASO_BP * (this.fluidBoluses >= 2 ? 1 : VASO_EARLY) : 0
    // distributive shock persists until antibiotics have had SHOCK_RESOLVE seconds of source control
    const shock = !this.abxGiven || this.elapsed - this.abxAt < SHOCK_RESOLVE ? SHOCK_BP : 0

    temp.sev += (BASE.temp * this.infF - (this.abxGiven ? ABX_FEVER : 0)) * dt
    bp.sev += (BASE.bp * this.infF + shock - this.fluidRec - vaso) * dt
    spo2.sev += (BASE.spo2 * this.infF + edema - this.o2Level * O2_REC) * dt
    const hrTarget = Phaser.Math.Clamp(0.1 + 0.5 * bp.sev + 0.45 * temp.sev, 0, 1.2)
    hr.sev += (hrTarget - hr.sev) * Math.min(1, dt * HR_RATE)

    for (const v of this.vitals) v.sev = Phaser.Math.Clamp(v.sev, 0, 1.06)
    // once BP is severe DESPITE a fluid challenge, the shock is fluid-refractory - only pressors will hold it
    if (bp.sev >= REFRACTORY_SEV && this.fluidBoluses >= 2 && !this.vasoOn) this.sawRefractory = true
    if (!this.labsDone) this.lactate = this.currentLactate()

    for (const v of this.vitals) {
      if (v.sev >= 1) {
        this.lose(v)
        return
      }
    }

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

    // WIN requires the full Sepsis Six bundle done AND every vital held below the stable line.
    if (this.bundleComplete() && this.vitals.every((v) => v.sev < STABLE)) {
      this.stableT += dt
      if (this.stableT >= WIN_HOLD) this.win()
    } else {
      this.stableT = 0
    }
  }

  // The Sepsis Six: give (antibiotics, fluids, oxygen) + take (cultures, lactate), and pressors once the
  // shock is fluid-refractory. Cultures + lactate don't move a vital, so they only "matter" via this gate -
  // which is the point: you are not done until the whole bundle is done.
  private bundleComplete(): boolean {
    return this.abxGiven && this.culturesDone && this.labsDone && this.fluidBoluses >= 1 && this.o2Level >= 1 && (!this.sawRefractory || this.vasoOn)
  }

  // ---- rendering ----
  private renderAll(): void {
    this.renderMonitor()
    this.renderClock()
    this.renderChecklist()
    this.renderStations()
    this.renderDoctor()
    this.renderArun()
    this.renderPrompt()
  }

  private toneFor(sev: number): number {
    return sev >= CRIT ? PAL.bad : sev >= 0.4 ? PAL.warn : PAL.good
  }

  private displayValue(v: Vital): string {
    const s = v.sev
    switch (v.key) {
      case 'temp': return `${(38.0 + s * 3.0).toFixed(1)}°`
      case 'hr': return `${Math.round(95 + s * 70)}`
      case 'bp': return `${Math.round(120 - s * 62)}`
      case 'spo2': return `${Math.round(98 - s * 20)}%`
    }
  }

  private renderMonitor(): void {
    const barW = MON.w - 20
    for (const v of this.vitals) {
      const tone = this.toneFor(v.sev)
      v.valueTxt.setText(this.displayValue(v)).setColor(css(tone))
      v.fill.width = Phaser.Math.Clamp(v.sev, 0, 1) * barW
      v.fill.setFillStyle(tone)
      if (v.sev >= CRIT) v.fill.setAlpha(0.55 + 0.45 * Math.abs(Math.sin(this.time.now / 140)))
      else v.fill.setAlpha(1)
    }
  }

  private renderClock(): void {
    const min = Math.floor(this.elapsedMin())
    this.clockTxt.setText(t('sepsis.minLabel', { min }))
    this.ghFill.width = Phaser.Math.Clamp(this.elapsedMin() / 60, 0, 1) * this.ghW
    this.ghFill.setFillStyle(this.elapsedMin() >= 60 ? PAL.bad : this.elapsedMin() >= 45 ? PAL.warn : PAL.good)
  }

  private renderStations(): void {
    const near = this.carrying ? null : this.nearestStation()
    for (const s of this.stations) {
      const active = near === s
      s.glow.setStrokeStyle(2, s.color, active ? 1 : 0.7)
      // pad badges: O2 level, fluid count, done ticks
      let badge = ''
      if (s.kind === 'oxygen' && this.o2Level > 0) badge = this.o2Level >= O2_MAX ? '✓' : `${this.o2Level}`
      else if (s.kind === 'fluids' && this.fluidBoluses > 0) badge = `${this.fluidBoluses}`
      else if (s.kind === 'abx' && this.abxGiven) badge = '✓'
      else if (s.kind === 'cultures' && this.culturesDone) badge = '✓'
      else if (s.kind === 'escalate' && this.vasoOn) badge = '✓'
      s.badge?.setText(badge).setColor(css(badge === '✓' ? PAL.good : PAL.cream))
    }
  }

  private renderDoctor(): void {
    this.carryIcon.setPosition(this.doc.x, this.doc.y - CHAR_H - 4)
    // grab/apply progress ring around the doctor
    const g = this.busyRing
    g.clear()
    if (this.busyKind) {
      const dur = this.busyKind === 'grab' ? GRAB_DUR : APPLY_DUR
      const frac = Phaser.Math.Clamp(1 - this.busyT / dur, 0, 1)
      g.lineStyle(3, this.busyKind === 'apply' ? PAL.good : PAL.scrub, 0.95)
      g.beginPath()
      g.arc(this.doc.x, this.doc.y - CHAR_H / 2, 20, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2)
      g.strokePath()
    }
  }

  private renderArun(): void {
    const worst = Math.max(...this.vitals.map((v) => v.sev))
    // flush the head toward red as he deteriorates
    const c = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.IntegerToColor(0xd9a679),
      Phaser.Display.Color.IntegerToColor(0xd85a4a),
      100,
      Math.round(Phaser.Math.Clamp(worst, 0, 1) * 70),
    )
    this.arunHead.setFillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b))
  }

  private renderPrompt(): void {
    if (this.done) return void this.promptTxt.setText('')
    if (this.busyKind) return void this.promptTxt.setText('')
    if (this.carrying) {
      this.promptTxt.setText(this.atBedside() ? t('sepsis.applyHint', { item: this.stationLabel(this.carrying) }) : t('sepsis.carryHint', { item: this.stationLabel(this.carrying) })).setColor(css(this.atBedside() ? PAL.good : PAL.muted))
      return
    }
    const st = this.nearestStation()
    this.promptTxt.setText(st ? t('sepsis.grabHint', { item: this.stationLabel(st.kind) }) : t('sepsis.moveHint')).setColor(css(st ? PAL.cream : PAL.muted))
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
    const body = this.add.text(0, -76, t('sepsis.winBody', { min: this.abxTimeMin }), { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 606 }, lineSpacing: 5 }).setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, { x: GAME_W / 2, y: GAME_H / 2 + 130, w: 240, h: 46, label: exitLabel(this.launch), color: PAL.scrub, textColor: PAL.ink, onClick: () => leaveRoom(this, this.launch, t('sepsis.flashWin', { min: this.abxTimeMin })) }).setDepth(62)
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
    const bodyTxt = this.add.text(0, -66, body, { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 560 }, lineSpacing: 5 }).setOrigin(0.5, 0)
    cont.add([bg, title, bodyTxt])
    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 104, w: 210, h: 46, label: t('sepsis.retry'), color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(62)
    new Button(this, { x: GAME_W / 2 + 130, y: GAME_H / 2 + 104, w: 210, h: 46, label: exitLabel(this.launch), color: PAL.scrub, textColor: PAL.ink, onClick: () => leaveRoom(this, this.launch, t('sepsis.flashLose')) }).setDepth(62)
  }

  private flash(x: number, y: number, text: string, color: number): void {
    const tx = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '12px', color: css(color), backgroundColor: css(PAL.ink) }).setOrigin(0.5).setPadding(6, 3, 6, 3).setDepth(45)
    this.tweens.add({ targets: tx, y: y - 22, alpha: 0, duration: 950, onComplete: () => tx.destroy() })
  }
}
