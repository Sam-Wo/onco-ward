import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - the antibody-drug conjugate (Case 1, T-DXd against HER2-heterogeneous disease).
// A self-contained, looping explainer re-scripted from the AdcRoom minigame (bind → internalise →
// releasePayload → burst → killCell) with no player input and no arcade physics - just tweens/timers.
// One loop (~6.8 s) runs four teaching beats over a small HETEROGENEOUS cluster: one bright HER2-HIGH
// cell carrying a HER2 receptor pip, ringed by three dim HER2-LOW neighbours the bare antibody could
// never bind:
//   1 BIND        - a cream ADC (antibody + a red cytotoxic payload) drifts in and clamps the HER2 pip
//                   on the HER2-high cell (only the high-expressor has enough HER2 to grab).
//   2 INTERNALISE - the bound conjugate is drawn into the cell; the cell dips + recovers (endocytosis →
//                   lysosomal cleavage frees the payload).
//   3 BURST       - "payload released": an expanding cytotoxic SPLASH ring sweeps out to the bystander
//                   radius + a spark explosion; the bound HER2-high cell shrinks and dies.
//   4 BYSTANDER   - ~700 ms later, every HER2-low neighbour inside the splash dies too ("bystander ✓") -
//                   the payoff a bare antibody can't deliver against a heterogeneous, HER2-low tumor.
//
// Owns every object/tween/timer and tears them all down in destroy(); the frame + caption persist for
// the panel's life, every per-loop object lives in `beat` and is wiped each time round.

interface AdcCell {
  cont: Phaser.GameObjects.Container
  ring: Phaser.GameObjects.Arc
  cx: number
  cy: number
  r: number
  high: boolean
  alive: boolean
}

export default class AdcBystander implements MechPanel {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number

  private border?: Phaser.GameObjects.Rectangle
  private content?: Phaser.GameObjects.Container // title/caption chrome - persists across the inner loop
  private beat?: Phaser.GameObjects.Container // cells + all per-loop animation; wiped every loop
  private caption?: Phaser.GameObjects.Text
  private phaseTag?: Phaser.GameObjects.Text

  private tweens: Phaser.Tweens.Tween[] = []
  private timers: Phaser.Time.TimerEvent[] = []

  // loop schedule (ms from top of loop)
  private static readonly T_INTERNALISE = 2100
  private static readonly T_BURST = 3000
  private static readonly T_BYSTANDER = 3700
  private static readonly T_SUMMARY = 4500
  private static readonly T_LOOP = 6800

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
    this.clearTimeline()
    this.content?.destroy()
    this.content = undefined
    this.beat = undefined
    if (!this.border || !this.border.active) this.drawBorder()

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
    this.phaseTag = undefined
    this.border?.destroy()
    this.border = undefined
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
    return this.scene.add.text(cx, cy, str, { fontFamily: FONT, fontSize: `${size}px`, color: css(color) }).setOrigin(ox, oy)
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

