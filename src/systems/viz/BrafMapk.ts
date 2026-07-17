import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - BRAF V600E locks the MAPK cascade ON -> proliferation.
// A self-contained, looping two-column explainer built in the GeneScape mould:
//   LEFT COLUMN  - the growth cascade relayed top-down: an IDLE surface receptor (no growth signal)
//                  -> RAS -> BRAF (star V600E, "locked ON", glowing) -> MEK -> ERK -> NUCLEUS
//                  ("proliferation genes ON"). Nodes pop in top-to-bottom to read as the signal
//                  propagating, and accent pulses keep flowing from BRAF into the nucleus.
//   RIGHT COLUMN - the result: a cell doubling 1 -> 2 -> 4 -> 8 (bud-in tweens) = uncontrolled
//                  proliferation, regrowing each loop.
// The draw helpers (pathNode / arrow / divisionTree / nucleus / membraneBand) are lifted from
// GeneScape.renderActivating + pathNode + divisionLoop and routed through this panel's tracked
// tw()/at() helpers, so every tween/timer is torn down on destroy() or a re-play() with no leaks.
export default class BrafMapk implements MechPanel {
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
  private colL = 0 // signaling-cascade column
  private colR = 0 // proliferation column
  private memY = 0
  private yRAS = 0
  private yBRAF = 0
  private yMEK = 0
  private yERK = 0
  private yNuc = 0
  private divCy = 0

  private static readonly ACCENT = PAL.tumor
  private static readonly T_PULSE = 1300 // first signal pulse leaves BRAF
  private static readonly T_DIV = 1200 // first division round
  private static readonly T_LOOP = 5200 // full loop length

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
    this.colL = x + Math.round(w * 0.3)
    this.colR = x + Math.round(w * 0.72)
    this.memY = y + Math.round(h * 0.115)
    this.yRAS = y + Math.round(h * 0.25)
    this.yBRAF = y + Math.round(h * 0.355)
    this.yMEK = y + Math.round(h * 0.47)
    this.yERK = y + Math.round(h * 0.575)
    this.yNuc = y + Math.round(h * 0.745)
    this.divCy = y + Math.round(h * 0.455)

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

  // A vertical relay arrow between two cascade nodes; optionally fades in with the target node.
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

