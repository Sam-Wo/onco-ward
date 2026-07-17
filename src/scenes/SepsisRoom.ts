// Febrile-neutropenic sepsis EMERGENCY - TRIAGE prototype. Arun spiked a fever after his chemo ->
// febrile neutropenia. You RUN a resus room. The earlier build turned each bundle step into a fiddly
// dexterity minigame; this version moves the difficulty from your FINGERS to your JUDGEMENT. Every action
// is a single confident press. The GAME is reading the monitor and sequencing under the door-to-abx clock:
//   - ANTIBIOTICS fast - the infection ramps every minute you wait (door-to-needle is the whole lesson).
//   - CULTURES before antibiotics if you can - a quick draw, but the clock is ticking.
//   - FLUIDS raise the pressure, but over-bolus floods the lungs and drops the sats -> switch to pressors.
//   - PRESSORS only once fluid-refractory (locked until then).
//   WIN: the bundle in, on time and in order, with every vital held. LOSE: a vital hits shock.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { howToCard } from '../ui/howto'
import { type LaunchData, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { Audio } from '../systems/audio'
import { t } from '../i18n'

type VKey = 'temp' | 'hr' | 'bp' | 'spo2'
type Kind = 'cultures' | 'abx' | 'fluids' | 'oxygen' | 'pressors'

// ---- tuning (severity normalized 0 = healthy .. 1 = septic shock) ----
const MIN_PER_SEC = 0.5
const START: Record<VKey, number> = { temp: 0.3, hr: 0.28, bp: 0.34, spo2: 0.24 }
const DET: Record<'temp' | 'bp' | 'spo2', number> = { temp: 0.011, bp: 0.013, spo2: 0.01 } // base drift * infF

// infection factor: climbs every game-minute until antibiotics, then decays. This IS door-to-needle.
const INF_RAMP = 0.02
const INF_MAX = 2.4
const INF_FLOOR = 0.15
const ABX_CLEAR = 0.5 // infF decays this /s once abx are in
const ABX_FEVER = 0.05 // extra cooling of the temperature once abx are in
const ABX_STEP = 0.06 // immediate relief on giving abx

const SHOCK_BP = 0.02 // extra distributive BP hit until abx take hold
const SHOCK_RESOLVE = 6 // s after abx before that shock term fades

const FLUID_STEP = 0.075 // immediate BP improvement per bolus
const FLUID_PULSE = 0.14 // sustained BP support a bolus adds (decays)
const FLUID_CAP = 0.22
const FLUID_TAU = 3.5
const OVERLOAD_KNEE = 2.5 // boluses of load before the lungs start to flood
const OVERLOAD_RATE = 0.022
const LOAD_DECAY = 0.05

const O2_STEP = 0.07 // immediate sats improvement per step up
const O2_REC = 0.055 // sustained sats support per level
const O2_MAX = 3

const VASO_BP = 0.11 // pressors hold the pressure (rate subtracted)
const VASO_STEP = 0.07 // immediate BP bump on starting pressors
const REFRACTORY_SEV = 0.48 // BP still this bad after >=2 boluses -> refractory -> pressors unlock

const HR_RATE = 1.0
const CRIT = 0.66
const STABLE = 0.2
const WIN_HOLD = 1.0

// ---- movement / interaction ----
const CHAR_H = 150
const SPEED = 235
const REACH = 84
// how long each action freezes the doctor (a short "procedure"); 0 = instant tap.
const CAST: Record<Kind, number> = { cultures: 0.6, abx: 0.7, fluids: 0, oxygen: 0, pressors: 0.6 }

const BED = { x: 528, y: 232 }
const MON = { x: 748, y: 384, w: 200, h: 150 }
const FLOOR = { x: 100, y: 258, w: 770, h: 248 }

interface StationSpec {
  kind: Kind
  x: number
  y: number
  icon: string
  color: number
  plateDy: number
}
const STATIONS: StationSpec[] = [
  { kind: 'abx', x: 210, y: 284, icon: '💊', color: PAL.scrub, plateDy: 0 }, // drug cabinet
  { kind: 'cultures', x: 505, y: 342, icon: '🧪', color: PAL.nk, plateDy: 0 }, // bedside draw (+ lactate)
  { kind: 'fluids', x: 640, y: 268, icon: '💧', color: PAL.antibody, plateDy: -22 }, // IV drip stand
  { kind: 'oxygen', x: 716, y: 270, icon: '💨', color: PAL.antigen, plateDy: 0 }, // O2 cylinder
  { kind: 'pressors', x: 245, y: 452, icon: '⚡', color: PAL.bad, plateDy: 0 }, // crash cart
]

interface Vital {
  key: VKey
  name: string
  sev: number
  valueTxt: Phaser.GameObjects.Text
  fill: Phaser.GameObjects.Rectangle
}
interface StationObj extends StationSpec {
  glow: Phaser.GameObjects.Ellipse
  badge: Phaser.GameObjects.Text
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
  private abxGiven = false
  private abxMin = 0
  private abxAt = 0
  private o2Level = 0
  private vasoOn = false
  private sawRefractory = false
  private fluidBoluses = 0
  private fluidRec = 0
  private fluidLoad = 0
  private lactate = 0
  private edemaWarned = false

  private cast: { st: StationObj; t: number; dur: number } | null = null

  private vitals: Vital[] = []
  private stations: StationObj[] = []
  private checkRows: { key: string; txt: Phaser.GameObjects.Text; label: string }[] = []

  private doc!: Phaser.Physics.Arcade.Sprite
  private docScale = 1
  private arunHead!: Phaser.GameObjects.Arc
  private arunSprite?: Phaser.GameObjects.Image
  private arun!: Phaser.GameObjects.Container
  private castG!: Phaser.GameObjects.Graphics

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys
  private keyWASD!: Record<string, Phaser.Input.Keyboard.Key>
  private keyE!: Phaser.Input.Keyboard.Key

  private clockTxt!: Phaser.GameObjects.Text
  private ghFill!: Phaser.GameObjects.Rectangle
  private ghW = 200
  private abxBanner!: Phaser.GameObjects.Text
  private lacTxt!: Phaser.GameObjects.Text
  private promptTxt!: Phaser.GameObjects.Text
  private eventTxt!: Phaser.GameObjects.Text

  constructor() {
    super('SepsisRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    this.playing = false
    this.done = false
    this.elapsed = this.stableT = this.alarmT = 0
    this.infF = 1
    this.culturesDone = this.culturesBeforeAbx = this.abxGiven = this.vasoOn = this.sawRefractory = false
    this.abxMin = this.abxAt = this.o2Level = this.fluidBoluses = 0
    this.fluidRec = this.fluidLoad = this.lactate = 0
    this.edemaWarned = false
    this.cast = null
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
    this.lacTxt = this.add.text(MON.x + MON.w - 10, MON.y + 8, '', { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setOrigin(1, 0).setDepth(21)
    const specs: { key: VKey; name: string }[] = [
      { key: 'temp', name: t('sepsis.vTemp') },
      { key: 'hr', name: t('sepsis.vHr') },
      { key: 'bp', name: t('sepsis.vBp') },
      { key: 'spo2', name: t('sepsis.vSpo2') },
    ]
    const rowH = 30
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i]
      const ry = MON.y + 30 + i * rowH
      this.add.text(MON.x + 10, ry, s.name, { fontFamily: FONT, fontSize: '9.5px', color: css(PAL.muted) }).setDepth(21)
      const valueTxt = this.add.text(MON.x + MON.w - 10, ry - 1, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.good) }).setOrigin(1, 0).setDepth(21)
      this.add.rectangle(MON.x + 10, ry + 17, MON.w - 20, 6, PAL.panel).setOrigin(0, 0.5).setDepth(21).setStrokeStyle(1, PAL.line)
      const fill = this.add.rectangle(MON.x + 10, ry + 17, 0, 6, PAL.good).setOrigin(0, 0.5).setDepth(22)
      this.vitals.push({ key: s.key, name: s.name, sev: START[s.key], valueTxt, fill })
    }
  }

  private buildClockStrip(): void {
    const y = 52
    this.add.rectangle(0, y, 400, 30, PAL.ink, 0.88).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(20)
    label(this, 14, y + 15, t('sepsis.goldenHour'), 10, PAL.warn, 0).setDepth(21)
    this.clockTxt = this.add.text(150, y + 15, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0, 0.5).setDepth(21)
    const bx = 190
    this.add.rectangle(bx, y + 15, this.ghW, 12, PAL.panel).setOrigin(0, 0.5).setStrokeStyle(1, PAL.line).setDepth(21)
    this.ghFill = this.add.rectangle(bx, y + 15, 0, 12, PAL.warn).setOrigin(0, 0.5).setDepth(22)
    // the door-to-antibiotic banner - the star teaching cue, impossible to miss
    this.abxBanner = this.add.text(GAME_W / 2, 98, '', { fontFamily: FONT, fontSize: '15px', color: css(PAL.bad), fontStyle: 'bold', backgroundColor: css(PAL.ink) }).setOrigin(0.5).setPadding(8, 3, 8, 3).setDepth(30)
  }

  private buildChecklist(): void {
    const x = 14
    const y = 118
    this.add.rectangle(x, y, 176, 120, PAL.ink, 0.82).setOrigin(0).setDepth(20).setStrokeStyle(1, PAL.line)
    label(this, x + 10, y + 12, t('sepsis.sixTitle'), 10, PAL.antigen, 0).setDepth(21)
    const items: [string, string][] = [
      ['cultures', t('sepsis.sixCultures')],
      ['abx', t('sepsis.sixAbx')],
      ['fluids', t('sepsis.sixFluids')],
      ['oxygen', t('sepsis.sixOxygen')],
      ['pressors', t('sepsis.sixPressors')],
    ]
    items.forEach(([key, lbl], i) => {
      const txt = this.add.text(x + 10, y + 32 + i * 16, `○  ${lbl}`, { fontFamily: FONT, fontSize: '10.5px', color: css(PAL.muted) }).setDepth(21)
      this.checkRows.push({ key, txt, label: lbl })
    })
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
      const badge = this.add.text(s.x + 30, s.y - 4, '', { fontFamily: FONT, fontSize: '11px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(7)
      this.stations.push({ ...s, glow, badge })
    }
  }

  private stationLabel(kind: Kind): string {
    switch (kind) {
      case 'cultures': return t('sepsis.actCultures')
      case 'abx': return t('sepsis.actAbx')
      case 'fluids': return t('sepsis.actFluids')
      case 'oxygen': return t('sepsis.actOxygen')
      case 'pressors': return t('sepsis.actEscalate')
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
    this.castG = this.add.graphics().setDepth(25)
  }

  private buildColliders(): void {
    const boxes: [number, number, number, number][] = [
      [534, 300, 120, 100], // Arun's bed (foot open for the bedside draw)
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
    this.eventTxt = this.add.text(GAME_W / 2, 78, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.warn), fontStyle: 'bold' }).setOrigin(0.5).setDepth(30)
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

  // returns null if it can be done, or a short reason it can't
  private blockedReason(kind: Kind): string | null {
    if (kind === 'abx' && this.abxGiven) return t('sepsis.pDone')
    if (kind === 'cultures' && this.culturesDone) return t('sepsis.pDone')
    if (kind === 'oxygen' && this.o2Level >= O2_MAX) return t('sepsis.pDone')
    if (kind === 'pressors' && this.vasoOn) return t('sepsis.pDone')
    if (kind === 'pressors' && !this.sawRefractory) return t('sepsis.pLockFluids') // escalate only when fluid-refractory
    return null
  }

  private onEDown(): void {
    if (!this.playing || this.done || this.cast) return
    const near = this.nearestStation()
    if (!near) return
    const reason = this.blockedReason(near.kind)
    if (reason) return void this.flash(this.doc.x, this.doc.y - 66, reason, PAL.muted)
    if (CAST[near.kind] <= 0) {
      this.applyIntervention(near.kind) // instant tap (fluids / oxygen)
    } else {
      this.cast = { st: near, t: 0, dur: CAST[near.kind] } // short procedure - freezes the doctor
      Audio.sfx('hover')
    }
  }

  // ---- interventions (each an immediate, visible "thunk" on the relevant vital) ----
  private applyIntervention(kind: Kind): void {
    const bp = this.get('bp')
    const spo2 = this.get('spo2')
    const temp = this.get('temp')
    switch (kind) {
      case 'cultures':
        this.culturesDone = true
        if (!this.abxGiven) this.culturesBeforeAbx = true
        this.lactate = this.currentLactate()
        Audio.sfx('confirm')
        this.flash(BED.x, BED.y - 34, t('sepsis.flashCultures'), PAL.antigen)
        break
      case 'abx':
        this.abxGiven = true
        this.abxAt = this.elapsed
        this.abxMin = Math.max(1, Math.round(this.elapsedMin()))
        temp.sev = Math.max(0, temp.sev - ABX_STEP)
        Audio.sfx('bind')
        this.cameras.main.flash(140, 40, 90, 70)
        this.flash(BED.x, BED.y - 34, t('sepsis.flashAbx'), PAL.good)
        break
      case 'fluids': {
        this.fluidBoluses++
        bp.sev = Math.max(0, bp.sev - FLUID_STEP)
        this.fluidRec = Math.min(FLUID_CAP, this.fluidRec + FLUID_PULSE)
        this.fluidLoad += 1
        const over = this.fluidLoad > OVERLOAD_KNEE
        Audio.sfx('click')
        this.flash(BED.x, BED.y - 34, over ? t('sepsis.flashOverload') : t('sepsis.flashFluids'), over ? PAL.bad : PAL.antibody)
        break
      }
      case 'oxygen':
        this.o2Level = Math.min(O2_MAX, this.o2Level + 1)
        spo2.sev = Math.max(0, spo2.sev - O2_STEP)
        Audio.sfx('click')
        this.flash(BED.x, BED.y - 34, t('sepsis.flashOxygen'), PAL.antibody)
        break
      case 'pressors':
        this.vasoOn = true
        bp.sev = Math.max(0, bp.sev - VASO_STEP)
        Audio.sfx('confirm')
        this.flash(BED.x, BED.y - 34, t('sepsis.flashEscalate'), PAL.warn)
        break
    }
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
      this.updateCast(dt)
      this.moveDoctor()
      this.stepSim(dt)
    }
    this.renderAll()
  }

  private updateCast(dt: number): void {
    const c = this.cast
    if (!c) return
    c.t += dt
    if (c.t >= c.dur) {
      this.applyIntervention(c.st.kind)
      this.cast = null
    }
  }

  private moveDoctor(): void {
    const b = this.doc.body as Phaser.Physics.Arcade.Body
    b.setVelocity(0)
    if (this.cast) {
      // frozen mid-procedure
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

  private stepSim(dt: number): void {
    // infection factor: climbs while abx are not in (door-to-needle), then decays once they are
    if (this.abxGiven) this.infF = Math.max(INF_FLOOR, this.infF - ABX_CLEAR * dt)
    else this.infF = Math.min(INF_MAX, 1 + INF_RAMP * this.elapsedMin())

    this.fluidRec = this.fluidRec > 0.0005 ? this.fluidRec * Math.exp(-dt / FLUID_TAU) : 0
    this.fluidLoad = Math.max(0, this.fluidLoad - LOAD_DECAY * dt)

    const temp = this.get('temp')
    const bp = this.get('bp')
    const spo2 = this.get('spo2')
    const hr = this.get('hr')

    const edema = Math.max(0, this.fluidLoad - OVERLOAD_KNEE) * OVERLOAD_RATE * Math.max(0.3, 1 - this.o2Level * 0.25)
    const vaso = this.vasoOn ? VASO_BP * (this.fluidBoluses >= 2 ? 1 : 0.5) : 0
    const shock = !this.abxGiven || this.elapsed - this.abxAt < SHOCK_RESOLVE ? SHOCK_BP : 0

    temp.sev += (DET.temp * this.infF - (this.abxGiven ? ABX_FEVER : 0)) * dt
    bp.sev += (DET.bp * this.infF + shock - this.fluidRec - vaso) * dt
    spo2.sev += (DET.spo2 * this.infF + edema - this.o2Level * O2_REC) * dt
    const hrTarget = Phaser.Math.Clamp(0.1 + 0.5 * bp.sev + 0.45 * temp.sev, 0, 1.2)
    hr.sev += (hrTarget - hr.sev) * Math.min(1, dt * HR_RATE)

    for (const v of this.vitals) v.sev = Phaser.Math.Clamp(v.sev, 0, 1.06)
    if (bp.sev >= REFRACTORY_SEV && this.fluidBoluses >= 2 && !this.vasoOn) this.sawRefractory = true
    this.lactate = this.currentLactate()

    // legible fluid-overload warning (the trade-off you must feel)
    const overloaded = this.fluidLoad > OVERLOAD_KNEE + 0.5
    if (overloaded && !this.edemaWarned) {
      this.edemaWarned = true
      this.eventTxt.setText(t('sepsis.pEdema'))
      Audio.sfx('alarm')
    } else if (!overloaded && this.edemaWarned) {
      this.edemaWarned = false
      this.eventTxt.setText('')
    }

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
    return this.abxGiven && this.culturesDone && this.fluidBoluses >= 1 && this.o2Level >= 1 && (!this.sawRefractory || this.vasoOn)
  }

  // ---- rendering ----
  private renderAll(): void {
    this.renderMonitor()
    this.renderClock()
    this.renderChecklist()
    this.renderStations()
    this.renderCast()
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
    this.lacTxt.setText(t('sepsis.pLac', { v: this.lactate.toFixed(1) })).setColor(css(this.lactate >= 4 ? PAL.bad : this.lactate >= 2 ? PAL.warn : PAL.muted))
  }

  private renderClock(): void {
    const min = Math.floor(this.elapsedMin())
    this.clockTxt.setText(t('sepsis.minLabel', { min }))
    this.ghFill.width = Phaser.Math.Clamp(this.elapsedMin() / 60, 0, 1) * this.ghW
    this.ghFill.setFillStyle(this.elapsedMin() >= 60 ? PAL.bad : this.elapsedMin() >= 45 ? PAL.warn : PAL.good)
    // the door-to-antibiotic banner
    if (this.abxGiven) {
      this.abxBanner.setText(t('sepsis.pAbxDone', { min: this.abxMin })).setColor(css(PAL.good)).setAlpha(1)
    } else {
      const urgent = this.elapsedMin() >= 20
      const pulse = urgent ? 0.55 + 0.45 * Math.abs(Math.sin(this.time.now / 200)) : 1
      this.abxBanner.setText(t('sepsis.pAbxWait', { min })).setColor(css(urgent ? PAL.bad : PAL.warn)).setAlpha(pulse)
    }
  }

  private renderChecklist(): void {
    const st: Record<string, { done: boolean; needed: boolean }> = {
      cultures: { done: this.culturesDone, needed: true },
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

  private renderStations(): void {
    const near = this.cast ? this.cast.st : this.nearestStation()
    for (const s of this.stations) {
      const locked = s.kind === 'pressors' && !this.sawRefractory && !this.vasoOn
      s.glow.setStrokeStyle(2, locked ? PAL.muted : s.color, near === s ? 1 : 0.7)
      s.glow.setAlpha(locked ? 0.5 : 1)
      let badge = ''
      let col: number = PAL.cream
      if (s.kind === 'oxygen' && this.o2Level > 0) { badge = this.o2Level >= O2_MAX ? '✓' : `${this.o2Level}`; col = this.o2Level >= O2_MAX ? PAL.good : PAL.cream }
      else if (s.kind === 'fluids' && this.fluidBoluses > 0) { badge = `${this.fluidBoluses}`; col = this.fluidLoad > OVERLOAD_KNEE ? PAL.bad : PAL.cream }
      else if (s.kind === 'abx' && this.abxGiven) { badge = '✓'; col = PAL.good }
      else if (s.kind === 'cultures' && this.culturesDone) { badge = '✓'; col = PAL.good }
      else if (s.kind === 'pressors' && this.vasoOn) { badge = '✓'; col = PAL.good }
      else if (locked) { badge = '🔒'; col = PAL.muted }
      s.badge.setText(badge).setColor(css(col))
    }
  }

  // a simple cast bar above the doctor while a procedure runs
  private renderCast(): void {
    const g = this.castG
    g.clear()
    const c = this.cast
    if (!c) return
    const cx = this.doc.x
    const cy = this.doc.y - CHAR_H + 30
    const w = 92
    g.fillStyle(PAL.ink, 0.94).fillRoundedRect(cx - w / 2 - 4, cy - 20, w + 8, 34, 5)
    g.lineStyle(1.5, c.st.color, 0.9).strokeRoundedRect(cx - w / 2 - 4, cy - 20, w + 8, 34, 5)
    g.fillStyle(PAL.panel, 1).fillRoundedRect(cx - w / 2, cy + 2, w, 8, 3)
    g.fillStyle(c.st.color, 1).fillRoundedRect(cx - w / 2, cy + 2, w * Phaser.Math.Clamp(c.t / c.dur, 0, 1), 8, 3)
  }

  private renderArun(): void {
    const worst = Phaser.Math.Clamp(Math.max(...this.vitals.map((v) => v.sev)), 0, 1)
    if (this.arunSprite) {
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
    if (this.done || this.cast) return void this.promptTxt.setText('')
    const near = this.nearestStation()
    if (!near) return void this.promptTxt.setText(t('sepsis.moveHint')).setColor(css(PAL.muted))
    const reason = this.blockedReason(near.kind)
    if (reason) return void this.promptTxt.setText(`${this.stationLabel(near.kind)}  ·  ${reason}`).setColor(css(PAL.muted))
    this.promptTxt.setText(t('sepsis.pAct', { item: this.stationLabel(near.kind) })).setColor(css(PAL.cream))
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
    const body = this.add.text(0, -76, t('sepsis.winBody', { min: this.abxMin }), { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 606 }, lineSpacing: 5 }).setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, { x: GAME_W / 2, y: GAME_H / 2 + 130, w: 240, h: 46, label: exitLabel(this.launch), color: PAL.scrub, textColor: PAL.ink, onClick: () => leaveRoom(this, this.launch, t('sepsis.flashWin', { min: this.abxMin })) }).setDepth(62)
  }

  private lose(culprit: Vital): void {
    if (this.done) return
    this.done = true
    this.playing = false
    Audio.sfx('lose')
    const body = this.abxGiven ? t('sepsis.loseLate', { min: this.abxMin, vital: culprit.name.toLowerCase() }) : t('sepsis.loseNoAbx', { vital: culprit.name.toLowerCase() })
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
