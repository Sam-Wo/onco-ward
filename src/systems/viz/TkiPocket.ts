import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - the tyrosine kinase inhibitor (CML, BCR-ABL). A self-contained looping explainer
// re-scripted from the TkiRoom minigame (buildKinase / drawKinaseBody / redrawPocket / redrawMyr) with
// no player input and no arcade physics - the ATP + drug molecules are drifted along a scripted
// timeline and every visual is tween/timer driven.
//   BCR-ABL is a two-lobed kinase stuck ON: it binds ATP in a cleft between its N- and C-lobes and burns
//   it to drive the clone. One loop teaches the whole story:
//     1 FIRING     - ATP drifts into the OPEN pocket (rim = antigen-teal), docks, and the kinase FIRES a
//                    proliferation pulse → the BCR-ABL+ clone grows.
//     2 SILENCED   - a TKI small molecule drifts in and PLUGS the pocket (rim recolors to the drug); ATP
//                    is now deflected and the clone shrinks (a deepening molecular response).
//     3 T315I      - a bulky red "gatekeeper" residue fills the pocket entrance; the plug is ejected and
//                    an ATP-site TKI can no longer seat (it bounces) → ATP docks again, the clone regrows.
//     4 BYPASS     - the allosteric MYRISTOYL pocket is revealed and asciminib seats there instead,
//                    silencing the kinase past the gatekeeper.
//
// Owns every object/tween/timer and tears them all down in destroy(); the frame + caption persist, all
// per-loop objects live in `beat` and are wiped each time round.

const TAU = Math.PI * 2

export default class TkiPocket implements MechPanel {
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

  // geometry (computed each loop from x/y/w/h)
  private kx = 0
  private ky = 0
  private lobeW = 0
  private px = 0 // ATP pocket
  private py = 0
  private pr = 0
  private mx = 0 // allosteric myristoyl pocket
  private my = 0
  private mr = 0

  // per-loop drawables
  private kinaseG?: Phaser.GameObjects.Graphics
  private pocketG?: Phaser.GameObjects.Graphics
  private myrG?: Phaser.GameObjects.Graphics
  private openRing?: Phaser.GameObjects.Arc
  private clone?: Phaser.GameObjects.Arc
  private plug?: Phaser.GameObjects.Container
  private mutTxt?: Phaser.GameObjects.Text

  // loop state
  private plugColor: number = PAL.good
  private myrVisible = false

  // schedule (ms)
  private static readonly T_ATP1 = 700
  private static readonly T_TKI1 = 2500
  private static readonly T_ATP_BLOCK = 4100
  private static readonly T_MUT = 5400
  private static readonly T_TKI2 = 6100
  private static readonly T_ATP3 = 7000
  private static readonly T_MYR = 8200
  private static readonly T_ASC = 8500
  private static readonly T_SUMMARY = 10000
  private static readonly T_LOOP = 11400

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
    this.kinaseG = undefined
    this.pocketG = undefined
    this.myrG = undefined
    this.openRing = undefined
    this.clone = undefined
    this.plug = undefined
    this.mutTxt = undefined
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

  private floatText(cx: number, cy: number, str: string, color: number): void {
    const t = this.mkText(cx, cy, str, 11, color, 0.5, 0.5).setDepth(10)
    this.beat?.add(t)
    t.setAlpha(0)
    this.tw({ targets: t, y: cy - 18, alpha: { from: 0, to: 1 }, duration: 280 })
    this.tw({ targets: t, alpha: 0, duration: 400, delay: 820, onComplete: () => t.destroy() })
  }

