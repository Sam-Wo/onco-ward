// TKI minigame (new CML case - BCR-ABL+ chronic myeloid leukemia, patient Ravi S., 58).
// MECHANISM = MECHANIC: the Philadelphia-chromosome BCR-ABL fusion is a tyrosine kinase stuck ON. It
// binds ATP in a cleft between its two lobes and burns it to phosphorylate targets → relentless
// proliferation. A TKI (imatinib) is a small molecule that OCCUPIES that ATP pocket, starving the
// kinase of ATP → it goes silent. So the core loop is a "plug the pocket" rhythm:
//   • ATP molecules drift in from the edges toward the ATP-binding pocket.
//   • If one docks the OPEN pocket, the kinase FIRES a proliferation pulse → the BCR-ABL+ clone divides
//     and the blast-burden meter climbs.
//   • Click the pocket to seat your TKI. While plugged, ATP bounces off and proliferation is suppressed,
//     so the burden falls (a deepening molecular response). The plug DISSOCIATES on a timer (drug
//     competition) - the pocket re-opens, so you must keep re-seating it while ATP pressure ramps.
//   PHASE 1 goal: hold proliferation down long enough to reach a DEEP molecular response on imatinib.
//   RESISTANCE TWIST: then a T315I "gatekeeper" mutation fills the pocket entrance - imatinib no longer
//     seats (bounces), ATP docks again, burden climbs, and a "MUTATION ANALYSIS: T315I" readout appears.
//   SWITCH DECISION: nilotinib / dasatinib are TRAPS (still shaped for the ATP pocket → blocked by
//     T315I); PONATINIB reaches past the gatekeeper (ATP pocket) and ASCIMINIB binds a different,
//     allosteric MYRISTOYL pocket (bypassing the ATP site). A wrong pick fails to seat + teaches; the
//     clone keeps proliferating (real cost). A correct pick re-arms the plug → PHASE 2 → drive the
//     burden back to durable remission = WIN. If the blast burden maxes out → LOSE (blast crisis).
// INTEGRATION (main agent): scene key 'TkiRoom'; the CML case + its second-act flow are wired
// separately - this scene only implements win/lose + leaveRoom, self-contained and replayable.

import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { howToCard } from '../ui/howto'
import { PatientVitals } from '../systems/PatientVitals'
import { type LaunchData, leaveRoom, exitLabel, isPractice } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { State } from '../state/GameState'
import { Audio } from '../systems/audio'

const CML_ID = 'cml_tki' // campaign case id (src/data/campaign.ts)
const TAU = Math.PI * 2

// ---- kinase geometry ----
const KX = 356
const KY = 302
const POCKET = { x: KX, y: KY - 26 } // ATP-binding cleft between the N- and C-lobes
const POCKET_R = 27
const MYR = { x: KX + 60, y: KY + 60 } // allosteric myristoyl pocket (asciminib), revealed on switch
const MYR_R = 21
const FIELD = { x: 20, y: 60, w: 668, h: 432 } // play area (right column + tray sit outside)

// ---- right column / HUD ----
const COLX = 704
const COLW = 240

// ---- balance (burden is 0..100 = blast burden; 100 = blast crisis → lose) ----
const BURDEN_START = 58
const BURDEN_MAX = 100
const SUPPRESS_RATE = 12 // %/s the burden FALLS while the kinase is inhibited (deepening response)
const PROLIF_RATE = 3.2 // %/s the burden RISES while the pocket is open (un-inhibited proliferation)
const FIRE_BURDEN = 5 // one ATP firing bumps the burden this much

const PLUG_LIFE = 2.4 // s a seated TKI holds before it dissociates and the pocket re-opens
const DEEP1 = 8 // phase-1 deep-response threshold
const HOLD1 = 2.0 // …held this long → major molecular response → the T315I mutation emerges
const DEEP2 = 6 // phase-2 durable-remission threshold
const HOLD2 = 3.0 // …held this long on the correct next-gen TKI → WIN

// ---- ATP threat ----
const ATP_SPD = 52 // px/s drift toward the pocket
const DOCK_R = POCKET_R + 14 // within this of the pocket, an ATP starts docking
const DOCK_TIME = 0.5 // s of docking on an OPEN pocket before the kinase fires (also the reaction window)
const ATP_CAP = 6

type Phase = 'intro' | 'p1' | 'switch' | 'p2' | 'done'
type Site = 'atp' | 'myr'

interface DrugDef {
  name: string
  color: number
  site: Site
  fitsNormal: boolean
  fitsT315I: boolean
  teach: string
}

// The five TKIs. imatinib is phase 1; the other four are the switch choices at T315I.
const DRUGS: Record<string, DrugDef> = {
  imatinib: { name: 'Imatinib', color: PAL.antigen, site: 'atp', fitsNormal: true, fitsT315I: false, teach: 'Imatinib no longer seats - the T315I gatekeeper fills the pocket entrance.' },
  nilotinib: { name: 'Nilotinib', color: PAL.decoyA, site: 'atp', fitsNormal: true, fitsT315I: false, teach: 'Nilotinib still targets the ATP pocket - the T315I gatekeeper blocks it too.' },
  dasatinib: { name: 'Dasatinib', color: PAL.decoyB, site: 'atp', fitsNormal: true, fitsT315I: false, teach: "Dasatinib is also ATP-competitive - T315I's bulky isoleucine won't let it seat." },
  ponatinib: { name: 'Ponatinib', color: PAL.good, site: 'atp', fitsNormal: true, fitsT315I: true, teach: 'Ponatinib reaches past the T315I gatekeeper into the ATP pocket - seated.' },
  asciminib: { name: 'Asciminib', color: PAL.scrub, site: 'myr', fitsNormal: false, fitsT315I: true, teach: 'Asciminib binds the myristoyl pocket (STAMP) - it bypasses the ATP site entirely.' },
}

