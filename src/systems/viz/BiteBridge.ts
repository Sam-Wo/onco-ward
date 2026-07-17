import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - the bispecific T-cell engager (Case 2, blinatumomab in B-ALL post CAR-T).
// A self-contained, looping explainer re-scripted from the BiteRoom minigame (formBridge → redrawBridges/
// drawArm → completeSynapse → lyseBlast) with no player input and no arcade physics - the T-cell and
// blast positions are scripted on a timeline and every visual is tween/timer driven.
//   The drug is a tiny dumbbell antibody with TWO arms: a CD3 arm grabs the patient's own T-cell, a CD19
//   arm grabs a B-ALL blast, and it physically BRIDGES them into an immune synapse. One loop shows the
//   endogenous T-cell serially killing THREE CD19+ blasts:
//     • BRIDGE  - a cream linker forms between the T-cell and a blast: a teal CD3 arm-cap at the T-cell
//                 end, an antigen-teal CD19 arm-cap at the blast end, and a central node.
//     • ENGAGE  - a charge arc sweeps around the blast as the synapse charges (the T-cell ring lights).
//     • LYSE    - on completion a synapse flash + spark burst lyse the blast.
//     • SERIAL  - the freed T-cell moves to the NEXT blast and does it again (one T-cell kills many).
//
// Owns every object/tween/timer and tears them down in destroy(); the frame + caption persist, all
// per-loop objects live in `beat` and are wiped each time round.

interface BiteBlast {
  cont: Phaser.GameObjects.Container
  cx: number
  cy: number
  alive: boolean
}

const TAU = Math.PI * 2

export default class BiteBridge implements MechPanel {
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

  // the endogenous T-cell (rebuilt each loop) - the effector, never consumed
  private tCont?: Phaser.GameObjects.Container
  private tRing?: Phaser.GameObjects.Arc

  // schedule (ms)
  private static readonly INTRO = 700
  private static readonly APPROACH = 650
  private static readonly ENGAGE = 1050
  private static readonly POST = 620
  private static readonly N = 3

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
    this.tCont = undefined
    this.tRing = undefined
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
    c.add(this.mkText(x + 14, y + 12, 'Bispecific T-cell engager (BiTE)', 15, PAL.cream))
    this.phaseTag = this.mkText(x + w - 14, y + 12, 'BRIDGE', 12, PAL.scrub, 1, 0)
    c.add(this.phaseTag)

    // a soft marrow wash so the field reads as bone marrow
    const wash = this.scene.add.graphics().setDepth(2)
    wash.fillStyle(PAL.tumor, 0.05).fillRoundedRect(x + 14, y + 30, w - 28, h - 56, 12)
    c.add(wash)
    c.add(this.mkText(x + 20, y + 32, 'marrow field · continuous blinatumomab infusion', 10, PAL.muted, 0, 0))

