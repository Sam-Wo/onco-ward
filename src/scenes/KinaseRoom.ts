// TKI minigame, REBUILT as a lock-and-key structural-fit game (CML - BCR-ABL, patient Ravi S., 58).
// This replaces the dose/toxicity/monitor loop of TkiRoom with a tactile, proven-fun archetype:
// SHAPE-MATCH DRAG-AND-SNAP under plate-spinning pressure (think WarioWare "fit the shape" / a
// whack-a-mole where every mole needs the RIGHT key). The mechanic IS the mechanism.
//
// The biology, kept accurate:
//   BCR-ABL is a fusion tyrosine kinase stuck permanently ON. It binds ATP in a pocket between its
//   lobes and burns it to drive the leukaemic clone to proliferate. A TKI (imatinib) is an
//   ATP-COMPETITIVE inhibitor: a small molecule shaped to slot into that ATP pocket and switch the
//   kinase OFF. Resistance arrives as the T315I "gatekeeper" mutation - a bulky residue changes the
//   pocket's SHAPE so imatinib no longer fits; you must switch to a differently-shaped 3rd-generation
//   TKI (ponatinib) whose shape reaches past the gatekeeper.
//
// The loop (why it is fun):
//   1  FIRING KINASES pop up across the marrow, each with an OPEN ATP pocket and a charge ring
//      filling toward a FIRE. If it fires, the clone divides and the leukaemic burden climbs.
//   2  Grab the imatinib "key" and DRAG it into a pocket - a matching shape SNAPS shut (satisfying
//      lock), silencing that kinase and dropping the burden. Keep up as more fire faster.
//   3  The AHA / spike: a T315I-mutant kinase surfaces with a CHANGED pocket shape. Imatinib bounces
//      off it. You recognise it, switch to the freshly-unlocked ponatinib key (a different shape),
//      and snap the mutant shut. Now wild-type and mutant fire together - read each pocket, grab the
//      right key. Drive the burden to zero = deep molecular remission = WIN.
//
// PROTOTYPE: writes NOTHING to State (can't corrupt a real save). Standalone, replayable; scene key
// 'KinaseRoom'. Registration (main.ts + DevMenu) handled separately. No new i18n keys.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { Audio } from '../systems/audio'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { State } from '../state/GameState'
import { drawKinaseBody, drawPocket, drawKeyToken, keyFits, type Keyway } from '../systems/viz/KinaseFit'

const TAU = Math.PI * 2

// ---- play field ----
const FIELD = { x: 20, y: 60, w: 680, h: 408 }
const POCKET_R = 16
const SNAP_R = 50 // how close a released key needs to be to a pocket to attempt a fit

// fixed anchor slots so kinases never overlap and the layout reads cleanly
const ANCHORS: { x: number; y: number }[] = [
  { x: 150, y: 168 }, { x: 360, y: 150 }, { x: 570, y: 172 },
  { x: 150, y: 360 }, { x: 360, y: 390 }, { x: 570, y: 358 },
]

// ---- right column HUD ----
const COLX = 716
const COLW = 224

// ---- burden model (0 = deep molecular remission / win, 100 = blast crisis / lose) ----
const BURDEN_START = 52
const BURDEN_MAX = 100
const FIRE_PENALTY = 8 // a kinase firing bumps the burden this much
const REMISSION_RATE = 7 // %/s the burden falls while NO kinase is open (clone under control)
const PROLIF_PER_OPEN = 0.6 // %/s each currently-open kinase adds (background proliferation)
const RES_TRIGGER = 27 // drive the burden to here and resistance (T315I) surfaces
const RES_TIME_FALLBACK = 26 // ...or after this many seconds, whichever comes first
const RES_BUMP = 12 // the relapse pushes the burden back up

