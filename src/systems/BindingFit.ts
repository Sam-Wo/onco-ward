import Phaser from 'phaser'
import { PAL, css, FONT } from '../config'

// A lock-and-key schematic that makes antibody↔antigen SPECIFICITY visible: the antibody's paratope
// (a pocket) is complementary to the HER2 epitope (a matching knob), so it seats perfectly - while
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
        .text(cx0, this.y + 14, 'Specificity - a lock-and-key fit', { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) })
        .setOrigin(0.5, 0)
        .setDepth(3),
    )

    // Legend: name each part exactly once, colour-coded to the shapes below (no per-column labels).
    this.legend(c, this.x + 22, this.y + 44, 'knob', PAL.antigen, 'epitope - the target patch on the antigen (HER2)')
    this.legend(c, this.x + 22, this.y + 66, 'pocket', PAL.antibody, 'paratope - the antibody’s own binding tip (on a Fab arm)')

    const memY = this.y + this.h - 100
    this.column(c, this.x + this.w * 0.28, memY, { epitope: 'knob', fits: true, title: 'HER2 (the target)' })
    this.column(c, this.x + this.w * 0.72, memY, { epitope: 'square', fits: false, title: 'a look-alike antigen' })

    c.add(
      s.add
        .text(cx0, this.y + this.h - 12, 'The pocket seats only on the matching antigen - that is specificity.', {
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

    // The receptor sits under the antibody's LEFT Fab arm (off-centre) so that arm can grip it while
    // the right arm stays free - a real IgG is bivalent, with two separate Fab tips.
    const rx = cx - 22

    // cell membrane + receptor stalk
    const g = s.add.graphics().setDepth(2)
    g.fillStyle(PAL.scrub, 0.85).fillRect(cx - 64, memY, 128, 6)
    g.fillStyle(PAL.scrub, 0.14).fillRect(cx - 64, memY + 6, 128, 12) // faint cytoplasm under the membrane
    g.fillStyle(PAL.tumor, 0.9).fillRect(rx - 4, epiY, 8, memY - epiY) // receptor stalk (tumour colour)
    c.add(g)

    // epitope shape on top of the receptor
    const epi = s.add.graphics().setDepth(3)
    if (o.epitope === 'knob') epi.fillStyle(PAL.antigen, 1).fillCircle(rx, epiY, 12)
    else epi.fillStyle(PAL.decoyA, 1).fillRoundedRect(rx - 12, epiY - 12, 24, 24, 3)
    c.add(epi)

    // The antibody: a proper Y. A hinge joins an Fc tail (pointing up) and TWO separate Fab arms that
    // splay down to their own tips. Each Fab tip is a paratope (the antibody's binding site); the left
    // one grips the receptor's epitope, the right stays free. Lifted with a gap on a non-match.
    const tipY = o.fits ? epiY - 13 : epiY - 34 // the binding (left) Fab tip, just above the epitope
    const hingeY = tipY - 34
    const rtx = cx + 24 // the free right Fab tip
    const ab = s.add.graphics().setDepth(4)
    ab.lineStyle(7, PAL.antibody, 1)
    ab.lineBetween(cx, hingeY, rx, tipY) // left Fab arm → the receptor
    ab.lineBetween(cx, hingeY, rtx, tipY) // right Fab arm → free (splayed)
    ab.lineBetween(cx, hingeY, cx, hingeY - 26) // Fc tail, up from the hinge
    ab.fillStyle(PAL.antibody, 1)
    ab.fillCircle(cx, hingeY, 6) // the hinge joint - connects Fc + both arms
    ab.fillCircle(cx, hingeY - 26, 5) // Fc tip
    ab.fillCircle(rtx, tipY, 6) // free Fab tip
    ab.fillCircle(rx, tipY, 11) // binding Fab tip = the paratope head
    c.add(ab)
    // carve a concave notch into the underside of the paratope head so it cups the epitope
    const notch = s.add.graphics().setDepth(5)
    notch.fillStyle(PAL.ink, 1).fillCircle(rx, tipY + 10, 12)
    notch.lineStyle(1.5, PAL.cream, 0.55).beginPath()
    notch.arc(rx, tipY + 10, 12, Math.PI, Math.PI * 2, true)
    notch.strokePath()
    c.add(notch)

    // redraw a matching knob ON TOP so it visibly nests in the paratope notch
    if (o.fits) {
      const knob = s.add.graphics().setDepth(6)
      knob.fillStyle(PAL.antigen, 1).fillCircle(rx, epiY, 12)
      c.add(knob)
      const ring = s.add.circle(rx, epiY - 6, 20).setStrokeStyle(2.5, PAL.good, 0.9).setDepth(6)
      s.tweens.add({ targets: ring, scale: 1.16, alpha: 0.5, duration: 800, yoyo: true, repeat: -1 })
      s.tweens.add({ targets: [ab, notch], y: '-=3', duration: 700, yoyo: true, repeat: -1 })
      c.add([ring, this.verdict(cx, memY + 18, 'binds  ✓', PAL.good)])
    } else {
      // a red gap between the square epitope and the round paratope notch
      const gap = s.add.graphics().setDepth(6)
      gap.lineStyle(2, PAL.bad, 0.9)
      gap.lineBetween(rx - 15, tipY + 13, rx - 15, epiY - 13).lineBetween(rx + 15, tipY + 13, rx + 15, epiY - 13)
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