  private spark(cx: number, cy: number, color: number): void {
    const s = this.scene
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + Math.random() * 0.4
      const dot = s.add.circle(cx, cy, Phaser.Math.Between(2, 3.4), color, 0.95).setDepth(10)
      this.beat?.add(dot)
      const dist = Phaser.Math.Between(22, 60)
      this.tw({ targets: dot, x: cx + Math.cos(a) * dist, y: cy + Math.sin(a) * dist, alpha: 0, scale: 0.3, duration: 380, ease: 'Cubic.out', onComplete: () => dot.destroy() })
    }
  }

  // ------------------------------------------------------------------ frame ----
  private drawFrame(c: Phaser.GameObjects.Container): void {
    const { x, y, w, h } = this
    c.add(this.mkText(x + 14, y + 12, 'Tyrosine kinase inhibitor', 15, PAL.cream))
    this.phaseTag = this.mkText(x + w - 14, y + 12, 'ACTIVE', 12, PAL.warn, 1, 0)
    c.add(this.phaseTag)

    this.caption = this.scene.add
      .text(x + w / 2, y + h - 14, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), align: 'center', wordWrap: { width: w - 28 } })
      .setOrigin(0.5, 1)
      .setDepth(3)
    c.add(this.caption)
  }

  // ------------------------------------------------------------------ kinase ----
  private drawKinaseBody(): void {
    const g = this.kinaseG
    if (!g) return
    const { kx, ky, lobeW, h } = this
    g.clear()
    g.fillStyle(0x000000, 0.22).fillEllipse(kx, ky + h * 0.24, lobeW * 0.85, h * 0.1) // drop shadow
    // C-lobe (larger, lower)
    g.fillStyle(PAL.panelHi, 1).fillEllipse(kx, ky + h * 0.11, lobeW, h * 0.42)
    g.fillStyle(PAL.wallHi, 0.35).fillEllipse(kx - lobeW * 0.08, ky + h * 0.06, lobeW * 0.6, h * 0.24)
    g.lineStyle(2, PAL.line, 0.9).strokeEllipse(kx, ky + h * 0.11, lobeW, h * 0.42)
    // N-lobe (smaller, upper)
    g.fillStyle(PAL.wall, 1).fillEllipse(kx, ky - h * 0.16, lobeW * 0.82, h * 0.3)
    g.fillStyle(PAL.wallHi, 0.4).fillEllipse(kx - lobeW * 0.07, ky - h * 0.19, lobeW * 0.5, h * 0.15)
    g.lineStyle(2, PAL.line, 0.9).strokeEllipse(kx, ky - h * 0.16, lobeW * 0.82, h * 0.3)
    // the cleft shadow between the lobes (where the ATP pocket sits)
    g.fillStyle(0x000000, 0.28).fillEllipse(kx, ky - h * 0.04, lobeW * 0.76, h * 0.12)
  }

  // the ATP pocket: an open socket, or plugged by a drug, or filled by the T315I gatekeeper
  private drawPocket(state: 'open' | 'plugged' | 'gatekeeper'): void {
    const g = this.pocketG
    if (!g) return
    const { px, py, pr } = this
    g.clear()
    g.fillStyle(PAL.ink, 1).fillCircle(px, py, pr)
    g.fillStyle(0x000000, 0.5).fillCircle(px, py + 3, pr - 5)
    const rim = state === 'plugged' ? this.plugColor : state === 'gatekeeper' ? PAL.bad : PAL.antigen
    g.lineStyle(3, rim, 0.95).strokeCircle(px, py, pr)
    if (state === 'open') {
      g.lineStyle(2, PAL.antigen, 0.4).strokeCircle(px, py, pr - 8) // "ATP can dock" guide
    }
    if (state === 'gatekeeper') {
      // a bulky isoleucine residue crowding the pocket entrance
      g.fillStyle(PAL.bad, 0.95).fillCircle(px - 6, py - pr + 6, 12)
      g.fillStyle(PAL.decoyB, 0.9).fillCircle(px + 8, py - pr + 10, 9)
      g.lineStyle(1.5, PAL.cream, 0.5).strokeCircle(px - 6, py - pr + 6, 12)
    }
  }

  private drawMyr(visible: boolean, plugged: boolean): void {
    const g = this.myrG
    if (!g) return
    g.clear()
    if (!visible) return
    const { mx, my, mr } = this
    g.fillStyle(PAL.ink, 1).fillCircle(mx, my, mr)
    g.fillStyle(0x000000, 0.5).fillCircle(mx, my + 2, mr - 4)
    const rim = plugged ? this.plugColor : PAL.scrub
    g.lineStyle(3, rim, 0.95).strokeCircle(mx, my, mr)
  }

  // ------------------------------------------------------------------ tokens ----
  // ATP molecule: a three-phosphate tail + an adenosine head, in amber (the "fuel").
  private makeAtp(): Phaser.GameObjects.Container {
    const s = this.scene
    const g = s.add.graphics()
    g.fillStyle(PAL.warn, 1)
    for (let i = 0; i < 3; i++) g.fillCircle(-11 + i * 7, 4, 4) // phosphate tail
    g.lineStyle(2, PAL.warn, 0.9).lineBetween(-11, 4, 3, 4)
    g.fillStyle(PAL.warn, 1).fillCircle(11, -3, 7) // adenosine head
    g.fillStyle(0x000000, 0.18).fillCircle(11, -3, 3)
    const cont = s.add.container(0, 0, [g]).setDepth(9)
    this.beat?.add(cont)
    return cont
  }

  // TKI small-molecule token: a rounded hexagon tinted per drug.
  private makeDrug(color: number): Phaser.GameObjects.Container {
    const s = this.scene
    const g = s.add.graphics()
    const r = 12
    const pts: Phaser.Math.Vector2[] = []
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU - Math.PI / 2
      pts.push(new Phaser.Math.Vector2(Math.cos(a) * r, Math.sin(a) * r))
    }
    g.fillStyle(color, 1).fillPoints(pts, true)
    g.lineStyle(1.5, PAL.ink, 0.8).strokePoints(pts, true)
    g.fillStyle(0xffffff, 0.4).fillCircle(-4, -4, 3)
    const cont = s.add.container(0, 0, [g]).setDepth(9)
    this.beat?.add(cont)
    return cont
  }

  // proliferation pulse + kinase flash + the clone divides
  private fire(): void {
    const s = this.scene
    const ring = s.add.circle(this.px, this.py, this.pr).setStrokeStyle(3, PAL.tumor, 0.9).setDepth(6)
    this.beat?.add(ring)
    this.tw({ targets: ring, radius: this.pr + 70, alpha: 0, duration: 520, ease: 'Cubic.out', onComplete: () => ring.destroy() })
    if (this.kinaseG) this.tw({ targets: this.kinaseG, alpha: { from: 0.55, to: 1 }, duration: 180 })
    if (this.clone) this.tw({ targets: this.clone, scale: 1.32, duration: 600, ease: 'Sine.out' })
    this.floatText(this.px, this.py - this.pr - 12, 'kinase fires · clone divides', PAL.tumor)
  }

  // ---------------------------------------------------------------- the loop ----
  private runSequence(): void {
    this.clearTimeline()
    this.beat?.removeAll(true)
    this.plug = undefined
    this.mutTxt = undefined
    this.myrVisible = false
    this.plugColor = PAL.good

    const { x, y, w, h } = this
    this.kx = x + Math.round(w * 0.38)
    this.ky = y + Math.round(h * 0.54)
    this.lobeW = Math.round(w * 0.3)
    this.px = this.kx
    this.py = this.ky - Math.round(h * 0.09)
    this.pr = Math.round(h * 0.072)
    this.mx = this.kx + Math.round(w * 0.11)
    this.my = this.ky + Math.round(h * 0.18)
    this.mr = Math.round(h * 0.052)

    // kinase body + pocket + myristoyl-pocket graphics
    this.kinaseG = this.scene.add.graphics().setDepth(3)
    this.myrG = this.scene.add.graphics().setDepth(4)
    this.pocketG = this.scene.add.graphics().setDepth(6)
    this.beat?.add([this.kinaseG, this.myrG, this.pocketG])
    this.drawKinaseBody()
    this.drawPocket('open')
    this.drawMyr(false, false)

    // labels (above the kinase graphics so they stay readable)
    this.beat?.add(this.mkText(this.kx, this.ky - Math.round(h * 0.31), 'BCR-ABL kinase', 13, PAL.cream, 0.5, 1).setDepth(8))
    this.beat?.add(this.mkText(this.kx - this.lobeW * 0.5, this.ky - Math.round(h * 0.18), 'N-lobe', 10, PAL.muted, 0.5, 0.5).setDepth(8))
    this.beat?.add(this.mkText(this.kx - this.lobeW * 0.54, this.ky + Math.round(h * 0.12), 'C-lobe', 10, PAL.muted, 0.5, 0.5).setDepth(8))
    this.beat?.add(this.mkText(this.px + this.pr + 10, this.py, 'ATP pocket', 9, PAL.antigen, 0, 0.5).setDepth(8))

    // pulsing "seat here" ring on the open pocket
    this.openRing = this.scene.add.circle(this.px, this.py, this.pr + 6).setStrokeStyle(2.5, PAL.antigen, 0.9).setDepth(7)
    this.beat?.add(this.openRing)
    this.tw({ targets: this.openRing, scale: { from: 0.86, to: 1.18 }, alpha: { from: 0.9, to: 0.25 }, duration: 720, yoyo: true, repeat: -1, ease: 'Sine.inOut' })

    // the BCR-ABL+ clone (a magenta mass that grows when the kinase fires, shrinks when it is silenced)
    const cxClone = x + Math.round(w * 0.82)
    const cyClone = y + Math.round(h * 0.46)
    this.beat?.add(this.scene.add.circle(cxClone, cyClone, Math.round(h * 0.07), PAL.tumor, 0.12).setDepth(3)) // soft halo
    this.clone = this.scene.add.circle(cxClone, cyClone, Math.round(h * 0.05), PAL.tumor, 0.9).setStrokeStyle(2, PAL.cream, 0.25).setDepth(4)
    this.beat?.add(this.clone)
    this.beat?.add(this.mkText(cxClone, cyClone + Math.round(h * 0.11), 'BCR-ABL+ clone', 10, PAL.tumorLo, 0.5, 0))
    this.tw({ targets: this.clone, alpha: { from: 0.9, to: 0.68 }, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.inOut' })

    this.setPhase('ACTIVE')
    this.setCaption('BCR-ABL is a kinase stuck ON - it binds ATP in a cleft between its lobes and burns it to drive the clone')

    // BEAT 1 - ATP docks the open pocket → the kinase fires
    this.at(TkiPocket.T_ATP1, () => {
      this.setCaption('ATP drifts toward the open ATP pocket')
      const atp = this.makeAtp()
      atp.setPosition(x + 10, y + Math.round(h * 0.28))
      this.tw({
        targets: atp,
        x: this.px,
        y: this.py,
        duration: 1100,
        ease: 'Sine.in',
        onComplete: () => {
          this.setPhase('FIRING')
          this.setCaption('ATP docks the open pocket → the kinase fires and the BCR-ABL+ clone divides')
          this.fire()
          this.tw({ targets: atp, alpha: 0, scale: 0.4, duration: 200, onComplete: () => atp.destroy() })
        },
      })
    })

    // BEAT 2 - a TKI plugs the pocket → the kinase falls silent
    this.at(TkiPocket.T_TKI1, () => {
      this.setCaption('A TKI small molecule drifts in to occupy the ATP pocket')
      const drug = this.makeDrug(PAL.good)
      drug.setPosition(x + Math.round(w * 0.12), y + Math.round(h * 0.88))
      this.tw({
        targets: drug,
        x: this.px,
        y: this.py,
        duration: 1000,
        ease: 'Sine.in',
        onComplete: () => {
          this.plugColor = PAL.good
          this.plug = drug
          this.tw({ targets: drug, scale: { from: 1.25, to: 1 }, duration: 180, ease: 'Back.out' })
          this.drawPocket('plugged')
          this.spark(this.px, this.py, PAL.good)
          this.openRing?.setVisible(false)
          if (this.kinaseG) this.tw({ targets: this.kinaseG, alpha: 0.72, duration: 300 })
          if (this.clone) this.tw({ targets: this.clone, scale: 0.72, duration: 900, ease: 'Sine.out' })
          this.setPhase('SILENCED')
          this.setCaption('The TKI plugs the ATP pocket - starved of ATP, the kinase falls silent and the clone shrinks')
        },
      })
    })

    // BEAT 2b - while plugged, ATP is deflected
    this.at(TkiPocket.T_ATP_BLOCK, () => {
      const fromX = x + Math.round(w * 0.62)
      const fromY = y + Math.round(h * 0.12)
      const atp = this.makeAtp()
      atp.setPosition(fromX, fromY)
      this.tw({
        targets: atp,
        x: this.px,
        y: this.py - this.pr,
        duration: 780,
        ease: 'Sine.in',
        onComplete: () => {
          this.floatText(this.px, this.py - this.pr - 14, 'ATP blocked', PAL.good)
          this.tw({ targets: atp, x: fromX, y: fromY, alpha: 0, duration: 360, ease: 'Quad.out', onComplete: () => atp.destroy() })
        },
      })
    })

    // BEAT 3 - T315I gatekeeper mutation ejects the plug and re-opens (but gatekeeps) the pocket
    this.at(TkiPocket.T_MUT, () => {
      this.setPhase('T315I')
      this.setCaption('Resistance: a T315I gatekeeper mutation crowds the pocket entrance - the plug is ejected')
      if (this.plug) {
        const p = this.plug
        this.plug = undefined
        this.tw({ targets: p, y: p.y - 30, alpha: 0, scale: 0.4, duration: 300, ease: 'Quad.in', onComplete: () => p.destroy() })
      }
      this.drawPocket('gatekeeper')
      this.openRing?.setVisible(true)
      // a red alarm ring over the pocket
      const alarm = this.scene.add.circle(this.px, this.py, this.pr + 2).setStrokeStyle(3, PAL.bad, 0.9).setDepth(8)
      this.beat?.add(alarm)
      this.tw({ targets: alarm, scale: 2.2, alpha: 0, duration: 480, ease: 'Quad.out', onComplete: () => alarm.destroy() })
      if (this.kinaseG) this.tw({ targets: this.kinaseG, alpha: 0.9, duration: 300 })
      this.mutTxt = this.mkText(this.kx, y + Math.round(h * 0.1), 'MUTATION ANALYSIS: T315I', 12, PAL.bad, 0.5, 0.5).setDepth(11)
      this.mutTxt.setAlpha(0)
      this.beat?.add(this.mutTxt)
      this.tw({ targets: this.mutTxt, alpha: 1, duration: 300 })
    })

    // BEAT 3b - an ATP-site TKI is tried again, but the gatekeeper won't let it seat
    this.at(TkiPocket.T_TKI2, () => {
      this.setCaption('An ATP-competitive TKI is tried again - but T315I blocks the entrance')
      const fromX = x + Math.round(w * 0.12)
      const fromY = y + Math.round(h * 0.88)
      const drug = this.makeDrug(PAL.good)
      drug.setPosition(fromX, fromY)
      this.tw({
        targets: drug,
        x: this.px,
        y: this.py + this.pr + 6,
        duration: 780,
        ease: 'Sine.in',
        onComplete: () => {
          this.floatText(this.px, this.py - this.pr - 14, "doesn't fit", PAL.bad)
          this.tw({ targets: drug, x: fromX, y: fromY, alpha: 0, duration: 360, ease: 'Quad.out', onComplete: () => drug.destroy() })
        },
      })
    })

    // BEAT 3c - ATP docks the gatekept pocket and the kinase fires again
    this.at(TkiPocket.T_ATP3, () => {
      const atp = this.makeAtp()
      atp.setPosition(x + 10, y + Math.round(h * 0.3))
      this.tw({
        targets: atp,
        x: this.px,
        y: this.py,
        duration: 780,
        ease: 'Sine.in',
        onComplete: () => {
          this.setCaption('The ATP-site drug can’t seat past T315I → ATP docks again and the clone regrows')
          this.fire()
          this.tw({ targets: atp, alpha: 0, scale: 0.4, duration: 200, onComplete: () => atp.destroy() })
        },
      })
    })

    // BEAT 4 - reveal the allosteric myristoyl pocket (the bypass)
    this.at(TkiPocket.T_MYR, () => {
      this.setPhase('BYPASS')
      this.myrVisible = true
      this.drawMyr(true, false)
      const lbl = this.mkText(this.mx, this.my + this.mr + 6, 'myristoyl pocket (allosteric)', 9, PAL.scrub, 0.5, 0).setDepth(5)
      lbl.setAlpha(0)
      this.beat?.add(lbl)
      this.tw({ targets: lbl, alpha: 1, duration: 300 })
      this.setCaption('Asciminib targets a different, allosteric myristoyl pocket - bypassing the ATP-site gatekeeper')
    })

    // BEAT 4b - asciminib seats in the myristoyl pocket → the kinase is silenced past T315I
    this.at(TkiPocket.T_ASC, () => {
      const drug = this.makeDrug(PAL.scrub)
      drug.setPosition(x + w - 12, y + Math.round(h * 0.62))
      this.tw({
        targets: drug,
        x: this.mx,
        y: this.my,
        duration: 900,
        ease: 'Sine.in',
        onComplete: () => {
          this.plugColor = PAL.scrub
          this.plug = drug
          this.tw({ targets: drug, scale: { from: 1.25, to: 1 }, duration: 180, ease: 'Back.out' })
          this.drawMyr(true, true)
          this.spark(this.mx, this.my, PAL.scrub)
          if (this.kinaseG) this.tw({ targets: this.kinaseG, alpha: 0.72, duration: 300 })
          if (this.clone) this.tw({ targets: this.clone, scale: 0.6, duration: 900, ease: 'Sine.out' })
          this.setPhase('CONTROLLED')
          this.setCaption('Silenced through the allosteric site - control regained past the gatekeeper')
        },
      })
    })

    // BEAT 5 - summary
    this.at(TkiPocket.T_SUMMARY, () => {
      this.setCaption('Plug the ATP pocket to silence BCR-ABL; when T315I resists, reach past it (ponatinib) or bypass it allosterically (asciminib)')
    })

    this.at(TkiPocket.T_LOOP, () => this.runSequence())
  }
}
