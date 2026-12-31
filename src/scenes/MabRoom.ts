import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { CASE1_ID } from '../data/case1'
import { Button, label } from '../ui/widgets'
import { howToCard, coachCallout } from '../ui/howto'
import { AsteroidsPilot } from '../systems/AsteroidsPilot'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { Audio } from '../systems/audio'
import { t } from '../i18n'

// Pilot control scheme for the antibody: 'dock' (fly + gently dock onto the receptor to bind - the
// prototype) or 'shoot' (fly + fire antibody projectiles - the original). Flip to revert.
const PILOT_MODE: 'shoot' | 'dock' = 'dock'

// Touch: a dragged token is lifted this far above the finger so it isn't hidden under it.
const TOUCH_LIFT = 40
const isTouch = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

// Treatment Room 1 - the mAb minigame (design doc §6 Beat 2). Mechanism = mechanic:
//   • Each HER2+ cell displays THREE surface receptors - one true HER2 (cyan) + two decoys.
//     Drag trastuzumab onto the HER2 receptor. Drop it on a decoy and it won't bind: that IS
//     antibody specificity, felt rather than told.
//   • Binding HER2 opsonises (flags) the cell. Then "call in support" - NK cells arrive and
//     lyse the flagged cells (ADCC). That two-stage bind→ADCC loop is the whole modality.
//   • Clear the durable-response threshold and a few clones still survive - the seed of the
//     resistance beat that follows.

type PipType = 'her2' | 'decoyA' | 'decoyB'

interface Pip {
  type: PipType
  x: number
  y: number
  sprite: Phaser.GameObjects.Image
  bound: boolean
  cell: Cell
  abIcon?: Phaser.GameObjects.Image // the stuck-on antibody, cleaned up when the cell is lysed
}

interface Cell {
  i: number
  x: number
  y: number
  blob: Phaser.GameObjects.Image
  ring: Phaser.GameObjects.Arc
  pips: Pip[]
  flagged: boolean
  alive: boolean
}

const PIP_COLOR: Record<PipType, number> = {
  her2: PAL.antigen,
  decoyA: PAL.decoyA,
  decoyB: PAL.decoyB,
}

export default class MabRoom extends Phaser.Scene {
  private cells: Cell[] = []
  private pips: Pip[] = []
  private total = 12
  private target = 10 // durable-response threshold (~83%)
  private killed = 0
  private flaggedCount = 0
  private meterFill!: Phaser.GameObjects.Rectangle
  private counter!: Phaser.GameObjects.Text
  private adccBtn!: Button
  private ending = false // durable threshold reached; freeze further kills → the rest survive
  private done = false
  private started = false // held false behind the How-to-play card
  private dismissCoach?: () => void

  // Asteroids-style keyboard pilot: fly + fire antibodies. Mouse drag still works in parallel.
  // Not created on touch devices (no keyboard): drag is the whole control scheme there.
  private pilot?: AsteroidsPilot
  private keyAdcc!: Phaser.Input.Keyboard.Key
  private launch: LaunchData = {}

  constructor() {
    super('MabRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    addExitHatch(this, this.launch)
    this.cells = []
    this.pips = []
    this.killed = 0
    this.flaggedCount = 0
    this.done = false
    this.started = false
    this.dismissCoach = undefined

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 26, t('mab.title'), 18, PAL.scrub)
    label(this, GAME_W / 2, 48, t('mab.subtitle'), 13, PAL.muted)

    this.ending = false

    this.buildMeter()
    this.buildCluster()
    this.buildTray()
    this.setupDragging()
    this.setupKeyboard()

    // Onboarding: hold the field behind the shared How-to-play card until the player hits Begin.
    howToCard(this, 'mab', () => {
      this.started = true
      const firstHer2 = this.pips.find((p) => p.type === 'her2')
      if (firstHer2) {
        this.dismissCoach = coachCallout(this, {
          text: 'Step 1: Click this glowing cyan HER2 receptor (or drag an antibody onto it)',
          y: 136,
          ringX: firstHer2.x,
          ringY: firstHer2.y,
          ringR: 20,
          accent: PAL.antigen,
        })
      }
    })
  }

