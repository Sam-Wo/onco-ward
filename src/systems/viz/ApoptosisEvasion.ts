import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - resisting cell death (the BCL-2 apoptotic switch) + a BH3-mimetic.
// A self-contained, looping cross-section of one cancer cell. The BCL-2 family is drawn as a literal
// see-saw balance inside the cell: pro-apoptotic BAX/BAK on one pan, anti-apoptotic BCL-2 on the
// other, sitting over the mitochondrion whose fate it decides. Three beats over ~12 s:
//   1 BALANCE  - the balance is set; a DNA-damage bolt hits the nucleus and should tip it toward death.
//   2 SURVIVAL - but the cell OVER-expresses BCL-2: that pan stacks up, the beam tips to survival, and
//                the damaged cell lives and divides (a small division inset).
//   3 BH3-MIMETIC - venetoclax neutralises the excess BCL-2 (greys it out) → BAX/BAK win → the
//                mitochondrial pores open, cytochrome-c is released, and the cell fragments into
//                apoptotic bodies (apoptosis restored).
// Owns every object/tween/timer and tears them all down in destroy(); the frame persists, and all
// per-loop biology lives in the `beat` container that is wiped and rebuilt each cycle.
export default class ApoptosisEvasion implements MechPanel {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number

  private border?: Phaser.GameObjects.Rectangle
  private content?: Phaser.GameObjects.Container // frame (title/tag/caption) - persists across the loop
  private beat?: Phaser.GameObjects.Container // the biology - wiped and rebuilt every loop
  private caption?: Phaser.GameObjects.Text
  private phaseTag?: Phaser.GameObjects.Text

  // per-loop timeline (reset every loop and on destroy)
  private tweens: Phaser.Tweens.Tween[] = []
  private timers: Phaser.Time.TimerEvent[] = []

  // layout (computed in play from x/y/w/h)
  private cellCx = 0
  private cellCy = 0
  private cellRx = 0
  private cellRy = 0
  private fx = 0 // balance fulcrum
  private fy = 0
  private halfLen = 0 // balance beam half-length
  private mx = 0 // mitochondrion centre
  private my = 0
  private mW = 0
  private mH = 0

  // handles reused across beats within a loop
  private cellGroup?: Phaser.GameObjects.Container
  private cellBody?: Phaser.GameObjects.Ellipse
  private balance?: Phaser.GameObjects.Container
  private mitoGroup?: Phaser.GameObjects.Container
  private rightBlocks: Phaser.GameObjects.Rectangle[] = [] // BCL-2 stack (the survival pan)

