// Febrile-neutropenic sepsis EMERGENCY - "frantic bedside". Arun is neutropenic after chemo and spikes a
// fever overnight -> febrile neutropenia. You RUN a single-bed resus room and work the Sepsis Six against
// the golden-hour clock. The clinical model is a sim; the input is spatial AND each intervention is its
// OWN distinct micro-mechanic (not the same hold six times):
//   • OXYGEN     - TAP to step the flowmeter up (nasal -> mask -> high-flow).
//   • ANTIBIOTICS- a 2-STEP RUSH: spike the bag (tap), then prime the line (hold). The hero, far cabinet.
//   • FLUIDS     - STOP-THE-BAR: a bar shoots up; tap to stop it in the GREEN (good bolus). Overshoot floods.
//   • CULTURES   - STEADY-HAND: hold to draw, steer A/D to keep the needle in the vein; jitter contaminates.
//   • LACTATE    - a quick HOLD to draw + run the gas; it reveals a NUMBER (how deep the shock is).
//   • PRESSORS   - a live BALANCE: tap to raise the noradrenaline rate (it decays); hold BP in the green band.
//   WIN: the whole Sepsis Six done + every vital held. LOSE: a vital hits shock.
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
type ActType = 'tap' | 'hold' | 'steady' | 'stopbar' | 'balance' | 'sequence'

// ---- tuning (severity normalized 0 = healthy .. 1 = septic shock) ----
const MIN_PER_SEC = 0.5
const START: Record<VKey, number> = { temp: 0.28, hr: 0.26, bp: 0.26, spo2: 0.24 }
const BASE: Record<VKey, number> = { temp: 0.013, bp: 0.016, spo2: 0.013, hr: 0 }
const SHOCK_BP = 0.022
const SHOCK_RESOLVE = 7
const REFRACTORY_SEV = 0.5
const INF_FLOOR = 0.1
const INF_CRISIS = 1.5
const ABX_CLEAR = 0.5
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
const CHAR_H = 150 // the doctor reads large in this room (per playtest)
const SPEED = 235
const REACH = 84 // she can walk up close to the back-wall equipment now

// per-mechanic tuning
const STOP_RATE = 1.2 // fluids bar rises at this /s; tap to stop
const STOP_GREEN: [number, number] = [0.55, 0.9] // good-bolus window
const STEADY_ZONE = 0.42 // cultures: |needle| under this = in the vein (drawing)
const STEADY_DRIFT = 1.05 // the needle actively wanders toward the edges - you MUST steer to hold it
const STEADY_STEER = 2.9 // A/D correction speed (comfortably beats the drift when you're on it)
const BAL_BUMP = 0.16 // pressors: each tap raises the rate this much
const BAL_DECAY = 0.3 // the rate bleeds off this /s
const BAL_BAND: [number, number] = [0.45, 0.75] // hold the needle in here
const BAL_LOCK = 1.5 // s in-band to lock the pressor in

const BED = { x: 528, y: 232 }
const MON = { x: 748, y: 384, w: 200, h: 150 } // vitals card lives bottom-right, clear of the back-wall stations
const FLOOR = { x: 100, y: 258, w: 770, h: 248 } // reaches back near the wall equipment (a tile more each side)