  // ---- Asteroids-style keyboard pilot (Attending Mode only; General Audience keeps pure drag/click clarity) ----
  private setupKeyboard(): void {
    this.keyAdcc = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER)
    this.pilot = undefined
    if (isTouch() || State.difficulty === 'general') {
      if (!isTouch()) label(this, GAME_W / 2, GAME_H - 12, 'Drag an antibody onto a cyan HER2 receptor (or click a receptor directly) · Enter triggers NK kill', 12, PAL.muted)
      return
    }
    const bounds = { x: 20, y: 92, w: GAME_W - 40, h: GAME_H - 92 - 66 }
    this.pilot = new AsteroidsPilot(
      this,
      bounds,
      {
        getTargets: () => this.pips.filter((p) => p.cell.alive).map((p) => ({ x: p.x, y: p.y, pip: p })),
        onHit: (pip) => this.applyToPip(pip as Pip),
      },
      undefined,
      PILOT_MODE,
    )
    const controls =
      PILOT_MODE === 'dock'
        ? t('mab.controls.dock')
        : t('mab.controls.shoot')
    label(this, GAME_W / 2, GAME_H - 12, t('mab.controls.line', { controls }), 12, PAL.muted)
  }

  update(_t: number, delta: number): void {
    if (!this.started) return
    if (this.pilot) {
      this.pilot.enabled = !this.done
      this.pilot.update(delta / 1000)
    }
    if (Phaser.Input.Keyboard.JustDown(this.keyAdcc) && this.flaggedCount > 0 && !this.ending) this.triggerAdcc()
  }

  // ---- HUD: kill meter + counter + persistent hint ----
  private buildMeter(): void {
    const x = 40
    const y = 70
    const w = GAME_W - 80
    this.add.rectangle(x, y, w, 14, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    // target marker
    this.add.rectangle(x + w * (this.target / this.total), y - 3, 2, 20, PAL.cream).setOrigin(0)
    this.meterFill = this.add.rectangle(x, y, 0, 14, PAL.good).setOrigin(0)
    this.counter = this.add
      .text(x, y + 20, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) })
      .setOrigin(0, 0)
    // persistent one-line hint (non-blocking; never covers the cluster)
    this.add
      .text(
        GAME_W / 2,
        y + 40,
        t('mab.hint'),
        { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) },
      )
      .setOrigin(0.5, 0)
    this.updateHud()
  }

  private updateHud(): void {
    const w = GAME_W - 80
    this.meterFill.width = w * (this.killed / this.total)
    this.counter.setText(
      t('mab.hud.status', { killed: this.killed, total: this.total, flagged: this.flaggedCount, target: this.target }),
    )
  }

  // ---- Tumor cluster: 12 HER2+ cells on a jittered grid ----
  private buildCluster(): void {
    const cols = 4
    const rows = 3
    const ox = [-225, -75, 75, 225]
    const oy = [-95, 0, 95]
    let i = 0
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = GAME_W / 2 + ox[c] + Phaser.Math.Between(-12, 12)
        const y = 300 + oy[r] + Phaser.Math.Between(-10, 10)
        this.makeCell(i++, x, y)
      }
    }
  }

  private makeCell(i: number, x: number, y: number): void {
    const ring = this.add.circle(x, y, 30).setStrokeStyle(3, PAL.antigen, 0).setDepth(2)
    const blob = this.add.image(x, y, 'blob').setDisplaySize(52, 52).setTint(PAL.tumor).setDepth(3)
    this.tweens.add({ targets: blob, scale: blob.scale * 1.04, duration: 1400 + i * 60, yoyo: true, repeat: -1, ease: 'Sine.inOut' })

    const cell: Cell = { i, x, y, blob, ring, pips: [], flagged: false, alive: true }

    // three receptors at 120° apart; one is the true HER2, the other two decoys (shuffled).
    const types: PipType[] = Phaser.Utils.Array.Shuffle(['her2', 'decoyA', 'decoyB'])
    const a0 = Phaser.Math.Between(0, 360)
    types.forEach((type, k) => {
      const ang = Phaser.Math.DegToRad(a0 + k * 120)
      const px = x + Math.cos(ang) * 30
      const py = y + Math.sin(ang) * 30
      const sprite = this.add.image(px, py, 'pip').setDisplaySize(15, 15).setTint(PIP_COLOR[type]).setDepth(4)
      if (type === 'her2') this.tweens.add({ targets: sprite, alpha: 0.5, duration: 700, yoyo: true, repeat: -1 })
      const pip: Pip = { type, x: px, y: py, sprite, bound: false, cell }
      // Click-to-send fallback for trackpad/non-gamer players who find drag-and-drop finicky.
      sprite.setInteractive(new Phaser.Geom.Circle(8, 8, 18), Phaser.Geom.Circle.Contains)
      sprite.input!.cursor = 'pointer'
      sprite.on('pointerdown', () => this.flyTokenToPip(pip))
      cell.pips.push(pip)
      this.pips.push(pip)
    })
    this.cells.push(cell)
  }

  // ---- Antibody tray (reusable applicators) ----
  private tokenHome: { x: number; y: number }[] = []
  private buildTray(): void {
    const y = GAME_H - 44
    label(this, 90, y - 34, t('mab.tray.drug'), 13, PAL.antibody)
    label(this, 90, y - 18, t('mab.tray.drag'), 12, PAL.muted)
    for (let k = 0; k < 4; k++) {
      const x = 150 + k * 46
      this.tokenHome.push({ x, y })
      this.makeToken(x, y)
    }
  }

  private makeToken(x: number, y: number): Phaser.GameObjects.Image {
    const t = this.add.image(x, y, 'antibody').setDisplaySize(34, 34).setTint(PAL.antibody).setDepth(20)
    t.setInteractive({ draggable: true, useHandCursor: true })
    t.setData('home', { x, y })
    return t
  }

  private setupDragging(): void {
    this.input.on('dragstart', (p: Phaser.Input.Pointer, o: Phaser.GameObjects.Image) => {
      o.setDepth(40).setScale(o.scale * 1.15)
      if (p.wasTouch) o.setPosition(p.x, p.y - TOUCH_LIFT) // lift it out from under the finger
    })
    this.input.on('drag', (p: Phaser.Input.Pointer, o: Phaser.GameObjects.Image, dx: number, dy: number) => {
      if (p.wasTouch) o.setPosition(p.x, p.y - TOUCH_LIFT)
      else o.setPosition(dx, dy)
    })
    this.input.on('dragend', (_p: Phaser.Input.Pointer, o: Phaser.GameObjects.Image) => {
      this.resolveDrop(o)
    })

    this.adccBtn = new Button(this, {
      x: GAME_W - 150,
      y: GAME_H - 44,
      w: 250,
      h: 52,
      label: t('mab.adcc.button'),
      color: PAL.nk,
      textColor: PAL.ink,
      disabled: true,
      onClick: () => this.triggerAdcc(),
    })
    this.adccBtn.setDepth(20)
  }

  private resolveDrop(token: Phaser.GameObjects.Image): void {
    const home = token.getData('home') as { x: number; y: number }
    // nearest pip within grab radius
    let near: Pip | null = null
    let best = 30
    for (const p of this.pips) {
      if (!p.cell.alive) continue
      const d = Phaser.Math.Distance.Between(token.x, token.y, p.x, p.y)
      if (d < best) {
        best = d
        near = p
      }
    }

    const resetToken = () => {
      this.tweens.add({ targets: token, x: home.x, y: home.y, duration: 200, ease: 'Back.out' })
      token.setDisplaySize(34, 34).setDepth(20)
    }

    if (near) this.applyToPip(near)
    resetToken()
  }

  // Shared hit resolution for mouse-drop AND keyboard-bind. Returns true on a successful HER2 bind.
  private applyToPip(pip: Pip): boolean {
    if (this.ending) return false
    if (pip.type === 'her2' && !pip.bound) {
      this.bind(pip)
      this.flashText(pip.x, pip.y - 24, t('mab.flash.bound'), PAL.good)
      return true
    } else if (pip.bound) {
      this.flashText(pip.x, pip.y - 24, t('mab.flash.alreadyBound'), PAL.muted)
    } else {
      // decoy - teach specificity
      this.flashText(pip.x, pip.y - 24, t('mab.flash.notHer2'), PAL.warn)
      this.tweens.add({ targets: pip.sprite, x: pip.x + 4, duration: 40, yoyo: true, repeat: 3 })
    }
    return false
  }

  private bind(pip: Pip): void {
    this.dismissCoach?.()
    this.dismissCoach = undefined
    Audio.sfx('bind')
    pip.bound = true
    this.tweens.killTweensOf(pip.sprite)
    pip.sprite.setAlpha(1).setDisplaySize(17, 17)
    // stick a little antibody icon on the receptor (tracked so it's removed when the cell dies)
    const ab = this.add.image(pip.x, pip.y, 'antibody').setDisplaySize(20, 20).setTint(PAL.antibody).setDepth(5)
    pip.abIcon = ab
    this.tweens.add({ targets: ab, scale: ab.scale * 1.2, duration: 120, yoyo: true })

    const cell = pip.cell
    if (!cell.flagged) {
      cell.flagged = true
      this.flaggedCount++
      // opsonised glow ring
      this.tweens.add({ targets: cell.ring, strokeAlpha: 0.9, duration: 200 })
      cell.ring.setStrokeStyle(3, PAL.antigen, 0.9)
      this.tweens.add({ targets: cell.ring, scale: { from: 1.15, to: 1 }, duration: 220, ease: 'Back.out' })
    }
    this.adccBtn.setDisabled(this.flaggedCount === 0)
    this.adccBtn.setPulse(this.flaggedCount > 0)
    this.updateHud()
  }

  // Send a visual antibody from the tray to a clicked receptor so simple clicking works alongside drag-and-drop.
  private flyTokenToPip(pip: Pip): void {
    if (!this.started || this.done || this.ending || !pip.cell.alive) return
    Audio.unlock()
    const start = this.tokenHome[0] ?? { x: 150, y: GAME_H - 44 }
    const fly = this.add.image(start.x, start.y, 'antibody').setDisplaySize(28, 28).setTint(PAL.antibody).setDepth(38)
    this.tweens.add({
      targets: fly,
      x: pip.x,
      y: pip.y,
      duration: 210,
      ease: 'Quad.out',
      onComplete: () => {
        fly.destroy()
        this.applyToPip(pip)
      },
    })
  }

  // ---- Stage 2: ADCC ----
  private triggerAdcc(): void {
    const targets = this.cells.filter((c) => c.alive && c.flagged)
    if (targets.length === 0) return
    this.adccBtn.setDisabled(true)
    // Deliberately slow and staggered so a non-specialist can SEE the ADCC steps: an NK cell
    // drifts in → recognizes the antibody-flagged cell and docks (pause) → then lyses it. Killing
    // all the flagged cells in a 300ms blur taught nothing; this walks through the mechanism.
    targets.forEach((cell, k) => {
      const edge = this.randomEdge()
      const nk = this.add.image(edge.x, edge.y, 'nk').setDisplaySize(30, 30).setTint(PAL.nk).setDepth(30).setAlpha(0)
      this.tweens.add({ targets: nk, alpha: 1, duration: 220, delay: k * 340 })
      this.tweens.add({
        targets: nk,
        x: cell.x,
        y: cell.y,
        duration: 1100,
        delay: k * 340,
        ease: 'Sine.inOut',
        onComplete: () => this.dockAndLyse(cell, nk),
      })
    })
  }

  // Recognition + docking beat: the NK pulses and the target shudders for a moment before lysis,
  // so the engagement is legible rather than instantaneous.
  private dockAndLyse(cell: Cell, nk: Phaser.GameObjects.Image): void {
    if (this.ending || !cell.alive) {
      this.tweens.add({ targets: nk, alpha: 0, duration: 300, onComplete: () => nk.destroy() })
      return
    }
    this.tweens.add({ targets: nk, scale: nk.scale * 1.28, duration: 300, yoyo: true, repeat: 1, ease: 'Sine.inOut' })
    this.tweens.add({ targets: cell.blob, angle: '+=7', duration: 100, yoyo: true, repeat: 5 })
    this.time.delayedCall(850, () => this.lyse(cell, nk))
  }

  private lyse(cell: Cell, nk: Phaser.GameObjects.Image): void {
    // Once the durable-response threshold is hit the round is over - any NK cells still in
    // flight stand down, so the cells they were headed for survive (design doc §6: ~70–80%
    // cleared, remainder persists → resistance).
    if (this.ending || !cell.alive) {
      nk.destroy()
      return
    }
    cell.alive = false
    Audio.sfx('lyse')
    this.flaggedCount = Math.max(0, this.flaggedCount - 1)

    const burst = this.add.particles(cell.x, cell.y, 'spark', {
      speed: { min: 40, max: 150 },
      lifespan: 420,
      scale: { start: 0.9, end: 0 },
      quantity: 14,
      tint: PAL.nk,
      blendMode: 'ADD',
      emitting: false,
    })
    burst.explode(14)
    this.time.delayedCall(500, () => burst.destroy())

    this.tweens.add({ targets: nk, alpha: 0, scale: nk.scale * 1.4, duration: 420, onComplete: () => nk.destroy() })
    this.tweens.add({
      targets: [cell.blob, cell.ring],
      scale: 0,
      alpha: 0,
      duration: 560,
      ease: 'Back.in',
      onComplete: () => {
        cell.pips.forEach((p) => {
          p.sprite.destroy()
          p.abIcon?.destroy()
        })
      },
    })

    this.killed++
    this.updateHud()
    if (this.killed >= this.target && !this.ending) {
      this.ending = true
      this.time.delayedCall(500, () => this.revealResistance(() => this.win()))
    }
  }

  // Before the epilogue, let the player SEE resistance emerge: the survivors are the HER2-low clones
  // the antibody kept missing. Spotlight them, name why, and hold a beat.
  private revealResistance(then: () => void): void {
    const survivors = this.cells.filter((c) => c.alive)
    const banner = this.add
      .text(GAME_W / 2, 118, t('mab.resistance.banner'), {
        fontFamily: FONT,
        fontSize: '18px',
        color: css(PAL.warn),
        backgroundColor: css(PAL.ink),
      })
      .setOrigin(0.5)
      .setPadding(10, 6, 10, 6)
      .setDepth(46)
      .setAlpha(0)
    this.tweens.add({ targets: banner, alpha: 1, duration: 300 })
    survivors.forEach((cell) => {
      cell.ring.setStrokeStyle(3, PAL.warn, 1)
      this.tweens.add({ targets: cell.ring, scale: { from: 1, to: 1.4 }, duration: 520, yoyo: true, repeat: 2, ease: 'Sine.inOut' })
      const lbl = this.add.text(cell.x, cell.y - 32, t('mab.resistance.label'), { fontFamily: FONT, fontSize: '12px', color: css(PAL.warn) }).setOrigin(0.5).setDepth(46)
      this.tweens.add({ targets: lbl, y: cell.y - 38, duration: 520, yoyo: true, repeat: 3, onComplete: () => this.time.delayedCall(400, () => lbl.destroy()) })
    })
    this.time.delayedCall(2300, () => {
      banner.destroy()
      then()
    })
  }

  private randomEdge(): { x: number; y: number } {
    const side = Phaser.Math.Between(0, 3)
    if (side === 0) return { x: Phaser.Math.Between(0, GAME_W), y: -20 }
    if (side === 1) return { x: GAME_W + 20, y: Phaser.Math.Between(0, GAME_H) }
    if (side === 2) return { x: Phaser.Math.Between(0, GAME_W), y: GAME_H + 20 }
    return { x: -20, y: Phaser.Math.Between(0, GAME_H) }
  }

  // ---- Win ----
  private win(): void {
    if (this.done) return
    this.done = true
    Audio.sfx('win')
    const survivors = this.cells.filter((c) => c.alive).length
    if (!isPractice(this.launch)) {
      const c = State.case(CASE1_ID)
      if (!c.roomsCleared.includes('mab')) c.roomsCleared.push('mab')
      c.survivors = survivors
      c.resistance = ['her2_low'] // seeds the next beat
      State.save()
    }

    const s = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.72).setOrigin(0).setDepth(50).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, 560, 288, PAL.panel).setStrokeStyle(2, PAL.good)
    const h = this.add.text(0, -118, t('mab.win.title'), { fontFamily: FONT, fontSize: '24px', color: css(PAL.good) }).setOrigin(0.5)
    const survivorLine =
      survivors === 1
        ? t('mab.win.survivors.one', { survivors })
        : t('mab.win.survivors.other', { survivors })
    const body = this.add
      .text(
        0,
        -78,
        t('mab.win.body1', { killed: this.killed, total: this.total }) +
          '\n' +
          survivorLine +
          '\n\n' +
          t('mab.win.body3'),
        {
          fontFamily: FONT,
          fontSize: '15px',
          color: css(PAL.cream),
          align: 'center',
          wordWrap: { width: 500 },
          lineSpacing: 6,
        },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, h, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 108,
      w: 220,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () =>
        leaveRoom(
          this,
          this.launch,
          survivors === 1 ? t('mab.win.flash.one', { survivors }) : t('mab.win.flash.other', { survivors }),
        ),
    }).setDepth(52)
    void s
  }

  // ---- little helpers ----
  private flashText(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '14px', color: css(color) }).setOrigin(0.5).setDepth(45)
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 700, onComplete: () => t.destroy() })
  }
}
