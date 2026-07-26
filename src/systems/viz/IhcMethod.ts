import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - IHC (immunohistochemistry), the METHOD behind the HER2 IHC lab. Not "what the score
// means" (that is the minigame) but "how the brown is actually made", as a simplified, looping, no-input
// walkthrough in the qPCR/FISH mould. One loop is the whole stain:
//   1 SPECIMEN   - a slice of cell membrane studded with the target antigen (HER2 receptors).
//   2 PRIMARY    - the primary antibody (anti-HER2) binds its antigen on the membrane.
//   3 SECONDARY  - a secondary antibody carrying the HRP enzyme binds the primary, concentrating enzyme
//                  at the antigen site (signal amplification).
//   4 DAB        - the colourless DAB substrate is added; HRP converts it into an insoluble BROWN
//                  precipitate, deposited exactly where the antigen is.
//   5 SCORE      - more antigen -> more brown, complete membrane. The read is intensity + completeness:
//                  0 / 1+ / 2+ / 3+ (and 2+ reflexes to FISH).
// Owns every object/tween/timer; border persists, per-loop drawables live in `beat` and are wiped each
// loop. The DAB brown is the whole point, so it gets a dedicated hue.

const IHC = {
  membrane: 0x5566c8, // lipid bilayer / cell surface
  receptor: 0x8f9ae6, // the HER2 antigen stalk
  primary: 0x4aa9c2, // primary antibody (teal)
  secondary: 0xc879b8, // secondary antibody (magenta)
  hrp: 0xe0a23c, // HRP enzyme (amber)
  dab: 0x6a3d12, // DAB brown precipitate
  dabHi: 0x9a6b3a,
} as const

const N_REC = 4

export default class IhcMethod implements MechPanel {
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

  private static readonly T_SPECIMEN = 200
  private static readonly T_PRIMARY = 1700
  private static readonly T_SECONDARY = 3400
  private static readonly T_DAB = 5300
  private static readonly T_SCORE = 7400
  private static readonly T_LOOP = 11000

  // geometry (per loop)
  private memL = 0
  private memR = 0
  private memY = 0
  private recX: number[] = []
  private panelX = 0
  private innerTop = 0

  // per-loop drawables
  private dabG?: Phaser.GameObjects.Graphics
  private scaleTiles: Phaser.GameObjects.Rectangle[] = []
  private primaries: Phaser.GameObjects.Container[] = []
  private secondaries: Phaser.GameObjects.Container[] = []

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
    this.dabG = undefined
    this.scaleTiles = []
    this.primaries = []
    this.secondaries = []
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

  // a Y-shaped antibody glyph (arms up to bind, stem down); secondary carries an HRP ball at the top
  private makeAntibody(color: number, hrp: boolean): Phaser.GameObjects.Container {
    const s = this.scene
    const g = s.add.graphics()
    g.lineStyle(3, color, 1)
    g.beginPath()
    g.moveTo(0, 9)
    g.lineTo(0, 0)
    g.strokePath() // stem
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(-8, -9)
    g.strokePath() // left arm
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(8, -9)
    g.strokePath() // right arm
    const items: Phaser.GameObjects.GameObject[] = [g]
    if (hrp) {
      items.push(s.add.circle(0, -13, 5.5, IHC.hrp, 1).setStrokeStyle(1.5, 0xffffff, 0.5))
    }
    const c = s.add.container(0, 0, items).setDepth(7)
    return this.addB(c)
  }

  private drawChrome(c: Phaser.GameObjects.Container): void {
    const { x, y, w, h } = this
    c.add(this.scene.add.text(x + 14, y + 12, 'IHC - immunohistochemistry (DAB)', { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) }).setDepth(4))
    this.phaseTag = this.scene.add.text(x + w - 14, y + 12, 'SPECIMEN', { fontFamily: FONT, fontSize: '12px', color: css(PAL.antigen) }).setOrigin(1, 0).setDepth(4)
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
    this.primaries = []
    this.secondaries = []

    const { x, y, w, h } = this
    this.innerTop = y + 40
    const innerBot = y + h - 30
    const stageL = x + 16
    const stageR = x + w * 0.6
    this.panelX = x + w * 0.64