interface StationSpec {
  kind: TaskKind
  x: number
  y: number
  type: ActType
  dur: number // hold time for hold / steady / the prime step of sequence
  icon: string
  color: number
  plateDy: number // vertical nudge for the name plate (keeps crowded back-wall labels from colliding)
}
// Pads sit ON their painted equipment: drug cabinet, IV drip stand, O2 cylinder, supply trolley, the bed,
// and the bottom-left crash cart. The plateDy nudges the crowded back-wall labels apart vertically.
const STATIONS: StationSpec[] = [
  { kind: 'abx', x: 210, y: 284, type: 'sequence', dur: 0.9, icon: '💊', color: PAL.scrub, plateDy: 0 }, // in front of the drug cabinet, dropped clear of the Sepsis-Six card
  { kind: 'cultures', x: 505, y: 342, type: 'steady', dur: 1.2, icon: '🧪', color: PAL.nk, plateDy: 0 }, // bedside
  { kind: 'fluids', x: 640, y: 268, type: 'stopbar', dur: 0, icon: '💧', color: PAL.antibody, plateDy: -22 }, // IV drip stand
  { kind: 'oxygen', x: 716, y: 270, type: 'tap', dur: 0, icon: '💨', color: PAL.antigen, plateDy: 0 }, // O2 cylinder (right)
  { kind: 'labs', x: 790, y: 268, type: 'hold', dur: 0.9, icon: '🩸', color: PAL.warn, plateDy: -22 }, // supply trolley (vitals card no longer sits on top of it)
  { kind: 'escalate', x: 245, y: 452, type: 'balance', dur: 0, icon: '⚡', color: PAL.bad, plateDy: 0 }, // beside the crash cart (off it, so she doesn't stand in it)
]

interface Vital {
  key: VKey
  name: string
  valueUp: boolean
  sev: number
  valueTxt: Phaser.GameObjects.Text
  fill: Phaser.GameObjects.Rectangle
}

interface StationObj extends StationSpec {
  glow: Phaser.GameObjects.Ellipse
  badge: Phaser.GameObjects.Text
}

// The in-progress micro-action. Fields are reused per type: t=fill/prime timer, val=bar/rate needle,
// lockT=balance in-band timer, marker=steady needle position, phase=sequence step (0 spike, 1 prime).
interface ActState {
  st: StationObj
  t: number
  val: number
  lockT: number
  marker: number
  wob: number
  phase: number
}

export default class SepsisRoom extends Phaser.Scene {
  private launch: LaunchData = {}
  private playing = false
  private done = false
  private elapsed = 0
  private stableT = 0
  private alarmT = 0
  private infF = 1

  private culturesDone = false
  private culturesBeforeAbx = false
  private labsDone = false
  private abxGiven = false
  private abxTimeMin = 0
  private abxAt = 0
  private o2Level = 0
  private vasoOn = false
  private sawRefractory = false
  private fluidBoluses = 0
  private fluidRec = 0
  private fluidLoad = 0
  private lactate = 0

  private evTimer = EV_FIRST
  private evKind: EvKind | null = null
  private evT = 0

  private act: ActState | null = null

  private vitals: Vital[] = []
  private stations: StationObj[] = []
  private checkRows: { key: string; txt: Phaser.GameObjects.Text; label: string }[] = []

  private doc!: Phaser.Physics.Arcade.Sprite
  private docScale = 1
  private arunHead!: Phaser.GameObjects.Arc
  private arunSprite?: Phaser.GameObjects.Image
  private arun!: Phaser.GameObjects.Container
  private actG!: Phaser.GameObjects.Graphics
  private o2G!: Phaser.GameObjects.Graphics // persistent flowmeter by the oxygen tank
  private actTxt!: Phaser.GameObjects.Text

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys
  private keyWASD!: Record<string, Phaser.Input.Keyboard.Key>
  private keyE!: Phaser.Input.Keyboard.Key

  private clockTxt!: Phaser.GameObjects.Text
  private ghFill!: Phaser.GameObjects.Rectangle
  private ghW = 300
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
    this.act = null
    this.vitals = []
    this.stations = []
    this.checkRows = []

    addExitHatch(this, this.launch)
    this.cameras.main.fadeIn(200, 0, 0, 0)

    if (this.textures.exists('bg_sepsis')) {
      this.add.image(0, 0, 'bg_sepsis').setOrigin(0).setDisplaySize(GAME_W, GAME_H).setDepth(-10)
      this.add.rectangle(0, 0, GAME_W, GAME_H, 0x0a1730, 0.5).setOrigin(0).setDepth(-9)
    } else {
      this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    }

    label(this, GAME_W / 2, 18, t('sepsis.title'), 17, PAL.bad).setDepth(30)
    label(this, GAME_W / 2, 36, t('sepsis.subtitle'), 10.5, PAL.muted).setDepth(30)

