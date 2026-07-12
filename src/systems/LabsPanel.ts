import Phaser from 'phaser'
import { PAL, css, FONT } from '../config'

// Reusable labs / biomarker viewer for the Tumor Board diagnostics. Renders a titled table of
// results — tumour markers (CEA, CgA, LDH), a flow-cytometry immunophenotype (CD19+, TdT+…), a
// molecular panel (RAS/BRAF, MSI). Each row carries a flag that colours it, so "what's abnormal /
// what's the target" reads at a glance. Any case supplies the rows as data; this draws them.

export type LabFlag = 'high' | 'low' | 'pos' | 'neg' | 'normal' | 'target'

export interface LabRow {
  name: string
  value: string
  ref?: string // reference range / normal, shown dim on the right
  flag?: LabFlag
}

export interface LabsSpec {
  title: string
  rows: LabRow[]
  footnote?: string
}

const FLAG_COLOR: Record<LabFlag, number> = {
  high: PAL.bad,
  low: PAL.warn,
  pos: PAL.antigen,
  neg: PAL.muted,
  normal: PAL.good,
  target: PAL.good,
}
const FLAG_TAG: Record<LabFlag, string> = { high: 'HIGH', low: 'LOW', pos: '+', neg: '–', normal: 'normal', target: 'TARGET' }

export class LabsPanel {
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

  show(spec: LabsSpec): void {
    this.content?.destroy()
    const s = this.scene
    const c = s.add.container(0, 0).setDepth(3)
    this.content = c
    const pad = 16

    c.add(s.add.text(this.x + pad, this.y + 14, spec.title, { fontFamily: FONT, fontSize: '15px', color: css(PAL.antigen) }))
    c.add(s.add.rectangle(this.x + pad, this.y + 38, this.w - pad * 2, 1, PAL.line).setOrigin(0))

    const rowH = Math.min(38, (this.h - 70 - (spec.footnote ? 26 : 0)) / spec.rows.length)
    let ry = this.y + 50
    for (const row of spec.rows) {
      const flag = row.flag ?? 'normal'
      const col = FLAG_COLOR[flag]
      // flag chip on the left
      const chipW = 46
      c.add(s.add.rectangle(this.x + pad, ry + rowH / 2, chipW, 18, col, flag === 'normal' || flag === 'neg' ? 0.18 : 0.9).setStrokeStyle(1, col, 0.6))
      c.add(s.add.text(this.x + pad, ry + rowH / 2, FLAG_TAG[flag], { fontFamily: FONT, fontSize: '10px', color: css(flag === 'normal' || flag === 'neg' ? PAL.muted : PAL.ink) }).setOrigin(0.5))
      // name + value
      c.add(s.add.text(this.x + pad + chipW + 12, ry + rowH / 2 - 8, row.name, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0, 0))
      c.add(s.add.text(this.x + pad + chipW + 12, ry + rowH / 2 + 6, row.value, { fontFamily: FONT, fontSize: '12px', color: css(col) }).setOrigin(0, 0))
      if (row.ref) c.add(s.add.text(this.x + this.w - pad, ry + rowH / 2, row.ref, { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted), align: 'right' }).setOrigin(1, 0.5))
      c.add(s.add.rectangle(this.x + pad, ry + rowH, this.w - pad * 2, 1, PAL.line, 0.4).setOrigin(0))
      ry += rowH
    }
    if (spec.footnote) c.add(s.add.text(this.x + pad, this.y + this.h - 22, spec.footnote, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted), fontStyle: 'italic', wordWrap: { width: this.w - pad * 2 } }))
  }

  hide(): void {
    this.content?.destroy()
    this.content = undefined
  }
}