interface Atp {
  x: number
  y: number
  vx: number
  vy: number
  img: Phaser.GameObjects.Image
  dockT: number
}

interface Chip {
  key: string
  cont: Phaser.GameObjects.Container
  bg: Phaser.GameObjects.Rectangle
  txt: Phaser.GameObjects.Text
}

export default class TkiRoom extends Phaser.Scene {
  // ---- headless-test-visible state ----
  public phase: Phase = 'intro'
  public playing = false
  public done = false
  public outcome: '' | 'win' | 'lose' = ''
  public burden = BURDEN_START
  public mutated = false
  public inhibited = false
  public currentDrug = 'imatinib'
  public activeSite: Site = 'atp'

  private launch: LaunchData = {}

  // core loop state
  private plugTimer = 0
  private holdTimer = 0
  private phaseElapsed = 0
  private spawnTimer = 0
  private deepAchievedP1 = false
  private gatekeeper = false
  private myrVisible = false

  private atps: Atp[] = []

  // display objects
  private patient!: PatientVitals
  private kinaseG!: Phaser.GameObjects.Graphics
  private pocketG!: Phaser.GameObjects.Graphics
  private myrG!: Phaser.GameObjects.Graphics
  private openRing!: Phaser.GameObjects.Arc
  private timerG!: Phaser.GameObjects.Graphics
  private plugImg!: Phaser.GameObjects.Image
  private blasts: Phaser.GameObjects.Image[] = []

  // HUD
  private phaseTxt!: Phaser.GameObjects.Text
  private burdenFill!: Phaser.GameObjects.Rectangle
  private burdenTxt!: Phaser.GameObjects.Text
  private respTxt!: Phaser.GameObjects.Text
  private pocketTxt!: Phaser.GameObjects.Text
  private goalTxt!: Phaser.GameObjects.Text
  private holdFill!: Phaser.GameObjects.Rectangle
  private promptTxt!: Phaser.GameObjects.Text
  private mutTxt!: Phaser.GameObjects.Text
  private trayLabel!: Phaser.GameObjects.Text
  private chips: Chip[] = []

  private proceed?: () => void
  private curBanner?: Phaser.GameObjects.Text

  constructor() {
    super('TkiRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    addExitHatch(this, this.launch)
    // reset (scenes are reused across restarts)
    this.phase = 'intro'
    this.playing = false
    this.done = false
    this.outcome = ''
    this.burden = BURDEN_START
    this.mutated = false
    this.inhibited = false
    this.currentDrug = 'imatinib'
    this.activeSite = 'atp'
    this.plugTimer = 0
    this.holdTimer = 0
    this.phaseElapsed = 0
    this.spawnTimer = 0
    this.deepAchievedP1 = false
    this.gatekeeper = false
    this.myrVisible = false
    this.atps = []
    this.blasts = []
    this.chips = []
    this.proceed = undefined
    this.curBanner = undefined

    this.makeTextures()

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 20, 'PATIENT ROOM - TYROSINE KINASE INHIBITOR (CML)', 18, PAL.scrub)
    label(this, GAME_W / 2, 42, 'BCR-ABL is a kinase stuck ON. Plug its ATP pocket with a TKI to silence it - block ATP, drive the clone down.', 10.5, PAL.muted)

    this.buildKinase()
    this.buildRightColumn()
    this.patient = new PatientVitals(this, COLX, 60, COLW, 'Ravi S., 58', ['fatigue', 'nausea'], 'portrait_ravi')
    this.patient.setVital('Blasts', ' - ', 'good')
    this.buildTray()
    this.setupInput()
    this.updateHud()
    this.showIntro()
  }

