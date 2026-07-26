import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - NGS (next-generation sequencing by synthesis), the METHOD behind the NGS driver->drug
// lab. Not "which drug matches" (that is the minigame) but "how the bases are actually read", as a
// simplified, looping, no-input walkthrough. One loop reads a short stretch of the tumour's DNA:
//   1 TEMPLATE   - a single-strand DNA template sits on the flow cell with a primer; the bases are still
//                  unknown (grey slots).
//   2 BASES      - the four fluorescent reversible-terminator nucleotides are defined by colour
//                  (A/C/G/T), the key the camera reads.
//   3 READ       - cycle by cycle, the one complementary base incorporates, the camera IMAGES its colour
//                  (= the base call), then the dye + terminator are CLEAVED so the next base can add.
//                  The run of colours is the read.
//   4 CALL       - the finished read is aligned to the reference genome; a single mismatched base is the
//                  VARIANT (here BRAF c.1799T>A, GTG->GAG = V600E).
// Owns every object/tween/timer; border persists, per-loop drawables live in `beat`, wiped each loop.

const BASE: Record<string, number> = {
  A: 0x54c878, // green
  C: 0x4aa9c2, // blue
  G: 0xe0a23c, // amber (stands in for the usual "black" so it reads on a dark field)
  T: 0xf05563, // red
}
const READ_SEQ = ['G', 'A', 'G', 'A', 'C', 'C']
const REF_SEQ = ['G', 'T', 'G', 'A', 'C', 'C'] // differs at index 1 (T -> A)
const VAR_IDX = 1
const N = READ_SEQ.length

export default class NgsSequencing implements MechPanel {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number

  private border?: Phaser.GameObjects.Rectangle
  private content?: Phaser.GameObjects.Container
  private beat?: Phaser.GameObjects.Container
  private caption?: Phaser.GameObjects.Text
  private phaseTag?: Phaser.GameObjects.Text

  private tweens: Phaser.Tweens.Tween[] = []
  private timers: Phaser.Time.TimerEvent[] = []

  private static readonly T_TEMPLATE = 200
  private static readonly T_BASES = 1400
  private static readonly T_CYCLE0 = 2200
  private static readonly CYCLE = 900
  private static readonly T_CALL_PAD = 500
  private static readonly T_LOOP_PAD = 4200

