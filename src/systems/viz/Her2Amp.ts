import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - HER2 (ERBB2) gene amplification -> receptor over-expression.
// A self-contained, looping cell cross-section built in the GeneScape mould, so the flow is
// spatially real (DNA inside -> mRNA in the cytoplasm -> receptors on the OUTSIDE). Each loop plays
// the amplification story top-down:
//   1 the amplified ERBB2 locus pops into the NUCLEUS as a run of gene ticks (normal = 2);
//   2 transcription pours a flood of HER2 mRNA squiggles into the cytoplasm;
//   3 translation studs the CELL MEMBRANE with ~12 HER2 receptors protruding to the outside -> IHC 3+.
// The draw helpers (nucleus / geneTick / arrow / squiggle / membraneBand / receptor) are lifted from
// GeneScape.renderAmplification and routed through this panel's tracked tw()/at() helpers, so every
// tween/timer is torn down on destroy() or a re-play() with no leaks.
export default class Her2Amp implements MechPanel {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number

  private border?: Phaser.GameObjects.Rectangle
  private content?: Phaser.GameObjects.Container // border-internal frame (title/tag/caption) - persists across the loop
  private beat?: Phaser.GameObjects.Container // the schematic - wiped and rebuilt every loop
  private caption?: Phaser.GameObjects.Text

  // per-loop timeline (reset every loop and on destroy)
  private tweens: Phaser.Tweens.Tween[] = []
  private timers: Phaser.Time.TimerEvent[] = []

  // layout (computed in play from x/y/w/h)
  private cx = 0
  private nucCy = 0 // nucleus centre y
  private nrx = 0 // nucleus radius x
  private nry = 0 // nucleus radius y
  private mrnaY = 0 // mRNA band y
  private memY = 0 // membrane y

  private static readonly COPIES = 9 // amplified ERBB2 copy number (normal = 2)
  private static readonly N_REC = 12 // HER2 receptors drawn along the membrane
  private static readonly T_MRNA = 1000 // when transcription reads
  private static readonly T_REC = 1900 // when receptors start protruding
  private static readonly T_LOOP = 5600 // full loop length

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
    this.cx = x + Math.round(w / 2)
    this.nucCy = y + Math.round(h * 0.19)
    this.nrx = Math.round(w * 0.132)
    this.nry = Math.round(h * 0.086)
    this.mrnaY = y + Math.round(h * 0.4)
    this.memY = y + Math.round(h * 0.575)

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

  private setCaption(str: string): void {
    if (!this.caption) return
    this.caption.setText(str)
    this.caption.setAlpha(0.25)
    this.tw({ targets: this.caption, alpha: 1, duration: 260 })
  }

  // ---- draw primitives lifted from GeneScape (tweens routed through tw() so they are tracked) ----

  // A soft nucleus enclosing the gene (DNA). Makes it unambiguous that transcription starts here.
  private nucleus(c: Phaser.GameObjects.Container, cx: number, cy: number, rx: number, ry: number): void {
    const n = this.scene.add.ellipse(cx, cy, rx * 2, ry * 2, PAL.panelHi, 1).setStrokeStyle(2, PAL.scrub).setDepth(2)
    const lbl = this.mkText(cx, cy - ry + 4, 'NUCLEUS', 10, PAL.muted, 0.5, 0).setDepth(3)
    c.add([n, lbl])
  }

  // A single amplified gene copy (DNA tick), scale-popped into the nucleus.
  private geneTick(c: Phaser.GameObjects.Container, x: number, y: number, color: number, delay = 0): void {
    const t = this.scene.add.rectangle(x, y, 8, 16, color).setStrokeStyle(1, PAL.ink).setDepth(3).setScale(0)
    c.add(t)
    this.tw({ targets: t, scale: 1, duration: 220, delay, ease: 'Back.out' })
  }

  private arrow(c: Phaser.GameObjects.Container, x: number, y1: number, y2: number, color: number, delay = 0): void {
    const g = this.scene.add.graphics().setDepth(3)
    g.lineStyle(2, color, 0.8)
    g.lineBetween(x, y1, x, y2)
    g.fillStyle(color, 0.8)
    g.fillTriangle(x - 5, y2 - 6, x + 5, y2 - 6, x, y2)
    c.add(g)
    if (delay > 0) {
      g.setAlpha(0)
      this.tw({ targets: g, alpha: 1, duration: 220, delay })
    }
  }

  // An mRNA transcript drifting in the cytoplasm - shimmers to read as freshly made protein template.
  private squiggle(c: Phaser.GameObjects.Container, x: number, y: number, color: number, delay = 0): void {
    const g = this.scene.add.graphics().setDepth(3).setAlpha(0)
    g.lineStyle(2, color, 1)
    g.beginPath()
    g.moveTo(x, y)
    for (let i = 0; i < 4; i++) g.lineTo(x + (i % 2 === 0 ? 5 : -5), y + 4 + i * 5)
    g.strokePath()
    c.add(g)
    this.tw({ targets: g, alpha: 1, y: '+=4', duration: 500, delay, yoyo: true, repeat: -1 })
  }