  // ============================================================= textures
  private makeTextures(): void {
    const g = this.add.graphics()

    // ATP molecule - an adenosine head + a three-phosphate tail. White → tinted amber (the "fuel").
    if (!this.textures.exists('tki_atp')) {
      g.clear()
      g.fillStyle(0xffffff, 1)
      for (let i = 0; i < 3; i++) g.fillCircle(9 + i * 8, 15, 5) // phosphate tail
      g.lineStyle(2, 0xffffff, 0.9).lineBetween(9, 15, 25, 15)
      g.fillStyle(0xffffff, 1).fillCircle(33, 11, 8) // adenosine head
      g.fillStyle(0x000000, 0.16).fillCircle(33, 11, 3.5)
      g.generateTexture('tki_atp', 44, 26)
    }

    // TKI small-molecule token - a rounded hexagon (drug). White → tinted per drug.
    if (!this.textures.exists('tki_drug')) {
      g.clear()
      const cx = 17
      const cy = 15
      const r = 13
      const pts: Phaser.Math.Vector2[] = []
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU - Math.PI / 2
        pts.push(new Phaser.Math.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r))
      }
      g.fillStyle(0xffffff, 1).fillPoints(pts, true)
      g.fillStyle(0x000000, 0.14).fillCircle(cx, cy, 5)
      g.fillStyle(0xffffff, 0.5).fillCircle(cx - 4, cy - 4, 3)
      g.generateTexture('tki_drug', 34, 30)
    }

    // soft radial glow
    if (!this.textures.exists('tki_glow')) {
      g.clear()
      for (let i = 16; i >= 1; i--) g.fillStyle(0xffffff, 0.05).fillCircle(32, 32, i * 2)
      g.generateTexture('tki_glow', 64, 64)
    }

    // leukemic blast cell - round body + nucleus. White → tinted magenta.
    if (!this.textures.exists('tki_blast')) {
      g.clear()
      g.fillStyle(0xffffff, 1).fillCircle(9, 9, 8)
      g.fillStyle(0x000000, 0.22).fillCircle(10, 10, 4)
      g.fillStyle(0xffffff, 0.6).fillCircle(6, 6, 2.4)
      g.generateTexture('tki_blast', 18, 18)
    }

    g.destroy()
  }

  // ============================================================= kinase drawing
  private buildKinase(): void {
    // faint bounding field
    this.add.rectangle(FIELD.x, FIELD.y, FIELD.w, FIELD.h, PAL.panel, 0.16).setOrigin(0).setStrokeStyle(1, PAL.line, 0.4).setDepth(0)

    // peripheral-blast cloud label (the BCR-ABL+ clone the meter tracks)
    label(this, 150, 372, 'PERIPHERAL BLASTS - BCR-ABL+ clone', 10, PAL.muted).setDepth(2)

    // the two-lobed kinase
    this.kinaseG = this.add.graphics().setDepth(3)
    this.drawKinaseBody()

    // labels for the lobes + the enzyme
    label(this, KX, KY - 118, 'BCR-ABL kinase', 13, PAL.cream).setDepth(4)
    label(this, KX - 96, KY - 74, 'N-lobe', 10, PAL.muted).setDepth(4)
    label(this, KX - 104, KY + 46, 'C-lobe', 10, PAL.muted).setDepth(4)

    // dynamic pocket (open / plugged / gatekeeper) + the allosteric pocket
    this.myrG = this.add.graphics().setDepth(4)
    this.pocketG = this.add.graphics().setDepth(6)

    // pulsing "seat here" ring on the currently defended pocket
    this.openRing = this.add.circle(POCKET.x, POCKET.y, POCKET_R + 6).setStrokeStyle(2.5, PAL.antigen, 0.9).setDepth(7).setVisible(false)
    this.tweens.add({ targets: this.openRing, scale: { from: 0.86, to: 1.18 }, alpha: { from: 0.9, to: 0.25 }, duration: 720, yoyo: true, repeat: -1, ease: 'Sine.inOut' })

    // dissociation countdown ring + the seated TKI token
    this.timerG = this.add.graphics().setDepth(8)
    this.plugImg = this.add.image(POCKET.x, POCKET.y, 'tki_drug').setDisplaySize(38, 34).setDepth(9).setVisible(false)

    // "MUTATION ANALYSIS" readout (hidden until T315I emerges)
    this.mutTxt = this.add
      .text(KX, 96, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.bad), backgroundColor: css(PAL.ink), align: 'center', padding: { x: 8, y: 4 } })
      .setOrigin(0.5)
      .setDepth(20)
      .setVisible(false)

    this.redrawPocket()
    this.redrawMyr()
  }

  private drawKinaseBody(): void {
    const g = this.kinaseG
    g.clear()
    // drop shadow
    g.fillStyle(0x000000, 0.22).fillEllipse(KX, KY + 92, 210, 40)
    // C-lobe (larger, lower)
    g.fillStyle(PAL.panelHi, 1).fillEllipse(KX, KY + 36, 196, 150)
    g.fillStyle(PAL.wallHi, 0.35).fillEllipse(KX - 20, KY + 20, 120, 90)
    g.lineStyle(2, PAL.line, 0.9).strokeEllipse(KX, KY + 36, 196, 150)
    // N-lobe (smaller, upper)
    g.fillStyle(PAL.wall, 1).fillEllipse(KX, KY - 66, 158, 104)
    g.fillStyle(PAL.wallHi, 0.4).fillEllipse(KX - 16, KY - 78, 96, 58)
    g.lineStyle(2, PAL.line, 0.9).strokeEllipse(KX, KY - 66, 158, 104)
    // the cleft shadow between the lobes (where the ATP pocket sits)
    g.fillStyle(0x000000, 0.28).fillEllipse(KX, KY - 20, 150, 46)
  }

  // the ATP pocket: an open socket, or plugged, or filled by the T315I gatekeeper
  private redrawPocket(): void {
    const g = this.pocketG
    g.clear()
    // socket mouth
    g.fillStyle(PAL.ink, 1).fillCircle(POCKET.x, POCKET.y, POCKET_R)
    g.fillStyle(0x000000, 0.5).fillCircle(POCKET.x, POCKET.y + 3, POCKET_R - 5)
    const rimCol = this.inhibited && this.activeSite === 'atp' ? DRUGS[this.currentDrug].color : this.gatekeeper ? PAL.bad : PAL.antigen
    g.lineStyle(3, rimCol, 0.95).strokeCircle(POCKET.x, POCKET.y, POCKET_R)
    // little "ATP" guide arrow-in when open & clean
    if (!this.gatekeeper && !this.inhibited) {
      g.lineStyle(2, PAL.antigen, 0.4)
      g.strokeCircle(POCKET.x, POCKET.y, POCKET_R - 8)
    }
    // T315I gatekeeper - a bulky residue crowding the pocket entrance
    if (this.gatekeeper) {
      g.fillStyle(PAL.bad, 0.95).fillCircle(POCKET.x - 6, POCKET.y - POCKET_R + 6, 12)
      g.fillStyle(PAL.decoyB, 0.9).fillCircle(POCKET.x + 8, POCKET.y - POCKET_R + 10, 9)
      g.lineStyle(1.5, PAL.cream, 0.5).strokeCircle(POCKET.x - 6, POCKET.y - POCKET_R + 6, 12)
    }
  }

  private redrawMyr(): void {
    const g = this.myrG
    g.clear()
    if (!this.myrVisible) return
    g.fillStyle(PAL.ink, 1).fillCircle(MYR.x, MYR.y, MYR_R)
    g.fillStyle(0x000000, 0.5).fillCircle(MYR.x, MYR.y + 2, MYR_R - 4)
    const rimCol = this.inhibited && this.activeSite === 'myr' ? DRUGS[this.currentDrug].color : PAL.scrub
    g.lineStyle(3, rimCol, 0.95).strokeCircle(MYR.x, MYR.y, MYR_R)
    label(this, MYR.x + 2, MYR.y + MYR_R + 12, 'myristoyl pocket', 9, PAL.scrub).setDepth(4).setName('myrLabel')
  }

  private activePocket(): { x: number; y: number; r: number } {
    return this.activeSite === 'myr' ? { x: MYR.x, y: MYR.y, r: MYR_R } : { x: POCKET.x, y: POCKET.y, r: POCKET_R }
  }

  private positionActivePocket(): void {
    const p = this.activePocket()
    this.openRing.setPosition(p.x, p.y)
    this.plugImg.setPosition(p.x, p.y)
  }

  // ============================================================= right-column HUD
  private buildRightColumn(): void {
    // PHASE card
    this.add.rectangle(COLX, 202, COLW, 44, PAL.panel, 0.94).setOrigin(0).setStrokeStyle(1, PAL.line)
    label(this, COLX + 10, 210, 'THERAPY', 9, PAL.antigen, 0)
    this.phaseTxt = this.add.text(COLX + 10, 222, 'Phase 1 · Imatinib', { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream) })

    // BLAST BURDEN meter (the lose clock)
    label(this, COLX, 258, 'BLAST BURDEN', 12, PAL.cream, 0)
    label(this, COLX + 108, 259, 'blast crisis at 100%', 9, PAL.muted, 0)
    this.add.rectangle(COLX, 274, COLW, 16, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.add.rectangle(COLX + COLW - 3, 274, 3, 16, PAL.bad).setOrigin(0)
    this.burdenFill = this.add.rectangle(COLX, 274, 0, 16, PAL.good).setOrigin(0)
    this.burdenTxt = this.add.text(COLX + COLW, 258, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.good) }).setOrigin(1, 0)

    // molecular response readout
    label(this, COLX, 298, 'MOLECULAR RESPONSE', 10, PAL.muted, 0)
    this.respTxt = this.add.text(COLX, 312, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) })

    // pocket status
    label(this, COLX, 340, 'ATP POCKET', 10, PAL.muted, 0)
    this.pocketTxt = this.add.text(COLX, 354, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) })

    // goal + deep-response hold bar
    this.goalTxt = this.add.text(COLX, 384, '', { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen), wordWrap: { width: COLW }, lineSpacing: 3 })
    this.add.rectangle(COLX, 424, COLW, 10, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.holdFill = this.add.rectangle(COLX, 424, 0, 10, PAL.antigen).setOrigin(0)

    // legend
    const ly = 448
    this.add.image(COLX + 6, ly + 6, 'tki_atp').setDisplaySize(22, 13).setTint(PAL.warn)
    label(this, COLX + 22, ly, 'ATP (fuel) - blocks when plugged', 10, PAL.muted, 0)
    this.add.circle(COLX + 6, ly + 22, 6, PAL.bad)
    label(this, COLX + 22, ly + 16, 'T315I gatekeeper (resistance)', 10, PAL.muted, 0)
    this.add.image(COLX + 6, ly + 40, 'tki_drug').setDisplaySize(16, 14).setTint(PAL.good)
    label(this, COLX + 22, ly + 32, 'TKI inhibitor - plug the pocket', 10, PAL.muted, 0)
  }

  // ============================================================= drug tray (bottom)
  private buildTray(): void {
    this.add.rectangle(0, GAME_H - 46, GAME_W, 46, PAL.ink).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(19)
    this.promptTxt = this.add.text(GAME_W / 2, GAME_H - 62, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(20)
    this.trayLabel = this.add.text(18, GAME_H - 23, '', { fontFamily: FONT, fontSize: '11px', color: css(PAL.scrub) }).setOrigin(0, 0.5).setDepth(20)
  }

  // build one drug chip
  private makeChip(x: number, key: string, interactive: boolean): Chip {
    const d = DRUGS[key]
    const w = 132
    const h = 30
    const bg = this.add.rectangle(0, 0, w, h, PAL.panel).setStrokeStyle(2, PAL.line)
    const tok = this.add.image(-w / 2 + 18, 0, 'tki_drug').setDisplaySize(20, 18).setTint(d.color)
    const txt = this.add.text(-w / 2 + 34, 0, d.name, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0, 0.5)
    const cont = this.add.container(x, GAME_H - 23, [bg, tok, txt]).setDepth(21)
    if (interactive) {
      bg.setInteractive({ useHandCursor: true })
      bg.on('pointerover', () => bg.setFillStyle(PAL.panelHi))
      bg.on('pointerout', () => bg.setFillStyle(PAL.panel))
      bg.on('pointerdown', () => {
        Audio.unlock()
        this.pickDrug(key)
      })
    }
    return { key, cont, bg, txt }
  }

  private showImatinibChip(): void {
    this.clearChips()
    this.trayLabel.setText('CURRENT TKI ▸')
    const c = this.makeChip(GAME_W / 2, 'imatinib', false)
    c.bg.setStrokeStyle(2, PAL.antigen)
    this.chips.push(c)
  }

  private showSwitchChips(): void {
    this.clearChips()
    this.trayLabel.setText('SWITCH TKI ▸')
    const keys = ['nilotinib', 'dasatinib', 'ponatinib', 'asciminib']
    const gap = 10
    const w = 132
    const total = keys.length * w + (keys.length - 1) * gap
    let x = GAME_W / 2 - total / 2 + w / 2
    for (const k of keys) {
      this.chips.push(this.makeChip(x, k, true))
      x += w + gap
    }
  }

  private clearChips(): void {
    for (const c of this.chips) c.cont.destroy()
    this.chips = []
  }

  private highlightChip(key: string): void {
    for (const c of this.chips) c.bg.setStrokeStyle(2, c.key === key ? DRUGS[key].color : PAL.line)
  }

  private flashChip(key: string): void {
    const c = this.chips.find((ch) => ch.key === key)
    if (!c) return
    c.bg.setStrokeStyle(2, PAL.bad)
    this.tweens.add({ targets: c.cont, x: c.cont.x + 4, duration: 50, yoyo: true, repeat: 2, onComplete: () => c.bg.setStrokeStyle(2, PAL.line) })
  }

  // ============================================================= input
  private setupInput(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      Audio.unlock()
      if (!this.playing || this.done) return
      if (p.y >= GAME_H - 46) return // tray handles its own clicks
      if (p.x >= COLX - 8) return // don't seat from the HUD column
      // clicking on/near the defended pocket seats the current TKI
      const ap = this.activePocket()
      if (Phaser.Math.Distance.Between(p.x, p.y, ap.x, ap.y) <= 84) this.attemptSeat()
    })
  }

  // ============================================================= seating a TKI
  private attemptSeat(): void {
    if (!this.playing || this.done) return
    if (this.inhibited) return // already plugged solid - wait for it to dissociate
    const d = DRUGS[this.currentDrug]
    const fits = this.mutated ? d.fitsT315I : d.fitsNormal
    if (!fits) {
      this.failSeat(this.currentDrug)
      return
    }
    // seat it
    this.activeSite = d.site
    this.inhibited = true
    this.plugTimer = PLUG_LIFE
    this.positionActivePocket()
    const ap = this.activePocket()
    this.plugImg.setPosition(ap.x, ap.y).setTint(d.color).setVisible(true).setScale(0)
    this.tweens.add({ targets: this.plugImg, scale: 38 / 34, duration: 160, ease: 'Back.out' })
    this.openRing.setVisible(false)
    Audio.sfx('bind')
    this.spark(ap.x, ap.y, d.color)
    this.redrawPocket()
    this.redrawMyr()
    if (this.mutated && this.phase === 'switch') this.enterPhase2()
    this.updateHud()
  }

  private failSeat(key: string): void {
    const d = DRUGS[key]
    Audio.sfx('back')
    this.cameras.main.shake(120, 0.004)
    const ap = this.activePocket()
    // a ghost token that bounces off the pocket
    const ghost = this.add.image(ap.x, ap.y - 46, 'tki_drug').setDisplaySize(34, 30).setTint(d.color).setDepth(10)
    this.tweens.add({ targets: ghost, y: ap.y - 8, duration: 130, yoyo: true, ease: 'Quad.in', onComplete: () => ghost.destroy() })
    this.flashText(ap.x, ap.y - 60, "doesn't fit", PAL.bad)
    this.flashText(KX, 132, d.teach, PAL.warn)
    if (this.chips.some((c) => c.key === key)) this.flashChip(key)
  }

  private pickDrug(key: string): void {
    if (!this.playing || this.done) return
    this.currentDrug = key
    this.highlightChip(key)
    // choosing a chip during/after the switch immediately tries to seat it
    this.attemptSeat()
    this.updateHud()
  }

  // ============================================================= phase transitions
  private enterPhase2(): void {
    this.phase = 'p2'
    this.phaseElapsed = 0
    this.holdTimer = 0
    const d = DRUGS[this.currentDrug]
    if (d.site === 'myr') {
      this.myrVisible = true
      this.redrawMyr()
    }
    this.mutTxt.setText(`On ${d.name} - clone controlled again`).setColor(css(PAL.good))
    this.trayLabel.setText('ACTIVE TKI ▸')
    Audio.sfx('confirm')
    this.banner(`PHASE 2 - ${d.name}`, PAL.good)
    this.updateHud()
  }

  private triggerMutation(): void {
    if (this.mutated || this.done) return
    this.mutated = true
    this.gatekeeper = true
    this.phase = 'switch'
    // the imatinib plug is ejected - the pocket re-opens, now gatekept
    this.inhibited = false
    this.plugTimer = 0
    this.holdTimer = 0
    this.phaseElapsed = 0
    this.plugImg.setVisible(false)
    Audio.sfx('alarm')
    this.cameras.main.flash(200, 224, 103, 79)
    this.redrawPocket()
    this.mutTxt.setText('MUTATION ANALYSIS: T315I - gatekeeper mutation').setColor(css(PAL.bad)).setVisible(true)
    this.banner('RESISTANCE - T315I gatekeeper mutation', PAL.bad)
    this.showSwitchChips()
    this.updateHud()
  }

  private onDeepResponseP1(): void {
    if (this.deepAchievedP1) return
    this.deepAchievedP1 = true
    Audio.sfx('unlock')
    this.banner('MAJOR MOLECULAR RESPONSE - imatinib', PAL.good)
    // …then the resistant subclone emerges (as it clinically can)
    this.time.delayedCall(1500, () => this.triggerMutation())
  }

  // ============================================================= intro gate
  private showIntro(): void {
    this.showImatinibChip()
    this.highlightChip('imatinib')
    // proceed() is the real start; kept as a field so proceedForTest() can trigger it headlessly.
    this.proceed = () => {
      this.proceed = undefined
      this.phase = 'p1'
      this.playing = true
      this.banner('PHASE 1 - plug the ATP pocket', PAL.antigen)
    }
    howToCard(this, 'tki', () => this.proceed?.())
  }

  // ============================================================= main loop
  update(_t: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05)

    if (this.playing && !this.done) {
      this.phaseElapsed += dt

      // plug dissociation
      if (this.inhibited) {
        this.plugTimer -= dt
        if (this.plugTimer <= 0) {
          this.inhibited = false
          this.plugImg.setVisible(false)
          this.redrawPocket()
          this.redrawMyr()
        }
      }

      // burden dynamics
      if (this.inhibited) this.burden = Math.max(0, this.burden - SUPPRESS_RATE * dt)
      else this.burden = Math.min(BURDEN_MAX, this.burden + PROLIF_RATE * dt)

      this.stepAtp(dt)
      this.syncBlasts()
      this.checkGoals(dt)

      if (this.burden >= BURDEN_MAX) this.lose()
    }

    // open-pocket invitation ring (only when a defended pocket is currently open)
    const defended = this.phase === 'p1' || this.phase === 'p2' || this.phase === 'switch'
    this.openRing.setVisible(this.playing && !this.done && !this.inhibited && defended && (this.phase !== 'switch' || this.mutated))

    this.drawTimerRing()
    this.updateHud()
  }

  private checkGoals(dt: number): void {
    if (this.phase === 'p1') {
      if (this.burden <= DEEP1) this.holdTimer += dt
      else this.holdTimer = 0
      if (this.holdTimer >= HOLD1) this.onDeepResponseP1()
    } else if (this.phase === 'p2') {
      if (this.burden <= DEEP2) this.holdTimer += dt
      else this.holdTimer = 0
      if (this.holdTimer >= HOLD2) this.win()
    } else {
      this.holdTimer = 0
    }
  }

  // ============================================================= ATP
  private stepAtp(dt: number): void {
    // spawn - pressure ramps a little across the phase
    this.spawnTimer -= dt
    if (this.spawnTimer <= 0 && this.atps.length < ATP_CAP) {
      this.spawnTimer = Math.max(0.95, 1.65 - this.phaseElapsed * 0.03)
      this.spawnAtp()
    }

    const ap = POCKET // ATP always drifts to the ATP pocket
    for (let i = this.atps.length - 1; i >= 0; i--) {
      const a = this.atps[i]
      const d = Phaser.Math.Distance.Between(a.x, a.y, ap.x, ap.y)
      if (d > DOCK_R) {
        const ang = Phaser.Math.Angle.Between(a.x, a.y, ap.x, ap.y)
        a.vx = Math.cos(ang) * ATP_SPD
        a.vy = Math.sin(ang) * ATP_SPD
        a.x += a.vx * dt
        a.y += a.vy * dt
        a.dockT = 0
      } else {
        // at the pocket rim
        if (this.inhibited) {
          // kinase inhibited → ATP can't act. ATP-site plug physically deflects; allosteric plug fizzles it.
          if (this.activeSite === 'atp') this.bounceAtp(a, i)
          else this.fizzleAtp(a, i)
        } else {
          a.dockT += dt
          if (a.dockT >= DOCK_TIME) this.fireAtp(a, i)
        }
      }
      a.img.setPosition(a.x, a.y)
    }
  }

  private spawnAtp(): void {
    // from a random point on the field edge
    const edge = Phaser.Math.Between(0, 3)
    let x = 0
    let y = 0
    if (edge === 0) {
      x = Phaser.Math.Between(FIELD.x, FIELD.x + FIELD.w)
      y = FIELD.y + 4
    } else if (edge === 1) {
      x = Phaser.Math.Between(FIELD.x, FIELD.x + FIELD.w)
      y = FIELD.y + FIELD.h - 4
    } else if (edge === 2) {
      x = FIELD.x + 4
      y = Phaser.Math.Between(FIELD.y, FIELD.y + FIELD.h)
    } else {
      x = FIELD.x + FIELD.w - 4
      y = Phaser.Math.Between(FIELD.y, FIELD.y + FIELD.h)
    }
    const img = this.add.image(x, y, 'tki_atp').setDisplaySize(30, 18).setTint(PAL.warn).setDepth(8)
    this.tweens.add({ targets: img, angle: Phaser.Math.Between(-12, 12), duration: 700, yoyo: true, repeat: -1 })
    this.atps.push({ x, y, vx: 0, vy: 0, img, dockT: 0 })
  }

  private removeAtp(a: Atp, i: number): void {
    this.atps.splice(i, 1)
    this.tweens.killTweensOf(a.img)
  }

  private bounceAtp(a: Atp, i: number): void {
    this.removeAtp(a, i)
    Audio.sfx('hit')
    const ang = Phaser.Math.Angle.Between(POCKET.x, POCKET.y, a.x, a.y)
    this.tweens.add({ targets: a.img, x: a.x + Math.cos(ang) * 60, y: a.y + Math.sin(ang) * 60, alpha: 0, duration: 320, onComplete: () => a.img.destroy() })
  }

  private fizzleAtp(a: Atp, i: number): void {
    this.removeAtp(a, i)
    this.tweens.add({ targets: a.img, scale: 0, alpha: 0, duration: 260, onComplete: () => a.img.destroy() })
  }

  private fireAtp(a: Atp, i: number): void {
    this.removeAtp(a, i)
    a.img.destroy()
    this.burden = Math.min(BURDEN_MAX, this.burden + FIRE_BURDEN)
    Audio.sfx('fire')
    // proliferation pulse from the kinase
    const ring = this.add.circle(POCKET.x, POCKET.y, POCKET_R).setStrokeStyle(3, PAL.tumor, 0.9).setDepth(7)
    this.tweens.add({ targets: ring, radius: 90, alpha: 0, duration: 520, onComplete: () => ring.destroy() })
    this.tweens.add({ targets: this.kinaseG, alpha: { from: 0.6, to: 1 }, duration: 120 })
    this.cameras.main.flash(90, 181, 71, 155)
    this.flashText(POCKET.x, POCKET.y - 40, 'kinase fires - clone divides', PAL.tumor)
    // a fresh blast buds into the cloud
    this.spawnBlast(true)
  }

  // ============================================================= blast cloud
  private spawnBlast(pop: boolean): void {
    const a = Phaser.Math.FloatBetween(0, TAU)
    const r = Phaser.Math.FloatBetween(0, 1)
    const x = 150 + Math.cos(a) * 108 * Math.sqrt(r)
    const y = 414 + Math.sin(a) * 42 * Math.sqrt(r)
    const img = this.add.image(x, y, 'tki_blast').setDisplaySize(15, 15).setTint(PAL.tumor).setDepth(2)
    if (pop) {
      img.setScale(0)
      this.tweens.add({ targets: img, scale: 15 / 18, duration: 200, ease: 'Back.out' })
    }
    this.blasts.push(img)
  }

  // keep the visible blast count tracking the burden
  private syncBlasts(): void {
    const target = Phaser.Math.Clamp(Math.round(this.burden / 6), 0, 16)
    while (this.blasts.length < target) this.spawnBlast(false)
    while (this.blasts.length > target) {
      const b = this.blasts.pop()
      if (b) {
        this.tweens.add({ targets: b, scale: 0, alpha: 0, duration: 220, onComplete: () => b.destroy() })
      }
    }
  }

  // ============================================================= drawing helpers
  private drawTimerRing(): void {
    const g = this.timerG
    g.clear()
    if (!this.inhibited || this.done) return
    const ap = this.activePocket()
    const frac = Phaser.Math.Clamp(this.plugTimer / PLUG_LIFE, 0, 1)
    g.lineStyle(3, DRUGS[this.currentDrug].color, 0.9)
    g.beginPath()
    g.arc(ap.x, ap.y, ap.r + 7, -Math.PI / 2, -Math.PI / 2 + frac * TAU)
    g.strokePath()
  }

  private spark(x: number, y: number, color: number): void {
    const p = this.add.particles(x, y, 'tki_glow', { speed: { min: 20, max: 90 }, lifespan: 300, scale: { start: 0.5, end: 0 }, quantity: 6, tint: color, blendMode: 'ADD', emitting: false })
    p.explode(6)
    this.time.delayedCall(340, () => p.destroy())
  }

  private banner(text: string, color: number): void {
    this.curBanner?.destroy() // only one banner at a time (they otherwise stack in quick succession)
    const t = this.add.text(GAME_W / 2, 70, text, { fontFamily: FONT, fontSize: '18px', color: css(color), align: 'center' }).setOrigin(0.5).setDepth(45).setAlpha(0)
    this.curBanner = t
    this.tweens.add({ targets: t, alpha: 1, y: 62, duration: 200 })
    this.time.delayedCall(1500, () => this.tweens.add({ targets: t, alpha: 0, duration: 400, onComplete: () => { t.destroy(); if (this.curBanner === t) this.curBanner = undefined } }))
  }

  private flashText(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '12.5px', color: css(color), backgroundColor: css(PAL.ink), padding: { x: 5, y: 2 } }).setOrigin(0.5).setDepth(45)
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 1100, onComplete: () => t.destroy() })
  }

  // ============================================================= HUD update
  private updateHud(): void {
    const bt = Phaser.Math.Clamp(this.burden / 100, 0, 1)
    this.burdenFill.width = COLW * bt
    this.burdenFill.setFillStyle(this.lerp(PAL.good, PAL.bad, bt))
    this.burdenTxt.setText(`${Math.round(this.burden)}%`).setColor(css(bt > 0.7 ? PAL.bad : bt > 0.4 ? PAL.warn : PAL.good))

    // molecular response tag
    const tag = this.burden > 40 ? 'no response' : this.burden > 10 ? 'CHR / partial' : this.burden > 3 ? 'MMR (MR3)' : 'deep (MR4.5)'
    const tagCol = this.burden > 40 ? PAL.bad : this.burden > 10 ? PAL.warn : PAL.good
    this.respTxt.setText(`BCR-ABL ${this.burden.toFixed(1)}% - ${tag}`).setColor(css(tagCol))

    // phase card
    if (this.phase === 'p1') this.phaseTxt.setText('Phase 1 · Imatinib')
    else if (this.phase === 'switch') this.phaseTxt.setText('Resistance · switch TKI')
    else if (this.phase === 'p2') this.phaseTxt.setText(`Phase 2 · ${DRUGS[this.currentDrug].name}`)

    // pocket status
    if (this.inhibited) this.pocketTxt.setText(`PLUGGED · ${DRUGS[this.currentDrug].name}`).setColor(css(DRUGS[this.currentDrug].color))
    else if (this.gatekeeper) this.pocketTxt.setText('OPEN · T315I gatekeeper').setColor(css(PAL.bad))
    else this.pocketTxt.setText('OPEN · ATP can dock').setColor(css(PAL.warn))

    // goal line + hold bar
    let goal = ''
    let holdFrac = 0
    if (this.phase === 'p1') {
      goal = `Goal: drive BCR-ABL below ${DEEP1}% and hold for deep response.`
      holdFrac = this.burden <= DEEP1 ? this.holdTimer / HOLD1 : 0
    } else if (this.phase === 'switch') {
      goal = 'Imatinib is blocked. Pick a TKI that beats T315I - ponatinib or asciminib.'
    } else if (this.phase === 'p2') {
      goal = `Goal: hold BCR-ABL below ${DEEP2}% for durable remission.`
      holdFrac = this.burden <= DEEP2 ? this.holdTimer / HOLD2 : 0
    }
    this.goalTxt.setText(goal)
    this.holdFill.width = COLW * Phaser.Math.Clamp(holdFrac, 0, 1)

    // prompt
    if (this.phase === 'p1') this.promptTxt.setText('Click the ATP pocket to seat imatinib - keep it plugged')
    else if (this.phase === 'switch') this.promptTxt.setText('Choose a next-gen TKI below, then click the pocket to seat it')
    else if (this.phase === 'p2') this.promptTxt.setText(`Keep the pocket plugged with ${DRUGS[this.currentDrug].name}`)
    else this.promptTxt.setText('')

    // patient
    if (this.patient) {
      this.patient.setDistress(bt)
      const grade = this.burden < 15 ? 0 : this.burden < 35 ? 1 : this.burden < 60 ? 2 : this.burden < 85 ? 3 : 4
      this.patient.setVital('Blasts', `${Math.round(this.burden * 0.4)}%`, grade >= 3 ? 'bad' : grade >= 2 ? 'warn' : 'good')
      this.patient.setEffect('fatigue', this.burden >= 25, this.burden >= 70 ? 'bad' : 'warn')
      this.patient.setEffect('nausea', this.burden >= 45, this.burden >= 85 ? 'bad' : 'warn') // splenomegaly / abdominal fullness
    }
  }

  private lerp(a: number, b: number, t: number): number {
    const c = Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.IntegerToColor(a), Phaser.Display.Color.IntegerToColor(b), 100, Math.round(Phaser.Math.Clamp(t, 0, 1) * 100))
    return Phaser.Display.Color.GetColor(c.r, c.g, c.b)
  }

  // ============================================================= win / lose
  private win(): void {
    if (this.done) return
    this.done = true
    this.playing = false
    this.outcome = 'win'
    Audio.sfx('win')

    // Campaign completion (skipped in practice/replay). Deep molecular remission = clean clear.
    if (!isPractice(this.launch)) {
      const c = State.case(CML_ID)
      if (!c.roomsCleared.includes('tki')) c.roomsCleared.push('tki')
      c.survivors = 0
      c.complete = true
      State.unlockCodex('bcr_abl_tki')
      State.save()
    }

    const d = DRUGS[this.currentDrug]

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 690, 360, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -160, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub) }).setOrigin(0.5)
    const title = this.add.text(0, -134, 'Durable molecular remission', { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -102,
        `You silenced BCR-ABL by occupying its ATP pocket with imatinib - starving the kinase of ATP drove Ravi's clone ` +
          `to a deep molecular response. When a T315I gatekeeper mutation refilled the pocket entrance and imatinib (and ` +
          `nilotinib/dasatinib) could no longer seat, you switched to ${d.name} and regained control.\n\n` +
          `Key ideas: BCR-ABL is a constitutively active tyrosine kinase; TKIs are ATP-competitive plugs; T315I is the ` +
          `classic gatekeeper mutation that resists imatinib and the 2nd-gen ATP-site drugs. PONATINIB is engineered to ` +
          `reach past the gatekeeper in the ATP pocket; ASCIMINIB (a STAMP inhibitor) binds the allosteric MYRISTOYL ` +
          `pocket, bypassing the ATP site entirely - so both remain options at T315I.`,
        { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream), align: 'center', wordWrap: { width: 628 }, lineSpacing: 4 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 148,
      w: 260,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, `Ravi S. - CML in deep remission; switched past T315I to ${d.name}. ✓`),
    }).setDepth(62)
  }

  private lose(): void {
    if (this.done) return
    this.done = true
    this.playing = false
    this.outcome = 'lose'
    Audio.sfx('lose')
    this.updateHud()

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 620, 300, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add.text(0, -116, 'Progression to blast crisis', { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) }).setOrigin(0.5)
    const why = this.mutated
      ? 'The T315I clone kept firing while the pocket sat open - imatinib, nilotinib and dasatinib are all blocked by the gatekeeper. Switch quickly to ponatinib or asciminib and re-plug the pocket.'
      : 'The ATP pocket sat open too long, so ATP kept docking and the kinase fired unchecked. Keep re-seating the TKI the moment the pocket re-opens.'
    const body = this.add
      .text(0, -78, `Ravi's blast burden hit 100% and CML transformed to blast phase.\n\n${why}`, { fontFamily: FONT, fontSize: '13.5px', color: css(PAL.cream), align: 'center', wordWrap: { width: 560 }, lineSpacing: 5 })
      .setOrigin(0.5, 0)
    cont.add([bg, title, body])

    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 112, w: 210, h: 46, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(62)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 112,
      w: 210,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'CML progressed to blast crisis - keep the ATP pocket plugged and switch TKIs at T315I.'),
    }).setDepth(62)
  }

  // ============================================================= headless test hooks
  // Dismiss the intro and begin phase 1.
  public proceedForTest(): void {
    this.proceed?.()
  }

  // Attempt to seat the current TKI in the defended pocket (same as clicking the pocket).
  public plugForTest(): void {
    this.attemptSeat()
  }

  // Force the T315I gatekeeper mutation now (skips the phase-1 deep-response wait).
  public mutateForTest(): void {
    this.deepAchievedP1 = true
    this.triggerMutation()
  }

  // Select a TKI by name and try to seat it (same as clicking a switch chip).
  public chooseForTest(name: string): void {
    const key = name.toLowerCase()
    if (!DRUGS[key]) return
    this.pickDrug(key)
  }

  // Push the blast burden (drive the lose path in a headless run).
  public setBurdenForTest(v: number): void {
    this.burden = Phaser.Math.Clamp(v, 0, BURDEN_MAX)
    if (this.burden >= BURDEN_MAX && this.playing) this.lose()
  }

  // Read the full state for assertions.
  public statusForTest(): Record<string, unknown> {
    return {
      phase: this.phase,
      burden: Math.round(this.burden),
      inhibited: this.inhibited,
      mutated: this.mutated,
      currentDrug: this.currentDrug,
      activeSite: this.activeSite,
      playing: this.playing,
      done: this.done,
      outcome: this.outcome,
    }
  }
}
