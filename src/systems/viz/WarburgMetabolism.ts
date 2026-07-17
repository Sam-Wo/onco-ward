import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - deregulated cellular energetics (the Warburg effect / aerobic glycolysis).
// Two cells sit side by side in the SAME oxygen. Built in the GeneScape mould (membrane bands,
// nuclei, cell bodies, drifting tokens), one loop contrasts how each burns glucose:
//   LEFT  (normal, scrub):  a trickle of glucose enters, is fully oxidised in the MITOCHONDRIA
//                           (oxidative phosphorylation) → a large, slow yield of ATP (~36).
//   RIGHT (cancer, magenta): GLUT transporters flood the cell with glucose, and even WITH oxygen it
//                           is fermented to LACTATE in the cytosol (bypassing the mitochondria) → a
//                           small, fast ATP yield PLUS biomass (building blocks) for growth; the
//                           lactate is pumped OUT, acidifying the surroundings. This glucose avidity
//                           is what lights tumours up on FDG-PET.
// Owns every object/tween/timer and tears them down in destroy(); the frame persists, the scene +
// all drifting metabolite tokens live in `beat` and are wiped & rebuilt each loop.
export default class WarburgMetabolism implements MechPanel {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number

  private border?: Phaser.GameObjects.Rectangle
  private content?: Phaser.GameObjects.Container // frame (title/tag/caption) - persists across the loop
  private beat?: Phaser.GameObjects.Container // cells + drifting tokens - wiped and rebuilt every loop
  private caption?: Phaser.GameObjects.Text
  private phaseTag?: Phaser.GameObjects.Text

  // per-loop timeline (reset every loop and on destroy)
  private tweens: Phaser.Tweens.Tween[] = []
  private timers: Phaser.Time.TimerEvent[] = []

  // layout (computed in play from x/y/w/h)
  private cxL = 0 // normal-cell centre column
  private cxR = 0 // cancer-cell centre column
  private cyCell = 0
  private R = 0 // cell radius
  private topY = 0 // where glucose enters from
  private mitoLY = 0 // left mitochondrion y

  private petHalo?: Phaser.GameObjects.Arc
  private mitoL?: Phaser.GameObjects.Ellipse // the normal cell's mitochondrion (pulses on OXPHOS)

  // loop schedule (ms)
  private static readonly T_LOOP = 10000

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
    this.clearTimeline()
    this.content?.destroy()
    this.content = undefined
    this.beat = undefined
    if (!this.border || !this.border.active) this.drawBorder()

