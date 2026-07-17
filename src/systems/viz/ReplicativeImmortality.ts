import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - replicative immortality (telomeres, the Hayflick limit, telomerase).
// A self-contained, looping two-track comparison. Each track runs a cell's chromosome pair left→right
// through successive divisions; the bright TELOMERE caps at the chromosome ends tell the story:
//   TOP (NORMAL cell)  - each division shortens the caps a notch; once critically short the cell hits
//                        the Hayflick limit, senesces and stops (greys out).
//   BOTTOM (CANCER cell) - same erosion, but TELOMERASE (TERT) is reactivated and re-extends the caps
//                        every division, so telomeres stay long and the clone divides without limit.
// Built in the GeneScape mould (cells, ticks/rods, arrows, staggered reveals). Owns every
// object/tween/timer and tears them all down in destroy(); the frame persists and the biology lives
// in the `beat` container, wiped and rebuilt each cycle.
export default class ReplicativeImmortality implements MechPanel {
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
  private colX: number[] = []
  private topY = 0
  private botY = 0
  private cellRx = 0
  private cellRy = 0
  private bodyH = 0
  private capMax = 0

  private static readonly N = 5 // divisions shown (start + 4 rounds)
  private static readonly STEP = 1450 // ms between successive divisions
  private static readonly TOP_FRAC = [1, 0.72, 0.48, 0.26, 0.06] // normal telomere length each division
  private static readonly T_LOOP = 9400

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
    this.colX = []
    for (let i = 0; i < ReplicativeImmortality.N; i++) this.colX.push(x + Math.round(w * (0.14 + i * 0.18)))
    this.topY = y + Math.round(h * 0.34)
    this.botY = y + Math.round(h * 0.73)
    this.cellRx = Math.round(w * 0.06)
    this.cellRy = Math.round(h * 0.13)
    this.bodyH = Math.round(h * 0.15)
    this.capMax = Math.round(h * 0.05)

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

  // A short horizontal "division" arrow between two columns of a track.
  private divisionArrow(x1: number, x2: number, cy: number): void {
    const g = this.scene.add.graphics().setDepth(2).setAlpha(0)
    g.lineStyle(2, PAL.muted, 0.8).lineBetween(x1, cy, x2, cy)
    g.fillStyle(PAL.muted, 0.8).fillTriangle(x2 - 6, cy - 5, x2 - 6, cy + 5, x2, cy)
    this.beat?.add(g)
    this.tw({ targets: g, alpha: 1, duration: 220 })
  }

  // A chromosome pair inside a cell: two rods (bodies) each capped at both ends by a bright telomere.
  // `frac` scales the visible cap length (1 = full telomere, 0 = eroded away). Returns the column
  // container (for the pop-in), its recolourable shapes (for senescence), and the 4 cap rects (so the
  // cancer track can re-extend them with telomerase).
  private drawChromosome(
    cx: number,
    cy: number,
    frac: number,
    cellStroke: number,
  ): { col: Phaser.GameObjects.Container; parts: Phaser.GameObjects.Shape[]; caps: Phaser.GameObjects.Rectangle[] } {
    const s = this.scene
    const col = s.add.container(cx, cy).setDepth(3)
    this.beat?.add(col)
    const parts: Phaser.GameObjects.Shape[] = []
    const caps: Phaser.GameObjects.Rectangle[] = []

    const cell = s.add.ellipse(0, 0, this.cellRx * 2, this.cellRy * 2, PAL.panel, 0.55).setStrokeStyle(1.5, cellStroke).setDepth(1)
    col.add(cell)
    parts.push(cell)

    for (const bx of [-8, 8]) {
      const body = s.add.rectangle(bx, 0, 6, this.bodyH, PAL.muted).setStrokeStyle(1, PAL.ink).setDepth(3)
      col.add(body)
      parts.push(body)
      const topCap = s.add.rectangle(bx, -this.bodyH / 2, 8, this.capMax, PAL.antigen).setOrigin(0.5, 1).setDepth(3)
      const botCap = s.add.rectangle(bx, this.bodyH / 2, 8, this.capMax, PAL.antigen).setOrigin(0.5, 0).setDepth(3)
      topCap.scaleY = frac
      botCap.scaleY = frac
      col.add([topCap, botCap])
      parts.push(topCap, botCap)
      caps.push(topCap, botCap)
    }
    col.setScale(0)
    this.tw({ targets: col, scale: 1, duration: 300, ease: 'Back.out' })
    return { col, parts, caps }
  }

  // ------------------------------------------------------------- persistent frame ----
  private drawFrame(c: Phaser.GameObjects.Container): void {
    const { x, y, w, h } = this
    c.add(this.mkText(x + 14, y + 12, 'Replicative immortality', 15, PAL.cream))
    this.phaseTag = this.mkText(x + w - 14, y + 12, 'TELOMERES', 12, PAL.antigen, 1, 0)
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
    this.buildScene()
    this.at(ReplicativeImmortality.T_LOOP, () => this.runSequence())
  }