    this.caption = this.scene.add
      .text(x + w / 2, y + h - 14, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), align: 'center', wordWrap: { width: w - 28 } })
      .setOrigin(0.5, 1)
      .setDepth(3)
    c.add(this.caption)
  }

  private floatText(cx: number, cy: number, str: string, color: number): void {
    const t = this.mkText(cx, cy, str, 11, color, 0.5, 0.5).setDepth(9)
    this.beat?.add(t)
    t.setAlpha(0)
    this.tw({ targets: t, y: cy - 18, alpha: { from: 0, to: 1 }, duration: 280 })
    this.tw({ targets: t, alpha: 0, duration: 380, delay: 800, onComplete: () => t.destroy() })
  }

  private sparks(cx: number, cy: number, color: number): void {
    const s = this.scene
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU + Math.random() * 0.4
      const dot = s.add.circle(cx, cy, Phaser.Math.Between(2, 3.5), color, 0.95).setDepth(8)
      this.beat?.add(dot)
      const dist = Phaser.Math.Between(30, 90)
      this.tw({ targets: dot, x: cx + Math.cos(a) * dist, y: cy + Math.sin(a) * dist, alpha: 0, scale: 0.3, duration: Phaser.Math.Between(320, 460), ease: 'Cubic.out', onComplete: () => dot.destroy() })
    }
  }

  // ------------------------------------------------------------------ builders ----
  // The T-cell: a scrub-teal lymphocyte body, a faint pseudopod rim, and an engagement ring that lights
  // green while a synapse is charging.
  private makeTCell(cx: number, cy: number, r: number): void {
    const s = this.scene
    const ring = s.add.circle(0, 0, r + 5).setStrokeStyle(2.5, PAL.good, 0)
    const body = s.add.circle(0, 0, r, PAL.scrub, 1).setStrokeStyle(1.5, PAL.ink)
    const nuc = s.add.circle(r * 0.28, r * 0.2, r * 0.34, PAL.ink, 0.5)
    const bumps: Phaser.GameObjects.GameObject[] = []
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU
      bumps.push(s.add.circle(Math.cos(a) * r, Math.sin(a) * r, 1.8, PAL.scrub, 0.9))
    }
    const cont = s.add.container(cx, cy, [ring, body, nuc, ...bumps]).setDepth(7)
    this.beat?.add(cont)
    this.tw({ targets: body, scale: { from: 1, to: 1.06 }, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    cont.setScale(0)
    this.tw({ targets: cont, scale: 1, duration: 320, ease: 'Back.out' })
    this.tCont = cont
    this.tRing = ring
  }

  // A CD19+ B-lymphoblast: a magenta body studded with antigen-teal CD19 nubs (the CD19 arm's epitope).
  private makeBlast(cx: number, cy: number, r: number, delay: number): BiteBlast {
    const s = this.scene
    const body = s.add.circle(0, 0, r, PAL.tumor, 0.95).setStrokeStyle(2, PAL.cream, 0.35)
    const nuc = s.add.circle(-r * 0.2, -r * 0.15, r * 0.4, PAL.ink, 0.28)
    const children: Phaser.GameObjects.GameObject[] = [body, nuc]
    for (let i = 0; i < 4; i++) {
      const a = -Math.PI / 2 + (i / 4) * TAU + Phaser.Math.FloatBetween(-0.2, 0.2)
      const stalk = s.add.rectangle(Math.cos(a) * r, Math.sin(a) * r, 2.5, 6, PAL.antigen).setRotation(a + Math.PI / 2)
      const head = s.add.circle(Math.cos(a) * (r + 4), Math.sin(a) * (r + 4), 3, PAL.antigen)
      children.push(stalk, head)
    }
    const cont = s.add.container(cx, cy, children).setDepth(6)
    this.beat?.add(cont)
    this.tw({ targets: body, scale: { from: 1, to: 1.05 }, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    cont.setScale(0)
    this.tw({ targets: cont, scale: 1, duration: 320, delay, ease: 'Back.out' })
    return { cont, cx, cy, alive: true }
  }

  // ---------------------------------------------------------------- the loop ----
  private runSequence(): void {
    this.clearTimeline()
    this.beat?.removeAll(true)

    const { x, y, w, h } = this
    const tcellR = Math.round(h * 0.05)
    const blastR = Math.round(h * 0.085)

    // three CD19+ blasts spread across the marrow field
    const blastPos = [
      { cx: x + Math.round(w * 0.28), cy: y + Math.round(h * 0.42) },
      { cx: x + Math.round(w * 0.54), cy: y + Math.round(h * 0.62) },
      { cx: x + Math.round(w * 0.79), cy: y + Math.round(h * 0.4) },
    ]
    const blasts = blastPos.map((p, i) => this.makeBlast(p.cx, p.cy, blastR, i * 90))

    const start = { x: x + Math.round(w * 0.1), y: y + Math.round(h * 0.42) }
    this.makeTCell(start.x, start.y, tcellR)

    this.setPhase('BRIDGE')
    this.setCaption("Blinatumomab's two arms bridge a T-cell (CD3) to a CD19+ blast - forming an immune synapse")

    // draw a static dumbbell bridge between the engaged T-cell and its blast
    const drawBridge = (g: Phaser.GameObjects.Graphics, tx: number, ty: number, bx: number, by: number): void => {
      const ang = Math.atan2(by - ty, bx - tx)
      const t1x = tx + Math.cos(ang) * tcellR
      const t1y = ty + Math.sin(ang) * tcellR
      const b1x = bx - Math.cos(ang) * blastR
      const b1y = by - Math.sin(ang) * blastR
      const perp = ang + Math.PI / 2
      g.clear()
      g.lineStyle(3, PAL.cream, 0.9)
      g.lineBetween(t1x, t1y, b1x, b1y)
      // CD3 arm-cap (teal) at the T-cell end
      g.lineStyle(3, PAL.scrub, 0.95)
      g.lineBetween(t1x + Math.cos(perp) * 6, t1y + Math.sin(perp) * 6, t1x - Math.cos(perp) * 6, t1y - Math.sin(perp) * 6)
      // CD19 arm-cap (antigen-teal) at the blast end
      g.lineStyle(3, PAL.antigen, 0.95)
      g.lineBetween(b1x + Math.cos(perp) * 6, b1y + Math.sin(perp) * 6, b1x - Math.cos(perp) * 6, b1y - Math.sin(perp) * 6)
      // central node
      g.fillStyle(PAL.warn, 1)
      g.fillCircle((t1x + b1x) / 2, (t1y + b1y) / 2, 3)
    }

    const engage = (blast: BiteBlast, tx: number, ty: number, serial: number): void => {
      if (!blast.alive || !this.tCont || !this.tRing) return
      // light the T-cell ring
      this.tRing.setStrokeStyle(2.5, PAL.good, 0.9)

      const bridgeG = this.scene.add.graphics().setDepth(7)
      this.beat?.add(bridgeG)
      drawBridge(bridgeG, tx, ty, blast.cx, blast.cy)
      bridgeG.setAlpha(0)
      this.tw({ targets: bridgeG, alpha: 1, duration: 220 })

      // engagement charge arc sweeping around the blast
      const arcG = this.scene.add.graphics().setDepth(7)
      this.beat?.add(arcG)
      const prog = { t: 0 }
      this.tw({
        targets: prog,
        t: 1,
        duration: BiteBridge.ENGAGE,
        ease: 'Linear',
        onUpdate: () => {
          arcG.clear()
          arcG.lineStyle(2.5, PAL.antigen, 0.9)
          arcG.beginPath()
          arcG.arc(blast.cx, blast.cy, blastR + 6, -Math.PI / 2, -Math.PI / 2 + prog.t * TAU, false)
          arcG.strokePath()
        },
        onComplete: () => {
          // LYSE: synapse flash + spark burst, blast collapses
          bridgeG.destroy()
          arcG.destroy()
          this.tRing?.setStrokeStyle(2.5, PAL.good, 0)
          const flash = this.scene.add.circle(blast.cx, blast.cy, blastR, PAL.antigen, 0.85).setDepth(8)
          this.beat?.add(flash)
          this.tw({ targets: flash, scale: 3, alpha: 0, duration: 320, ease: 'Quad.out', onComplete: () => flash.destroy() })
          this.sparks(blast.cx, blast.cy, PAL.antigen)
          blast.alive = false
          this.tw({ targets: blast.cont, scale: 0, alpha: 0, duration: 260, ease: 'Back.in' })
          if (serial >= 2) this.floatText(blast.cx, blast.cy - blastR - 10, `serial kill ×${serial}`, PAL.antigen)
        },
      })
    }

    // sequence the serial killing across the three blasts
    let prev = start
    for (let i = 0; i < BiteBridge.N; i++) {
      const b = blasts[i]
      const tApproach = BiteBridge.INTRO + i * (BiteBridge.APPROACH + BiteBridge.ENGAGE + BiteBridge.POST)
      // the engaged T-cell sits on the side of the blast facing where it came from
      const ang = Math.atan2(prev.y - b.cy, prev.x - b.cx)
      const engX = b.cx + Math.cos(ang) * (blastR + tcellR + 8)
      const engY = b.cy + Math.sin(ang) * (blastR + tcellR + 8)

      this.at(tApproach, () => {
        if (this.tCont) this.tw({ targets: this.tCont, x: engX, y: engY, duration: BiteBridge.APPROACH, ease: 'Sine.inOut' })
        if (i === 1) this.setCaption('The freed T-cell is re-bridged to the NEXT blast - one T-cell serially kills many')
      })
      this.at(tApproach + BiteBridge.APPROACH, () => engage(b, engX, engY, i + 1))

      prev = { x: engX, y: engY }
    }

    const done = BiteBridge.INTRO + BiteBridge.N * (BiteBridge.APPROACH + BiteBridge.ENGAGE + BiteBridge.POST)
    this.at(done + 200, () => {
      this.setPhase('SERIAL KILL')
      this.setCaption('No engineering - the drug just matchmakes the patient’s own T-cell onto blast after blast')
    })
    this.at(done + 1200, () => this.runSequence())
  }
}
