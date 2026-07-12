import Phaser from 'phaser'
import { PAL, css, FONT } from '../config'

// A lock-and-key schematic that makes antibody↔antigen SPECIFICITY visible: the antibody's
// paratope (a socket) is complementary to the HER2 epitope (a matching knob), so it seats
// perfectly — while the same antibody can't seat on a differently-shaped decoy antigen. Reusable
// across mAb/ADC cases; driven into the Tumor Board viewport.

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
    const c = this.scene.add.container(0, 0).setDepth(3)
    this.content = c

    const head = this.scene.add
      .text(this.x + this.w / 2, this.y + 16, 'Why the antibody is specific: a lock-and-key fit', { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) })
      .setOrigin(0.5, 0)
      .setDepth(3)
    c.add(head)

    const memY = this.y + this.h - 70
    this.column(c, this.x + this.w * 0.29, memY, { epitope: 'knob', fits: true, title: 'HER2 (target)' })
    this.column(c, this.x + this.w * 0.71, memY, { epitope: 'square', fits: false, title: 'decoy antigen' })

    const cap = this.scene.add
      .text(this.x + this.w / 2, this.y + this.h - 16, 'The antibody only binds the antigen whose shape matches its pocket — that is specificity.', {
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

  private column(c: Phaser.GameObjects.Container, cx: number, memY: number, o: { epitope: 'knob' | 'square'; fits: boolean; title: string }): void {
    const epiY = memY - 62

    // membrane + receptor stalk
    const g = this.scene.add.graphics().setDepth(2)
    g.fillStyle(PAL.scrub, 0.85).fillRect(cx - 60, memY, 120, 5)
    g.fillStyle(PAL.tumor, 0.9).fillRect(cx - 4, epiY, 8, memY - epiY) // receptor stalk in tumour colour
    c.add(g)

    // epitope shape on top of the receptor
    const epi = this.scene.add.graphics().setDepth(3)
    if (o.epitope === 'knob') {
      epi.fillStyle(PAL.antigen, 1).fillCircle(cx, epiY, 12)
    } else {
      epi.fillStyle(PAL.decoyA, 1).fillRect(cx - 11, epiY - 11, 22, 22)
    }
    c.add(epi)
    c.add(this.tag(cx + 16, epiY, 'epitope', PAL.muted, 0))

    // antibody body with a round socket (paratope). Seated on a fit; lifted with a gap otherwise.
    const bodyCy = o.fits ? epiY - 6 : epiY - 30
    const socketCy = o.fits ? epiY : epiY - 24
    const body = this.scene.add.graphics().setDepth(4)
    body.fillStyle(PAL.antibody, 1).fillRoundedRect(cx - 42, bodyCy - 13, 84, 26, 6)
    // two arms up (the Y of the antibody)
    body.lineStyle(5, PAL.antibody, 1)
    body.lineBetween(cx - 20, bodyCy - 12, cx - 30, bodyCy - 34).lineBetween(cx + 20, bodyCy - 12, cx + 30, bodyCy - 34)
    c.add(body)
    // carve the socket (reveals what's underneath — the knob nests, the square doesn't)
    const carve = this.scene.add.graphics().setDepth(5)
    carve.fillStyle(PAL.ink, 1).fillCircle(cx, socketCy, 14)
    carve.lineStyle(1.5, PAL.muted, 0.8).strokeCircle(cx, socketCy, 14)
    c.add(carve)
    c.add(this.tag(cx - 58, bodyCy, 'paratope', PAL.muted, 1))

    // redraw the epitope ON TOP so a matching knob shows nested inside the socket
    if (o.fits) {
      const knob = this.scene.add.graphics().setDepth(6)
      knob.fillStyle(PAL.antigen, 1).fillCircle(cx, epiY, 12)
      c.add(knob)
    }

    // verdict + highlight
    if (o.fits) {
      const ring = this.scene.add.circle(cx, epiY, 22).setStrokeStyle(2.5, PAL.good, 0.9).setDepth(6)
      this.scene.tweens.add({ targets: ring, scale: 1.18, alpha: 0.5, duration: 800, yoyo: true, repeat: -1 })
      this.scene.tweens.add({ targets: body, y: '-=3', duration: 700, yoyo: true, repeat: -1 })
      c.add([ring, this.verdict(cx, memY + 16, 'specific fit  ✓', PAL.good)])
    } else {
      // a red gap wedge between the flat square and the round socket
      const gap = this.scene.add.graphics().setDepth(6)
      gap.lineStyle(2, PAL.bad, 0.9)
      gap.lineBetween(cx - 14, socketCy + 12, cx - 14, epiY - 12).lineBetween(cx + 14, socketCy + 12, cx + 14, epiY - 12)
      c.add([gap, this.verdict(cx, memY + 16, '✗  no fit', PAL.bad)])
    }

    c.add(this.tag(cx, memY + 40, o.title, PAL.cream, 0.5))
  }

  private tag(x: number, y: number, text: string, color: number, originX: number): Phaser.GameObjects.Text {
    return this.scene.add
      .text(x, y, text, { fontFamily: FONT, fontSize: '11px', color: css(color) })
      .setOrigin(originX, 0.5)
      .setDepth(6)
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