  private buildScene(): void {
    const beat = this.beat
    if (!beat) return
    this.setPhase('TELOMERES')
    this.setCaption('Telomeres (bright caps) protect chromosome ends and shorten with each division')

    // static track headings
    beat.add(this.mkText(this.x + 16, this.y + Math.round(this.h * 0.15), 'NORMAL CELL  -  telomeres shorten each division', 11, PAL.scrub, 0, 0.5))
    beat.add(this.mkText(this.x + 16, this.y + Math.round(this.h * 0.53), 'CANCER CELL  -  telomerase (TERT) rebuilds the caps', 11, PAL.tumor, 0, 0.5))

    // reveal each division left→right on both tracks
    for (let i = 0; i < ReplicativeImmortality.N; i++) {
      this.at(i * ReplicativeImmortality.STEP, () => this.revealColumn(i))
    }

    // caption beats
    this.at(1600, () => this.setCaption('NORMAL (top): every division erodes the telomere caps a little'))
    this.at(3600, () => this.setCaption('CANCER (bottom): telomerase (TERT) re-extends the caps each division'))
    this.at(6000, () => this.setCaption('Normal telomeres run out → the Hayflick limit → the cell senesces'))
    this.at(7300, () => this.setCaption('Cancer keeps its telomeres long → it divides forever (immortal)'))
  }

  private revealColumn(i: number): void {
    const beat = this.beat
    if (!beat) return
    const last = i === ReplicativeImmortality.N - 1
    const frac = ReplicativeImmortality.TOP_FRAC[i]

    // division arrows from the previous column
    if (i > 0) {
      this.divisionArrow(this.colX[i - 1] + this.cellRx, this.colX[i] - this.cellRx, this.topY)
      this.divisionArrow(this.colX[i - 1] + this.cellRx, this.colX[i] - this.cellRx, this.botY)
    }

    // TOP (normal): caps at the eroded length for this division
    const top = this.drawChromosome(this.colX[i], this.topY, frac, PAL.scrub)

    // BOTTOM (cancer): starts eroded, but telomerase re-extends the caps back to full
    const startFrac = i === 0 ? 1 : frac
    const bot = this.drawChromosome(this.colX[i], this.botY, startFrac, PAL.tumor)
    if (i > 0) {
      this.at(300, () => this.telomerase(this.colX[i], this.botY, bot.caps, startFrac))
    }

    if (last) {
      // TOP: critically short → Hayflick limit → senescence (grey out, stop)
      this.at(650, () => this.senesce(top.parts, this.colX[i], this.topY))
      // BOTTOM: telomeres intact → an immortal, still-proliferating clone
      this.at(650, () => this.immortalClone(this.colX[i], this.botY))
    }
  }

  // Telomerase (TERT): a small green enzyme visits the caps and extends them back to full length.
  private telomerase(cx: number, cy: number, caps: Phaser.GameObjects.Rectangle[], startFrac: number): void {
    const s = this.scene
    for (const cap of caps) this.tw({ targets: cap, scaleY: { from: startFrac, to: 1 }, duration: 600, ease: 'Sine.out' })

    const ex = s.add.circle(cx + this.cellRx + 6, cy, 6, PAL.nk, 0.95).setStrokeStyle(1.5, PAL.ink).setDepth(6).setScale(0)
    this.beat?.add(ex)
    const lbl = this.mkText(cx + this.cellRx + 6, cy - 14, 'TERT +', 9, PAL.nk, 0.5, 1).setDepth(6).setAlpha(0)
    this.beat?.add(lbl)
    this.tw({ targets: ex, scale: 1, duration: 220, ease: 'Back.out' })
    this.tw({ targets: lbl, alpha: 1, duration: 220 })
    this.tw({ targets: ex, scale: { from: 1, to: 1.3 }, duration: 260, delay: 260, yoyo: true, repeat: 1 })
    this.tw({ targets: [ex, lbl], alpha: 0, duration: 300, delay: 800 })
  }

  // Hayflick limit: the exhausted normal cell greys out and stops dividing.
  private senesce(parts: Phaser.GameObjects.Shape[], cx: number, cy: number): void {
    for (const p of parts) this.tw({ targets: p, alpha: 0.4, duration: 500 })
    for (const p of parts) p.setFillStyle(PAL.muted, 0.6)
    this.beat?.add(this.mkText(cx, cy - this.cellRy - 4, 'Hayflick limit → senescent', 10, PAL.muted, 0.5, 1).setDepth(6))
    const stop = this.mkText(cx, cy, '✕', 20, PAL.bad, 0.5, 0.5).setDepth(7).setScale(0)
    this.beat?.add(stop)
    this.tw({ targets: stop, scale: 1, duration: 260, ease: 'Back.out' })
  }

  // The immortal clone: the cancer cell keeps dividing, budding extra daughters, marked ∞.
  private immortalClone(cx: number, cy: number): void {
    const s = this.scene
    this.beat?.add(this.mkText(cx, cy - this.cellRy - 4, 'telomerase ON → immortal', 10, PAL.tumor, 0.5, 1).setDepth(6))
    for (let k = 0; k < 3; k++) {
      const a = -0.4 + k * 0.7
      const bud = s.add
        .circle(cx + Math.cos(a) * this.cellRx * 1.4, cy + Math.sin(a) * this.cellRy * 1.2, Math.round(this.cellRy * 0.3), PAL.tumor, 0.85)
        .setStrokeStyle(1.5, PAL.cream, 0.35)
        .setDepth(4)
        .setScale(0)
      this.beat?.add(bud)
      this.tw({ targets: bud, scale: 1, duration: 300, delay: 150 + k * 120, ease: 'Back.out' })
      this.tw({ targets: bud, scale: { from: 1, to: 1.12 }, duration: 500, delay: 600 + k * 120, yoyo: true, repeat: -1 })
    }
    const inf = this.mkText(cx, cy, '∞', 22, PAL.cream, 0.5, 0.5).setDepth(7).setScale(0)
    this.beat?.add(inf)
    this.tw({ targets: inf, scale: 1, duration: 300, delay: 200, ease: 'Back.out' })
  }
}
