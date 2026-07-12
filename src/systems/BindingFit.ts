import Phaser from 'phaser'
import { PAL, css, FONT } from '../config'

// A lock-and-key schematic that makes antibody↔antigen SPECIFICITY visible: the antibody's paratope
// (a pocket) is complementary to the HER2 epitope (a matching knob), so it seats perfectly — while
// the same antibody cannot seat on a differently-shaped look-alike antigen. The two parts are named
// ONCE in a top legend (colour-coded) so the columns stay uncluttered; each column just shows the
// shapes interlocking (or not) plus a verdict. Reusable across mAb/ADC cases.

export class BindingFit {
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

  render(): void {
    this.content?.destroy()
    const s = this.scene
    const c = s.add.container(0, 0).setDepth(3)
    this.content = c
    const cx0 = this.x + this.w / 2

    c.add(
      s.add
        .text(cx0, this.y + 14, 'Specificity — a lock-and-key fit', { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) })
        .setOrigin(0.5, 0)
        .setDepth(3),
    )

    // Legend: name each part exactly once, colour-coded to the shapes below (no per-column labels).
    this.legend(c, this.x + 22, this.y + 44, 'knob', PAL.antigen, 'epitope — the target patch on the antigen (HER2)')
    this.legend(c, this.x + 22, this.y + 66, 'pocket', PAL.antibody, 'paratope — the matching pocket on the antibody')

    const memY = this.y + this.h - 100
    this.column(c, this.x + this.w * 0.28, memY, { epitope: 'knob', fits: true, title: 'HER2 (the target)' })
    this.column(c, this.x + this.w * 0.72, memY, { epitope: 'square', fits: false, title: 'a look-alike antigen' })

    c.add(
      s.add
        .text(cx0, this.y + this.h - 12, 'The pocket seats only on the matching antigen — that is specificity.', {
          fontFamily: FONT,
          fontSize: '12px',
          color: css(PAL.muted),
          align: 'center',
          wordWrap: { width: this.w - 28 },
        })
        .setOrigin(0.5, 1)
        .setDepth(3),
    )

    c.setAlpha(0)
    s.tweens.add({ targets: c, alpha: 1, duration: 260 })
  }

  // A small swatch (knob or pocket shape) + descriptive text, so the parts are named once up top.
  private legend(c: Phaser.GameObjects.Container, x: number, y: number, shape: 'knob' | 'pocket', color: number, text: string): void {
    const g = this.scene.add.graphics().setDepth(3)
    if (shape === 'knob') {
      g.fillStyle(color, 1).fillCircle(x + 8, y, 7)
    } else {
      g.fillStyle(PAL.antibody, 0.9).fillRoundedRect(x, y - 8, 16, 16, 3)
      g.fillStyle(PAL.ink, 1).fillCircle(x + 8, y + 4, 6) // carved pocket
      g.lineStyle(1.5, PAL.cream, 0.7).strokeCircle(x + 8, y + 4, 6)
    }
    c.add(g)
    c.add(
      this.scene.add
        .text(x + 24, y, text, { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream) })
        .setOrigin(0, 0.5)
        .setDepth(3),
    )
  }

  private column(c: Phaser.GameObjects.Container, cx: number, memY: number, o: { epitope: 'knob' | 'square'; fits: boolean; title: string }): void {
    const s = this.scene
    const epiY = memY - 58 // where the epitope sits on top of the receptor stalk

    // cell membrane + receptor stalk
    const g = s.add.graphics().setDepth(2)
    g.fillStyle(PAL.scrub, 0.85).fillRect(cx - 64, memY, 128, 6)
    g.fillStyle(PAL.scrub, 0.14).fillRect(cx - 64, memY + 6, 128, 12) // faint cytoplasm under the membrane
    g.fillStyle(PAL.tumor, 0.9).fillRect(cx - 4, epiY, 8, memY - epiY) // receptor stalk (tumour colour)
    c.add(g)

    // epitope shape on top of the receptor
    const epi = s.add.graphics().setDepth(3)
    if (o.epitope === 'knob') epi.fillStyle(PAL.antigen, 1).fillCircle(cx, epiY, 12)
    else epi.fillStyle(PAL.decoyA, 1).fillRoundedRect(cx - 12, epiY - 12, 24, 24, 3)
    c.add(epi)

    // antibody: a Y with a round pocket at its base. Seated on a fit; lifted with a gap otherwise.
    const baseCy = o.fits ? epiY : epiY - 24 // centre of the pocket
    const bodyCy = baseCy - 15 // centre of the paratope blob
    const body = s.add.graphics().setDepth(4)
    // Fab arms (the Y)
    body.lineStyle(6, PAL.antibody, 1)
    body.lineBetween(cx - 16, bodyCy - 4, cx - 30, bodyCy - 30).lineBetween(cx + 16, bodyCy - 4, cx + 30, bodyCy - 30)
    body.fillStyle(PAL.antibody, 1).fillCircle(cx - 30, bodyCy - 30, 4).fillCircle(cx + 30, bodyCy - 30, 4)
    // paratope blob
    body.fillStyle(PAL.antibody, 1).fillRoundedRect(cx - 26, bodyCy - 8, 52, 26, 8)
    c.add(body)
    // carve the round pocket out of the blob bottom
    const carve = s.add.graphics().setDepth(5)
    carve.fillStyle(PAL.ink, 1).fillCircle(cx, baseCy, 14)
    carve.lineStyle(1.5, PAL.cream, 0.75).strokeCircle(cx, baseCy, 14)
    c.add(carve)

    // redraw a matching knob ON TOP so it visibly nests inside the pocket
    if (o.fits) {
      const knob = s.add.graphics().setDepth(6)
      knob.fillStyle(PAL.antigen, 1).fillCircle(cx, epiY, 12)
      c.add(knob)
      const ring = s.add.circle(cx, epiY, 22).setStrokeStyle(2.5, PAL.good, 0.9).setDepth(6)
      s.tweens.add({ targets: ring, scale: 1.16, alpha: 0.5, duration: 800, yoyo: true, repeat: -1 })
      s.tweens.add({ targets: body, y: '-=3', duration: 700, yoyo: true, repeat: -1 })
      c.add([ring, this.verdict(cx, memY + 18, 'binds  ✓', PAL.good)])
    } else {
      // a red gap between the square knob and the round pocket
      const gap = s.add.graphics().setDepth(6)
      gap.lineStyle(2, PAL.bad, 0.9)
      gap.lineBetween(cx - 15, baseCy + 13, cx - 15, epiY - 13).lineBetween(cx + 15, baseCy + 13, cx + 15, epiY - 13)
      c.add([gap, this.verdict(cx, memY + 18, 'no bind  ✗', PAL.bad)])
    }

    c.add(
      s.add
        .text(cx, memY + 40, o.title, { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream) })
        .setOrigin(0.5, 0.5)
        .setDepth(6),
    )
  }

  private verdict(x: number, y: number, text: string, color: number): Phaser.GameObjects.Text {
    return this.scene.add
      .text(x, y, text, { fontFamily: FONT, fontSize: '13px', color: css(color) })
      .setOrigin(0.5, 0)
      .setDepth(6)
  }

  hide(): void {
    this.content?.destroy()
    this.content = undefined
  }
}