  // ------------------------------------------------------------- persistent frame ----
  private drawFrame(c: Phaser.GameObjects.Container): void {
    const { x, y, w, h } = this
    c.add(this.mkText(x + 14, y + 12, 'Antibody-drug conjugate', 15, PAL.cream))
    this.phaseTag = this.mkText(x + w - 14, y + 12, 'BIND', 12, PAL.antibody, 1, 0)
    c.add(this.phaseTag)

    this.caption = this.scene.add
      .text(x + w / 2, y + h - 14, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), align: 'center', wordWrap: { width: w - 28 } })
      .setOrigin(0.5, 1)
      .setDepth(3)
    c.add(this.caption)
  }

  // ------------------------------------------------------------------ builders ----
  // A tumour cell: soft antigen ring (bright for the bindable high-expressor), magenta body, and a
  // HER2 receptor pip (a teal nub on the high cell, a faint stub on the low ones).
  private makeCell(cx: number, cy: number, r: number, high: boolean): AdcCell {
    const s = this.scene
    const ring = s.add.circle(0, 0, r + 6).setStrokeStyle(3, PAL.antigen, high ? 0.5 : 0.12)
    const body = s.add.circle(0, 0, r, high ? PAL.tumor : PAL.tumorLo, high ? 1 : 0.9).setStrokeStyle(1.5, PAL.ink)
    const children: Phaser.GameObjects.GameObject[] = [ring, body]

    // HER2 receptor pip on the upper rim (where the ADC will clamp). Bright + pulsing on the high cell;
    // a faint stub on the low cell (visibly there, but too little HER2 to bind).
    const stalk = s.add.rectangle(0, -r, 3, high ? 9 : 5, PAL.antigen).setOrigin(0.5, 1).setAlpha(high ? 1 : 0.4)
    const head = s.add.circle(0, -r - (high ? 9 : 5), high ? 4 : 2.4, PAL.antigen).setAlpha(high ? 1 : 0.4)
    children.push(stalk, head)
    if (high) this.tw({ targets: head, alpha: { from: 1, to: 0.45 }, duration: 700, yoyo: true, repeat: -1 })

    const cont = s.add.container(cx, cy, children)
    this.beat?.add(cont)
    // gentle idle breathing on the body only (the container scale is reserved for internalise / death)
    this.tw({ targets: body, scale: { from: 1, to: 1.05 }, duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    // pop in
    cont.setScale(0)
    this.tw({ targets: cont, scale: 1, duration: 300, ease: 'Back.out' })
    return { cont, ring, cx, cy, r, high, alive: true }
  }

  // The ADC token: two cream Fab arms (paratopes) + an Fc stem + a red cytotoxic payload warhead.
  private makeAdc(): Phaser.GameObjects.Container {
    const s = this.scene
    const g = s.add.graphics()
    g.lineStyle(2.5, PAL.antibody, 1)
    g.beginPath()
    g.moveTo(-8, -9)
    g.lineTo(0, 0)
    g.lineTo(8, -9)
    g.strokePath()
    g.lineBetween(0, 0, 0, 7)
    g.fillStyle(PAL.antibody, 1)
    g.fillCircle(-8, -9, 2.6)
    g.fillCircle(8, -9, 2.6)
    const payload = s.add.circle(0, 9, 3.6, PAL.bad).setStrokeStyle(1, PAL.ink)
    const cont = s.add.container(0, 0, [g, payload])
    this.beat?.add(cont)
    return cont
  }

  private sparks(cx: number, cy: number, color: number): void {
    const s = this.scene
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + Math.random() * 0.4
      const dot = s.add.circle(cx, cy, Phaser.Math.Between(2, 4), color, 0.95).setDepth(7)
      this.beat?.add(dot)
      const dist = Phaser.Math.Between(40, 120)
      this.tw({
        targets: dot,
        x: cx + Math.cos(a) * dist,
        y: cy + Math.sin(a) * dist,
        alpha: 0,
        scale: 0.3,
        duration: Phaser.Math.Between(360, 520),
        ease: 'Cubic.out',
        onComplete: () => dot.destroy(),
      })
    }
  }

  private floatText(cx: number, cy: number, str: string, color: number): void {
    const t = this.mkText(cx, cy, str, 11, color, 0.5, 0.5).setDepth(8)
    this.beat?.add(t)
    t.setAlpha(0)
    this.tw({ targets: t, y: cy - 18, alpha: { from: 0, to: 1 }, duration: 280 })
    this.tw({ targets: t, alpha: 0, duration: 380, delay: 720, onComplete: () => t.destroy() })
  }

  private killCell(cell: AdcCell): void {
    if (!cell.alive) return
    cell.alive = false
    this.tw({ targets: cell.cont, scale: 0, alpha: 0, duration: 460, ease: 'Back.in' })
  }

  // ---------------------------------------------------------------- the loop ----
  private runSequence(): void {
    this.clearTimeline()
    this.beat?.removeAll(true)

    const { x, y, w, h } = this
    const cx = x + Math.round(w * 0.42)
    const cy = y + Math.round(h * 0.5)
    const rHigh = Math.round(h * 0.09)
    const rLow = Math.round(h * 0.075)
    const R = Math.min(Math.round(w * 0.3), Math.round(h * 0.42)) // cytotoxic bystander splash radius
    const unit = Math.round(h * 0.22)

    this.setPhase('BIND')
    this.setCaption('A HER2-high cell carries enough HER2 for the ADC to grab - its dim HER2-low neighbours do not')

    // the HER2-high expressor at centre, with three HER2-low neighbours all inside the splash radius
    const high = this.makeCell(cx, cy, rHigh, true)
    const lowSpecs = [
      { ox: -1.3, oy: -0.5 },
      { ox: 1.35, oy: -0.65 },
      { ox: 1.2, oy: 0.8 },
    ]
    const lows = lowSpecs.map((sp) => this.makeCell(cx + sp.ox * unit, cy + sp.oy * unit, rLow, false))

    // labels
    this.beat?.add(this.mkText(cx, cy - rHigh - 16, 'HER2-high', 10, PAL.tumor, 0.5, 1))
    this.beat?.add(this.mkText(lows[2].cx + rLow + 6, lows[2].cy, 'HER2-low', 10, PAL.tumorLo, 0, 0.5))

    // the ADC drifts in from above the high cell and clamps its HER2 pip
    const bindY = cy - rHigh - 14
    const adc = this.makeAdc()
    adc.setPosition(cx, y + Math.round(h * 0.09)).setScale(0.9)
    this.tw({ targets: adc, y: bindY, duration: 1200, delay: 700, ease: 'Sine.inOut' })

    // BEAT 1 - bind
    this.at(1900, () => {
      this.tw({ targets: adc, scale: { from: 0.9, to: 1.12 }, duration: 140, yoyo: true })
      const flash = this.scene.add.circle(cx, bindY, rHigh * 0.5, PAL.good, 0.5).setDepth(7)
      this.beat?.add(flash)
      this.tw({ targets: flash, scale: 2.4, alpha: 0, duration: 500, ease: 'Cubic.out', onComplete: () => flash.destroy() })
      this.floatText(cx, bindY - 12, 'ADC bound', PAL.good)
      // the bound high cell rings red - it is now armed
      high.ring.setStrokeStyle(3, PAL.bad, 0.9)
      this.tw({ targets: high.ring, scale: { from: 1.15, to: 1 }, duration: 220, ease: 'Back.out' })
    })

    // BEAT 2 - internalise: the conjugate is drawn into the cell; the cell dips + recovers
    this.at(AdcBystander.T_INTERNALISE, () => {
      this.setPhase('INTERNALISE')
      this.setCaption('The conjugate is internalised → lysosomal cleavage frees the cytotoxic payload')
      this.tw({ targets: adc, x: cx, y: cy, alpha: 0, scale: 0.4, duration: 620, ease: 'Cubic.in' })
      this.tw({ targets: high.cont, scaleX: 0.82, scaleY: 0.82, duration: 460, yoyo: true, ease: 'Sine.inOut' })
    })

    // BEAT 3 - burst: payload released, cytotoxic splash sweeps out, the high cell dies
    this.at(AdcBystander.T_BURST, () => {
      this.setPhase('PAYLOAD')
      this.setCaption('Payload released - an expanding cytotoxic splash sweeps out over the neighbours')
      this.floatText(cx, cy - rHigh - 8, 'payload released', PAL.bad)
      const splash = this.scene.add.circle(cx, cy, 4).setStrokeStyle(3, PAL.bad, 0.9).setDepth(6)
      this.beat?.add(splash)
      this.tw({ targets: splash, radius: R, alpha: 0, duration: 950, ease: 'Cubic.out', onComplete: () => splash.destroy() })
      this.sparks(cx, cy, PAL.bad)
      this.killCell(high)
    })

    // BEAT 4 - bystander: HER2-low neighbours inside the splash die too
    this.at(AdcBystander.T_BYSTANDER, () => {
      this.setPhase('BYSTANDER')
      this.setCaption('The splash kills the adjacent HER2-low cells the antibody alone could never bind - the bystander effect')
      for (const lo of lows) {
        if (!lo.alive) continue
        if (Phaser.Math.Distance.Between(cx, cy, lo.cx, lo.cy) <= R) {
          this.floatText(lo.cx, lo.cy - lo.r - 6, 'bystander ✓', PAL.bad)
          this.sparks(lo.cx, lo.cy, PAL.bad)
          this.killCell(lo)
        }
      }
    })

    // BEAT 5 - summary
    this.at(AdcBystander.T_SUMMARY, () => {
      this.setPhase('CLEARED')
      this.setCaption('One bound HER2-high cell + its payload splash cleared the whole heterogeneous cluster')
    })

    this.at(AdcBystander.T_LOOP, () => this.runSequence())
  }
}