  // loop schedule (ms from top of loop)
  private static readonly T_CANCER = 3600
  private static readonly T_THERAPY = 7700
  private static readonly T_LOOP = 12000

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
    this.scene = scene
    this.x = x
    this.y = y
    this.w = w
    this.h = h
    this.drawBorder()
  }

  // ---------------------------------------------------------------- lifecycle ----
  play(): void {
    // idempotent restart: tear down any prior run, keep/recreate the border
    this.clearTimeline()
    this.content?.destroy()
    this.content = undefined
    this.beat = undefined
    if (!this.border) this.drawBorder()

    const { x, y, w, h } = this
    this.cellCx = x + Math.round(w * 0.4)
    this.cellCy = y + Math.round(h * 0.55)
    this.cellRx = Math.round(w * 0.21)
    this.cellRy = Math.round(h * 0.36)
    this.fx = this.cellCx + Math.round(w * 0.03)
    this.fy = y + Math.round(h * 0.45)
    this.halfLen = Math.round(w * 0.11)
    this.mx = this.cellCx
    this.my = y + Math.round(h * 0.75)
    this.mW = Math.round(w * 0.26)
    this.mH = Math.round(h * 0.15)

    const c = this.scene.add.container(0, 0).setDepth(3)
    this.content = c
    this.drawFrame(c)

    this.beat = this.scene.add.container(0, 0).setDepth(3)
    c.add(this.beat)

    this.runSequence()
  }

  destroy(): void {
    this.clearTimeline()
    this.content?.destroy()
    this.content = undefined
    this.beat = undefined
    this.caption = undefined
    this.phaseTag = undefined
    this.cellGroup = undefined
    this.cellBody = undefined
    this.balance = undefined
    this.mitoGroup = undefined
    this.rightBlocks = []
    this.border?.destroy()
    this.border = undefined
  }

  private drawBorder(): void {
    this.border = this.scene.add
      .rectangle(this.x, this.y, this.w, this.h, PAL.ink)
      .setOrigin(0)
      .setStrokeStyle(2, PAL.line)
      .setDepth(1)
  }

  // ------------------------------------------------------------- timeline utils ----
  private tw(cfg: Phaser.Types.Tweens.TweenBuilderConfig): Phaser.Tweens.Tween {
    const t = this.scene.tweens.add(cfg)
    this.tweens.push(t)
    return t
  }

  private at(ms: number, cb: () => void): Phaser.Time.TimerEvent {
    const e = this.scene.time.delayedCall(ms, cb)
    this.timers.push(e)
    return e
  }

  private clearTimeline(): void {
    for (const t of this.tweens) t.remove()
    for (const e of this.timers) e.remove(false)
    this.tweens = []
    this.timers = []
  }

  // ------------------------------------------------------------------ helpers ----
  private mkText(cx: number, cy: number, str: string, size: number, color: number, ox = 0, oy = 0): Phaser.GameObjects.Text {
    return this.scene.add.text(cx, cy, str, { fontFamily: FONT, fontSize: `${size}px`, color: css(color) }).setOrigin(ox, oy)
  }

  private setPhase(str: string): void {
    this.phaseTag?.setText(str)
  }

  private setCaption(str: string): void {
    if (!this.caption) return
    this.caption.setText(str)
    this.caption.setAlpha(0.25)
    this.tw({ targets: this.caption, alpha: 1, duration: 260 })
  }

  private tilt(angle: number, duration = 650): void {
    if (this.balance) this.tw({ targets: this.balance, angle, duration, ease: 'Sine.inOut' })
  }

  // A weight on a balance pan: a labelled block stacked on one beam end (child of the balance
  // container, so it tilts with the beam). Returns the block so a later beat can grey/remove it.
  private addBlock(side: 'L' | 'R', index: number, color: number): Phaser.GameObjects.Rectangle {
    const sx = side === 'L' ? -this.halfLen : this.halfLen
    const b = this.scene.add.rectangle(sx, -10 - index * 11, 22, 9, color, 0.95).setStrokeStyle(1, PAL.ink).setDepth(5).setScale(0)
    this.balance?.add(b)
    this.tw({ targets: b, scale: 1, duration: 240, delay: 60, ease: 'Back.out' })
    return b
  }

  // ------------------------------------------------------------- persistent frame ----
  private drawFrame(c: Phaser.GameObjects.Container): void {
    const { x, y, w, h } = this
    c.add(this.mkText(x + 14, y + 12, 'Evading apoptosis', 15, PAL.cream))
    this.phaseTag = this.mkText(x + w - 14, y + 12, 'BCL-2', 12, PAL.scrub, 1, 0)
    c.add(this.phaseTag)

    this.caption = this.scene.add
      .text(x + w / 2, y + h - 14, '', {
        fontFamily: FONT,
        fontSize: '12px',
        color: css(PAL.muted),
        align: 'center',
        wordWrap: { width: w - 28 },
      })
      .setOrigin(0.5, 1)
      .setDepth(3)
    c.add(this.caption)
  }

  // ---------------------------------------------------------------- the loop ----
  private runSequence(): void {
    this.clearTimeline()
    this.beat?.removeAll(true)
    this.cellGroup = undefined
    this.cellBody = undefined
    this.balance = undefined
    this.mitoGroup = undefined
    this.rightBlocks = []

    this.beatBalance()
    this.at(ApoptosisEvasion.T_CANCER, () => this.beatSurvival())
    this.at(ApoptosisEvasion.T_THERAPY, () => this.beatTherapy())
    this.at(ApoptosisEvasion.T_LOOP, () => this.runSequence())
  }

  // ---- Beat 1: the cell + its BCL-2 balance; a DNA-damage bolt should tip it toward death ----
  private beatBalance(): void {
    const beat = this.beat
    if (!beat) return
    const s = this.scene
    this.setPhase('BCL-2')
    this.setCaption('The BCL-2 family holds a balance: BAX/BAK (death) vs BCL-2 (survival)')

    const cg = s.add.container(0, 0).setDepth(3)
    this.cellGroup = cg
    beat.add(cg)

    // cell body
    const body = s.add
      .ellipse(this.cellCx, this.cellCy, this.cellRx * 2, this.cellRy * 2, PAL.panelHi, 0.9)
      .setStrokeStyle(2.5, PAL.tumor)
      .setDepth(1)
    this.cellBody = body
    cg.add(body)
    // label the membrane on its upper-right shoulder, clear of the mitochondrion label at the base
    cg.add(this.mkText(this.cellCx + this.cellRx * 0.62, this.cellCy - this.cellRy + 2, 'cancer cell', 10, PAL.tumor, 0.5, 0).setDepth(2))

    // nucleus (upper-left) - target of the DNA-damage bolt
    const nucX = this.x + Math.round(this.w * 0.27)
    const nucY = this.y + Math.round(this.h * 0.29)
    const nuc = s.add.ellipse(nucX, nucY, Math.round(this.w * 0.1), Math.round(this.h * 0.12), PAL.ink, 1).setStrokeStyle(2, PAL.scrub).setDepth(2)
    cg.add(nuc)
    cg.add(this.mkText(nucX, nucY + Math.round(this.h * 0.08), 'nucleus', 9, PAL.muted, 0.5, 0).setDepth(3))

    // mitochondrion (lower centre) - the organelle whose pores the balance controls
    this.drawMito(cg)

    // the balance: fulcrum (static) + a tilting beam carrying the two pans
    const fulc = s.add.triangle(this.fx, this.fy + 8, 0, 16, 9, 0, 18, 16, PAL.line, 1).setStrokeStyle(1.5, PAL.muted).setDepth(3)
    cg.add(fulc)
    const bal = s.add.container(this.fx, this.fy).setDepth(4)
    this.balance = bal
    cg.add(bal)
    const beam = s.add.rectangle(0, 0, this.halfLen * 2 + 20, 5, PAL.muted, 1).setStrokeStyle(1, PAL.ink).setDepth(4)
    bal.add(beam)

    // starting weights: 2 BAX/BAK (left, red) vs 2 BCL-2 (right, teal) - roughly even
    this.addBlock('L', 0, PAL.bad)
    this.addBlock('L', 1, PAL.bad)
    this.rightBlocks = [this.addBlock('R', 0, PAL.scrub), this.addBlock('R', 1, PAL.scrub)]

    // static pan labels (kept outside the beam so they stay readable while it tilts)
    cg.add(this.mkText(this.fx - this.halfLen, this.fy + 16, 'BAX / BAK', 10, PAL.bad, 0.5, 0).setDepth(5))
    cg.add(this.mkText(this.fx + this.halfLen, this.fy + 16, 'BCL-2', 10, PAL.scrub, 0.5, 0).setDepth(5))

    // DNA-damage bolt hits the nucleus → the balance should swing toward death (BAX/BAK, left)
    this.at(1300, () => {
      this.setCaption('DNA damage hits the cell → this should tip the balance toward apoptosis')
      const bolt = this.mkText(nucX + 2, nucY - 2, '⚡', 18, PAL.warn, 0.5, 0.5).setDepth(6).setScale(0)
      cg.add(bolt)
      this.tw({ targets: bolt, scale: 1, duration: 200, ease: 'Back.out' })
      this.tw({ targets: bolt, alpha: { from: 1, to: 0.4 }, duration: 320, yoyo: true, repeat: -1 })
      this.tilt(-11)
    })
  }

  // A mitochondrion: a rounded organelle with a couple of cristae folds inside.
  private drawMito(cg: Phaser.GameObjects.Container): void {
    const s = this.scene
    const mg = s.add.container(0, 0).setDepth(2)
    this.mitoGroup = mg
    cg.add(mg)
    const g = s.add.graphics().setDepth(2)
    const x0 = this.mx - this.mW / 2
    const y0 = this.my - this.mH / 2
    g.fillStyle(PAL.ink, 1).fillRoundedRect(x0, y0, this.mW, this.mH, this.mH / 2)
    g.lineStyle(2.5, PAL.scrub, 0.9).strokeRoundedRect(x0, y0, this.mW, this.mH, this.mH / 2)
    // cristae folds
    g.lineStyle(2, PAL.scrub, 0.45)
    for (let i = 0; i < 3; i++) {
      const cxi = x0 + this.mW * (0.3 + i * 0.2)
      g.lineBetween(cxi, y0 + 4, cxi - 8, this.my)
      g.lineBetween(cxi - 8, this.my, cxi, y0 + this.mH - 4)
    }
    mg.add(g)
    cg.add(this.mkText(this.mx, this.my + this.mH / 2 + 4, 'mitochondrion', 10, PAL.scrub, 0.5, 0).setDepth(3))
  }

  // ---- Beat 2: cancer over-expresses BCL-2 → survival wins → the damaged cell divides ----
  private beatSurvival(): void {
    const beat = this.beat
    if (!beat) return
    this.setPhase('BCL-2')
    this.setCaption('The cancer cell over-expresses BCL-2 - the survival pan stacks up')

    // pile more BCL-2 onto the right pan, then tip the beam to survival
    this.rightBlocks.push(this.addBlock('R', 2, PAL.scrub))
    this.at(300, () => this.rightBlocks.push(this.addBlock('R', 3, PAL.scrub)))
    this.at(600, () => this.rightBlocks.push(this.addBlock('R', 4, PAL.scrub)))
    this.at(700, () => this.tilt(14))

    // outcome: apoptosis blocked; the damaged cell survives and divides (small inset)
    this.at(1400, () => {
      this.setCaption('BCL-2 high → apoptosis blocked; the damaged cell survives and divides')
      if (this.cellGroup) this.cellGroup.add(this.mkText(this.fx + this.halfLen, this.fy - 66, 'BCL-2 high → survives', 10, PAL.warn, 0.5, 1).setDepth(6))
      this.divisionInset(beat)
    })
  }

  // A small inset: one cell buds into two, showing the damaged clone divides on unchecked.
  private divisionInset(beat: Phaser.GameObjects.Container): void {
    const s = this.scene
    const ix = this.x + Math.round(this.w * 0.82)
    const iy = this.y + Math.round(this.h * 0.42)
    const g = s.add.container(0, 0).setDepth(4)
    beat.add(g)
    g.add(this.mkText(ix, iy - Math.round(this.h * 0.14), 'survives\n+ divides', 10, PAL.tumor, 0.5, 0.5).setAlign('center').setDepth(4))
    const r = Math.round(this.h * 0.05)
    const c1 = s.add.circle(ix, iy, r, PAL.tumor, 0.9).setStrokeStyle(1.5, PAL.cream, 0.4).setDepth(4).setScale(0)
    g.add(c1)
    this.tw({ targets: c1, scale: 1, duration: 280, ease: 'Back.out' })
    this.at(700, () => {
      this.tw({ targets: c1, scale: { from: 1, to: 1.2 }, duration: 160, yoyo: true })
      for (const sgn of [-1, 1]) {
        const d = s.add.circle(ix + sgn * r * 1.1, iy + Math.round(this.h * 0.12), r * 0.82, PAL.tumor, 0.9).setStrokeStyle(1.5, PAL.cream, 0.4).setDepth(4).setScale(0.3)
        g.add(d)
        this.tw({ targets: d, scale: 1, duration: 300, ease: 'Back.out' })
      }
    })
  }

  // ---- Beat 3: a BH3-mimetic neutralises BCL-2 → BAX/BAK win → pores open → apoptosis ----
  private beatTherapy(): void {
    const beat = this.beat
    if (!beat) return
    const s = this.scene
    this.setPhase('BH3-MIMETIC')
    this.setCaption('A BH3-mimetic (venetoclax) slots into BCL-2 and neutralises it')

    // the drug drifts in from the right and docks on the BCL-2 stack
    const targetX = this.fx + this.halfLen
    const targetY = this.fy - 22
    const drug = s.add.container(this.x + Math.round(this.w * 0.92), targetY).setDepth(6)
    beat.add(drug)
    const pill = s.add.rectangle(0, 0, 26, 12, PAL.antibody, 0.95).setStrokeStyle(1.5, PAL.nk).setDepth(6)
    drug.add(pill)
    drug.add(this.mkText(0, -12, 'BH3-mimetic', 9, PAL.nk, 0.5, 1).setDepth(6))
    this.tw({ targets: drug, x: targetX, duration: 900, ease: 'Sine.inOut' })

    // grey out the excess BCL-2 and knock most of it off the pan
    this.at(950, () => {
      for (const b of this.rightBlocks) b.setFillStyle(PAL.muted, 0.7)
      // remove all but one BCL-2 block so BAX/BAK now outweighs it
      this.rightBlocks.slice(1).forEach((b, i) => this.tw({ targets: b, scale: 0, alpha: 0, duration: 300, delay: i * 60 }))
      this.setCaption('BCL-2 neutralised → BAX/BAK now outweigh survival')
      this.tilt(-15)
    })

    // BAX/BAK punch pores in the mitochondrion; cytochrome-c escapes
    this.at(1700, () => {
      this.setCaption('Mitochondrial pores open → cytochrome-c is released')
      this.openPores(beat)
    })

    // the cell shrinks, blebs, and fragments into apoptotic bodies
    this.at(2700, () => {
      this.setCaption('The cell fragments into apoptotic bodies - apoptosis restored')
      this.fragmentCell(beat)
    })
  }

  // Pores in the mitochondrial membrane + cytochrome-c motes streaming out.
  private openPores(beat: Phaser.GameObjects.Container): void {
    const s = this.scene
    const y0 = this.my + this.mH / 2
    for (let i = -1; i <= 1; i++) {
      const px = this.mx + i * (this.mW * 0.28)
      const pore = s.add.circle(px, y0, 4, PAL.ink, 1).setStrokeStyle(2, PAL.bad).setDepth(3).setScale(0)
      this.mitoGroup?.add(pore)
      this.tw({ targets: pore, scale: 1, duration: 240, delay: (i + 1) * 90, ease: 'Back.out' })
    }
    // cytochrome-c motes (amber) escape downward/outward and fade
    for (let k = 0; k < 8; k++) {
      this.at(200 + k * 90, () => {
        const px = this.mx + Phaser.Math.Between(-Math.round(this.mW * 0.3), Math.round(this.mW * 0.3))
        const mote = s.add.circle(px, y0, 3, PAL.warn, 0.95).setDepth(6)
        beat.add(mote)
        this.tw({
          targets: mote,
          y: y0 + Phaser.Math.Between(18, 40),
          x: px + Phaser.Math.Between(-16, 16),
          alpha: 0,
          duration: 900,
          ease: 'Sine.out',
        })
      })
    }
    beat.add(this.mkText(this.mx, this.my + this.mH / 2 + 20, 'cytochrome-c', 9, PAL.warn, 0.5, 0).setDepth(6))
  }

  // The cell shrinks and breaks up into scattering, blebbing apoptotic bodies.
  private fragmentCell(beat: Phaser.GameObjects.Container): void {
    const s = this.scene
    if (this.cellGroup) this.tw({ targets: this.cellGroup, alpha: 0, duration: 800, delay: 200 })
    if (this.cellBody) this.tw({ targets: this.cellBody, scale: 0.55, duration: 800, ease: 'Cubic.in' })

    const g = s.add.container(0, 0).setDepth(5)
    beat.add(g)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const r = Math.round(this.h * (0.035 + Math.random() * 0.02))
      const body = s.add.circle(this.cellCx, this.cellCy, r, PAL.tumor, 0.9).setStrokeStyle(1.5, PAL.cream, 0.35).setDepth(5).setScale(0)
      g.add(body)
      const dist = this.cellRx * (0.7 + Math.random() * 0.5)
      this.tw({ targets: body, scale: 1, duration: 300, delay: 300 + i * 70, ease: 'Back.out' })
      this.tw({
        targets: body,
        x: this.cellCx + Math.cos(a) * dist,
        y: this.cellCy + Math.sin(a) * dist * 0.7,
        duration: 900,
        delay: 300 + i * 70,
        ease: 'Sine.out',
      })
      // membrane blebbing wobble
      this.tw({ targets: body, scaleX: { from: 1, to: 1.18 }, duration: 380, delay: 700 + i * 70, yoyo: true, repeat: -1 })
    }
  }
}
