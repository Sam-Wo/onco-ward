import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { CASE1_ID } from '../data/case1'
import { Button, label } from '../ui/widgets'

// Treatment Room 1 — the mAb minigame (design doc §6 Beat 2). Mechanism = mechanic:
//   • Each HER2+ cell displays THREE surface receptors — one true HER2 (cyan) + two decoys.
//     Drag trastuzumab onto the HER2 receptor. Drop it on a decoy and it won't bind: that IS
//     antibody specificity, felt rather than told.
//   • Binding HER2 opsonises (flags) the cell. Then "call in support" — NK cells arrive and
//     lyse the flagged cells (ADCC). That two-stage bind→ADCC loop is the whole modality.
//   • Clear the durable-response threshold and a few clones still survive — the seed of the
//     resistance beat that follows.

type PipType = 'her2' | 'decoyA' | 'decoyB'

interface Pip {
  type: PipType
  x: number
  y: number
  sprite: Phaser.GameObjects.Image
  bound: boolean
  cell: Cell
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
  private done = false

  constructor() {
    super('MabRoom')
  }

  create(): void {
    this.cells = []
    this.pips = []
    this.killed = 0
    this.flaggedCount = 0
    this.done = false

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 26, 'PATIENT ROOM 1 — ANTIBODY THERAPY', 18, PAL.scrub)
    label(this, GAME_W / 2, 48, 'Trastuzumab: bind the HER2 receptor (cyan), then call in the NK cells.', 13, PAL.muted)