  // Lipid-bilayer membrane: two rows of phospholipid heads, so it reads as a real cell surface.
  private membraneBand(c: Phaser.GameObjects.Container, y: number): void {
    const g = this.scene.add.graphics().setDepth(2)
    const x0 = this.x + 22
    const x1 = this.x + this.w - 22
    g.fillStyle(PAL.scrub, 0.9)
    for (let x = x0; x <= x1; x += 8) {
      g.fillCircle(x, y, 2.4)
      g.fillCircle(x, y + 7, 2.4)
    }
    g.lineStyle(1, PAL.scrub, 0.5).lineBetween(x0, y + 3.5, x1, y + 3.5)
    c.add(g)
  }

  // A receptor spanning the membrane. dir='down' makes the binding domain protrude to the OUTSIDE
  // (below the membrane), so receptors read as extracellular.
  private receptor(c: Phaser.GameObjects.Container, x: number, y: number, color: number, delay = 0, dir: 'up' | 'down' = 'up'): void {
    const s = dir === 'up' ? -1 : 1
    const stalk = this.scene.add.rectangle(x, y, 3, 14, color).setOrigin(0.5, dir === 'up' ? 1 : 0).setDepth(3).setScale(1, 0)
    const head = this.scene.add.circle(x, y + s * 14, 4, color).setDepth(3).setScale(0)
    c.add([stalk, head])
    this.tw({ targets: stalk, scaleY: 1, duration: 200, delay, ease: 'Quad.out' })
    this.tw({ targets: head, scale: 1, duration: 220, delay: delay + 120, ease: 'Back.out' })
  }

  // ------------------------------------------------------------- persistent frame ----
  private drawFrame(c: Phaser.GameObjects.Container): void {
    const { x, y, w, h } = this
    c.add(this.mkText(x + 14, y + 12, 'ERBB2 (HER2)  ·  17q12', 15, PAL.cream))
    c.add(this.mkText(x + w - 14, y + 12, 'AMPLIFICATION', 12, PAL.tumor, 1, 0))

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
    this.at(Her2Amp.T_LOOP, () => this.runSequence())
  }

  // The full HER2-amplification cross-section, re-animated top-down each loop.
  private buildScene(): void {
    const beat = this.beat
    if (!beat) return
    const { cx, nucCy, nrx, nry, mrnaY, memY } = this

    // 1 --- Nucleus with the amplified gene (DNA) ---
    this.setCaption(`ERBB2 amplified: ${Her2Amp.COPIES} gene copies in the nucleus (normal = 2)`)
    this.nucleus(beat, cx, nucCy, nrx, nry)
    const startX = cx - (Her2Amp.COPIES * 11) / 2 + 5
    for (let i = 0; i < Her2Amp.COPIES; i++) this.geneTick(beat, startX + i * 11, nucCy - 2, PAL.tumor, 300 + i * 70)
    beat.add(this.mkText(cx, nucCy + 15, `${Her2Amp.COPIES} copies of ERBB2 - amplified DNA  (normal = 2)`, 11, PAL.cream, 0.5, 0).setDepth(3))

    // 2 --- transcription: nucleus -> mRNA squiggles in the cytoplasm ---
    this.arrow(beat, cx, nucCy + nry + 6, mrnaY - 26, PAL.tumor, 900)
    for (let i = 0; i < 5; i++) this.squiggle(beat, cx - 40 + i * 20, mrnaY, PAL.cream, Her2Amp.T_MRNA + i * 120)
    beat.add(this.mkText(cx, mrnaY + 26, 'HER2 mRNA in the cytoplasm -> builds protein', 11, PAL.muted, 0.5, 0).setDepth(3).setAlpha(0).setName('mrnaLbl'))
    this.at(Her2Amp.T_MRNA, () => {
      this.setCaption('Transcription -> a flood of HER2 mRNA in the cytoplasm')
      const l = beat.getByName('mrnaLbl') as Phaser.GameObjects.Text | null
      if (l) this.tw({ targets: l, alpha: 1, duration: 260 })
    })

    // translation/trafficking: mRNA -> membrane
    this.arrow(beat, cx, mrnaY + 44, memY - 12, PAL.tumor, Her2Amp.T_REC - 200)

    // 3 --- Cell membrane; HER2 receptors protrude to the OUTSIDE (downward) ---
    this.membraneBand(beat, memY)
    beat.add(this.mkText(this.x + 24, memY - 6, 'CELL MEMBRANE - cell surface', 11, PAL.scrub, 0, 1).setDepth(3))
    const n = Her2Amp.N_REC
    for (let i = 0; i < n; i++) {
      this.receptor(beat, this.x + 34 + i * ((this.w - 68) / (n - 1)), memY + 7, PAL.tumor, Her2Amp.T_REC + i * 60, 'down')
    }
    beat.add(this.mkText(cx, memY + 34, 'HER2 receptors on the outside (extracellular) - IHC 3+', 11, PAL.tumor, 0.5, 0).setDepth(3))
    beat.add(this.mkText(this.x + this.w - 22, memY + 18, 'outside the cell v', 10, PAL.muted, 1, 0).setDepth(3))

    this.at(Her2Amp.T_REC, () => this.setCaption('Translation -> the membrane is crowded with HER2 receptors  -  IHC 3+'))
  }
}
