import Phaser from 'phaser'
import { PAL, css, FONT } from '../config'

// Reusable imaging viewer for the Tumor Board diagnostics. Draws a schematic medical scan - a body
// cross-section (CT/MRI) or a functional scan (Ga-68-DOTATATE PET, FDG-PET) - with marked lesions.
// "hot" findings glow (tracer/receptor avidity), plain findings are outlined (an anatomical mass).
// Data-driven so any case can show its key scan; the theranostic Ga-68 PET for the NEN case is the
// headline use (image the SSTR target → treat it with the same target = RLT).

export interface ImagingFinding {
  nx: number // 0..1 within the scan window
  ny: number
  r: number // radius as a fraction of the scan window width
  label: string
  hot?: boolean // functional avidity (bright glow) vs. an anatomical outline
  side?: 'left' | 'right'
}

export interface ImagingSpec {
  modality: string // e.g. 'Ga-68-DOTATATE PET/CT'
  caption: string
  findings: ImagingFinding[]
  tint?: number // scan accent (PET hot-spots default to warn/amber)
  image?: string // texture key of a REAL scan (Imagen MRI/CT); when present it replaces the schematic
  // Honest annotations for a real scan: orientation marks + a "reading guide" legend that names the
  // structures by RELATIVE position, rather than pinning arrows onto anatomy we don't precisely control.
  orient?: 'axial' | 'coronal'
  legend?: string[]
}