  // geometry (per loop)
  private slotL = 0
  private slotW = 0
  private templateY = 0
  private readY = 0
  private refY = 0
  private panelX = 0
  private innerTop = 0

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
    this.scene = scene
    this.x = x
    this.y = y
    this.w = w
    this.h = h
    this.drawBorder()
  }

  play(): void {
    this.stop()
    if (!this.border || !this.border.active) this.drawBorder()
    const c = this.scene.add.container(0, 0).setDepth(3)
    this.content = c
    this.drawChrome(c)
    this.beat = this.scene.add.container(0, 0).setDepth(3)
    c.add(this.beat)
    this.runSequence()
  }

  destroy(): void {
    this.stop()
    this.border?.destroy()
    this.border = undefined
  }

  private stop(): void {
    this.clearTimeline()
    this.content?.destroy()
    this.content = undefined
    this.beat = undefined
    this.caption = undefined
    this.phaseTag = undefined
  }

  private drawBorder(): void {
    this.border = this.scene.add.rectangle(this.x, this.y, this.w, this.h, PAL.ink).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(1)
  }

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

  private mkText(cx: number, cy: number, str: string, size: number, color: number, ox = 0, oy = 0): Phaser.GameObjects.Text {
    const t = this.scene.add.text(cx, cy, str, { fontFamily: FONT, fontSize: `${size}px`, color: css(color) }).setOrigin(ox, oy)
    this.beat?.add(t)
    return t
  }

  private addB<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.beat?.add(o)
    return o
  }

  private setPhase(str: string): void {
    this.phaseTag?.setText(str)
  }

  private setCaption(str: string): void {
    if (!this.caption) return
    this.caption.setText(str)
    this.caption.setAlpha(0.25)
    this.tw({ targets: this.caption, alpha: 1, duration: 260 })
  }

  private slotX(i: number): number {
    return this.slotL + (i + 0.5) * this.slotW
  }

  // a base token: a coloured rounded square with its letter (or a faded "?" placeholder)
  private makeBase(ch: string, x: number, yy: number, known: boolean): Phaser.GameObjects.Container {
    const s = this.scene
    const sz = Math.min(this.slotW - 8, 30)
    const color = known ? BASE[ch] : PAL.line
    const box = s.add.rectangle(0, 0, sz, sz, color, known ? 1 : 0.25).setStrokeStyle(1.5, known ? 0xffffff : PAL.line, known ? 0.5 : 0.6)
    const letter = s.add.text(0, 0, known ? ch : '?', { fontFamily: FONT, fontSize: '15px', color: css(known ? PAL.ink : PAL.muted), fontStyle: 'bold' }).setOrigin(0.5)
    const c = s.add.container(x, yy, [box, letter]).setDepth(6)
    return this.addB(c)
  }

  private drawChrome(c: Phaser.GameObjects.Container): void {
    const { x, y, w, h } = this
    c.add(this.scene.add.text(x + 14, y + 12, 'NGS - sequencing by synthesis', { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) }).setDepth(4))
    this.phaseTag = this.scene.add.text(x + w - 14, y + 12, 'TEMPLATE', { fontFamily: FONT, fontSize: '12px', color: css(PAL.antigen) }).setOrigin(1, 0).setDepth(4)
    c.add(this.phaseTag)
    this.caption = this.scene.add
      .text(x + w / 2, y + h - 14, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), align: 'center', wordWrap: { width: w - 28 } })
      .setOrigin(0.5, 1)
      .setDepth(4)
    c.add(this.caption)
  }

  private runSequence(): void {
    this.clearTimeline()
    this.beat?.removeAll(true)

    const { x, y, w, h } = this
    this.innerTop = y + 44
    const stageL = x + 16
    const stageR = x + w * 0.66
    this.panelX = x + w * 0.7

    const usable = stageR - stageL - 20
    this.slotW = Math.min(usable / N, 44)
    this.slotL = stageL + 10 + (usable - this.slotW * N) / 2
    this.templateY = this.innerTop + 40
    this.readY = this.templateY + 52
    this.refY = this.readY + 74

    this.drawBaseKey()

    this.setPhase('TEMPLATE')
    this.at(NgsSequencing.T_TEMPLATE, () => this.beatTemplate())
    this.at(NgsSequencing.T_BASES, () => this.beatBases())
    for (let i = 0; i < N; i++) this.at(NgsSequencing.T_CYCLE0 + i * NgsSequencing.CYCLE, () => this.cycle(i))
    const tCall = NgsSequencing.T_CYCLE0 + N * NgsSequencing.CYCLE + NgsSequencing.T_CALL_PAD
    this.at(tCall, () => this.beatCall())
    this.at(tCall + NgsSequencing.T_LOOP_PAD, () => this.runSequence())
  }

  private beatTemplate(): void {
    const s = this.scene
    // flow-cell strip
    this.addB(s.add.rectangle(this.slotX(0) - this.slotW * 0.5, this.templateY, this.slotW * N + 20, 3, PAL.line, 0.6).setOrigin(0, 0.5).setDepth(3))
    // template = unknown grey slots
    for (let i = 0; i < N; i++) this.makeBase('?', this.slotX(i), this.templateY, false)
    this.mkText(this.slotL - 4, this.templateY - 26, 'DNA template (bases unknown)', 10, PAL.muted, 0, 0).setDepth(4)
    // a primer bracket at the read line, ready to extend
    this.mkText(this.slotL - 4, this.readY - 26, 'read (built one base per cycle)', 10, PAL.cream, 0, 0).setDepth(4)
    this.setCaption('A single strand of the tumour DNA sits on the flow cell - its bases are still unknown.')
  }

  private beatBases(): void {
    this.setPhase('4 BASES')
    this.setCaption('Four fluorescent bases are added, each a different colour - A, C, G, T. The colour that lights up is the base call.')
  }

  // one sequencing cycle: the complementary base incorporates, the camera images its colour, the dye cleaves
  private cycle(i: number): void {
    this.setPhase(`READ  ${i + 1} / ${N}`)
    const ch = READ_SEQ[i]
    const sx = this.slotX(i)
    // the base flies up into the read slot and glows
    const tok = this.makeBase(ch, sx, this.readY + 26, true).setScale(0.4).setAlpha(0)
    this.tw({ targets: tok, y: this.readY, scale: 1, alpha: 1, duration: 340, ease: 'Back.out' })
    // imaging flash = the camera reads the colour
    this.at(300, () => {
      const ring = this.addB(this.scene.add.circle(sx, this.readY, this.slotW * 0.4).setStrokeStyle(3, 0xffffff, 0.9).setDepth(8))
      this.tw({ targets: ring, radius: this.slotW * 0.9, alpha: 0, duration: 420, ease: 'Cubic.out', onComplete: () => ring.destroy() })
    })
    if (i === 0) this.setCaption('Each cycle: the matching base incorporates, the camera IMAGES its colour (the base call), then the dye is cleaved for the next base.')
  }

  private beatCall(): void {
    this.setPhase('VARIANT CALL')
    const s = this.scene
    // reference row beneath the read, aligned base-for-base
    this.mkText(this.slotL - 4, this.refY - 26, 'reference genome', 10, PAL.muted, 0, 0).setDepth(4)
    for (let i = 0; i < N; i++) this.makeBase(REF_SEQ[i], this.slotX(i), this.refY, true)
    // box the mismatch on both rows
    const bx = this.slotX(VAR_IDX)
    const box = this.addB(s.add.rectangle(bx, (this.readY + this.refY) / 2, this.slotW + 6, this.refY - this.readY + this.slotW, 0x000000, 0).setStrokeStyle(2.5, PAL.bad).setDepth(9))
    this.tw({ targets: box, alpha: { from: 0.2, to: 1 }, duration: 300, yoyo: true, repeat: 2 })
    // connective mismatch tag
    this.mkText(bx + this.slotW * 0.7, (this.readY + this.refY) / 2, 'mismatch', 10, PAL.bad, 0, 0.5).setDepth(9)
    this.setCaption('Aligned to the reference, one base differs (T -> A). That single mismatch is the variant: BRAF c.1799T>A = V600E.')
  }

  // ---- right panel: the 4-colour base key ----
  private drawBaseKey(): void {
    const px = this.panelX
    this.mkText(px, this.innerTop, 'BASE COLOURS', 11, PAL.antigen, 0, 0).setDepth(4)
    const order = ['A', 'C', 'G', 'T']
    order.forEach((ch, i) => {
      const yy = this.innerTop + 24 + i * 30
      this.addB(this.scene.add.rectangle(px + 10, yy + 7, 20, 20, BASE[ch], 1).setStrokeStyle(1.5, 0xffffff, 0.5).setDepth(4))
      this.addB(this.scene.add.text(px + 10, yy + 7, ch, { fontFamily: FONT, fontSize: '13px', color: css(PAL.ink), fontStyle: 'bold' }).setOrigin(0.5).setDepth(5))
      const names: Record<string, string> = { A: 'adenine', C: 'cytosine', G: 'guanine', T: 'thymine' }
      this.mkText(px + 30, yy + 1, names[ch], 11, PAL.cream, 0, 0).setDepth(4)
    })
    this.addB(this.scene.add.rectangle(px, this.innerTop + 156, this.x + this.w - 16 - px, 1, PAL.line).setOrigin(0, 0.5).setDepth(3))
    this.mkText(px, this.innerTop + 166, 'The order of colours read out\nis the sequence. A base that\ndisagrees with the reference is\na variant.', 10, PAL.muted, 0, 0).setDepth(4)
  }
}
