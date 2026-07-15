import Phaser from 'phaser'
import { PAL, css, FONT } from '../config'

// Reusable labs / biomarker viewer for the Tumor Board diagnostics. Renders a titled table of
// results - tumour markers (CEA, CgA, LDH), a flow-cytometry immunophenotype (CD19+, TdT+…), a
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
    const chipW = 46
    const left = this.x + pad
    const right = this.x + this.w - pad
    const nameX = left + chipW + 12 // where result name/value start

    c.add(s.add.text(left, this.y + 14, spec.title, { fontFamily: FONT, fontSize: '15px', color: css(PAL.antigen) }))
    c.add(s.add.rectangle(left, this.y + 38, this.w - pad * 2, 1, PAL.line).setOrigin(0))

    // column headers so the right-hand column reads clearly as the reference range
    c.add(s.add.text(nameX, this.y + 46, 'RESULT', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setOrigin(0, 0.5))
    c.add(s.add.text(right, this.y + 46, 'REFERENCE', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setOrigin(1, 0.5))
    c.add(s.add.rectangle(left, this.y + 56, this.w - pad * 2, 1, PAL.line, 0.6).setOrigin(0))

    const rowsTop = this.y + 60
    const rowH = Math.min(36, (this.y + this.h - (spec.footnote ? 26 : 6) - rowsTop) / spec.rows.length)
    let ry = rowsTop
    for (const row of spec.rows) {
      const flag = row.flag ?? 'normal'
      const col = FLAG_COLOR[flag]
      const dim = flag === 'normal' || flag === 'neg'
      // flag chip, LEFT-anchored so it never spills the box edge
      c.add(s.add.rectangle(left, ry + rowH / 2, chipW, 18, col, dim ? 0.18 : 0.9).setOrigin(0, 0.5).setStrokeStyle(1, col, 0.6))
      c.add(s.add.text(left + chipW / 2, ry + rowH / 2, FLAG_TAG[flag], { fontFamily: FONT, fontSize: '10px', color: css(dim ? PAL.muted : PAL.ink) }).setOrigin(0.5))
      c.add(s.add.text(nameX, ry + rowH / 2 - 8, row.name, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0, 0))
      c.add(s.add.text(nameX, ry + rowH / 2 + 6, row.value, { fontFamily: FONT, fontSize: '12px', color: css(col) }).setOrigin(0, 0))
      if (row.ref) c.add(s.add.text(right, ry + rowH / 2, row.ref, { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted), align: 'right', wordWrap: { width: 150 } }).setOrigin(1, 0.5))
      c.add(s.add.rectangle(left, ry + rowH, this.w - pad * 2, 1, PAL.line, 0.4).setOrigin(0))
      ry += rowH
    }
    if (spec.footnote) c.add(s.add.text(left, this.y + this.h - 22, spec.footnote, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted), fontStyle: 'italic', wordWrap: { width: this.w - pad * 2 } }))
  }

  hide(): void {
    this.content?.destroy()
    this.content = undefined
  }
}
