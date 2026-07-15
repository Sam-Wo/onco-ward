import Phaser from 'phaser'
import { PAL, css, FONT } from '../config'

// Reusable annotated-slide viewer. Shows a histology image (real photomicrograph or a swapped-in
// reference plate - the annotations don't care which) inside a bezel, with labelled pins pointing
// at features, and an optional small comparator inset. Used by the Tumor Board; any case can drive
// it. Annotation positions are normalised (0..1) within the image so they survive image swaps.

export interface Annotation {
  nx: number // 0..1 within the image
  ny: number
  text: string
  side?: 'left' | 'right' // which edge the label sits on
  color?: number
}

export interface SlideSpec {
  texture: string
  caption: string
  annotations?: Annotation[]
  inset?: { texture: string; label: string } // e.g. the "normal / negative" comparator
}

export class SlideViewer {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number
  private pad = 12
  private imgH: number
  private content?: Phaser.GameObjects.Container

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
    this.scene = scene
    this.x = x
    this.y = y
    this.w = w
    this.h = h
    this.imgH = h - 34 // reserve a caption strip at the bottom

    // static bezel + label strip
    scene.add.rectangle(x, y, w, h, PAL.ink).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(1)
    scene.add.rectangle(x + this.pad, y + this.pad, w - this.pad * 2, this.imgH - this.pad * 2, 0x000000).setOrigin(0).setDepth(1)
  }

  private innerRect() {
    return {
      x: this.x + this.pad,
      y: this.y + this.pad,
      w: this.w - this.pad * 2,
      h: this.imgH - this.pad * 2,
    }
  }

  show(spec: SlideSpec): void {
    this.content?.destroy()
    const c = this.scene.add.container(0, 0).setDepth(3)
    this.content = c
    const r = this.innerRect()

    // graceful fallback if the histology PNG isn't present (e.g. assets not generated yet)
    if (!this.scene.textures.exists(spec.texture)) {
      const ph = this.scene.add.rectangle(r.x + r.w / 2, r.y + r.h / 2, r.w, r.h, PAL.panel).setDepth(3)
      const note = this.scene.add
        .text(r.x + r.w / 2, r.y + r.h / 2, 'slide unavailable\n(run: npm run art)', {
          fontFamily: FONT,
          fontSize: '13px',
          color: css(PAL.muted),
          align: 'center',
        })
        .setOrigin(0.5)
        .setDepth(3)
      c.add([ph, note])
      const cap0 = this.scene.add
        .text(this.x + this.w / 2, this.y + this.h - 17, spec.caption, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: this.w - 24 } })
        .setOrigin(0.5)
        .setDepth(3)
      c.add(cap0)
      return
    }

    // image, contained within the inner rect (letterboxed on the dark bezel)
    const img = this.scene.add.image(r.x + r.w / 2, r.y + r.h / 2, spec.texture)
    const src = img.width && img.height ? Math.min(r.w / img.width, r.h / img.height) : 1
    img.setScale(src)
    // clip to the inner rect so nothing bleeds over the bezel
    const maskG = this.scene.make.graphics({ x: 0, y: 0 })
    maskG.fillRect(r.x, r.y, r.w, r.h)
    img.setMask(maskG.createGeometryMask())
    c.add(img)

    // annotation pins - label chips sit INSIDE the image next to each pin (the viewport is flush
    // against both the screen edge and the narration panel, so there's no room for edge labels).
    for (const a of spec.annotations ?? []) {
      const px = r.x + a.nx * r.w
      const py = r.y + a.ny * r.h
      const col = a.color ?? PAL.antigen
      const toRight = (a.side ?? (a.nx < 0.5 ? 'right' : 'left')) === 'right'

      const chip = this.scene.add
        .text(toRight ? px + 16 : px - 16, py, a.text, {
          fontFamily: FONT,
          fontSize: '12px',
          color: css(PAL.cream),
          backgroundColor: 'rgba(12,17,22,0.86)',
          padding: { x: 6, y: 3 },
          wordWrap: { width: 150 },
        })
        .setOrigin(toRight ? 0 : 1, 0.5)
        .setDepth(4)
      // keep the chip fully inside the image rect
      const b = chip.getBounds()
      if (b.left < r.x + 4) chip.x += r.x + 4 - b.left
      if (b.right > r.x + r.w - 4) chip.x -= b.right - (r.x + r.w - 4)
      if (b.top < r.y + 4) chip.y += r.y + 4 - b.top
      if (b.bottom > r.y + r.h - 4) chip.y -= b.bottom - (r.y + r.h - 4)

      const g = this.scene.add.graphics().setDepth(3)
      g.lineStyle(1.5, col, 0.9).lineBetween(px, py, chip.x, chip.y)

      const pin = this.scene.add.circle(px, py, 4, col).setStrokeStyle(2, PAL.cream, 1).setDepth(4)
      const ring = this.scene.add.circle(px, py, 6).setStrokeStyle(2, col, 1).setDepth(4)
      this.scene.tweens.add({ targets: ring, scale: 2, alpha: 0, duration: 1100, repeat: -1 })
      c.add([g, pin, ring, chip])
    }

    // comparator inset (small thumbnail, top-right of the image)
    if (spec.inset) {
      const iw = 96
      const ih = 72
      const ix = r.x + r.w - iw - 8
      const iy = r.y + 8
      const frame = this.scene.add.rectangle(ix, iy, iw, ih, 0x000000).setOrigin(0).setStrokeStyle(1, PAL.muted).setDepth(5)
      const tImg = this.scene.add.image(ix + iw / 2, iy + ih / 2, spec.inset.texture)
      const isc = tImg.width && tImg.height ? Math.max(iw / tImg.width, ih / tImg.height) : 1
      tImg.setScale(isc).setDepth(5)
      const im = this.scene.make.graphics({ x: 0, y: 0 })
      im.fillRect(ix, iy, iw, ih)
      tImg.setMask(im.createGeometryMask())
      const cap = this.scene.add
        .text(ix + iw / 2, iy + ih + 2, spec.inset.label, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) })
        .setOrigin(0.5, 0)
        .setDepth(5)
      c.add([frame, tImg, cap])
      void frame
    }

    // caption strip
    const cap = this.scene.add
      .text(this.x + this.w / 2, this.y + this.h - 17, spec.caption, {
        fontFamily: FONT,
        fontSize: '13px',
        color: css(PAL.cream),
        align: 'center',
        wordWrap: { width: this.w - 24 },
      })
      .setOrigin(0.5)
      .setDepth(3)
    c.add(cap)

    c.setAlpha(0)
    this.scene.tweens.add({ targets: c, alpha: 1, duration: 260 })
  }

  hide(): void {
    this.content?.destroy()
    this.content = undefined
  }
}