    this.buildArun()
    this.buildMonitor()
    this.buildClockStrip()
    this.buildChecklist()
    this.buildStations()
    this.buildDoctor()
    this.buildColliders()
    this.buildHud()
    this.setupInput()

    this.renderAll()
    howToCard(this, 'sepsis', () => this.begin(), PAL.bad)
  }

  private begin(): void {
    this.playing = true
    Audio.sfx('alarm')
  }

  private buildArun(): void {
    const c = this.add.container(BED.x, BED.y).setDepth(4)
    // Painted sprite of Arun lying in the bed (head on the pillow); falls back to the old drawn placeholder.
    if (this.textures.exists('arun_bed')) {
      const spr = this.add.image(0, -46, 'arun_bed').setDisplaySize(80, 87)
      const name = this.add.text(0, 52, t('sepsis.patientName'), { fontFamily: FONT, fontSize: '11px', color: css(PAL.cream), backgroundColor: css(PAL.ink) }).setOrigin(0.5).setPadding(4, 1, 4, 1)
      this.arunSprite = spr
      c.add([spr, name])
    } else {
      const body = this.add.ellipse(0, 26, 92, 74, PAL.panelHi, 0.55).setStrokeStyle(1, PAL.line, 0.5)
      const head = this.add.circle(0, -20, 17, 0xd9a679).setStrokeStyle(2, PAL.line)
      const hair = this.add.ellipse(0, -30, 30, 16, 0x2a2018)
      const name = this.add.text(0, 52, t('sepsis.patientName'), { fontFamily: FONT, fontSize: '11px', color: css(PAL.cream), backgroundColor: css(PAL.ink) }).setOrigin(0.5).setPadding(4, 1, 4, 1)
      this.arunHead = head
      c.add([body, head, hair, name])
    }
    this.arun = c
    this.tweens.add({ targets: c, scaleY: { from: 1, to: 1.012 }, duration: 2000, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
  }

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
      this.add.text(MON.x + 10, ry, s.name, { fontFamily: FONT, fontSize: '9.5px', color: css(PAL.muted) }).setDepth(21)
      const valueTxt = this.add.text(MON.x + MON.w - 10, ry - 1, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.good) }).setOrigin(1, 0).setDepth(21)
      this.add.rectangle(MON.x + 10, ry + 17, MON.w - 20, 6, PAL.panel).setOrigin(0, 0.5).setDepth(21).setStrokeStyle(1, PAL.line)
      const fill = this.add.rectangle(MON.x + 10, ry + 17, 0, 6, PAL.good).setOrigin(0, 0.5).setDepth(22)
      this.vitals.push({ key: s.key, name: s.name, valueUp: s.valueUp, sev: START[s.key], valueTxt, fill })
    }
  }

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
  }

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

  private buildStations(): void {
    for (const s of STATIONS) {
      const glow = this.add.ellipse(s.x, s.y, 58, 30, s.color, 0.16).setStrokeStyle(2, s.color, 0.7).setDepth(2)
      this.tweens.add({ targets: glow, scaleX: 1.1, scaleY: 1.1, alpha: 0.3, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
      const plate = this.add.container(s.x, s.y - 30 + s.plateDy).setDepth(6)
      const nm = this.stationLabel(s.kind)
      const icon = this.add.text(-nm.length * 3 - 12, 0, s.icon, { fontFamily: FONT, fontSize: '14px' }).setOrigin(0.5)
      const txt = this.add.text(6, 0, nm, { fontFamily: FONT, fontSize: '10px', color: css(PAL.cream) }).setOrigin(0.5)
      const bg = this.add.rectangle(0, 0, Math.max(txt.width + 30, 60), 18, PAL.ink, 0.9).setStrokeStyle(1, s.color)
      plate.add([bg, icon, txt])
      const badge = this.add.text(s.x + 28, s.y - 4, '', { fontFamily: FONT, fontSize: '11px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(7)
      this.stations.push({ ...s, glow, badge })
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
    // Depth 25 keeps the action meter ABOVE the HUD cards (depth 20): when she works the antibiotics up
    // in the top-left corner, the panel would otherwise render behind the Sepsis-Six card.
    this.actG = this.add.graphics().setDepth(25)
    this.o2G = this.add.graphics().setDepth(7)
    this.actTxt = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '11px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(26).setVisible(false)
  }

  // Invisible solids so the doctor walks AROUND the furniture instead of through it. Boxes are the solid
  // footprints of the bed, the corner crash cart, and the chair; every station pad sits on clear floor
  // just outside them, so she reaches each one by standing beside the equipment, not inside it.
  private buildColliders(): void {
    // Boxes are placed at FEET level (the physics body sits ~40px below the sprite centre), so they catch
    // where she actually walks, not where the furniture is painted.
    // No chair box: the only floor in front of the drug cabinet is where the chair is painted, so she
    // needs to stand there to reach the antibiotics. She overlaps the chair a little (reads as standing in
    // front of it) - the crash cart below still stops her walking off the bottom-left.
    const boxes: [number, number, number, number][] = [
      [534, 300, 120, 100], // Arun's bed (foot stays open for the bedside draw)
      [157, 424, 96, 128], // bottom-left crash cart
    ]
    for (const [x, y, w, h] of boxes) {
      const r = this.add.rectangle(x, y, w, h).setVisible(false)
      this.physics.add.existing(r, true)
      this.physics.add.collider(this.doc, r)
    }
  }

  private buildHud(): void {
    this.promptTxt = this.add.text(GAME_W / 2, GAME_H - 18, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), backgroundColor: css(PAL.ink) }).setOrigin(0.5).setPadding(6, 2, 6, 2).setDepth(30)
    this.eventTxt = this.add.text(GAME_W / 2, 78, '', { fontFamily: FONT, fontSize: '15px', color: css(PAL.bad), fontStyle: 'bold' }).setOrigin(0.5).setDepth(30)
  }

  private setupInput(): void {
    this.cursors = this.input.keyboard!.createCursorKeys()
    this.keyWASD = this.input.keyboard!.addKeys('W,A,S,D') as Record<string, Phaser.Input.Keyboard.Key>
    this.keyE = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.E)
    this.keyE.on('down', () => this.onEDown())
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

  private canStart(kind: TaskKind): boolean {
    if (kind === 'oxygen' && this.o2Level >= O2_MAX) return false
    if (kind === 'abx' && this.abxGiven) return false
    if (kind === 'cultures' && this.culturesDone) return false
    if (kind === 'escalate' && this.vasoOn) return false
    return true
  }

  // E key-down: start an action, or feed the in-progress one its tap (stop the bar / bump the rate /
  // spike the bag).
  private onEDown(): void {
    if (!this.playing || this.done) return
    if (this.act) {
      const a = this.act
      if (a.st.type === 'stopbar') this.resolveStopbar()
      else if (a.st.type === 'balance') a.val = Math.min(1, a.val + BAL_BUMP)
      else if (a.st.type === 'sequence' && a.phase === 0) {
        a.phase = 1 // bag spiked -> now prime the line (hold)
        a.t = 0
        Audio.sfx('click')
      }
      return
    }
    const near = this.nearestStation()
    if (!near) return
    if (!this.canStart(near.kind)) return void this.flash(this.doc.x, this.doc.y - 70, t('sepsis.busyNudge'), PAL.muted)
    if (near.type === 'tap') {
      this.o2Level = Math.min(O2_MAX, this.o2Level + 1)
      Audio.sfx('click')
      this.flash(BED.x, BED.y - 34, t('sepsis.flashOxygen'), PAL.antibody)
      return
    }
    this.act = { st: near, t: 0, val: near.type === 'balance' ? 0.5 : 0, lockT: 0, marker: 0, wob: 0, phase: 0 }
    Audio.sfx('hover')
  }

  private cancelAct(msg?: string): void {
    if (msg) this.flash(this.doc.x, this.doc.y - 70, msg, PAL.warn)
    this.act = null
  }

  // ---- per-mechanic update ----
  private updateAction(dt: number): void {
    const a = this.act
    if (!a) return
    // walking off any station cancels the current action (except the instant stopbar/balance which the
    // player may release E on) - actually all of them cancel if you leave reach.
    if (this.nearestStation() !== a.st) return this.cancelAct()
    switch (a.st.type) {
      case 'hold': {
        if (!this.keyE.isDown) return this.cancelAct(t('sepsis.interrupted'))
        a.t += dt
        if (a.t >= a.st.dur) {
          this.applyIntervention(a.st.kind)
          this.act = null
        }
        break
      }
      case 'steady': {
        if (!this.keyE.isDown) return this.cancelAct(t('sepsis.interrupted'))
        a.wob += dt
        // a wandering drift pushes the needle toward the edges; you MUST steer A/D to hold it in the vein
        const drift = Math.sin(a.wob * 1.5) + 0.5 * Math.sin(a.wob * 3.7)
        const steer = (this.keyWASD.D.isDown || this.cursors.right.isDown ? 1 : 0) - (this.keyWASD.A.isDown || this.cursors.left.isDown ? 1 : 0)
        a.marker = Phaser.Math.Clamp(a.marker + drift * STEADY_DRIFT * dt + steer * STEADY_STEER * dt, -1, 1)
        if (Math.abs(a.marker) < STEADY_ZONE) a.t += dt // drawing only while in the vein
        else a.t = Math.max(0, a.t - dt * 0.8) // out of the vein -> the draw slips back
        if (a.t >= a.st.dur) {
          this.applyIntervention('cultures')
          this.act = null
        }
        break
      }
      case 'stopbar': {
        a.val += STOP_RATE * dt
        if (a.val >= 1.25) this.resolveStopbar() // let it run off the top -> a miss (overload)
        break
      }
      case 'balance': {
        a.val = Math.max(0, a.val - BAL_DECAY * dt) // the rate bleeds off
        const inBand = a.val >= BAL_BAND[0] && a.val <= BAL_BAND[1]
        a.lockT = inBand ? a.lockT + dt : Math.max(0, a.lockT - dt * 0.6)
        if (a.lockT >= BAL_LOCK) {
          this.vasoOn = true
          Audio.sfx('confirm')
          this.flash(BED.x, BED.y - 34, t('sepsis.flashEscalate'), PAL.warn)
          this.act = null
        }
        break
      }
      case 'sequence': {
        // phase 0 waits for the spike tap (handled in onEDown); phase 1 primes only while E is held, but
        // does NOT cancel on release (the spike tap briefly lifts E) - re-grip to keep priming.
        if (a.phase === 1) {
          if (this.keyE.isDown) a.t += dt
          if (a.t >= a.st.dur) {
            this.applyIntervention('abx')
            this.act = null
          }
        }
        break
      }
    }
  }

  private resolveStopbar(): void {
    const a = this.act
    if (!a) return
    this.act = null
    const g = a.val
    this.fluidBoluses++
    const over = g > STOP_GREEN[1]
    this.fluidRec = Math.min(FLUID_CAP, this.fluidRec + FLUID_PULSE * Phaser.Math.Clamp(g, 0.35, 1))
    this.fluidLoad += over ? 1.8 : 1
    this.flash(BED.x, BED.y - 34, over ? t('sepsis.flashOverload') : t('sepsis.flashFluids'), over ? PAL.bad : PAL.antibody)
  }

  private applyIntervention(kind: TaskKind): void {
    switch (kind) {
      case 'cultures':
        this.culturesDone = true
        if (!this.abxGiven) this.culturesBeforeAbx = true
        Audio.sfx('confirm')
        this.flash(BED.x, BED.y - 34, t('sepsis.flashCultures'), PAL.antigen)
        break
      case 'abx':
        this.abxGiven = true
        this.abxTimeMin = Math.max(1, Math.round(this.elapsedMin()))
        this.abxAt = this.elapsed
        Audio.sfx('bind')
        this.cameras.main.flash(140, 40, 90, 70)
        this.pastBanner.setVisible(false)
        this.flash(BED.x, BED.y - 34, t('sepsis.flashAbx'), PAL.good)
        break
      case 'labs':
        this.labsDone = true
        this.lactate = this.currentLactate()
        Audio.sfx('confirm')
        this.flash(BED.x, BED.y - 34, t('sepsis.flashReassess', { read: this.reassessRead() }), PAL.antigen)
        break
    }
  }

  private reassessRead(): string {
    if (this.lactate >= 4) return t('sepsis.readBp')
    if (this.get('spo2').sev >= 0.4) return t('sepsis.readSpo2')
    if (!this.abxGiven) return t('sepsis.readAbx')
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
      this.updateAction(dt)
      this.moveDoctor()
      this.tickEvents(dt)
      this.stepSim(dt)
    }
    this.renderAll()
  }

  private moveDoctor(): void {
    const b = this.doc.body as Phaser.Physics.Arcade.Body
    b.setVelocity(0)
    if (this.act) {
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
    const shock = !this.abxGiven || this.elapsed - this.abxAt < SHOCK_RESOLVE ? SHOCK_BP : 0

    temp.sev += (BASE.temp * this.infF - (this.abxGiven ? ABX_FEVER : 0)) * dt
    bp.sev += (BASE.bp * this.infF + shock - this.fluidRec - vaso) * dt
    spo2.sev += (BASE.spo2 * this.infF + edema - this.o2Level * O2_REC) * dt
    const hrTarget = Phaser.Math.Clamp(0.1 + 0.5 * bp.sev + 0.45 * temp.sev, 0, 1.2)
    hr.sev += (hrTarget - hr.sev) * Math.min(1, dt * HR_RATE)

    for (const v of this.vitals) v.sev = Phaser.Math.Clamp(v.sev, 0, 1.06)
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

    if (this.bundleComplete() && this.vitals.every((v) => v.sev < STABLE)) {
      this.stableT += dt
      if (this.stableT >= WIN_HOLD) this.win()
    } else {
      this.stableT = 0
    }
  }

  private bundleComplete(): boolean {
    return this.abxGiven && this.culturesDone && this.labsDone && this.fluidBoluses >= 1 && this.o2Level >= 1 && (!this.sawRefractory || this.vasoOn)
  }

  // ---- rendering ----
  private renderAll(): void {
    this.renderMonitor()
    this.renderClock()
    this.renderChecklist()
    this.renderStations()
    this.renderAction()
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
    const near = this.act ? this.act.st : this.nearestStation()
    for (const s of this.stations) {
      s.glow.setStrokeStyle(2, s.color, near === s ? 1 : 0.7)
      let badge = ''
      if (s.kind === 'oxygen' && this.o2Level > 0) badge = this.o2Level >= O2_MAX ? '✓' : `${this.o2Level}`
      else if (s.kind === 'fluids' && this.fluidBoluses > 0) badge = `${this.fluidBoluses}`
      else if (s.kind === 'abx' && this.abxGiven) badge = '✓'
      else if (s.kind === 'cultures' && this.culturesDone) badge = '✓'
      else if (s.kind === 'labs' && this.labsDone) badge = this.lactate >= 4 ? `${this.lactate.toFixed(1)}` : '✓'
      else if (s.kind === 'escalate' && this.vasoOn) badge = '✓'
      s.badge.setText(badge).setColor(css(badge === '✓' ? PAL.good : s.kind === 'labs' && this.lactate >= 4 ? PAL.bad : PAL.cream))
    }
  }

  // A floating panel above the doctor, drawn as the actual INSTRUMENT for each action (a blood-filling
  // syringe, an IV drip chamber, a syringe pump, a vial + primed syringe) so the tools read on screen.
  private renderAction(): void {
    const g = this.actG
    g.clear()
    this.actTxt.setVisible(false)
    this.renderO2Flowmeter()
    const a = this.act
    if (!a) return
    const cx = this.doc.x
    const cy = this.doc.y - CHAR_H + 22
    g.fillStyle(PAL.ink, 0.94).fillRoundedRect(cx - 56, cy - 30, 112, 56, 5)
    g.lineStyle(1.5, a.st.color, 0.85).strokeRoundedRect(cx - 56, cy - 30, 112, 56, 5)

    if (a.st.type === 'steady' || a.st.type === 'hold') {
      // a SYRINGE drawing blood: barrel fills red, plunger tracks it, a needle at the tip
      const bx = cx - 34
      const by = cy + 6
      const bw = 54
      const bh = 14
      const fn = Phaser.Math.Clamp(a.t / a.st.dur, 0, 1)
      g.fillStyle(0xe6edf1, 1).fillRoundedRect(bx, by - bh / 2, bw, bh, 3)
      g.fillStyle(PAL.bad, 0.85).fillRect(bx + 2, by - bh / 2 + 2, (bw - 4) * fn, bh - 4)
      g.fillStyle(PAL.cream, 1).fillRect(bx + 2 + (bw - 6) * fn, by - 7, 4, 14) // plunger
      g.fillStyle(PAL.line, 1).fillRect(bx + bw, by - 2, 3, 4) // hub
      g.lineStyle(2, PAL.line, 1).lineBetween(bx + bw + 3, by, bx + bw + 20, by) // needle
      if (a.st.type === 'steady') {
        // the vein track + the wandering needle-tip you must keep centred
        const tw = 68
        const ty = cy - 16
        g.fillStyle(PAL.panel, 1).fillRect(cx - tw / 2, ty, tw, 4)
        g.fillStyle(PAL.good, 0.5).fillRect(cx - (tw * STEADY_ZONE) / 2, ty, tw * STEADY_ZONE, 4)
        const nx = cx + (a.marker / 2) * tw
        const inz = Math.abs(a.marker) < STEADY_ZONE
        g.fillStyle(inz ? PAL.good : PAL.bad, 1).fillRect(nx - 1.5, ty - 4, 3, 12)
        this.setActTxt(cx, cy - 24, t('sepsis.mSteady'))
      } else {
        this.setActTxt(cx, cy - 22, t('sepsis.mDraw'))
      }
    } else if (a.st.type === 'stopbar') {
      // an IV DRIP CHAMBER filling; a green good-bolus window; a drip at the top
      const tx = cx - 10
      const tw = 20
      const ty = cy - 22
      const th = 44
      const lv = Phaser.Math.Clamp(a.val, 0, 1)
      g.fillStyle(PAL.panel, 1).fillRoundedRect(tx, ty, tw, th, 3)
      g.fillStyle(PAL.good, 0.4).fillRect(tx, ty + th - th * STOP_GREEN[1], tw, th * (STOP_GREEN[1] - STOP_GREEN[0]))
      g.fillStyle(lv > STOP_GREEN[1] ? PAL.bad : PAL.antibody, 0.9).fillRect(tx + 1, ty + th - th * lv, tw - 2, th * lv)
      g.lineStyle(1, PAL.line, 0.8).strokeRoundedRect(tx, ty, tw, th, 3)
      g.fillStyle(PAL.antibody, 1).fillCircle(cx, ty + 6, 2) // a falling drop
      this.setActTxt(cx, cy - 26, t('sepsis.mStop'))
    } else if (a.st.type === 'balance') {
      // a SYRINGE PUMP: the rate needle in its band + the lock-in progress
      const gx = cx - 30
      g.fillStyle(PAL.panel, 1).fillRect(gx, cy - 20, 12, 42)
      g.fillStyle(PAL.good, 0.5).fillRect(gx, cy + 22 - 42 * BAL_BAND[1], 12, 42 * (BAL_BAND[1] - BAL_BAND[0]))
      const ny = cy + 22 - 42 * Phaser.Math.Clamp(a.val, 0, 1)
      g.fillStyle(PAL.cream, 1).fillRect(gx - 3, ny - 2, 18, 4)
      g.fillStyle(PAL.line, 1).fillRect(gx + 28, cy - 20, 8, 42)
      g.fillStyle(PAL.warn, 1).fillRect(gx + 28, cy + 22 - 42 * (a.lockT / BAL_LOCK), 8, 42 * (a.lockT / BAL_LOCK))
      this.setActTxt(cx + 6, cy - 24, t('sepsis.mBalance'))
    } else if (a.st.type === 'sequence') {
      if (a.phase === 0) {
        // a VIAL to spike
        g.fillStyle(0xe6edf1, 1).fillRoundedRect(cx - 7, cy - 4, 14, 24, 2)
        g.fillStyle(PAL.scrub, 0.6).fillRect(cx - 6, cy + 6, 12, 12)
        g.fillStyle(PAL.line, 1).fillRect(cx - 4, cy - 8, 8, 4) // cap
        this.setActTxt(cx, cy - 22, t('sepsis.mSpike'))
      } else {
        // priming syringe
        const bx = cx - 30
        const by = cy + 6
        const bw = 50
        const bh = 13
        const fn = Phaser.Math.Clamp(a.t / a.st.dur, 0, 1)
        g.fillStyle(0xe6edf1, 1).fillRoundedRect(bx, by - bh / 2, bw, bh, 3)
        g.fillStyle(PAL.scrub, 0.85).fillRect(bx + 2, by - bh / 2 + 2, (bw - 4) * fn, bh - 4)
        g.fillStyle(PAL.cream, 1).fillRect(bx + 2 + (bw - 6) * fn, by - 7, 4, 14)
        g.lineStyle(2, PAL.line, 1).lineBetween(bx + bw, by, bx + bw + 18, by)
        this.setActTxt(cx, cy - 22, t('sepsis.mPrime'))
      }
    }
  }

  // Persistent little flowmeter by the O2 tank: a ball that rises with the flow level.
  private renderO2Flowmeter(): void {
    const s = this.stations.find((st) => st.kind === 'oxygen')
    const g = this.o2G
    g.clear()
    if (!s) return
    const x = s.x + 24
    const yb = s.y + 6
    const h = 30
    g.fillStyle(PAL.ink, 0.85).fillRoundedRect(x - 5, yb - h, 10, h, 3)
    g.lineStyle(1, PAL.line, 0.8).strokeRoundedRect(x - 5, yb - h, 10, h, 3)
    const lvl = this.o2Level / O2_MAX
    g.fillStyle(this.o2Level > 0 ? PAL.antigen : PAL.muted, 1).fillCircle(x, yb - 4 - (h - 8) * lvl, 3)
  }

  private setActTxt(x: number, y: number, s: string): void {
    this.actTxt.setText(s).setPosition(x, y).setVisible(true)
  }

  private renderArun(): void {
    const worst = Phaser.Math.Clamp(Math.max(...this.vitals.map((v) => v.sev)), 0, 1)
    if (this.arunSprite) {
      // Flush him feverish: a warm-red multiply tint that deepens as the worst vital worsens.
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.IntegerToColor(0xffffff),
        Phaser.Display.Color.IntegerToColor(0xff8a72),
        100,
        Math.round(worst * 80),
      )
      this.arunSprite.setTint(Phaser.Display.Color.GetColor(c.r, c.g, c.b))
      return
    }
    const c = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.IntegerToColor(0xd9a679),
      Phaser.Display.Color.IntegerToColor(0xd85a4a),
      100,
      Math.round(worst * 70),
    )
    this.arunHead.setFillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b))
  }

  private renderPrompt(): void {
    if (this.done) return void this.promptTxt.setText('')
    if (this.act) return void this.promptTxt.setText('')
    const near = this.nearestStation()
    if (!near) return void this.promptTxt.setText(t('sepsis.moveHint')).setColor(css(PAL.muted))
    this.promptTxt.setText(t('sepsis.actHint', { verb: this.verbFor(near.type), item: this.stationLabel(near.kind) })).setColor(css(PAL.cream))
  }

  private verbFor(type: ActType): string {
    switch (type) {
      case 'tap': return t('sepsis.verbTap')
      case 'stopbar': return t('sepsis.verbStop')
      case 'balance': return t('sepsis.verbBalance')
      case 'steady': return t('sepsis.verbSteady')
      case 'sequence': return t('sepsis.verbSequence')
      default: return t('sepsis.verbHold')
    }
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