export class ImagingViewer {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number
  private pad = 12
  private scanH: number
  private content?: Phaser.GameObjects.Container

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
    this.scene = scene
    this.x = x
    this.y = y
    this.w = w
    this.h = h
    this.scanH = h - 34
    scene.add.rectangle(x, y, w, h, PAL.ink).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(1)
    scene.add.rectangle(x + this.pad, y + this.pad, w - this.pad * 2, this.scanH - this.pad * 2, 0x05070a).setOrigin(0).setDepth(1)
  }

  show(spec: ImagingSpec): void {
    this.content?.destroy()
    const s = this.scene
    const c = s.add.container(0, 0).setDepth(3)
    this.content = c
    const r = { x: this.x + this.pad, y: this.y + this.pad, w: this.w - this.pad * 2, h: this.scanH - this.pad * 2 }
    const hot = spec.tint ?? PAL.warn

    // Real scan (Imagen MRI/CT): fit the image into the scan window, contain-scaled, on the black
    // field. The caption carries the teaching point (as with the histology slides) - cleaner and more
    // honest than pinning synthetic arrows onto a generated image whose exact anatomy we don't control.
    if (spec.image && s.textures.exists(spec.image)) {
      const src = s.textures.get(spec.image).getSourceImage() as HTMLImageElement
      const scale = Math.min(r.w / src.width, r.h / src.height)
      const img = s.add.image(r.x + r.w / 2, r.y + r.h / 2, spec.image).setScale(scale).setDepth(3)
      c.add(img)
      // modality tag on a dark chip so it stays legible over the scan
      const modBg = s.add.rectangle(r.x + 6, r.y + 6, spec.modality.length * 6.4 + 14, 20, 0x000000, 0.62).setOrigin(0).setDepth(4)
      const mod = s.add.text(r.x + 13, r.y + 8, spec.modality, { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) }).setDepth(4)
      c.add(modBg)
      c.add(mod)
      if (spec.orient) this.drawOrient(c, r, spec.orient)
      if (spec.legend?.length) this.drawLegend(c, r, spec.legend)
      c.add(s.add.text(this.x + this.w / 2, this.y + this.h - 17, spec.caption, { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), align: 'center', wordWrap: { width: this.w - 24 } }).setOrigin(0.5).setDepth(4))
      return
    }

    // body cross-section: a rounded torso silhouette with a faint spine
    const g = s.add.graphics().setDepth(3)
    g.fillStyle(0x1a2431, 1).fillRoundedRect(r.x + r.w * 0.12, r.y + r.h * 0.12, r.w * 0.76, r.h * 0.76, 40)
    g.lineStyle(1, PAL.line, 0.5).strokeRoundedRect(r.x + r.w * 0.12, r.y + r.h * 0.12, r.w * 0.76, r.h * 0.76, 40)
    g.fillStyle(0x0d141c, 1).fillCircle(r.x + r.w * 0.5, r.y + r.h * 0.78, r.w * 0.05) // vertebral body
    // modality tag (top-left of the scan)
    c.add(s.add.text(r.x + 8, r.y + 6, spec.modality, { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) }).setDepth(4))
    c.add(g)

    for (const f of spec.findings) {
      const fx = r.x + f.nx * r.w
      const fy = r.y + f.ny * r.h
      const rad = f.r * r.w
      if (f.hot) {
        // functional hot-spot - layered glow
        const glow = s.add.graphics().setDepth(3)
        glow.fillStyle(hot, 0.18).fillCircle(fx, fy, rad * 1.9)
        glow.fillStyle(hot, 0.4).fillCircle(fx, fy, rad * 1.3)
        glow.fillStyle(hot, 0.95).fillCircle(fx, fy, rad)
        c.add(glow)
        s.tweens.add({ targets: glow, alpha: { from: 1, to: 0.7 }, duration: 900, yoyo: true, repeat: -1 })
      } else {
        const outline = s.add.circle(fx, fy, rad).setStrokeStyle(2, PAL.cream, 0.9).setDepth(3)
        c.add(outline)
      }
      // label with a leader line
      const left = f.side === 'left'
      const lx = left ? r.x + 6 : r.x + r.w - 6
      const lyy = fy
      const lead = s.add.graphics().setDepth(4)
      lead.lineStyle(1, f.hot ? hot : PAL.cream, 0.6).lineBetween(fx + (left ? -rad : rad), fy, lx + (left ? 40 : -40), lyy)
      c.add(lead)
      c.add(s.add.text(lx, lyy, f.label, { fontFamily: FONT, fontSize: '11px', color: css(f.hot ? hot : PAL.cream), align: left ? 'left' : 'right', wordWrap: { width: 120 } }).setOrigin(left ? 0 : 1, 0.5).setDepth(4))
    }

    // caption strip
    c.add(s.add.text(this.x + this.w / 2, this.y + this.h - 17, spec.caption, { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), align: 'center', wordWrap: { width: this.w - 24 } }).setOrigin(0.5).setDepth(4))
  }

  // Radiological orientation marks on the scan frame. Patient's right is on the image's LEFT for both an
  // anterior-viewed axial slice and a coronal projection; axial also gets anterior/posterior.
  private drawOrient(c: Phaser.GameObjects.Container, r: { x: number; y: number; w: number; h: number }, kind: 'axial' | 'coronal'): void {
    const s = this.scene
    const mark = (tx: number, ty: number, ch: string): void => {
      c.add(s.add.text(tx, ty, ch, { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream), fontStyle: 'bold' }).setOrigin(0.5).setDepth(4).setAlpha(0.85))
    }
    mark(r.x + 14, r.y + r.h / 2, 'R')
    mark(r.x + r.w - 14, r.y + r.h / 2, 'L')
    if (kind === 'axial') {
      mark(r.x + r.w / 2, r.y + 14, 'A')
      mark(r.x + r.w / 2, r.y + r.h - 14, 'P')
    }
  }

  // A translucent "reading guide" box (top-right of the scan): names each structure by relative position.
  // Sized to its text (each row advances by the measured height) so wrapped lines never collide.
  private drawLegend(c: Phaser.GameObjects.Container, r: { x: number; y: number; w: number; h: number }, lines: string[]): void {
    const s = this.scene
    const lw = Math.min(252, r.w * 0.5)
    const pad = 8
    const titleH = 18
    const gap = 5
    // Build the rows first so we can measure them, then size the panel and lay them out.
    const rows = lines.map((ln) => s.add.text(0, 0, ln, { fontFamily: FONT, fontSize: '10px', color: css(PAL.cream), wordWrap: { width: lw - 30 }, lineSpacing: 1 }).setOrigin(0, 0).setDepth(5))
    let contentH = 0
    for (const t of rows) contentH += t.height + gap
    const bx = r.x + r.w - lw - 8
    const by = r.y + 8
    const bh = pad + titleH + contentH + pad - gap
    c.add(s.add.rectangle(bx, by, lw, bh, 0x000000, 0.68).setOrigin(0).setDepth(4).setStrokeStyle(1, PAL.line, 0.7))
    c.add(s.add.text(bx + 9, by + 6, 'READING GUIDE', { fontFamily: FONT, fontSize: '9px', color: css(PAL.antigen) }).setDepth(5))
    let ly = by + pad + titleH
    for (const t of rows) {
      c.add(s.add.circle(bx + 12, ly + 6, 2, PAL.cream, 0.8).setDepth(5))
      t.setPosition(bx + 21, ly).setDepth(5)
      c.add(t)
      ly += t.height + gap
    }
  }

  hide(): void {
    this.content?.destroy()
    this.content = undefined
  }
}