    this.memL = stageL + 14
    this.memR = stageR - 14
    this.memY = innerBot - 66
    this.recX = []
    for (let i = 0; i < N_REC; i++) {
      this.recX.push(this.memL + ((i + 0.5) / N_REC) * (this.memR - this.memL))
    }

    // the DAB layer (brown) is drawn once and grown in
    this.dabG = this.addB(this.scene.add.graphics().setDepth(2))

    this.drawMembrane()
    this.drawReagentKey()
    this.drawScoreScale()

    this.setPhase('SPECIMEN')
    this.at(IhcMethod.T_SPECIMEN, () => this.beatSpecimen())
    this.at(IhcMethod.T_PRIMARY, () => this.beatPrimary())
    this.at(IhcMethod.T_SECONDARY, () => this.beatSecondary())
    this.at(IhcMethod.T_DAB, () => this.beatDab())
    this.at(IhcMethod.T_SCORE, () => this.beatScore())
    this.at(IhcMethod.T_LOOP, () => this.runSequence())
  }

  // the cell surface: a bilayer band with antigen stalks sticking up
  private drawMembrane(): void {
    const s = this.scene
    // bilayer (two lines)
    this.addB(s.add.rectangle((this.memL + this.memR) / 2, this.memY + 5, this.memR - this.memL, 4, IHC.membrane, 1).setOrigin(0.5).setDepth(3))
    this.addB(s.add.rectangle((this.memL + this.memR) / 2, this.memY + 11, this.memR - this.memL, 4, IHC.membrane, 0.75).setOrigin(0.5).setDepth(3))
    this.mkText(this.memL, this.memY + 24, 'tumour-cell membrane', 10, PAL.muted, 0, 0).setDepth(4)
    // receptors: a stalk + knob per site
    for (const rx of this.recX) {
      this.addB(s.add.rectangle(rx, this.memY - 3, 3, 14, IHC.receptor, 1).setOrigin(0.5, 1).setDepth(4))
      this.addB(s.add.circle(rx, this.memY - 17, 4.5, IHC.receptor, 1).setStrokeStyle(1, 0xffffff, 0.4).setDepth(4))
    }
    this.mkText(this.recX[N_REC - 1] + 16, this.memY - 17, 'HER2 antigen', 9, IHC.receptor, 0, 0.5).setDepth(4)
  }

  private beatSpecimen(): void {
    this.setCaption('The tumour cell displays the HER2 receptor (antigen) on its membrane - the thing we want to detect.')
  }

  private beatPrimary(): void {
    this.setPhase('PRIMARY Ab')
    for (const rx of this.recX) {
      const ab = this.makeAntibody(IHC.primary, false).setPosition(rx, this.innerTop + 6).setAlpha(0)
      this.primaries.push(ab)
      this.tw({ targets: ab, y: this.memY - 24, alpha: 1, duration: 620, ease: 'Sine.inOut' })
    }
    this.mkText(this.memL, this.innerTop + 2, 'primary antibody (anti-HER2)', 9, IHC.primary, 0, 0).setDepth(5)
    this.setCaption('PRIMARY antibody: anti-HER2 binds its specific antigen on the membrane.')
  }

  private beatSecondary(): void {
    this.setPhase('SECONDARY + HRP')
    this.recX.forEach((rx, i) => {
      const ab = this.makeAntibody(IHC.secondary, true).setPosition(rx + 22, this.innerTop + 6).setAlpha(0)
      this.secondaries.push(ab)
      this.tw({ targets: ab, x: rx, y: this.memY - 44, alpha: 1, duration: 620, delay: i * 80, ease: 'Sine.inOut' })
    })
    this.setCaption('SECONDARY antibody carries the HRP enzyme and binds the primary - stacking enzyme right at the antigen.')
  }

  private beatDab(): void {
    this.setPhase('DAB substrate')
    // brown precipitate blooms around each HRP and settles onto the membrane
    const g = this.dabG
    this.recX.forEach((rx, i) => {
      this.at(i * 120, () => {
        // a little brown burst at the enzyme
        const burst = this.addB(this.scene.add.circle(rx, this.memY - 44, 4, IHC.dabHi, 0.9).setDepth(6))
        this.tw({ targets: burst, radius: 12, alpha: 0, duration: 600, ease: 'Cubic.out', onComplete: () => burst.destroy() })
      })
    })
    // grow a brown coat over the membrane band
    const coat = { p: 0 }
    this.tw({
      targets: coat,
      p: 1,
      duration: 1100,
      ease: 'Sine.inOut',
      onUpdate: () => {
        if (!g) return
        g.clear()
        g.fillStyle(IHC.dab, 0.85)
        const halfW = ((this.memR - this.memL) / 2) * coat.p
        g.fillRoundedRect((this.memL + this.memR) / 2 - halfW, this.memY - 4, halfW * 2, 20, 6)
        // brown cuffs climbing each receptor
        for (const rx of this.recX) {
          g.fillStyle(IHC.dab, 0.8 * coat.p)
          g.fillRect(rx - 3, this.memY - 20, 6, 20)
        }
      },
    })
    this.setCaption('DAB: HRP converts the colourless DAB substrate into an insoluble BROWN precipitate - deposited exactly where the antigen sits.')
  }

  private beatScore(): void {
    this.setPhase('SCORE  3+')
    // fade the antibody scaffolding so the brown membrane reads (as it does under the scope)
    for (const ab of [...this.primaries, ...this.secondaries]) this.tw({ targets: ab, alpha: 0.2, duration: 400 })
    // highlight the 3+ tile on the intensity scale
    const t3 = this.scaleTiles[3]
    if (t3) this.tw({ targets: t3, scale: { from: 1, to: 1.12 }, duration: 400, yoyo: true, repeat: 1 })
    this.setCaption('More antigen -> more brown, complete membrane. This strong, complete ring is a 3+ (2+ would reflex to FISH).')
  }

  // ---- right panel: reagents + the 0/1+/2+/3+ intensity scale ----
  private drawReagentKey(): void {
    const px = this.panelX
    this.mkText(px, this.innerTop, 'REAGENTS', 11, PAL.antigen, 0, 0).setDepth(4)
    const row = (yy: number, color: number, name: string, hrp: boolean): void => {
      const gy = this.makeAntibody(color, hrp).setPosition(px + 10, yy + 12).setScale(0.9)
      void gy
      this.mkText(px + 26, yy, name, 11, PAL.cream, 0, 0).setDepth(4)
    }
    row(this.innerTop + 22, IHC.primary, 'Primary (anti-HER2)', false)
    row(this.innerTop + 58, IHC.secondary, 'Secondary + HRP', true)
    // DAB swatch
    this.addB(this.scene.add.circle(px + 10, this.innerTop + 100, 6, IHC.dab, 1).setStrokeStyle(1, IHC.dabHi, 0.8).setDepth(4))
    this.mkText(px + 26, this.innerTop + 92, 'DAB -> brown precipitate', 11, PAL.cream, 0, 0).setDepth(4)
  }

  private drawScoreScale(): void {
    const px = this.panelX
    const y0 = this.innerTop + 132
    this.mkText(px, y0, 'MEMBRANE SCORE', 11, PAL.antigen, 0, 0).setDepth(4)
    const labels = ['0', '1+', '2+', '3+']
    const tw = 44
    const gap = 8
    this.scaleTiles = []
    labels.forEach((lb, i) => {
      const tx = px + i * (tw + gap)
      const ty = y0 + 22
      const tile = this.addB(this.scene.add.rectangle(tx, ty, tw, 34, PAL.ink, 1).setOrigin(0, 0).setStrokeStyle(1, PAL.line).setDepth(3))
      // increasing brown membrane in each swatch
      const frac = i / 3
      if (frac > 0) this.addB(this.scene.add.rectangle(tx + 4, ty + 22, (tw - 8) * frac, 5, IHC.dab, 0.85 + 0.15 * frac).setOrigin(0, 0.5).setDepth(4))
      this.mkText(tx + tw / 2, ty + 8, lb, 12, PAL.cream, 0.5, 0.5).setDepth(4)
      this.scaleTiles.push(tile)
    })
    this.mkText(px, y0 + 66, '2+ is equivocal - reflex to FISH.', 10, PAL.warn, 0, 0).setDepth(4)
  }
}