// ---- drug keys ----
interface DrugDef {
  name: string
  color: number
  way: Keyway
  fits: string // shown in the rack
}
const DRUGS: Record<string, DrugDef> = {
  imatinib: { name: 'Imatinib', color: PAL.antigen, way: 'wt', fits: 'fits the wild-type pocket' },
  ponatinib: { name: 'Ponatinib', color: PAL.decoyA, way: 't315i', fits: 'reaches past T315I' },
}

interface Kinase {
  x: number
  y: number
  anchor: number
  way: Keyway
  charge: number // 0..1 fire clock while open
  chargeRate: number
  silenced: boolean
  seatColor: number
  fading: boolean
}

interface RackCard {
  key: string
  x: number
  y: number
  w: number
  h: number
  bg: Phaser.GameObjects.Rectangle
  cont: Phaser.GameObjects.Container
}

export default class KinaseRoom extends Phaser.Scene {
  // ---- headless-test-visible state ----
  public playing = false
  public done = false
  public outcome: '' | 'win' | 'lose' = ''
  public burden = BURDEN_START
  public resistanceTriggered = false
  public silencedCount = 0

  private launch: LaunchData = {}

  // core loop state
  private kinases: Kinase[] = []
  private spawnTimer = 0
  private elapsed = 0
  private ponatinibUnlocked = false

  // input / drag
  private selectedKey = 'imatinib'
  private dragging = false
  private ghost?: Phaser.GameObjects.Container
  private hoverKinase?: Kinase

  // graphics
  private fieldG!: Phaser.GameObjects.Graphics
  private chargeG!: Phaser.GameObjects.Graphics

  // HUD
  private burdenFill!: Phaser.GameObjects.Rectangle
  private burdenTxt!: Phaser.GameObjects.Text
  private lineTxt!: Phaser.GameObjects.Text
  private mutTxt!: Phaser.GameObjects.Text
  private promptTxt!: Phaser.GameObjects.Text
  private cards: RackCard[] = []
  private rackLabel!: Phaser.GameObjects.Text
  private curBanner?: Phaser.GameObjects.Text

  private proceed?: () => void

  constructor() {
    super('KinaseRoom')
  }

  // ================================================================ lifecycle
  create(data?: LaunchData): void {
    this.launch = data ?? {}
    // reset (scenes are reused across restarts)
    this.playing = false
    this.done = false
    this.outcome = ''
    this.burden = BURDEN_START
    this.resistanceTriggered = false
    this.silencedCount = 0
    this.kinases = []
    this.spawnTimer = 0
    this.elapsed = 0
    this.ponatinibUnlocked = false
    this.selectedKey = 'imatinib'
    this.dragging = false
    this.ghost = undefined
    this.hoverKinase = undefined
    this.cards = []
    this.curBanner = undefined
    this.proceed = undefined

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 20, 'PATIENT ROOM - TYROSINE KINASE INHIBITOR (CML)', 18, PAL.scrub)
    label(this, GAME_W / 2, 42, "Fit the TKI key into each kinase's ATP pocket to silence it - when T315I changes the lock, switch keys.", 10.5, PAL.muted)

    addExitHatch(this, this.launch)

    // field backdrop
    this.add.rectangle(FIELD.x, FIELD.y, FIELD.w, FIELD.h, PAL.panel, 0.16).setOrigin(0).setStrokeStyle(1, PAL.line, 0.5)
    label(this, FIELD.x + 12, FIELD.y + 14, 'BONE MARROW - BCR-ABL+ clone', 10, PAL.muted, 0)

    this.fieldG = this.add.graphics().setDepth(3)
    this.chargeG = this.add.graphics().setDepth(6)

    this.buildRightColumn()
    this.buildRack()
    this.setupInput()

