import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - FISH (fluorescence in-situ hybridisation), the METHOD behind the HER2 FISH lab.
// Not "what the result means" (that is the minigame) but "how the stain physically works", as a
// simplified, looping, no-input protocol walkthrough in the qPCR mould. One loop is the whole assay:
//   1 SPECIMEN   - a tumour-cell nucleus holding chromosome 17 as a DNA duplex; two target loci are
//                  marked on it: the HER2 gene and the CEP17 centromere. Two fluorescent probes wait
//                  at the side (red = anti-HER2, green = anti-CEP17).
//   2 DENATURE   - heat + formamide melt the double helix apart into single strands, so a probe can
//                  reach its sequence (you cannot hybridise to double-stranded DNA).
//   3 HYBRIDISE  - each probe travels in and binds ONLY its complementary sequence: red seats on the
//                  HER2 locus, green on CEP17. Specificity is the whole point.
//   4 WASH       - unbound / excess probe is washed away, so only specifically-bound signal remains.
//   5 VISUALISE  - excitation light makes the bound probes fluoresce; under the scope you now see the
//                  red and green SIGNALS you count. Normal = 2 red : 2 green; extra red = amplified.
// Owns every object/tween/timer; the border persists, all per-loop drawables live in `beat` and are
// wiped each loop. Red = HER2 (PAL.tumor-ish), green = CEP17, DAPI-blue nucleus.

const FISH = {
  nucleus: 0x3a49a6, // DAPI-blue nucleus
  nucleusHi: 0x6674d0,
  dna: 0x8fa0e6, // the chromosome-17 duplex
  her2: 0xf05563, // red probe / HER2 gene
  cep17: 0x54c878, // green probe / CEP17 centromere
} as const

export default class FishProtocol implements MechPanel {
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

  // ---- schedule (ms) ----
  private static readonly T_SPECIMEN = 200
  private static readonly T_PROBES = 1500
  private static readonly T_DENATURE = 3000
  private static readonly T_HYB = 4900
  private static readonly T_WASH = 6900
  private static readonly T_SIGNAL = 8500
  private static readonly T_READOUT = 10000
  private static readonly T_LOOP = 13200

  // ---- geometry (per loop) ----
  private ncx = 0
  private ncy = 0
  private nrx = 0
  private nry = 0
  private dnaLen = 0
  private her2X = 0
  private cep17X = 0
  private panelX = 0

