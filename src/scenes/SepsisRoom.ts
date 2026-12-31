// Febrile-neutropenic sepsis EMERGENCY - TRIAGE prototype. Arun spiked a fever after his chemo ->
// febrile neutropenia. You RUN a resus room. Difficulty lives in your JUDGEMENT, not your fingers: every
// action is a single confident press. The shape is the real Sepsis Six - TAKE 3, then GIVE 3:
//   TAKE (recognise): draw CULTURES + LACTATE. The lactate reveals how deep the shock is - the "oh no"
//     moment - and unlocks the bundle. Antibiotics stay locked until cultures are down (cultures-before-abx).
//   GIVE (resuscitate): OXYGEN, ANTIBIOTICS (fast - the infection ramps every minute you wait), FLUIDS
//     (raise the pressure, but over-bolus floods the lungs), PRESSORS (locked until fluid-refractory).
//   The infection is the engine: even after antibiotics it takes ~20s to wrestle down, so you must HOLD him
//   together - fluids/O2/pressors buy time - while they catch up. WIN: bundle in, on time, vitals held.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { howToCard, coachCallout } from '../ui/howto'
import { type LaunchData, leaveRoom, exitLabel, paceScale, renderLoseActions } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { isTouch, onTap, tapMarker, VirtualStick, HoldButton } from '../ui/touch'
import { Audio } from '../systems/audio'
import { t } from '../i18n'

type VKey = 'temp' | 'hr' | 'bp' | 'spo2'
type Kind = 'cultures' | 'lactate' | 'abx' | 'fluids' | 'oxygen' | 'pressors'

// ---- tuning (severity normalized 0 = healthy .. 1 = septic shock) ----
// The urgency is a tug-of-war: while the infection is loose, BP and sats keep CRASHING and your
// fluids/O2/pressors are a HOLDING action. Antibiotics are the only real fix, but take ~20s to bite - so
// after giving them you keep him alive until they catch up. He presents febrile + tachycardic; the
// pressure and sats decompensate as it unfolds.
const MIN_PER_SEC = 0.5
const START: Record<VKey, number> = { temp: 0.44, hr: 0.42, bp: 0.3, spo2: 0.22 }
const DET: Record<'temp' | 'bp' | 'spo2', number> = { temp: 0.006, bp: 0.024, spo2: 0.016 } // base drift * infF; BP + sats are the killers

// infection factor: climbs every game-minute until antibiotics, then decays SLOWLY once they are in
const INF_RAMP = 0.024
const INF_MAX = 2.8
const INF_FLOOR = 0.15
const ABX_CLEAR = 0.055 // slow: abx take ~20s to wrestle the infection down (you hold him meanwhile)
const ABX_FEVER = 0.032 // the fever breaks gradually as they work
const ABX_STEP = 0.035 // modest immediate relief on giving abx

const FLUID_STEP = 0.05 // immediate BP bump per bolus
const FLUID_PULSE = 0.11 // sustained BP support a bolus adds...
const FLUID_CAP = 0.16
const FLUID_TAU = 2.6 // ...that fades in a few seconds -> re-dose or escalate
const OVERLOAD_KNEE = 2.0 // the 3rd bolus starts flooding the lungs
const OVERLOAD_RATE = 0.03
const LOAD_DECAY = 0.045

const O2_STEP = 0.05 // immediate sats bump per step up
const O2_REC = 0.05 // sustained sats support per level
const O2_MAX = 3

const VASO_BP = 0.16 // pressors are the DURABLE BP fix (strong, persistent) - the answer once fluid-refractory
const VASO_STEP = 0.06 // immediate BP bump on starting pressors
const REFRACTORY_SEV = 0.45 // BP still this bad after >=2 boluses -> refractory -> pressors unlock

const HR_RATE = 1.2
const CRIT = 0.62
const STABLE = 0.2
const WIN_HOLD = 1.5 // hold him steady a beat to prove you have control