    const { x, y, w, h } = this
    this.cxL = x + Math.round(w * 0.28)
    this.cxR = x + Math.round(w * 0.72)
    this.cyCell = y + Math.round(h * 0.56)
    this.R = Math.round(Math.min(h * 0.21, w * 0.17))
    this.topY = y + Math.round(h * 0.16)
    this.mitoLY = this.cyCell + Math.round(this.R * 0.15)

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
    this.petHalo = undefined
    this.mitoL = undefined
    this.border?.destroy()
    this.border = undefined
  }

  private drawBorder(): void {
    this.border = this.scene.add.rectangle(this.x, this.y, this.w, this.h, PAL.ink).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(1)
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

  // ------------------------------------------------------------- persistent frame ----
  private drawFrame(c: Phaser.GameObjects.Container): void {
    const { x, y, w, h } = this
    c.add(this.mkText(x + 14, y + 12, 'Warburg effect', 15, PAL.cream))
    this.phaseTag = this.mkText(x + w - 14, y + 12, 'AEROBIC GLYCOLYSIS', 12, PAL.decoyA, 1, 0)
    c.add(this.phaseTag)

    this.caption = this.scene.add
      .text(x + w / 2, y + h - 14, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), align: 'center', wordWrap: { width: w - 28 } })
      .setOrigin(0.5, 1)
      .setDepth(3)
    c.add(this.caption)
  }

  // A small glucose hexose token (amber). r sets its size (cancer takes fatter gulps).
  private glucose(cx: number, cy: number, r: number): Phaser.GameObjects.Arc {
    const g = this.scene.add.circle(cx, cy, r, PAL.decoyA, 0.95).setStrokeStyle(1, PAL.ink).setDepth(7)
    this.beat?.add(g)
    return g
  }

  // A dissolved-oxygen token that gently bobs beside a cell (both cells have O2 present).
  private o2(cx: number, cy: number): void {
    const dot = this.scene.add.circle(cx, cy, 6, PAL.ink, 0.35).setStrokeStyle(1.5, PAL.antigen, 0.9).setDepth(4)
    const lbl = this.mkText(cx, cy, 'O₂', 8, PAL.antigen, 0.5, 0.5).setDepth(5)
    this.beat?.add([dot, lbl])
    this.tw({ targets: [dot, lbl], y: cy - 6, duration: 1400 + Math.random() * 800, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
  }

  // A GLUT glucose transporter studding the cell membrane (amber stalk + cap).
  private glut(ang: number, color: number): void {
    const px = this.cx(ang)
    const py = this.cy(ang)
    const nx = Math.sin(ang)
    const ny = -Math.cos(ang)
    const stalk = this.scene.add.rectangle(px, py, 4, 12, color).setOrigin(0.5, 0.5).setRotation(ang).setDepth(6)
    const cap = this.scene.add.circle(px + nx * 6, py + ny * 6, 3.4, color).setDepth(6)
    this.beat?.add([stalk, cap])
  }

  // membrane point at angle `ang` around the RIGHT (cancer) cell's top - reused by GLUT placement.
  private cx(ang: number): number {
    return this.cxR + Math.sin(ang) * this.R
  }
  private cy(ang: number): number {
    return this.cyCell - Math.cos(ang) * this.R
  }

  // A drifting product token (ATP / lactate / biomass) that pops, travels and fades.
  private token(px: number, py: number, tx: number, ty: number, r: number, color: number, label: string, dur: number): void {
    const s = this.scene
    const dot = s.add.circle(px, py, r, color, 0.95).setStrokeStyle(1, PAL.ink, 0.6).setDepth(8).setScale(0)
    const lbl = this.mkText(px, py, label, 8, PAL.ink, 0.5, 0.5).setDepth(9).setScale(0)
    this.beat?.add([dot, lbl])
    this.tw({ targets: [dot, lbl], scale: 1, duration: 200, ease: 'Back.out' })
    this.tw({ targets: [dot, lbl], x: tx, y: ty, duration: dur, ease: 'Sine.inOut' })
    this.tw({ targets: [dot, lbl], alpha: 0, scale: 0.4, duration: 400, delay: dur, onComplete: () => { dot.destroy(); lbl.destroy() } })
  }

  // ---------------------------------------------------------------- the loop ----
  private runSequence(): void {
    this.clearTimeline()
    this.beat?.removeAll(true)
    this.petHalo = undefined
    this.mitoL = undefined

    this.buildScene()
    this.setPhase('AEROBIC GLYCOLYSIS')
    this.setCaption('Both cells sit in the same oxygen - watch how each one burns glucose')

    // LEFT normal cell: a few slow, efficient OXPHOS cycles
    for (let i = 0; i < 3; i++) this.at(700 + i * 2700, () => this.oxphosCycle())
    // RIGHT cancer cell: many fast fermentation cycles
    for (let i = 0; i < 6; i++) this.at(1000 + i * 1200, () => this.fermentCycle())

    this.at(1600, () => this.setCaption('Normal cell: glucose is fully oxidised in mitochondria → ~36 ATP, slowly'))
    this.at(4200, () => this.setCaption('Cancer cell: even WITH oxygen, glucose is fermented to lactate (aerobic glycolysis)'))
    this.at(6600, () => this.setCaption('Fast ATP + biomass to build daughter cells; lactate is pumped out, acidifying the tissue'))
    this.at(8400, () => {
      this.setCaption('This glucose avidity is why tumours light up on FDG-PET')
      if (this.petHalo) this.tw({ targets: this.petHalo, alpha: { from: 0.05, to: 0.28 }, scale: { from: 1, to: 1.08 }, duration: 700, yoyo: true, repeat: 1, ease: 'Sine.inOut' })
    })

    this.at(WarburgMetabolism.T_LOOP, () => this.runSequence())
  }

  private buildScene(): void {
    const beat = this.beat
    if (!beat) return
    const s = this.scene
    const R = this.R

    // ---- LEFT: normal cell (scrub) ----
    beat.add(this.mkText(this.cxL, this.cyCell - R - 32, 'NORMAL CELL', 11, PAL.scrub, 0.5, 1))
    const bodyL = s.add.circle(this.cxL, this.cyCell, R, PAL.scrub, 0.08).setStrokeStyle(2.5, PAL.scrub, 0.9).setDepth(3)
    beat.add(bodyL)
    // one GLUT (modest uptake) at the top
    const gL = s.add.rectangle(this.cxL, this.cyCell - R, 4, 12, PAL.decoyA).setDepth(6)
    const gLc = s.add.circle(this.cxL, this.cyCell - R - 6, 3.4, PAL.decoyA).setDepth(6)
    beat.add([gL, gLc])
    // mitochondrion (the OXPHOS engine) with cristae
    const mito = s.add.ellipse(this.cxL, this.mitoLY, R * 1.0, R * 0.5, PAL.panelHi, 1).setStrokeStyle(2, PAL.good).setDepth(4)
    this.mitoL = mito
    const cristae = s.add.graphics().setDepth(5)
    cristae.lineStyle(1.5, PAL.good, 0.7)
    cristae.beginPath()
    const mx0 = this.cxL - R * 0.42
    const mx1 = this.cxL + R * 0.42
    for (let i = 0; i <= 8; i++) {
      const px = mx0 + (i / 8) * (mx1 - mx0)
      const py = this.mitoLY + (i % 2 === 0 ? -R * 0.14 : R * 0.14)
      if (i === 0) cristae.moveTo(px, py)
      else cristae.lineTo(px, py)
    }
    cristae.strokePath()
    beat.add([mito, cristae])
    beat.add(this.mkText(this.cxL, this.mitoLY + R * 0.32, 'mitochondria · OXPHOS', 9, PAL.good, 0.5, 0))
    // nucleus
    beat.add(s.add.circle(this.cxL - R * 0.5, this.cyCell + R * 0.42, R * 0.24, PAL.ink, 0.45).setDepth(4))
    beat.add(this.mkText(this.cxL, this.cyCell + R + 10, '~36 ATP · slow, efficient', 11, PAL.good, 0.5, 0))

    // ---- RIGHT: cancer cell (magenta) ----
    beat.add(this.mkText(this.cxR, this.cyCell - R - 32, 'CANCER CELL', 11, PAL.tumor, 0.5, 1))
    // FDG-PET avidity halo (revealed at the FDG beat)
    this.petHalo = s.add.circle(this.cxR, this.cyCell, R + 10, PAL.warn, 0.05).setDepth(2)
    beat.add(this.petHalo)
    const bodyR = s.add.circle(this.cxR, this.cyCell, R, PAL.tumor, 0.08).setStrokeStyle(2.5, PAL.tumor, 0.9).setDepth(3)
    beat.add(bodyR)
    // MANY GLUT transporters across the top = avid glucose uptake
    for (const a of [-0.7, -0.42, -0.14, 0.14, 0.42, 0.7]) this.glut(a, PAL.decoyA)
    beat.add(this.mkText(this.cxR, this.cyCell - R - 18, 'GLUT ↑ (glucose-avid)', 9, PAL.decoyA, 0.5, 1))
    // a faded mitochondrion = bypassed
    const mitoR = s.add.ellipse(this.cxR + R * 0.45, this.cyCell + R * 0.3, R * 0.6, R * 0.3, PAL.panelHi, 0.5).setStrokeStyle(1.5, PAL.muted, 0.6).setDepth(4)
    beat.add(mitoR)
    beat.add(this.mkText(this.cxR + R * 0.45, this.cyCell + R * 0.3, 'mito\nbypassed', 8, PAL.muted, 0.5, 0.5).setAlign('center'))
    // nucleus (biomass destination)
    beat.add(s.add.circle(this.cxR - R * 0.35, this.cyCell + R * 0.4, R * 0.24, PAL.ink, 0.45).setDepth(4))
    beat.add(this.mkText(this.cxR, this.cyCell + R + 10, '~2 ATP · fast + biomass', 11, PAL.tumor, 0.5, 0))
    beat.add(this.mkText(this.cxR, this.cyCell + R + 26, 'lactate out → acidic', 11, PAL.bad, 0.5, 0))

    // dissolved oxygen present around BOTH cells
    this.o2(this.cxL - R - 14, this.cyCell - R * 0.4)
    this.o2(this.cxL + R + 14, this.cyCell + R * 0.2)
    this.o2(this.cxR - R - 16, this.cyCell - R * 0.5)
    this.o2(this.cxR + R + 12, this.cyCell - R * 0.1)
  }

  // Normal cell: glucose enters, travels to the mitochondria, OXPHOS spins out a big slow ATP yield.
  private oxphosCycle(): void {
    const beat = this.beat
    if (!beat) return
    const R = this.R
    const glc = this.glucose(this.cxL, this.topY, 6)
    this.tw({ targets: glc, y: this.mitoLY, duration: 900, ease: 'Sine.in' })
    this.at(900, () => {
      glc.destroy()
      // mitochondrion pulses as it oxidises
      if (this.mitoL) this.tw({ targets: this.mitoL, scale: { from: 1, to: 1.08 }, duration: 260, yoyo: true, repeat: 1 })
      // a big, slow burst of ATP
      for (let k = 0; k < 6; k++) {
        const a = -Math.PI * 0.5 + (k / 5 - 0.5) * Math.PI
        this.token(this.cxL, this.mitoLY, this.cxL + Math.cos(a) * (R + 22), this.mitoLY + Math.sin(a) * (R * 0.7) - 10, 6, PAL.good, 'ATP', 1100)
      }
    })
  }

  // Cancer cell: a fat glucose gulp is fermented to lactate in the cytosol (bypassing the mito),
  // yielding a little fast ATP + biomass, and the lactate is pumped OUT, acidifying the outside.
  private fermentCycle(): void {
    const beat = this.beat
    if (!beat) return
    const R = this.R
    const glc = this.glucose(this.cxR, this.topY, 9)
    this.tw({ targets: glc, y: this.cyCell - R * 0.2, duration: 520, ease: 'Sine.in' })
    this.at(520, () => {
      glc.destroy()
      // lactate pumped OUT to the right → acid puff outside the membrane
      const outX = this.cxR + R + 24
      this.token(this.cxR, this.cyCell - R * 0.2, outX, this.cyCell + 8, 5.5, PAL.bad, 'lac', 620)
      this.at(620, () => {
        const puff = this.scene.add.circle(outX, this.cyCell + 8, 8, PAL.bad, 0.22).setDepth(2)
        beat.add(puff)
        this.tw({ targets: puff, scale: 2.4, alpha: 0, duration: 700, ease: 'Cubic.out', onComplete: () => puff.destroy() })
      })
      // a couple of fast ATP + a biomass block toward the nucleus
      this.token(this.cxR, this.cyCell - R * 0.2, this.cxR - R * 0.2, this.cyCell - R * 0.5, 5, PAL.good, 'ATP', 520)
      this.token(this.cxR, this.cyCell - R * 0.2, this.cxR - R * 0.35, this.cyCell + R * 0.4, 5, PAL.antigen, 'bm', 640)
    })
  }
}