  // A soft nucleus enclosing the proliferation genes.
  private nucleus(c: Phaser.GameObjects.Container, cx: number, cy: number, rx: number, ry: number): void {
    const n = this.scene.add.ellipse(cx, cy, rx * 2, ry * 2, PAL.panelHi, 1).setStrokeStyle(2, PAL.scrub).setDepth(2)
    const lbl = this.mkText(cx, cy - ry + 4, 'NUCLEUS', 10, PAL.muted, 0.5, 0).setDepth(3)
    c.add([n, lbl])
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

  // A labeled pill for a signaling node; highlighted nodes glow in the accent. Pops in on delay so
  // the cascade reads as the signal propagating down the column.
  private pathNode(c: Phaser.GameObjects.Container, cx: number, cy: number, label: string, color: number, highlight: boolean, delay = 0): void {
    const s = this.scene
    const w = Math.max(64, label.length * 7 + 20)
    const box = s.add.rectangle(cx, cy, w, 26, highlight ? color : PAL.panelHi, highlight ? 0.28 : 1).setStrokeStyle(2, color).setDepth(3)
    const txt = s.add.text(cx, cy, label, { fontFamily: FONT, fontSize: '12px', color: css(highlight ? PAL.cream : PAL.muted) }).setOrigin(0.5).setDepth(4)
    c.add([box, txt])
    box.setScale(0)
    txt.setScale(0)
    this.tw({ targets: [box, txt], scale: 1, duration: 240, delay, ease: 'Back.out' })
    if (highlight) this.tw({ targets: box, alpha: { from: 0.5, to: 0.2 }, duration: 700, delay: delay + 240, yoyo: true, repeat: -1 })
  }

  // A cell that doubles again and again - 1 -> 2 -> 4 -> 8 - so exponential proliferation is felt,
  // not just stated. Each generation buds from the one above it (cells shrink so the whole cascade
  // fits the column). One growth pass per loop; the outer loop regrows it.
  private divisionTree(c: Phaser.GameObjects.Container, cx: number, cy: number, accent: number): void {
    const s = this.scene
    const GENS = 4 // 1, 2, 4, 8 - three rounds of doubling
    const rowY = [cy - 64, cy - 26, cy + 14, cy + 56]
    const rowR = [15, 11, 8, 6]
    const rowSpread = [0, 34, 80, 122]
    const rows: Phaser.GameObjects.Arc[][] = []
    for (let g = 0; g < GENS; g++) {
      const n = 1 << g // 1, 2, 4, 8
      const arr: Phaser.GameObjects.Arc[] = []
      for (let i = 0; i < n; i++) {
        const x = n === 1 ? cx : cx - rowSpread[g] / 2 + (i / (n - 1)) * rowSpread[g]
        const cell = s.add.circle(x, rowY[g], rowR[g], accent, 0.85).setStrokeStyle(1.5, PAL.cream, 0.5).setDepth(3).setVisible(false)
        arr.push(cell)
        c.add(cell)
      }
      rows.push(arr)
    }
    const STEP = 620
    // gen 0 buds in first
    this.at(BrafMapk.T_DIV, () => {
      rows[0][0].setVisible(true).setScale(0.4)
      this.tw({ targets: rows[0][0], scale: 1, duration: 300, ease: 'Back.out' })
    })
    // each later generation buds from the row above it
    for (let g = 1; g < GENS; g++) {
      this.at(BrafMapk.T_DIV + g * STEP, () => {
        rows[g - 1].forEach((p) => this.tw({ targets: p, scale: { from: 1, to: 1.28 }, duration: 150, yoyo: true }))
        rows[g].forEach((cell) => {
          cell.setVisible(true).setScale(0.35)
          this.tw({ targets: cell, scale: 1, duration: 300, ease: 'Back.out' })
        })
      })
    }
  }

  // ------------------------------------------------------------- persistent frame ----
  private drawFrame(c: Phaser.GameObjects.Container): void {
    const { x, y, w, h } = this
    c.add(this.mkText(x + 14, y + 12, 'BRAF V600E - the MAPK cascade', 15, PAL.cream))
    c.add(this.mkText(x + w - 14, y + 12, 'ACTIVATING MUTATION', 12, BrafMapk.ACCENT, 1, 0))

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
    this.at(BrafMapk.T_LOOP, () => this.runSequence())
  }

  // The full cascade + division tree, re-animated each loop.
  private buildScene(): void {
    const beat = this.beat
    if (!beat) return
    const s = this.scene
    const accent = BrafMapk.ACCENT
    const { colL, colR, memY, yRAS, yBRAF, yMEK, yERK, yNuc } = this

    this.setCaption('A single point mutation - V600E - jams the BRAF kinase permanently ON')

    // --- idle surface receptor: no growth factor bound (the point is BRAF fires without it) ---
    this.membraneBand(beat, memY)
    beat.add(this.mkText(this.x + 24, memY - 6, 'CELL SURFACE - no growth signal', 10, PAL.muted, 0, 1).setDepth(3))
    const recStalk = s.add.rectangle(colL, memY + 7, 3, 12, PAL.muted).setOrigin(0.5, 0).setDepth(3)
    const recHead = s.add.circle(colL, memY + 19, 4, PAL.muted).setDepth(3)
    beat.add([recStalk, recHead])
    beat.add(this.mkText(colL + 12, memY + 14, 'receptor - idle', 9, PAL.muted, 0, 0.5).setDepth(3))

    // --- the cascade nodes down the left column, popping in top-to-bottom (signal relay) ---
    this.arrow(beat, colL, memY + 24, yRAS - 16, PAL.line, 120)
    this.pathNode(beat, colL, yRAS, 'RAS', PAL.muted, false, 200)
    this.arrow(beat, colL, yRAS + 14, yBRAF - 16, accent, 350)
    this.pathNode(beat, colL, yBRAF, 'BRAF  * V600E', accent, true, 450)
    this.arrow(beat, colL, yBRAF + 14, yMEK - 16, accent, 600)
    this.pathNode(beat, colL, yMEK, 'MEK', accent, false, 700)
    this.arrow(beat, colL, yMEK + 14, yERK - 16, accent, 800)
    this.pathNode(beat, colL, yERK, 'ERK', accent, false, 900)
    this.arrow(beat, colL, yERK + 14, yNuc - 24, accent, 1050)

    // "locked ON" badge on BRAF
    const badge = this.mkText(colL + 66, yBRAF, 'locked ON', 10, accent, 0, 0.5).setDepth(4).setAlpha(0)
    beat.add(badge)
    this.at(450, () => this.tw({ targets: badge, alpha: 1, duration: 260 }))

    // a signal pulse that keeps flowing from BRAF down into the nucleus
    for (let i = 0; i < 2; i++) {
      const pulse = s.add.circle(colL, yBRAF, 5, accent, 0.95).setDepth(6)
      beat.add(pulse)
      this.tw({ targets: pulse, y: yNuc, alpha: { from: 1, to: 0.2 }, duration: 1500, delay: BrafMapk.T_PULSE + i * 750, repeat: -1, ease: 'Sine.in' })
    }

    // nucleus receiving the signal -> proliferation genes on
    this.nucleus(beat, colL, yNuc, 66, 24)
    beat.add(this.mkText(colL, yNuc + 6, 'proliferation genes ON', 10, accent, 0.5, 0).setDepth(3))

    // --- proliferation column: a cell dividing 1 -> 2 -> 4 -> 8, over and over ---
    // Label sits a fixed gap above the tree's top cell (rowY[0] = divCy - 64) so it never overlaps it.
    beat.add(this.mkText(colR, this.divCy - 96, 'the result:', 11, PAL.muted, 0.5, 0).setDepth(3))
    beat.add(this.mkText(colR, this.y + Math.round(this.h * 0.677), 'uncontrolled\nproliferation', 12, accent, 0.5, 0).setAlign('center').setDepth(3))
    this.divisionTree(beat, colR, this.divCy, accent)

    // caption beats
    this.at(BrafMapk.T_DIV, () => this.setCaption('The MAPK relay fires with no growth signal:  RAS -> BRAF -> MEK -> ERK'))
    this.at(2500, () => this.setCaption('Proliferation genes stay ON -> the cell divides without limit'))
  }
}