// ---- movement / interaction ----
const CHAR_H = 150
const SPEED = 235
const REACH = 84
// 4-direction sprite (matches the Hub cast): idle = the legs-together PASS frame of each row.
type Facing = 'down' | 'left' | 'right' | 'up'
const DIR_IDLE: Record<Facing, number> = { down: 1, left: 5, right: 9, up: 13 }
// HOLD E for a few seconds to perform most actions (releasing early cancels) - it commits you and freezes
// the doctor while the vitals slide. Oxygen is a quick tap (0 = instant) since you step it up repeatedly.
const CAST: Record<Kind, number> = { cultures: 2.0, lactate: 2.0, abx: 2.2, fluids: 1.3, oxygen: 0, pressors: 2.0 }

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
  { kind: 'cultures', x: 505, y: 342, icon: '🧪', color: PAL.nk, plateDy: 0 }, // bedside - TAKE
  { kind: 'lactate', x: 790, y: 268, icon: '🩸', color: PAL.warn, plateDy: -22 }, // supply trolley - TAKE
  { kind: 'abx', x: 236, y: 312, icon: '💊', color: PAL.scrub, plateDy: 0 }, // drug cabinet - GIVE
  { kind: 'fluids', x: 640, y: 268, icon: '💧', color: PAL.antibody, plateDy: -22 }, // IV drip stand - GIVE
  { kind: 'oxygen', x: 716, y: 270, icon: '💨', color: PAL.antigen, plateDy: 0 }, // O2 cylinder - GIVE
  { kind: 'pressors', x: 245, y: 452, icon: '⚡', color: PAL.bad, plateDy: 0 }, // crash cart - GIVE (gated)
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
  private lactateDone = false
  private recognised = false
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
  private bpAlerted = false
  private spo2Alerted = false

  private cast: { st: StationObj; t: number; dur: number; auto?: boolean } | null = null
  private walkGoal: { st?: StationObj; x: number; y: number; stallT: number; bestD: number } | null = null
  private docShadow!: Phaser.GameObjects.Ellipse
  private dismissCoach?: () => void

  private vitals: Vital[] = []
  private stations: StationObj[] = []
  private checkRows: { key: string; txt: Phaser.GameObjects.Text; label: string }[] = []

  private doc!: Phaser.Physics.Arcade.Sprite
  private docScale = 1
  private facing: Facing = 'down' // current heading, drives which _dir row plays
  private arunHead!: Phaser.GameObjects.Arc
  private arunSprite?: Phaser.GameObjects.Image
  private arun!: Phaser.GameObjects.Container
  private castG!: Phaser.GameObjects.Graphics

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys
  private keyWASD!: Record<string, Phaser.Input.Keyboard.Key>
  private keyE!: Phaser.Input.Keyboard.Key
  // Touch: a floating left-thumb stick to walk and a round ACT button (held = holding E). Desktop: unset.
  private touch = false
  private stick?: VirtualStick
  private actBtn?: HoldButton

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
    this.culturesDone = this.culturesBeforeAbx = this.lactateDone = this.recognised = false
    this.abxGiven = this.vasoOn = this.sawRefractory = false
    this.abxMin = this.abxAt = this.o2Level = this.fluidBoluses = 0
    this.fluidRec = this.fluidLoad = this.lactate = 0
    this.edemaWarned = this.bpAlerted = this.spo2Alerted = false
    this.cast = null
    this.walkGoal = null
    this.dismissCoach = undefined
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

    this.add.rectangle(466, 25, 520, 44, PAL.ink, 0.88).setStrokeStyle(1, PAL.line).setDepth(29)
    label(this, 466, 15, t('sepsis.title'), 15.5, PAL.bad).setDepth(30)
    this.add
      .text(466, 34, t('sepsis.subtitle'), {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#c9d4e2',
        align: 'center',
        wordWrap: { width: 500 },
      })
      .setOrigin(0.5)
      .setDepth(30)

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
    Audio.music('urgent') // fast, tense bed + a driving heartbeat while the resus is live
    const cult = this.stations.find((s) => s.kind === 'cultures')
    if (cult) {
      this.dismissCoach = coachCallout(this, {
        text: t('coach.sepsis'),
        x: 472,
        y: 486,
        ringX: cult.x,
        ringY: cult.y + 4,
        ringR: 22,
        arrowBelow: true,
        accent: PAL.nk,
      })
    }
  }

  private buildArun(): void {
    const c = this.add.container(BED.x, BED.y).setDepth(4)
    if (this.textures.exists('arun_bed')) {
      const spr = this.add.image(6, -5, 'arun_bed').setDisplaySize(128, 175)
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
    // the door-to-antibiotic banner - the star teaching cue
    this.abxBanner = this.add.text(GAME_W / 2, 96, '', { fontFamily: FONT, fontSize: '15px', color: css(PAL.bad), fontStyle: 'bold', backgroundColor: css(PAL.ink) }).setOrigin(0.5).setPadding(8, 3, 8, 3).setDepth(30)
  }

  private buildChecklist(): void {
    const x = 14
    const y = 92
    const w = 196
    this.add.rectangle(x, y, w, 166, PAL.ink, 0.9).setOrigin(0).setDepth(20).setStrokeStyle(1, PAL.line)
    label(this, x + 10, y + 12, t('sepsis.sixTitle'), 10, PAL.antigen, 0).setDepth(21)
    // TAKE 3 -> GIVE 3, the real Sepsis Six order
    label(this, x + 10, y + 32, t('sepsis.takeHdr'), 8.5, PAL.muted, 0).setDepth(21)
    label(this, x + 10, y + 92, t('sepsis.giveHdr'), 8.5, PAL.muted, 0).setDepth(21)
    const groups: [number, [string, string][]][] = [
      [y + 46, [['cultures', t('sepsis.sixCultures')], ['lactate', t('sepsis.sixLactate')]]],
      [y + 106, [['oxygen', t('sepsis.sixOxygen')], ['abx', t('sepsis.sixAbx')], ['fluids', t('sepsis.sixFluids')], ['pressors', t('sepsis.sixPressors')]]],
    ]
    for (const [gy, items] of groups) {
      items.forEach(([key, lbl], i) => {
        const txt = this.add.text(x + 14, gy + i * 15, `○  ${lbl}`, { fontFamily: FONT, fontSize: '9.5px', color: css(PAL.cream) }).setDepth(21)
        this.checkRows.push({ key, txt, label: lbl })
      })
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
      const badge = this.add.text(s.x + 30, s.y - 4, '', { fontFamily: FONT, fontSize: '11px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(7)
      const stObj: StationObj = { ...s, glow, badge }
      // Point-and-click friendly: clicking any station pad or nameplate rushes the doctor over and performs it.
      for (const hit of [glow, bg]) {
        hit.setInteractive({ useHandCursor: true })
        hit.on('pointerdown', () => this.onStationClick(stObj))
      }
      this.stations.push(stObj)
    }
  }

  private stationLabel(kind: Kind): string {
    switch (kind) {
      case 'cultures': return t('sepsis.actCultures')
      case 'lactate': return t('sepsis.actLabs')
      case 'abx': return t('sepsis.actAbx')
      case 'fluids': return t('sepsis.actFluids')
      case 'oxygen': return t('sepsis.actOxygen')
      case 'pressors': return t('sepsis.actEscalate')
    }
  }

  private buildDoctor(): void {
    // Prefer the 128px 4-direction sheet (the current cast); fall back to the legacy single-facing walk
    // sheet, then a static frame - so the doctor matches the Hub/ward everywhere.
    const hasDir = this.textures.exists('player_dir')
    const animated = !hasDir && this.anims.exists('player_walk')
    const tex = hasDir ? 'player_dir' : animated ? 'player_walk' : 'player'
    this.docShadow = this.add.ellipse(430, 452 + 56, 46, 14, 0x060b16, 0.35).setDepth(9)
    this.doc = this.physics.add.sprite(430, 452, tex, hasDir ? DIR_IDLE.down : 0).setDepth(10)
    this.facing = 'down'
    this.docScale = CHAR_H / this.doc.height
    this.doc.setScale(this.docScale)
    this.doc.setCollideWorldBounds(true)
    const body = this.doc.body as Phaser.Physics.Arcade.Body
    if (hasDir) body.setSize(44, 32).setOffset(42, 88)
    else if (animated) body.setSize(22, 16).setOffset(21, 44)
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

    this.touch = isTouch()
    this.stick = undefined
    this.actBtn = undefined
    if (this.touch) {
      // Depth 50: over the room's own UI (<= 47), under the end cards (60) and the exit hatch (600).
      // The ACT button sits bottom-right, just left of the vitals monitor, under the right thumb.
      const live = (): boolean => this.playing && !this.done
      this.stick = new VirtualStick(this, { zone: 0.4, depth: 50, enabled: live, ghost: { x: 96, y: GAME_H - 96 } })
      this.actBtn = new HoldButton(this, { x: MON.x - 62, y: GAME_H - 62, r: 46, label: t('touch.act'), color: PAL.good, depth: 50, onPress: () => this.onEDown() })
    }
    // Universal click/tap-to-move: clicking near a station rushes over and triggers it; clicking open floor moves there.
    onTap(
      this,
      (x, y) => {
        if (!this.playing || this.done) return
        let hitSt: StationObj | null = null
        let best = 64
        for (const s of this.stations) {
          const d = Phaser.Math.Distance.Between(x, y, s.x, s.y - 10)
          if (d < best) {
            best = d
            hitSt = s
          }
        }
        if (hitSt) this.onStationClick(hitSt)
        else {
          if (this.cast?.auto) this.cast = null
          this.walkGoal = { x: Phaser.Math.Clamp(x, FLOOR.x + 26, FLOOR.x + FLOOR.w - 26), y: Phaser.Math.Clamp(y, FLOOR.y + 10, FLOOR.y + FLOOR.h - 26), stallT: 0, bestD: Infinity }
          tapMarker(this, x, y)
        }
      },
      { canTap: () => this.playing && !this.done },
    )
  }

  private onStationClick(st: StationObj): void {
    if (!this.playing || this.done) return
    Audio.unlock()
    // Clicking a different station cancels an auto-cast in progress so the player can redirect immediately.
    if (this.cast) {
      if (this.cast.st === st) return
      if (this.cast.auto) this.cast = null
      else return
    }
    if (Phaser.Math.Distance.Between(this.doc.x, this.doc.y, st.x, st.y) < REACH) {
      this.walkGoal = null
      this.triggerStation(st, true)
      return
    }
    this.walkGoal = { st, x: st.x, y: Math.max(st.y, FLOOR.y + 12), stallT: 0, bestD: Infinity }
  }

  // Held = the E key or (touch) the ACT button.
  private actHeld(): boolean {
    return this.keyE.isDown || !!this.actBtn?.isDown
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

  private isDone(kind: Kind): boolean {
    return (kind === 'abx' && this.abxGiven) || (kind === 'cultures' && this.culturesDone) || (kind === 'lactate' && this.lactateDone) || (kind === 'oxygen' && this.o2Level >= O2_MAX) || (kind === 'pressors' && this.vasoOn)
  }

  // a pre-requisite that blocks the action (not "already done") - drives the 🔒 locks and the "measure first"
  // gate. Cultures/lactate are always open (the TAKE); abx waits on cultures; fluids/pressors wait on
  // recognising the shock (lactate), and pressors additionally on fluid-refractoriness.
  private lockReason(kind: Kind): string | null {
    if (kind === 'abx' && !this.abxGiven && !this.culturesDone) return t('sepsis.pCultFirst')
    if (kind === 'fluids' && !this.recognised) return t('sepsis.pAssess')
    if (kind === 'pressors' && !this.vasoOn && !this.recognised) return t('sepsis.pAssess')
    if (kind === 'pressors' && !this.vasoOn && !this.sawRefractory) return t('sepsis.pLockFluids')
    return null
  }

  private onEDown(): void {
    if (!this.playing || this.done || this.cast) return
    const near = this.nearestStation()
    if (!near) return
    this.walkGoal = null
    this.triggerStation(near, false)
  }

  private triggerStation(near: StationObj, auto: boolean): void {
    if (this.isDone(near.kind)) return void this.flash(this.doc.x, this.doc.y - 66, t('sepsis.pDone'), PAL.muted)
    const lock = this.lockReason(near.kind)
    if (lock) return void this.flash(this.doc.x, this.doc.y - 66, lock, PAL.warn)
    if (CAST[near.kind] <= 0) this.applyIntervention(near.kind)
    else {
      this.cast = { st: near, t: 0, dur: CAST[near.kind], auto }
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
        this.dismissCoach?.()
        this.dismissCoach = undefined
        this.culturesDone = true
        if (!this.abxGiven) this.culturesBeforeAbx = true
        Audio.sfx('confirm')
        this.flash(BED.x, BED.y - 34, t('sepsis.flashCultures'), PAL.antigen)
        break
      case 'lactate':
        this.dismissCoach?.()
        this.dismissCoach = undefined
        this.lactateDone = true
        this.lactate = this.currentLactate()
        this.recognise() // the reveal - unlocks the bundle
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

  // the recognition beat - the lactate comes back and the room realises this is septic shock
  private recognise(): void {
    this.recognised = true
    Audio.sfx('alarm')
    this.cameras.main.flash(200, 90, 20, 20)
    this.flash(BED.x, BED.y - 34, t('sepsis.pLac', { v: this.lactate.toFixed(1) }), PAL.bad)
    const dx = this.lactate >= 4 ? t('sepsis.pShock', { v: this.lactate.toFixed(1) }) : t('sepsis.pSepsis', { v: this.lactate.toFixed(1) })
    const rec = this.add.text(GAME_W / 2, 132, dx, { fontFamily: FONT, fontSize: '20px', color: css(PAL.bad), fontStyle: 'bold', backgroundColor: css(PAL.ink) }).setOrigin(0.5).setPadding(10, 5, 10, 5).setDepth(47)
    this.tweens.add({ targets: rec, alpha: { from: 1, to: 0 }, scale: { from: 1.12, to: 1 }, y: 112, duration: 2200, ease: 'Cubic.out', onComplete: () => rec.destroy() })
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
      this.moveDoctor(dt)
      this.stepSim(dt)
    }
    this.renderAll()
  }

  private updateCast(dt: number): void {
    const c = this.cast
    if (!c) return
    if (!c.auto && !this.actHeld()) {
      // released E/ACT before it finished - the procedure is abandoned
      this.cast = null
      this.flash(this.doc.x, this.doc.y - 66, t('sepsis.interrupted'), PAL.muted)
      return
    }
    c.t += dt
    if (c.t >= c.dur) {
      this.applyIntervention(c.st.kind)
      this.cast = null
    }
  }

  private moveDoctor(dt = 0.016): void {
    const b = this.doc.body as Phaser.Physics.Arcade.Body
    b.setVelocity(0)
    this.docShadow.setPosition(this.doc.x, this.doc.y + 56)
    const left = this.cursors.left.isDown || this.keyWASD.A.isDown
    const right = this.cursors.right.isDown || this.keyWASD.D.isDown
    const up = this.cursors.up.isDown || this.keyWASD.W.isDown
    const down = this.cursors.down.isDown || this.keyWASD.S.isDown
    const keyMoving = left || right || up || down
    const sv = !keyMoving && this.stick ? this.stick.read() : { x: 0, y: 0 }
    const stickMoving = sv.x !== 0 || sv.y !== 0

    // Manual movement cancels an auto-cast or click-walk so the player stays in instant control.
    if ((keyMoving || stickMoving) && this.cast?.auto) this.cast = null
    if (keyMoving || stickMoving) this.walkGoal = null

    if (this.cast) {
      if (this.doc.anims.isPlaying) {
        this.doc.anims.stop()
        this.doc.setFrame(this.textures.exists('player_dir') ? DIR_IDLE[this.facing] : 0)
      }
      return
    }

    if (left) b.setVelocityX(-SPEED)
    else if (right) b.setVelocityX(SPEED)
    if (up) b.setVelocityY(-SPEED)
    else if (down) b.setVelocityY(SPEED)
    if (keyMoving) b.velocity.normalize().scale(SPEED)

    if (stickMoving) {
      b.setVelocity(sv.x * SPEED, sv.y * SPEED)
      this.facing = Math.abs(sv.x) >= Math.abs(sv.y) ? (sv.x < 0 ? 'left' : 'right') : sv.y < 0 ? 'up' : 'down'
    }

    // Click-to-walk steering (detours cleanly below Arun's bed when crossing left<->right high up).
    let clickMoving = false
    if (!keyMoving && !stickMoving && this.walkGoal) {
      const g = this.walkGoal
      if (g.st && Phaser.Math.Distance.Between(this.doc.x, this.doc.y, g.st.x, g.st.y) < REACH - 10) {
        const targetSt = g.st
        this.walkGoal = null
        this.triggerStation(targetSt, true)
      } else {
        let wx = g.x
        let wy = g.y
        const crossingBed = (this.doc.x < 465 && g.x > 465) || (this.doc.x > 605 && g.x < 605)
        if (crossingBed && Math.min(this.doc.y, g.y) < 344) {
          wx = this.doc.x < g.x ? (this.doc.y < 340 ? 450 : 618) : this.doc.y < 340 ? 618 : 450
          wy = 356
        }
        const dx = wx - this.doc.x
        const dy = wy - this.doc.y
        const dist = Math.hypot(dx, dy)
        const goalDist = Math.hypot(g.x - this.doc.x, g.y - this.doc.y)
        if (goalDist < g.bestD - 0.5) {
          g.bestD = goalDist
          g.stallT = 0
        } else {
          g.stallT += dt
        }
        if (goalDist <= 8 || g.stallT > 0.4) {
          const targetSt = g.st
          this.walkGoal = null
          if (targetSt && Phaser.Math.Distance.Between(this.doc.x, this.doc.y, targetSt.x, targetSt.y) < REACH) {
            this.triggerStation(targetSt, true)
          }
        } else if (dist > 1) {
          b.setVelocity((dx / dist) * SPEED, (dy / dist) * SPEED)
          this.facing = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down'
          clickMoving = true
        }
      }
    }

    const moving = keyMoving || stickMoving || clickMoving
    // heading - horizontal wins on a diagonal (reads better while strafing), mirrors the Hub
    if (left) this.facing = 'left'
    else if (right) this.facing = 'right'
    else if (up) this.facing = 'up'
    else if (down) this.facing = 'down'

    if (this.textures.exists('player_dir')) {
      // 4-direction sheet: play the heading's row; hold its idle frame when stopped. No flipX.
      this.doc.setFlipX(false)
      if (moving) this.doc.anims.play(`player_walk_${this.facing}`, true)
      else {
        if (this.doc.anims.isPlaying) this.doc.anims.stop()
        this.doc.setFrame(DIR_IDLE[this.facing])
      }
    } else if (this.anims.exists('player_walk')) {
      // legacy single-facing sheet
      if (right || (stickMoving && this.facing === 'right')) this.doc.setFlipX(false)
      if (left || (stickMoving && this.facing === 'left')) this.doc.setFlipX(true)
      if (moving) this.doc.anims.play('player_walk', true)
      else if (this.doc.anims.isPlaying) {
        this.doc.anims.stop()
        this.doc.setFrame(0)
      }
    }
  }

  private stepSim(dt: number): void {
    // Hold deterioration paused for the first 3.5s until the player makes their first clinical move.
    const pace = !this.culturesDone && !this.lactateDone && this.elapsed < 3.5 ? 0 : paceScale(this.launch)
    // infection factor: climbs while abx are not in (door-to-needle), then decays once they are
    if (this.abxGiven) this.infF = Math.max(INF_FLOOR, this.infF - ABX_CLEAR * dt)
    else this.infF = Math.min(INF_MAX, 1 + INF_RAMP * this.elapsedMin() * pace)

    this.fluidRec = this.fluidRec > 0.0005 ? this.fluidRec * Math.exp(-dt / FLUID_TAU) : 0
    this.fluidLoad = Math.max(0, this.fluidLoad - LOAD_DECAY * dt)

    const temp = this.get('temp')
    const bp = this.get('bp')
    const spo2 = this.get('spo2')
    const hr = this.get('hr')

    const edema = Math.max(0, this.fluidLoad - OVERLOAD_KNEE) * OVERLOAD_RATE * Math.max(0.3, 1 - this.o2Level * 0.25)
    const vaso = this.vasoOn ? VASO_BP * (this.fluidBoluses >= 2 ? 1 : 0.5) : 0

    temp.sev += (DET.temp * this.infF * pace - (this.abxGiven ? ABX_FEVER : 0)) * dt
    bp.sev += (DET.bp * this.infF * pace - this.fluidRec - vaso) * dt
    spo2.sev += (DET.spo2 * this.infF * pace + edema - this.o2Level * O2_REC) * dt
    const hrTarget = Phaser.Math.Clamp(0.1 + 0.5 * bp.sev + 0.45 * temp.sev, 0, 1.2)
    hr.sev += (hrTarget - hr.sev) * Math.min(1, dt * HR_RATE)

    for (const v of this.vitals) v.sev = Phaser.Math.Clamp(v.sev, 0, 1.06)
    if (bp.sev >= REFRACTORY_SEV && this.fluidBoluses >= 2 && !this.vasoOn) this.sawRefractory = true
    if (this.lactateDone) this.lactate = this.currentLactate()

    this.checkAlerts(bp, spo2)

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

  // legible "new threat" callouts + the persistent fluid-overload warning
  private checkAlerts(bp: Vital, spo2: Vital): void {
    const overloaded = this.fluidLoad > OVERLOAD_KNEE + 0.5
    if (overloaded && !this.edemaWarned) {
      this.edemaWarned = true
      this.eventTxt.setText(t('sepsis.pEdema'))
      Audio.sfx('alarm')
    } else if (!overloaded && this.edemaWarned) {
      this.edemaWarned = false
      if (!this.bpAlerted && !this.spo2Alerted) this.eventTxt.setText('')
    }
    if (bp.sev >= CRIT && !this.bpAlerted) {
      this.bpAlerted = true
      this.eventTxt.setText(t('sepsis.evHypo'))
      Audio.sfx('alarm')
    } else if (bp.sev < 0.45 && this.bpAlerted) {
      this.bpAlerted = false
    }
    if (spo2.sev >= CRIT && !this.spo2Alerted) {
      this.spo2Alerted = true
      this.eventTxt.setText(t('sepsis.evDesat'))
      Audio.sfx('alarm')
    } else if (spo2.sev < 0.45 && this.spo2Alerted) {
      this.spo2Alerted = false
    }
    if (!this.bpAlerted && !this.spo2Alerted && !this.edemaWarned && this.eventTxt.text) this.eventTxt.setText('')
  }

  private bundleComplete(): boolean {
    return this.abxGiven && this.culturesDone && this.lactateDone && this.fluidBoluses >= 1 && this.o2Level >= 1 && (!this.sawRefractory || this.vasoOn)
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
    // lactate stays hidden until it is drawn (the reveal)
    if (this.lactateDone) this.lacTxt.setText(t('sepsis.pLac', { v: this.lactate.toFixed(1) })).setColor(css(this.lactate >= 4 ? PAL.bad : this.lactate >= 2 ? PAL.warn : PAL.muted))
    else this.lacTxt.setText(t('sepsis.pLac', { v: '--' })).setColor(css(PAL.muted))
  }

  private renderClock(): void {
    const min = Math.floor(this.elapsedMin())
    this.clockTxt.setText(t('sepsis.minLabel', { min }))
    this.ghFill.width = Phaser.Math.Clamp(this.elapsedMin() / 60, 0, 1) * this.ghW
    this.ghFill.setFillStyle(this.elapsedMin() >= 60 ? PAL.bad : this.elapsedMin() >= 45 ? PAL.warn : PAL.good)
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
      lactate: { done: this.lactateDone, needed: true },
      oxygen: { done: this.o2Level >= 1, needed: true },
      abx: { done: this.abxGiven, needed: true },
      fluids: { done: this.fluidBoluses >= 1, needed: true },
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
      const locked = this.lockReason(s.kind) !== null
      s.glow.setStrokeStyle(2, locked ? PAL.muted : s.color, near === s ? 1 : 0.7)
      s.glow.setAlpha(locked ? 0.5 : 1)
      let badge = ''
      let col: number = PAL.cream
      if (this.isDone(s.kind)) { badge = '✓'; col = PAL.good }
      else if (locked) { badge = '🔒'; col = PAL.muted }
      else if (s.kind === 'oxygen' && this.o2Level > 0) { badge = `${this.o2Level}`; col = PAL.cream }
      else if (s.kind === 'fluids' && this.fluidBoluses > 0) { badge = `${this.fluidBoluses}`; col = this.fluidLoad > OVERLOAD_KNEE ? PAL.bad : PAL.cream }
      s.badge.setText(badge).setColor(css(col))
    }
  }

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
      // subtle warm flush only - a strong tint would turn the whole green blanket red
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.IntegerToColor(0xffffff),
        Phaser.Display.Color.IntegerToColor(0xffcaba),
        100,
        Math.round(worst * 35),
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
    if (this.actBtn) {
      // Touch: ACT shows only while the resus is live, lit when there's something to do in reach.
      const near = this.playing && !this.done ? this.nearestStation() : null
      this.actBtn.setVisible(this.playing && !this.done)
      this.actBtn.setDim(!this.cast && (!near || this.isDone(near.kind) || !!this.lockReason(near.kind)))
    }
    if (this.done || this.cast) return void this.promptTxt.setText('')
    const near = this.nearestStation()
    if (!near) return void this.promptTxt.setText(t(this.touch ? 'touch.sepsisMove' : 'sepsis.moveHint')).setColor(css(PAL.muted))
    if (this.isDone(near.kind)) return void this.promptTxt.setText(`${this.stationLabel(near.kind)}  ·  ${t('sepsis.pDone')}`).setColor(css(PAL.muted))
    const lock = this.lockReason(near.kind)
    if (lock) return void this.promptTxt.setText(`${this.stationLabel(near.kind)}  ·  ${lock}`).setColor(css(PAL.warn))
    const hold = CAST[near.kind] > 0
    const key = this.touch ? (hold ? 'touch.sepsisHold' : 'touch.sepsisAct') : hold ? 'sepsis.pHold' : 'sepsis.pAct'
    this.promptTxt.setText(t(key, { item: this.stationLabel(near.kind) })).setColor(css(PAL.cream))
  }

  // ---- end states ----
  private win(): void {
    if (this.done) return
    this.done = true
    this.playing = false
    Audio.music('calm') // the crisis passes - the heartbeat settles back to a calm bed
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
    Audio.stopMusic() // the heartbeat stops
    Audio.sfx('lose')
    const body = this.abxGiven ? t('sepsis.loseLate', { min: this.abxMin, vital: culprit.name.toLowerCase() }) : t('sepsis.loseNoAbx', { vital: culprit.name.toLowerCase() })
    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 620, 280, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add.text(0, -104, t('sepsis.loseTitle'), { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) }).setOrigin(0.5)
    const bodyTxt = this.add.text(0, -66, body, { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 560 }, lineSpacing: 5 }).setOrigin(0.5, 0)
    cont.add([bg, title, bodyTxt])
    renderLoseActions(this, this.launch, {
      y: GAME_H / 2 + 104,
      retryLabel: t('sepsis.retry'),
      onAssist: () => {
        scrim.destroy()
        cont.destroy()
        this.done = false
        if (!this.abxMin) this.abxMin = Math.max(1, Math.round(this.elapsedMin()))
        this.win()
      },
      onLeave: () => leaveRoom(this, this.launch, t('sepsis.flashLose')),
    })
  }

  private flash(x: number, y: number, text: string, color: number): void {
    const tx = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '12px', color: css(color), backgroundColor: css(PAL.ink) }).setOrigin(0.5).setPadding(6, 3, 6, 3).setDepth(45)
    this.tweens.add({ targets: tx, y: y - 22, alpha: 0, duration: 950, onComplete: () => tx.destroy() })
  }
}