    this.buildMeter()
    this.buildCluster()
    this.buildTray()
    this.setupDragging()
    this.intro()
  }

  // ---- HUD: kill meter + counter ----
  private buildMeter(): void {
    const x = 40
    const y = 74
    const w = GAME_W - 80
    this.add.rectangle(x, y, w, 14, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    // target marker
    this.add.rectangle(x + w * (this.target / this.total), y - 3, 2, 20, PAL.cream).setOrigin(0)
    this.meterFill = this.add.rectangle(x, y, 0, 14, PAL.good).setOrigin(0)
    this.counter = this.add
      .text(x, y + 20, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) })
      .setOrigin(0, 0)
    this.updateHud()
  }

  private updateHud(): void {
    const w = GAME_W - 80
    this.meterFill.width = w * (this.killed / this.total)
    this.counter.setText(
      `Cleared ${this.killed}/${this.total}   ·   flagged & awaiting ADCC: ${this.flaggedCount}   ·   durable response at ${this.target}`,
    )
  }

  // ---- Tumor cluster: 12 HER2+ cells on a jittered grid ----
  private buildCluster(): void {
    const cols = 4
    const rows = 3
    const ox = [-225, -75, 75, 225]
    const oy = [-108, 0, 108]
    let i = 0
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = GAME_W / 2 + ox[c] + Phaser.Math.Between(-12, 12)
        const y = 250 + oy[r] + Phaser.Math.Between(-12, 12)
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
      cell.pips.push(pip)
      this.pips.push(pip)
    })
    this.cells.push(cell)
  }

  // ---- Antibody tray (reusable applicators) ----
  private tokenHome: { x: number; y: number }[] = []
  private buildTray(): void {
    const y = GAME_H - 44
    label(this, 90, y - 34, 'Trastuzumab', 13, PAL.antibody)
    label(this, 90, y - 18, 'drag →', 12, PAL.muted)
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
    this.input.on('dragstart', (_p: Phaser.Input.Pointer, o: Phaser.GameObjects.Image) => {
      o.setDepth(40).setScale(o.scale * 1.15)
    })
    this.input.on('drag', (_p: Phaser.Input.Pointer, o: Phaser.GameObjects.Image, dx: number, dy: number) => {
      o.setPosition(dx, dy)
    })
    this.input.on('dragend', (_p: Phaser.Input.Pointer, o: Phaser.GameObjects.Image) => {
      this.resolveDrop(o)
    })

    this.adccBtn = new Button(this, {
      x: GAME_W - 150,
      y: GAME_H - 44,
      w: 250,
      h: 52,
      label: 'Call in NK cells (ADCC)',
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

    const reset = () => this.tweens.add({ targets: token, x: home.x, y: home.y, scale: 34 / 34, duration: 200, ease: 'Back.out' })
    // normalise scale back (displaySize 34)
    const resetToken = () => {
      this.tweens.add({ targets: token, x: home.x, y: home.y, duration: 200, ease: 'Back.out' })
      token.setDisplaySize(34, 34).setDepth(20)
    }
    void reset

    if (!near) {
      resetToken()
      return
    }
    if (near.type === 'her2' && !near.bound) {
      this.bind(near)
      this.flashText(near.x, near.y - 24, 'bound ✓', PAL.good)
    } else if (near.bound) {
      this.flashText(near.x, near.y - 24, 'already bound', PAL.muted)
    } else {
      // decoy — teach specificity
      this.flashText(near.x, near.y - 24, '✗ not HER2', PAL.warn)
      this.tweens.add({ targets: near.sprite, x: near.x + 4, duration: 40, yoyo: true, repeat: 3 })
    }
    resetToken()
  }

  private bind(pip: Pip): void {
    pip.bound = true
    this.tweens.killTweensOf(pip.sprite)
    pip.sprite.setAlpha(1).setDisplaySize(17, 17)
    // stick a little antibody icon on the receptor
    const ab = this.add.image(pip.x, pip.y, 'antibody').setDisplaySize(20, 20).setTint(PAL.antibody).setDepth(5)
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
    this.updateHud()
  }

  // ---- Stage 2: ADCC ----
  private triggerAdcc(): void {
    const targets = this.cells.filter((c) => c.alive && c.flagged)
    if (targets.length === 0) return
    this.adccBtn.setDisabled(true)
    targets.forEach((cell, k) => {
      const edge = this.randomEdge()
      const nk = this.add.image(edge.x, edge.y, 'nk').setDisplaySize(30, 30).setTint(PAL.nk).setDepth(30).setAlpha(0)
      this.tweens.add({ targets: nk, alpha: 1, duration: 120 })
      this.tweens.add({
        targets: nk,
        x: cell.x,
        y: cell.y,
        duration: 360,
        delay: k * 70,
        ease: 'Sine.in',
        onComplete: () => this.lyse(cell, nk),
      })
    })
  }

  private lyse(cell: Cell, nk: Phaser.GameObjects.Image): void {
    if (!cell.alive) {
      nk.destroy()
      return
    }
    cell.alive = false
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

    this.tweens.add({ targets: nk, alpha: 0, scale: nk.scale * 1.4, duration: 260, onComplete: () => nk.destroy() })
    this.tweens.add({
      targets: [cell.blob, cell.ring],
      scale: 0,
      alpha: 0,
      duration: 280,
      ease: 'Back.in',
      onComplete: () => {
        cell.pips.forEach((p) => p.sprite.destroy())
      },
    })

    this.killed++
    this.updateHud()
    if (this.killed >= this.target) this.time.delayedCall(360, () => this.win())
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
    const survivors = this.total - this.killed
    const c = State.case(CASE1_ID)
    if (!c.roomsCleared.includes('mab')) c.roomsCleared.push('mab')
    c.survivors = survivors
    c.resistance = ['her2_low'] // seeds the next beat
    State.save()

    const s = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.72).setOrigin(0).setDepth(50).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, 560, 260, PAL.panel).setStrokeStyle(2, PAL.good)
    const h = this.add.text(0, -100, 'Durable response', { fontFamily: FONT, fontSize: '24px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -50,
        `Trastuzumab flagged the HER2+ cells and NK-cell ADCC cleared ${this.killed} of ${this.total}.\n` +
          `${survivors} clone${survivors === 1 ? '' : 's'} survived — and they're the ones expressing less HER2.\n\n` +
          `That heterogeneity is exactly what drives resistance. (Next build: the resistance beat + ADC room.)`,
        {
          fontFamily: FONT,
          fontSize: '15px',
          color: css(PAL.cream),
          align: 'center',
          wordWrap: { width: 500 },
          lineSpacing: 6,
        },
      )
      .setOrigin(0.5)
    cont.add([bg, h, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 104,
      w: 220,
      h: 46,
      label: 'Return to ward →',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => {
        this.registry.set('hubFlash', `Case 1: durable response. ${survivors} resistant clone${survivors === 1 ? '' : 's'} remain.`)
        this.cameras.main.fadeOut(200, 0, 0, 0)
        this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Hub'))
      },
    }).setDepth(52)
    void s
  }

  // ---- little helpers ----
  private flashText(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '14px', color: css(color) }).setOrigin(0.5).setDepth(45)
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 700, onComplete: () => t.destroy() })
  }

  private intro(): void {
    const c = this.add.container(GAME_W / 2, 150).setDepth(60)
    const bg = this.add.rectangle(0, 0, 620, 92, PAL.ink, 0.97).setStrokeStyle(1, PAL.scrub)
    const txt = this.add
      .text(0, 0, 'Drag an antibody onto a cyan HER2 receptor to bind it.\nDecoy receptors (amber / red) won\'t bind — that\'s specificity.\nFlag cells, then Call in NK cells to lyse them (ADCC).', {
        fontFamily: FONT,
        fontSize: '15px',
        color: css(PAL.cream),
        align: 'center',
        lineSpacing: 5,
      })
      .setOrigin(0.5)
    c.add([bg, txt])
    this.time.delayedCall(6000, () => this.tweens.add({ targets: c, alpha: 0, duration: 500, onComplete: () => c.destroy() }))
  }
}