  // ---- per-loop drawables ----
  private topStrand?: Phaser.GameObjects.Rectangle
  private botStrand?: Phaser.GameObjects.Rectangle
  private rungG?: Phaser.GameObjects.Graphics
  private her2Mark?: Phaser.GameObjects.Container
  private cep17Mark?: Phaser.GameObjects.Container
  private redProbe?: Phaser.GameObjects.Container
  private greenProbe?: Phaser.GameObjects.Container
  private redExtra?: Phaser.GameObjects.Container
  private greenExtra?: Phaser.GameObjects.Container
  private redSignal?: Phaser.GameObjects.Arc
  private greenSignal?: Phaser.GameObjects.Arc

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
    this.topStrand = undefined
    this.botStrand = undefined
    this.rungG = undefined
    this.her2Mark = undefined
    this.cep17Mark = undefined
    this.redProbe = undefined
    this.greenProbe = undefined
    this.redExtra = undefined
    this.greenExtra = undefined
    this.redSignal = undefined
    this.greenSignal = undefined
  }

  private drawBorder(): void {
    this.border = this.scene.add.rectangle(this.x, this.y, this.w, this.h, PAL.ink).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(1)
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

  // a probe glyph: a short single strand (bar) with a fluorophore blob, colour-coded
  private makeProbe(color: number): Phaser.GameObjects.Container {
    const s = this.scene
    const bar = s.add.rectangle(0, 0, 34, 4, color, 1).setOrigin(0.5).setStrokeStyle(1, PAL.ink, 0.4)
    const dot = s.add.circle(-20, 0, 5, color, 1).setStrokeStyle(1.5, 0xffffff, 0.6)
    const c = s.add.container(0, 0, [bar, dot]).setDepth(7)
    return this.addB(c)
  }

  // ------------------------------------------------------------------ chrome ----
  private drawChrome(c: Phaser.GameObjects.Container): void {
    const { x, y, w, h } = this
    c.add(this.scene.add.text(x + 14, y + 12, 'FISH - fluorescence in-situ hybridisation', { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) }).setDepth(4))
    this.phaseTag = this.scene.add.text(x + w - 14, y + 12, 'SPECIMEN', { fontFamily: FONT, fontSize: '12px', color: css(PAL.antigen) }).setOrigin(1, 0).setDepth(4)
    c.add(this.phaseTag)
    this.caption = this.scene.add
      .text(x + w / 2, y + h - 14, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), align: 'center', wordWrap: { width: w - 28 } })
      .setOrigin(0.5, 1)
      .setDepth(4)
    c.add(this.caption)
  }

  // ------------------------------------------------------------------ the loop ----
  private runSequence(): void {
    this.clearTimeline()
    this.beat?.removeAll(true)

    const { x, y, w, h } = this
    const innerTop = y + 36
    const innerBot = y + h - 28

    // nucleus fills the left ~62%; a probe key + signal readout sit on the right
    const stageL = x + 16
    const stageR = x + w * 0.62
    this.panelX = x + w * 0.66
    this.ncx = (stageL + stageR) / 2
    this.ncy = (innerTop + innerBot) / 2
    this.nrx = (stageR - stageL) / 2 - 6
    this.nry = (innerBot - innerTop) / 2 - 6
    this.dnaLen = this.nrx * 0.74
    this.her2X = this.ncx - this.dnaLen * 0.42
    this.cep17X = this.ncx + this.dnaLen * 0.42

    // nucleus body (persists through the loop; lives in beat so it clears on re-run)
    const nuc = this.addB(this.scene.add.ellipse(this.ncx, this.ncy, this.nrx * 2, this.nry * 2, FISH.nucleus, 0.5).setStrokeStyle(2, FISH.nucleusHi, 0.8).setDepth(2))
    void nuc

    // right-hand probe key
    this.drawProbeKey(innerTop)

    this.setPhase('SPECIMEN')
    this.at(FishProtocol.T_SPECIMEN, () => this.beatSpecimen())
    this.at(FishProtocol.T_PROBES, () => this.beatProbes())
    this.at(FishProtocol.T_DENATURE, () => this.beatDenature())
    this.at(FishProtocol.T_HYB, () => this.beatHybridise())
    this.at(FishProtocol.T_WASH, () => this.beatWash())
    this.at(FishProtocol.T_SIGNAL, () => this.beatSignal())
    this.at(FishProtocol.T_READOUT, () => this.beatReadout())
    this.at(FishProtocol.T_LOOP, () => this.runSequence())
  }

  // 1 - the specimen: nucleus + chr17 duplex with the two target loci marked
  private beatSpecimen(): void {
    const s = this.scene
    const gap = 6
    const topY = this.ncy - gap
    const botY = this.ncy + gap
    const x0 = this.ncx - this.dnaLen
    const x1 = this.ncx + this.dnaLen

    // base-pair rungs (fade on denature)
    this.rungG = this.addB(s.add.graphics().setDepth(3))
    this.rungG.lineStyle(2, FISH.dna, 0.45)
    const rungs = 16
    for (let i = 1; i < rungs; i++) {
      const px = x0 + (i / rungs) * (x1 - x0)
      this.rungG.beginPath()
      this.rungG.moveTo(px, topY)
      this.rungG.lineTo(px, botY)
      this.rungG.strokePath()
    }
    // the two strands
    this.topStrand = this.addB(s.add.rectangle(this.ncx, topY, 2 * this.dnaLen, 4, FISH.dna, 1).setOrigin(0.5).setDepth(4))
    this.botStrand = this.addB(s.add.rectangle(this.ncx, botY, 2 * this.dnaLen, 4, FISH.dna, 1).setOrigin(0.5).setDepth(4))

    // chromosome-17 label
    this.mkText(this.ncx, this.ncy - this.nry + 6, 'chromosome 17', 10, PAL.muted, 0.5, 0).setDepth(5)

    // the two target loci: a red band (HER2) + a green band (CEP17) on the duplex
    this.her2Mark = this.makeLocus(this.her2X, FISH.her2, 'HER2')
    this.cep17Mark = this.makeLocus(this.cep17X, FISH.cep17, 'CEP17')

    this.setCaption('One tumour-cell nucleus. On chromosome 17 sit the two targets: the HER2 gene and the CEP17 centromere.')
  }

  private makeLocus(px: number, color: number, name: string): Phaser.GameObjects.Container {
    const s = this.scene
    const band = s.add.rectangle(0, 0, 10, 18, color, 0.85).setOrigin(0.5).setStrokeStyle(1, 0xffffff, 0.4)
    const tag = s.add.text(0, -13, name, { fontFamily: FONT, fontSize: '9px', color: css(color) }).setOrigin(0.5, 1)
    const c = s.add.container(px, this.ncy, [band, tag]).setDepth(6)
    return this.addB(c)
  }

  // 2 - the probes arrive at the side, docked, waiting
  private beatProbes(): void {
    this.setPhase('PROBES')
    this.redProbe = this.makeProbe(FISH.her2).setPosition(this.her2X, this.ncy - this.nry - 4).setAlpha(0)
    this.greenProbe = this.makeProbe(FISH.cep17).setPosition(this.cep17X, this.ncy + this.nry + 4).setAlpha(0)
    this.tw({ targets: [this.redProbe, this.greenProbe], alpha: 1, duration: 320 })
    this.setCaption('Two fluorescent probes are added: a RED probe complementary to HER2, a GREEN probe complementary to CEP17.')
  }

  // 3 - denature: the duplex opens; rungs fade; both loci ride the upper strand (same chromosome 17),
  // so a probe can now reach either sequence
  private beatDenature(): void {
    this.setPhase('DENATURE')
    const spread = 14
    if (this.topStrand) this.tw({ targets: this.topStrand, y: this.ncy - spread, duration: 700, ease: 'Sine.inOut' })
    if (this.botStrand) this.tw({ targets: this.botStrand, y: this.ncy + spread, duration: 700, ease: 'Sine.inOut' })
    if (this.rungG) this.tw({ targets: this.rungG, alpha: 0, duration: 500 })
    // both loci sit on the SAME chromosome, so both ride up with the upper strand
    if (this.her2Mark) this.tw({ targets: this.her2Mark, y: this.ncy - spread, duration: 700, ease: 'Sine.inOut' })
    if (this.cep17Mark) this.tw({ targets: this.cep17Mark, y: this.ncy - spread, duration: 700, ease: 'Sine.inOut' })
    this.setCaption('DENATURE: heat and formamide melt the double helix into single strands - you cannot hybridise to double-stranded DNA.')
  }

  // 4 - hybridise: each probe seats on its complementary single-strand locus (both on the upper strand)
  private beatHybridise(): void {
    this.setPhase('HYBRIDISE')
    const spread = 14
    if (this.redProbe) this.tw({ targets: this.redProbe, x: this.her2X, y: this.ncy - spread, duration: 640, ease: 'Back.out' })
    if (this.greenProbe) this.tw({ targets: this.greenProbe, x: this.cep17X, y: this.ncy - spread, duration: 640, ease: 'Back.out' })
    // a couple of EXTRA probe copies float in free (they will be washed away next)
    this.redExtra = this.makeProbe(FISH.her2).setPosition(this.ncx + this.dnaLen * 0.1, this.ncy + this.nry * 0.5).setAlpha(0.85)
    this.greenExtra = this.makeProbe(FISH.cep17).setPosition(this.ncx - this.dnaLen * 0.1, this.ncy - this.nry * 0.5).setAlpha(0.85)
    this.setCaption('HYBRIDISE: each probe binds ONLY its complementary sequence - red anneals to HER2, green to CEP17. That specificity is the whole trick.')
  }

  // 5 - wash: excess unbound probe drifts away
  private beatWash(): void {
    this.setPhase('WASH')
    const drift = (o: Phaser.GameObjects.Container | undefined, dx: number): void => {
      if (!o) return
      this.tw({ targets: o, x: o.x + dx, y: o.y - this.nry, alpha: 0, duration: 700, ease: 'Sine.in', onComplete: () => o.destroy() })
    }
    drift(this.redExtra, this.nrx)
    drift(this.greenExtra, -this.nrx)
    this.redExtra = undefined
    this.greenExtra = undefined
    this.setCaption('WASH: unbound and excess probe is rinsed off, so only the specifically-bound probe is left behind.')
  }

  // 6 - visualise: excitation light -> bound probes fluoresce as the signals you count. Dim the DNA so
  // the two dots pop, like a real dark-field fluorescence image.
  private beatSignal(): void {
    this.setPhase('VISUALISE')
    const sy = this.ncy - 14
    // excitation flash across the nucleus
    const flash = this.addB(this.scene.add.ellipse(this.ncx, this.ncy, this.nrx * 2, this.nry * 2, 0xffffff, 0).setDepth(8))
    this.tw({ targets: flash, fillAlpha: { from: 0, to: 0.22 }, yoyo: true, duration: 300, onComplete: () => flash.destroy() })
    // dim the scaffolding (strands + labelled bands) so the fluorescence reads
    if (this.topStrand) this.tw({ targets: this.topStrand, alpha: 0.25, duration: 400 })
    if (this.botStrand) this.tw({ targets: this.botStrand, alpha: 0.25, duration: 400 })
    if (this.her2Mark) this.tw({ targets: this.her2Mark, alpha: 0, duration: 400 })
    if (this.cep17Mark) this.tw({ targets: this.cep17Mark, alpha: 0, duration: 400 })
    if (this.redProbe) this.tw({ targets: this.redProbe, alpha: 0, duration: 400 })
    if (this.greenProbe) this.tw({ targets: this.greenProbe, alpha: 0, duration: 400 })
    // the bound loci bloom into round fluorescent signals
    this.redSignal = this.addB(this.scene.add.circle(this.her2X, sy, 7, FISH.her2, 1).setStrokeStyle(1.5, 0xffffff, 0.5).setDepth(9).setScale(0.3))
    this.greenSignal = this.addB(this.scene.add.circle(this.cep17X, sy, 7, FISH.cep17, 1).setStrokeStyle(1.5, 0xffffff, 0.5).setDepth(9).setScale(0.3))
    this.tw({ targets: [this.redSignal, this.greenSignal], scale: 1, duration: 360, ease: 'Back.out' })
    // soft glow pulse
    this.tw({ targets: [this.redSignal, this.greenSignal], scale: { from: 1, to: 1.18 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: 380 })
    this.setCaption('VISUALISE: excitation light makes the bound probes fluoresce - these red and green SIGNALS are what you count under the scope.')
  }

  private beatReadout(): void {
    this.setPhase('COUNT')
    this.setCaption('Ratio HER2 : CEP17. About 2 red : 2 green is normal; extra red signals clustered together mean the HER2 gene is amplified.')
    // a quick emphasis flash on the two counted signals (the loci bands are gone by now)
    const sigs = [this.redSignal, this.greenSignal].filter(Boolean) as Phaser.GameObjects.Arc[]
    if (sigs.length) this.tw({ targets: sigs, alpha: { from: 1, to: 0.5 }, duration: 320, yoyo: true, repeat: 1 })
  }

  // ------------------------------------------------------------------ probe key ----
  private drawProbeKey(innerTop: number): void {
    const px = this.panelX
    const w = this.x + this.w - 16 - px
    this.mkText(px, innerTop, 'PROBES', 11, PAL.antigen, 0, 0).setDepth(4)
    const row = (yy: number, color: number, name: string, sub: string): void => {
      this.addB(this.scene.add.rectangle(px + 12, yy + 8, 26, 4, color, 1).setOrigin(0.5).setDepth(4))
      this.addB(this.scene.add.circle(px, yy + 8, 5, color, 1).setStrokeStyle(1.5, 0xffffff, 0.6).setDepth(4))
      this.mkText(px, yy + 20, name, 12, PAL.cream, 0, 0).setDepth(4)
      this.mkText(px, yy + 36, sub, 10, PAL.muted, 0, 0).setDepth(4)
    }
    row(innerTop + 24, FISH.her2, 'Red - HER2 gene', 'binds the ERBB2 locus')
    row(innerTop + 84, FISH.cep17, 'Green - CEP17', 'chromosome-17 reference')
    // divider + a one-line "why the ratio" note
    this.addB(this.scene.add.rectangle(px, innerTop + 150, w, 1, PAL.line).setOrigin(0, 0.5).setDepth(3))
    this.mkText(px, innerTop + 160, 'Counting red vs green in each\nnucleus gives the HER2 : CEP17\nratio - the amplification call.', 10, PAL.muted, 0, 0).setDepth(4)
  }
}
