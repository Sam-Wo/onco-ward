import Phaser from 'phaser'
import { PAL, css, FONT } from '../config'
import type { GeneAlteration } from '../data/genetics'

// Reusable genetics visualiser. Give it any GeneAlteration and it renders an intuitive, animated
// schematic — built once, reused per case (HER2 amplification wired; TP53 loss, KRAS activation,
// CD19 antigen-loss supported so later cases just pass a spec). Shared visual vocabulary: a gene
// locus (ticks), mRNA squiggles, and receptors on a membrane, so the same shapes recur everywhere.

export class GeneScape {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number
  private content?: Phaser.GameObjects.Container

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
    this.scene = scene
    this.x = x
    this.y = y
    this.w = w
    this.h = h
    scene.add.rectangle(x, y, w, h, PAL.ink).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(1)
  }

  render(alt: GeneAlteration): void {
    this.content?.destroy()
    const c = this.scene.add.container(0, 0).setDepth(3)
    this.content = c
    const accent = alt.accent ?? PAL.tumor

    // header
    const head = this.scene.add
      .text(this.x + 14, this.y + 12, `${alt.gene}${alt.locus ? '  ·  ' + alt.locus : ''}`, {
        fontFamily: FONT,
        fontSize: '15px',
        color: css(PAL.cream),
      })
      .setDepth(3)
    const kind = this.scene.add
      .text(this.x + this.w - 14, this.y + 12, this.kindLabel(alt.kind), {
        fontFamily: FONT,
        fontSize: '12px',
        color: css(accent),
      })
      .setOrigin(1, 0)
      .setDepth(3)
    c.add([head, kind])

    switch (alt.kind) {
      case 'amplification':
      case 'overexpression':
        this.renderAmplification(c, alt, accent)
        break
      case 'loss':
        this.renderLoss(c, alt, accent)
        break
      case 'activating':
        this.renderActivating(c, alt, accent)
        break
      case 'antigen_loss':
        this.renderAntigenLoss(c, alt, accent)
        break
    }

    // consequence caption
    const cap = this.scene.add
      .text(this.x + this.w / 2, this.y + this.h - 14, alt.consequence, {
        fontFamily: FONT,
        fontSize: '12px',
        color: css(PAL.muted),
        align: 'center',
        wordWrap: { width: this.w - 28 },
      })
      .setOrigin(0.5, 1)
      .setDepth(3)
    c.add(cap)

    c.setAlpha(0)
    this.scene.tweens.add({ targets: c, alpha: 1, duration: 260 })
  }

  private kindLabel(k: GeneAlteration['kind']): string {
    return {
      amplification: 'AMPLIFICATION',
      overexpression: 'OVER-EXPRESSION',
      loss: 'LOSS OF FUNCTION',
      activating: 'ACTIVATING MUTATION',
      antigen_loss: 'ANTIGEN LOSS',
    }[k]
  }

  // ---- shared primitives ----
  private geneTick(c: Phaser.GameObjects.Container, x: number, y: number, color: number, delay = 0): void {
    const t = this.scene.add.rectangle(x, y, 8, 16, color).setStrokeStyle(1, PAL.ink).setDepth(3).setScale(0)
    c.add(t)
    this.scene.tweens.add({ targets: t, scale: 1, duration: 220, delay, ease: 'Back.out' })
  }

  private receptor(c: Phaser.GameObjects.Container, x: number, y: number, color: number, delay = 0): void {
    const stalk = this.scene.add.rectangle(x, y, 3, 14, color).setOrigin(0.5, 1).setDepth(3).setScale(1, 0)
    const head = this.scene.add.circle(x, y - 14, 4, color).setDepth(3).setScale(0)
    c.add([stalk, head])
    this.scene.tweens.add({ targets: stalk, scaleY: 1, duration: 200, delay, ease: 'Quad.out' })
    this.scene.tweens.add({ targets: head, scale: 1, duration: 220, delay: delay + 120, ease: 'Back.out' })
  }

  private membrane(c: Phaser.GameObjects.Container, y: number): void {
    const m = this.scene.add.rectangle(this.x + 20, y, this.w - 40, 5, PAL.scrub, 0.7).setOrigin(0, 0.5).setDepth(2)
    c.add(m)
  }

  private arrow(c: Phaser.GameObjects.Container, x: number, y1: number, y2: number, color: number): void {
    const g = this.scene.add.graphics().setDepth(3)
    g.lineStyle(2, color, 0.8)
    g.lineBetween(x, y1, x, y2)
    g.fillStyle(color, 0.8)
    g.fillTriangle(x - 5, y2 - 6, x + 5, y2 - 6, x, y2)
    c.add(g)
  }

  private squiggle(c: Phaser.GameObjects.Container, x: number, y: number, color: number, delay = 0): void {
    const g = this.scene.add.graphics().setDepth(3).setAlpha(0)
    g.lineStyle(2, color, 1)
    g.beginPath()
    g.moveTo(x, y)
    for (let i = 0; i < 4; i++) g.lineTo(x + (i % 2 === 0 ? 5 : -5), y + 4 + i * 5)
    g.strokePath()
    c.add(g)
    this.scene.tweens.add({ targets: g, alpha: 1, y: '+=4', duration: 500, delay, yoyo: true, repeat: -1 })
  }

  // ---- HER2 amplification: gene copies → mRNA → crowded receptors ----
  private renderAmplification(c: Phaser.GameObjects.Container, alt: GeneAlteration, accent: number): void {
    const copies = Math.min(alt.copies ?? 8, 11)
    // absolute bands from the top, leaving a clear ~60px caption band at the bottom (the viewport
    // is a fixed ~380px tall here; revisit if GeneScape is ever asked to render much shorter).
    const geneY = this.y + 52
    const mrnaY = this.y + 150
    const memY = this.y + 250

    // gene copies (the amplicon), popping in left to right
    const startX = this.x + 26
    for (let i = 0; i < copies; i++) this.geneTick(c, startX + i * 13, geneY, accent, 300 + i * 90)
    const geneLbl = this.scene.add
      .text(startX, geneY + 16, `${alt.gene} × ${copies}  (normal = 2)`, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) })
      .setOrigin(0, 0)
      .setDepth(3)
    c.add(geneLbl)

    this.arrow(c, this.x + this.w / 2, geneY + 34, mrnaY - 8, accent)

    // mRNA squiggles
    for (let i = 0; i < 5; i++) this.squiggle(c, this.x + this.w / 2 - 40 + i * 20, mrnaY, PAL.cream, i * 120)
    const mrnaLbl = this.scene.add
      .text(this.x + this.w / 2, mrnaY + 26, 'mRNA', { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) })
      .setOrigin(0.5, 0)
      .setDepth(3)
    c.add(mrnaLbl)

    this.arrow(c, this.x + this.w / 2, mrnaY + 40, memY - 20, accent)

    // membrane crowded with HER2 receptors
    this.membrane(c, memY)
    const n = 12
    for (let i = 0; i < n; i++) this.receptor(c, this.x + 30 + i * ((this.w - 60) / (n - 1)), memY, accent, 900 + i * 70)
    const recLbl = this.scene.add
      .text(this.x + this.w / 2, memY + 8, `${alt.protein ?? 'receptors'} — over-expressed (IHC 3+)`, {
        fontFamily: FONT,
        fontSize: '11px',
        color: css(accent),
      })
      .setOrigin(0.5, 0)
      .setDepth(3)
    c.add(recLbl)
  }

  // ---- TP53-style loss: broken gene → guardian gone → damaged cells survive ----
  private renderLoss(c: Phaser.GameObjects.Container, alt: GeneAlteration, accent: number): void {
    const midY = this.y + this.h * 0.48
    const gx = this.x + this.w * 0.24
    // broken gene: a bar with a red gap + X
    const bar = this.scene.add.rectangle(gx, midY, 90, 16, PAL.muted).setDepth(3)
    const gap = this.scene.add.rectangle(gx, midY, 16, 20, PAL.bad).setDepth(4)
    const x1 = this.scene.add.text(gx, midY, '✕', { fontFamily: FONT, fontSize: '18px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(5)
    c.add([bar, gap, x1])
    this.scene.tweens.add({ targets: gap, alpha: 0.4, duration: 700, yoyo: true, repeat: -1 })
    this.scene.add.text(gx, midY + 22, `${alt.gene} inactivated`, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setOrigin(0.5, 0).setDepth(3)

    this.arrowH(c, gx + 60, this.x + this.w * 0.56, midY, accent)

    // guardian shield, cracked / faded
    const sx = this.x + this.w * 0.74
    const shield = this.scene.add.star(sx, midY, 5, 10, 20, PAL.good, 0.35).setDepth(3)
    const crack = this.scene.add.text(sx, midY, '⚡', { fontFamily: FONT, fontSize: '16px', color: css(PAL.bad) }).setOrigin(0.5).setDepth(4)
    c.add([shield, crack])
    this.scene.add
      .text(sx, midY + 24, `${alt.protein ?? 'guardian'} lost`, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) })
      .setOrigin(0.5, 0)
      .setDepth(3)
  }

  // ---- KRAS-style activating: switch jammed ON, firing continuously ----
  private renderActivating(c: Phaser.GameObjects.Container, alt: GeneAlteration, accent: number): void {
    const midY = this.y + this.h * 0.5
    const cx = this.x + this.w / 2
    // toggle track + knob locked to the ON (right) side
    const track = this.scene.add.rectangle(cx, midY, 90, 30, PAL.panelHi).setStrokeStyle(2, accent).setDepth(3)
    const knob = this.scene.add.circle(cx + 26, midY, 12, accent).setDepth(4)
    const on = this.scene.add.text(cx - 20, midY, 'ON', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(4)
    const star = this.scene.add.text(cx, midY - 34, `★ ${alt.gene} mutation`, { fontFamily: FONT, fontSize: '12px', color: css(accent) }).setOrigin(0.5).setDepth(3)
    c.add([track, knob, on, star])
    this.scene.tweens.add({ targets: knob, scale: 1.15, duration: 500, yoyo: true, repeat: -1 })
    // continuous "GROW" signal firing upward
    for (let i = 0; i < 3; i++) {
      const s = this.scene.add.text(cx, midY + 30, '↑ grow', { fontFamily: FONT, fontSize: '11px', color: css(accent) }).setOrigin(0.5).setDepth(3).setAlpha(0)
      c.add(s)
      this.scene.tweens.add({ targets: s, y: midY + 6, alpha: { from: 0.9, to: 0 }, duration: 1200, delay: i * 400, repeat: -1 })
    }
  }

  // ---- CD19-style antigen loss: surface target fading away ----
  private renderAntigenLoss(c: Phaser.GameObjects.Container, alt: GeneAlteration, accent: number): void {
    const memY = this.y + this.h * 0.62
    this.membrane(c, memY)
    const n = 8
    for (let i = 0; i < n; i++) {
      const x = this.x + 34 + i * ((this.w - 68) / (n - 1))
      const stalk = this.scene.add.rectangle(x, memY, 3, 14, accent).setOrigin(0.5, 1).setDepth(3)
      const head = this.scene.add.circle(x, memY - 14, 4, accent).setDepth(3)
      c.add([stalk, head])
      // most fade out (antigen escape); a couple persist
      if (i % 3 !== 0) this.scene.tweens.add({ targets: [stalk, head], alpha: 0.05, duration: 900, delay: 400 + i * 120, yoyo: true, repeat: -1 })
    }
    this.scene.add
      .text(this.x + this.w / 2, memY + 10, `${alt.protein ?? 'antigen'} disappearing from the surface`, { fontFamily: FONT, fontSize: '11px', color: css(accent) })
      .setOrigin(0.5, 0)
      .setDepth(3)
  }

  private arrowH(c: Phaser.GameObjects.Container, x1: number, x2: number, y: number, color: number): void {
    const g = this.scene.add.graphics().setDepth(3)
    g.lineStyle(2, color, 0.8)
    g.lineBetween(x1, y, x2, y)
    g.fillStyle(color, 0.8)
    g.fillTriangle(x2 - 6, y - 5, x2 - 6, y + 5, x2, y)
    c.add(g)
  }

  hide(): void {
    this.content?.destroy()
    this.content = undefined
  }
}