    this.updateHud()
    this.showIntro()
  }

  // ================================================================ right column HUD
  private buildRightColumn(): void {
    this.add.rectangle(COLX, FIELD.y, COLW, FIELD.h, PAL.panel, 0.3).setOrigin(0).setStrokeStyle(1, PAL.line)

    // therapy line
    label(this, COLX + 12, FIELD.y + 16, 'THERAPY', 9, PAL.antigen, 0)
    this.lineTxt = this.add.text(COLX + 12, FIELD.y + 30, 'Imatinib (1st-gen TKI)', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) })

    // leukaemic burden meter (the win/lose clock)
    const my = FIELD.y + 64
    label(this, COLX + 12, my, 'LEUKAEMIC BURDEN', 11, PAL.cream, 0)
    this.add.rectangle(COLX + 12, my + 16, COLW - 24, 14, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.add.rectangle(COLX + COLW - 12 - 3, my + 16, 3, 14, PAL.bad).setOrigin(0) // blast-crisis edge
    this.burdenFill = this.add.rectangle(COLX + 12, my + 16, 0, 14, PAL.good).setOrigin(0)
    this.burdenTxt = this.add.text(COLX + 12, my + 34, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.good) })
    label(this, COLX + 12, my + 52, 'Drive it to 0 for a deep molecular remission.', 9.5, PAL.muted, 0)

    // mutation readout (revealed at the T315I event)
    this.mutTxt = this.add
      .text(COLX + 12, FIELD.y + 132, '', { fontFamily: FONT, fontSize: '11.5px', color: css(PAL.bad), wordWrap: { width: COLW - 24 }, lineSpacing: 3 })
      .setDepth(2)

    // legend
    const ly = FIELD.y + 210
    label(this, COLX + 12, ly, 'THE LOCKS', 10, PAL.antigen, 0)
    const legG = this.add.graphics().setDepth(2)
    drawPocket(legG, COLX + 28, ly + 34, 13, 'wt', {})
    label(this, COLX + 48, ly + 26, 'Wild-type pocket', 10.5, PAL.cream, 0)
    label(this, COLX + 48, ly + 40, 'imatinib fits', 9.5, PAL.antigen, 0)
    drawPocket(legG, COLX + 28, ly + 78, 13, 't315i', {})
    label(this, COLX + 48, ly + 70, 'T315I gatekeeper', 10.5, PAL.cream, 0)
    label(this, COLX + 48, ly + 84, 'needs ponatinib', 9.5, PAL.decoyA, 0)

    // running prompt
    this.promptTxt = this.add
      .text(COLX + 12, FIELD.y + FIELD.h - 60, '', { fontFamily: FONT, fontSize: '11px', color: css(PAL.warn), wordWrap: { width: COLW - 24 }, lineSpacing: 3 })
      .setDepth(2)
  }

  // ================================================================ drug rack (bottom)
  private buildRack(): void {
    this.add.rectangle(0, GAME_H - 66, GAME_W, 66, PAL.ink).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(15)
    this.rackLabel = this.add.text(16, GAME_H - 63, 'YOUR TKI KEYS - drag onto a pocket (or tap a pocket)', { fontFamily: FONT, fontSize: '11px', color: css(PAL.scrub) }).setDepth(16)
    this.addCard('imatinib')
    this.styleCards()
  }

  private addCard(key: string): void {
    const d = DRUGS[key]
    const w = 210
    const h = 44
    const idx = this.cards.length
    const x = 20 + idx * (w + 14) + w / 2
    const y = GAME_H - 26
    const bg = this.add.rectangle(0, 0, w, h, PAL.panel).setStrokeStyle(2, PAL.line)
    const g = this.add.graphics()
    drawKeyToken(g, -w / 2 + 24, -2, 12, d.way, d.color)
    const nm = this.add.text(-w / 2 + 46, -12, d.name, { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream) })
    const fit = this.add.text(-w / 2 + 46, 5, d.fits, { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) })
    const cont = this.add.container(x, y, [bg, g, nm, fit]).setDepth(16)
    this.cards.push({ key, x, y, w, h, bg, cont })
  }

  private styleCards(): void {
    for (const c of this.cards) {
      const on = c.key === this.selectedKey
      c.bg.setStrokeStyle(on ? 3 : 2, on ? DRUGS[c.key].color : PAL.line).setFillStyle(on ? PAL.panelHi : PAL.panel)
    }
  }

  private cardAt(px: number, py: number): RackCard | undefined {
    return this.cards.find((c) => Math.abs(px - c.x) <= c.w / 2 && Math.abs(py - c.y) <= c.h / 2)
  }

  // ================================================================ input (drag-and-snap)
  private setupInput(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      Audio.unlock()
      if (!this.playing || this.done) return
      const card = this.cardAt(p.x, p.y)
      if (card) {
        this.selectKey(card.key)
        this.beginDrag(p)
        return
      }
      // pressing anywhere in the field picks up the currently-selected key to drag onto a pocket
      if (p.y < GAME_H - 66 && p.x < COLX) this.beginDrag(p)
    })
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.dragging) return
      this.ghost?.setPosition(p.x, p.y)
      this.hoverKinase = this.openPocketAt(p.x, p.y)
    })
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.endDrag(p))
  }

  private selectKey(key: string): void {
    if (!this.ponatinibUnlocked && key === 'ponatinib') return
    this.selectedKey = key
    Audio.sfx('hover')
    this.styleCards()
  }

  private beginDrag(p: Phaser.Input.Pointer): void {
    this.dragging = true
    this.ghost?.destroy()
    const d = DRUGS[this.selectedKey]
    const g = this.add.graphics()
    drawKeyToken(g, 0, 0, 15, d.way, d.color)
    this.ghost = this.add.container(p.x, p.y, [g]).setDepth(40).setAlpha(0.92)
    this.hoverKinase = this.openPocketAt(p.x, p.y)
  }

  private endDrag(p: Phaser.Input.Pointer): void {
    if (!this.dragging) return
    this.dragging = false
    this.ghost?.destroy()
    this.ghost = undefined
    this.hoverKinase = undefined
    if (!this.playing || this.done) return
    const k = this.openPocketAt(p.x, p.y)
    if (k) this.attemptFit(k, this.selectedKey)
  }

  private openPocketAt(px: number, py: number): Kinase | undefined {
    let best: Kinase | undefined
    let bestD = SNAP_R
    for (const k of this.kinases) {
      if (k.silenced) continue
      const d = Phaser.Math.Distance.Between(px, py, k.x, k.y)
      if (d <= bestD) {
        bestD = d
        best = k
      }
    }
    return best
  }

  // ================================================================ fitting a key
  private attemptFit(k: Kinase, key: string): void {
    const d = DRUGS[key]
    if (!keyFits(d.way, k.way)) {
      this.bounce(k, d)
      return
    }
    // snap it shut
    k.silenced = true
    k.charge = 0
    k.seatColor = d.color
    this.silencedCount++
    this.burden = Math.max(0, this.burden - (k.way === 't315i' ? 9 : 7))
    Audio.sfx('bind')
    this.spark(k.x, k.y, d.color)
    this.flashText(k.x, k.y - 44, 'silenced', d.color)
    // linger briefly as a locked kinase, then the eliminated clone fades and frees the slot
    this.time.delayedCall(900, () => this.retireKinase(k))
    this.updateHud()
  }

  private bounce(k: Kinase, d: DrugDef): void {
    Audio.sfx('back')
    this.cameras.main.shake(110, 0.004)
    // a ghost token that visibly bounces off the pocket
    const g = this.add.graphics()
    drawKeyToken(g, 0, 0, 14, d.way, d.color)
    const tok = this.add.container(k.x, k.y - 40, [g]).setDepth(30)
    this.tweens.add({ targets: tok, y: k.y - 8, duration: 120, yoyo: true, ease: 'Quad.in', onComplete: () => tok.destroy() })
    const why = k.way === 't315i' ? "doesn't fit - T315I gatekeeper" : "doesn't fit this pocket"
    this.flashText(k.x, k.y - 52, why, PAL.bad)
    if (k.way === 't315i') this.flashText(k.x, k.y - 72, 'switch to ponatinib', PAL.warn)
  }

  private retireKinase(k: Kinase): void {
    if (k.fading) return
    k.fading = true
    const i = this.kinases.indexOf(k)
    if (i >= 0) this.kinases.splice(i, 1)
  }

  // ================================================================ spawning + firing
  private spawnKinase(forceWay?: Keyway): void {
    const used = new Set(this.kinases.map((k) => k.anchor))
    const free: number[] = []
    for (let i = 0; i < ANCHORS.length; i++) if (!used.has(i)) free.push(i)
    if (!free.length) return
    const anchor = free[Phaser.Math.Between(0, free.length - 1)]
    const way: Keyway = forceWay ?? (this.resistanceTriggered && Math.random() < 0.45 ? 't315i' : 'wt')
    const a = ANCHORS[anchor]
    // charge fills a little faster as the case wears on (rising pressure)
    const rate = 0.11 + Math.min(0.06, this.elapsed * 0.0016) + (way === 't315i' ? 0.02 : 0)
    const k: Kinase = { x: a.x, y: a.y, anchor, way, charge: 0, chargeRate: rate, silenced: false, seatColor: 0, fading: false }
    this.kinases.push(k)
  }

  private fire(k: Kinase): void {
    k.charge = 0
    this.burden = Math.min(BURDEN_MAX, this.burden + FIRE_PENALTY)
    Audio.sfx('fire')
    const ring = this.add.circle(k.x, k.y, POCKET_R).setStrokeStyle(3, PAL.tumor, 0.9).setDepth(7)
    this.tweens.add({ targets: ring, radius: 70, alpha: 0, duration: 520, onComplete: () => ring.destroy() })
    this.cameras.main.flash(70, 181, 71, 155)
    this.flashText(k.x, k.y - 44, 'fires - clone divides', PAL.tumor)
  }

  // ================================================================ intro gate
  private showIntro(): void {
    const objs: Phaser.GameObjects.GameObject[] = []
    const cw = 660
    const ch = 372
    const cx = GAME_W / 2
    const cy = GAME_H / 2
    const left = cx - cw / 2
    const top = cy - ch / 2
    const pad = 30
    const x0 = left + pad

    objs.push(this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.85).setOrigin(0).setDepth(500).setInteractive())
    objs.push(this.add.rectangle(cx, cy, cw, ch, PAL.panel).setStrokeStyle(2, PAL.scrub).setDepth(501))
    objs.push(this.add.text(x0, top + pad, 'TARGETED THERAPY', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(502))
    objs.push(
      this.add.text(x0, top + pad + 20, 'Lock & Key - Silencing BCR-ABL', { fontFamily: FONT, fontSize: '22px', color: css(PAL.scrub), fontStyle: 'bold', wordWrap: { width: cw - pad * 2 } }).setDepth(502),
    )
    objs.push(this.add.rectangle(x0, top + pad + 58, 120, 2, PAL.scrub).setOrigin(0).setDepth(502))

    const rows: [string, string][] = [
      ['WHY', "Ravi's CML is driven by the BCR-ABL fusion kinase - stuck ON, burning ATP in its pocket to make the leukaemic clone divide. A TKI is a small molecule shaped to plug that ATP pocket and switch it off."],
      ['DO', 'Kinases keep firing. Drag the imatinib KEY into a pocket to snap it shut (or tap a pocket). Each pocket has a SHAPE - the right-shaped key locks; the wrong one bounces.'],
      ['SWITCH', 'When the T315I gatekeeper mutation changes a pocket, imatinib no longer fits - switch to the ponatinib key that reaches past it. Drive the burden to 0 for a molecular remission.'],
    ]
    let ry = top + pad + 80
    for (const [lab, body] of rows) {
      objs.push(this.add.text(x0, ry, lab, { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub), fontStyle: 'bold' }).setDepth(502))
      const b = this.add.text(x0 + 70, ry - 1, body, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), wordWrap: { width: cw - pad * 2 - 70 }, lineSpacing: 4 }).setDepth(502)
      objs.push(b)
      ry += Math.max(b.height, 18) + 14
    }

    this.proceed = () => {
      this.proceed = undefined
      objs.forEach((o) => o.destroy())
      this.startPlay()
    }
    objs.push(
      new Button(this, { x: cx + cw / 2 - 96, y: cy + ch / 2 - 34, w: 152, h: 40, label: 'Begin ▸', color: PAL.scrub, textColor: PAL.ink, onClick: () => this.proceed?.() }).setDepth(503),
    )
  }

  private startPlay(): void {
    if (this.playing) return
    this.playing = true
    this.spawnKinase('wt')
    this.spawnKinase('wt')
    this.banner('Plug the ATP pockets - silence BCR-ABL', PAL.antigen)
  }

  // ================================================================ main loop
  update(_t: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05)

    if (this.playing && !this.done) {
      this.elapsed += dt

      // spawn pressure - ramps a little across the case
      this.spawnTimer -= dt
      if (this.spawnTimer <= 0) {
        this.spawnTimer = Math.max(1.25, 2.2 - this.elapsed * 0.035)
        const cap = this.resistanceTriggered ? 5 : 3
        if (this.kinases.filter((k) => !k.silenced).length < cap) this.spawnKinase()
      }

      // charge the open kinases; fire the ones that fill
      let openCount = 0
      for (const k of this.kinases) {
        if (k.silenced) continue
        openCount++
        k.charge += k.chargeRate * dt
        if (k.charge >= 1) this.fire(k)
      }

      // burden dynamics: open kinases proliferate; an empty field slides toward remission
      if (openCount === 0) this.burden = Math.max(0, this.burden - REMISSION_RATE * dt)
      else this.burden = Math.min(BURDEN_MAX, this.burden + PROLIF_PER_OPEN * openCount * dt)

      // resistance: once the clone is well controlled (or enough time passes), T315I surfaces
      if (!this.resistanceTriggered && (this.burden <= RES_TRIGGER || this.elapsed >= RES_TIME_FALLBACK)) {
        this.triggerResistance()
      }
      // don't let the player win before the T315I teaching moment happens
      if (!this.resistanceTriggered) this.burden = Math.max(this.burden, RES_TRIGGER)

      if (this.burden >= BURDEN_MAX) this.lose()
      else if (this.resistanceTriggered && this.burden <= 0) this.win()

      this.updateHud()
    }

    this.drawField()
    this.drawCharge()
  }

  // ================================================================ the T315I turn
  private triggerResistance(): void {
    if (this.resistanceTriggered) return
    this.resistanceTriggered = true
    this.burden = Math.min(BURDEN_MAX, this.burden + RES_BUMP)
    this.unlockPonatinib()
    // a mutant clone surfaces immediately (plus wild-type keeps coming)
    this.spawnKinase('t315i')
    Audio.sfx('alarm')
    this.cameras.main.flash(200, 224, 103, 79)
    this.mutTxt.setText('MUTATION ANALYSIS: T315I gatekeeper - the ATP pocket changed shape. Imatinib no longer fits.').setColor(css(PAL.bad))
    this.lineTxt.setText('Resistance - re-sequence TKI')
    this.banner('RESISTANCE - T315I gatekeeper mutation', PAL.bad)
    this.updateHud()
  }

  private unlockPonatinib(): void {
    if (this.ponatinibUnlocked) return
    this.ponatinibUnlocked = true
    this.addCard('ponatinib')
    const c = this.cards[this.cards.length - 1]
    c.cont.setAlpha(0).setScale(0.9)
    this.tweens.add({ targets: c.cont, alpha: 1, scale: 1, duration: 260, ease: 'Back.out' })
    this.selectKey('ponatinib')
    Audio.sfx('unlock')
  }

  // ================================================================ drawing
  private drawField(): void {
    const g = this.fieldG
    g.clear()
    for (const k of this.kinases) {
      drawKinaseBody(g, k.x, k.y, k.silenced)
      drawPocket(g, k.x, k.y - 4, POCKET_R, k.way, k.silenced ? { silenced: true, seatColor: k.seatColor } : {})
    }
  }

  private drawCharge(): void {
    const g = this.chargeG
    g.clear()
    if (this.done) return
    for (const k of this.kinases) {
      if (k.silenced) continue
      const px = k.x
      const py = k.y - 4
      // "fit / no-fit" hint while dragging a key
      if (this.dragging) {
        const fits = keyFits(DRUGS[this.selectedKey].way, k.way)
        const hot = this.hoverKinase === k
        g.lineStyle(hot ? 3 : 2, fits ? PAL.good : PAL.bad, hot ? 0.95 : 0.5)
        g.strokeCircle(px, py, POCKET_R + (hot ? 9 : 6))
      }
      // fire-charge ring (fills clockwise toward a FIRE)
      const frac = Phaser.Math.Clamp(k.charge, 0, 1)
      if (frac > 0.001) {
        g.lineStyle(3, this.lerp(PAL.warn, PAL.bad, frac), 0.95)
        g.beginPath()
        g.arc(px, py, POCKET_R + 6, -Math.PI / 2, -Math.PI / 2 + frac * TAU)
        g.strokePath()
      }
    }
  }

  // ================================================================ HUD
  private updateHud(): void {
    const bt = Phaser.Math.Clamp(this.burden / 100, 0, 1)
    this.burdenFill.width = (COLW - 24) * bt
    this.burdenFill.setFillStyle(this.lerp(PAL.good, PAL.bad, bt))
    const tag = this.burden > 60 ? 'high' : this.burden > 30 ? 'partial response' : this.burden > 4 ? 'major response' : 'deep remission'
    this.burdenTxt.setText(`${Math.round(this.burden)}% - ${tag}`).setColor(css(bt > 0.7 ? PAL.bad : bt > 0.4 ? PAL.warn : PAL.good))

    if (this.playing && !this.done) {
      if (this.resistanceTriggered) this.promptTxt.setText('Read each pocket: wild-type -> imatinib, red T315I -> ponatinib. Snap them shut before they fire.')
      else this.promptTxt.setText('Drag imatinib into each open pocket before its charge ring completes and it fires.')
    } else {
      this.promptTxt.setText('')
    }
  }

  private lerp(a: number, b: number, t: number): number {
    const c = Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.IntegerToColor(a), Phaser.Display.Color.IntegerToColor(b), 100, Math.round(Phaser.Math.Clamp(t, 0, 1) * 100))
    return Phaser.Display.Color.GetColor(c.r, c.g, c.b)
  }

  // ================================================================ fx
  private spark(x: number, y: number, color: number): void {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + Math.random() * 0.4
      const dot = this.add.circle(x, y, Phaser.Math.Between(2, 4), color, 0.95).setDepth(30)
      const dist = Phaser.Math.Between(20, 52)
      this.tweens.add({ targets: dot, x: x + Math.cos(a) * dist, y: y + Math.sin(a) * dist, alpha: 0, scale: 0.3, duration: 360, ease: 'Cubic.out', onComplete: () => dot.destroy() })
    }
  }

  private flashText(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '12.5px', color: css(color), backgroundColor: css(PAL.ink), padding: { x: 5, y: 2 } }).setOrigin(0.5).setDepth(45)
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 1100, onComplete: () => t.destroy() })
  }

  private banner(text: string, color: number): void {
    this.curBanner?.destroy()
    const t = this.add.text(GAME_W / 2, 72, text, { fontFamily: FONT, fontSize: '18px', color: css(color), align: 'center', backgroundColor: css(PAL.ink), padding: { x: 10, y: 5 } }).setOrigin(0.5).setDepth(45).setAlpha(0)
    this.curBanner = t
    this.tweens.add({ targets: t, alpha: 1, y: 64, duration: 200 })
    this.time.delayedCall(1500, () =>
      this.tweens.add({ targets: t, alpha: 0, duration: 400, onComplete: () => { t.destroy(); if (this.curBanner === t) this.curBanner = undefined } }),
    )
  }

  // ================================================================ win / lose
  private win(): void {
    if (this.done) return
    this.done = true
    this.playing = false
    this.outcome = 'win'
    Audio.sfx('win')
    // Campaign run (Ravi's CML, entered from his bedside): record completion so the case closes. Practice
    // runs (#KinaseRoom, Dev Menu, Library replay) write nothing.
    if (!isPractice(this.launch)) {
      const c = State.case('cml_tki')
      if (!c.roomsCleared.includes('tki')) c.roomsCleared.push('tki')
      c.complete = true
      State.save()
    }

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 700, 360, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -158, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub) }).setOrigin(0.5)
    const title = this.add.text(0, -132, 'Deep molecular remission', { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -100,
        'You silenced BCR-ABL by fitting a TKI into its ATP pocket - the same ATP-competitive mechanism imatinib uses to switch ' +
          'the constitutively active fusion kinase OFF, so the leukaemic clone stops proliferating.\n\n' +
          'When the T315I gatekeeper mutation reshaped the pocket, imatinib bounced - a single bulky residue is enough to abolish ' +
          'the fit. Recognising that and switching to PONATINIB, a 3rd-generation TKI shaped to reach past the gatekeeper, ' +
          'restored control and drove Ravi to a deep molecular response.\n\n' +
          'The idea to keep: targeted therapy is structural complementarity. Resistance is often a shape change at the target, ' +
          'and the answer is a differently-shaped drug - not just more of the same one.',
        { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: 636 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 150, w: 210, h: 46, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(62)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 150,
      w: 210,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'Ravi S. - CML in deep molecular remission after re-sequencing past T315I to ponatinib. ✓'),
    }).setDepth(62)
  }

  private lose(): void {
    if (this.done) return
    this.done = true
    this.playing = false
    this.outcome = 'lose'
    Audio.sfx('lose')
    this.updateHud()

    const why = this.resistanceTriggered
      ? 'The kinases fired faster than you could seat a key. Once T315I is on the field, read each pocket by shape - red gatekeeper pockets only take ponatinib - and snap them shut before their charge rings complete.'
      : 'ATP kept docking the open pockets and the kinase fired unchecked. Drag imatinib into each open pocket the moment it appears, before its charge ring fills.'

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 620, 280, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add.text(0, -108, 'Progression to blast crisis', { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) }).setOrigin(0.5)
    const body = this.add
      .text(0, -72, `Ravi's leukaemic burden hit 100% and the CML transformed to blast phase.\n\n${why}`, { fontFamily: FONT, fontSize: '13.5px', color: css(PAL.cream), align: 'center', wordWrap: { width: 560 }, lineSpacing: 5 })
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
      onClick: () => leaveRoom(this, this.launch, 'CML progressed to blast crisis - keep the ATP pockets plugged and switch TKIs when T315I changes the lock.'),
    }).setDepth(62)
  }

  // ================================================================ headless test hook
  // Drives a full WIN with no pointer input: begin, exercise the T315I switch (fitting the mutant
  // with ponatinib and a wild-type with imatinib), then drive the burden to remission and win.
  public autoWinForTest(): void {
    if (this.done) return
    if (!this.playing) this.startPlay()
    this.triggerResistance() // unlocks ponatinib + surfaces a T315I clone
    if (!this.kinases.some((k) => k.way === 'wt' && !k.silenced)) this.spawnKinase('wt')
    // seat every open kinase with the correctly-shaped key (exercises both keyFits branches)
    for (const k of this.kinases.slice()) {
      if (!k.silenced) this.attemptFit(k, k.way === 't315i' ? 'ponatinib' : 'imatinib')
    }
    this.burden = 0
    this.win()
  }
}
