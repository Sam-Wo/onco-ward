import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - inducing angiogenesis (the VEGF axis) + anti-VEGF therapy.
// A self-contained, looping cross-section built in the GeneScape mould (cells, membrane band,
// drifting motes, arrows). A tumour nodule sits centre-stage between two existing capillaries at the
// panel edges; the loop plays three teaching beats over ~12.4 s:
//   1 HYPOXIA / VEGF - the nodule outgrows its blood supply, a hypoxic (blue) core forms, and it
//                      secretes VEGF (amber motes) that diffuse outward to the flanking capillaries.
//   2 SPROUTING      - the capillaries answer: tip cells sprout inward (advancing bulb-tipped lines,
//                      staggered, forking), connect at the rim, and the nodule perfuses (reddens,
//                      grows a little) as its hypoxic core clears.
//   3 ANTI-VEGF      - bevacizumab / a VEGFR-TKI intercepts the VEGF motes, the sprouts prune back,
//                      and the nodule pales to hypoxia and stops growing (growth-slowing, not curative).
// Owns every object/tween/timer and tears them all down in destroy(); the frame persists, and all
// per-loop biology lives in the `beat` container that is wiped and rebuilt each cycle.
export default class Angiogenesis implements MechPanel {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number

  private border?: Phaser.GameObjects.Rectangle
  private content?: Phaser.GameObjects.Container // frame (title/tag/caption) - persists across the loop
  private beat?: Phaser.GameObjects.Container // the biology - wiped and rebuilt every loop
  private caption?: Phaser.GameObjects.Text
  private phaseTag?: Phaser.GameObjects.Text

  // per-loop timeline (reset every loop and on destroy)
  private tweens: Phaser.Tweens.Tween[] = []
  private timers: Phaser.Time.TimerEvent[] = []

  // layout (computed in play from x/y/w/h)
  private cx = 0
  private cy = 0
  private noduleR = 0
  private leftVx = 0
  private rightVx = 0
  private vesselTop = 0
  private vesselBot = 0
  private sproutDy = 0

  // handles reused across beats within a loop
  private noduleGroup?: Phaser.GameObjects.Container // nodule cells + hypoxic core, pivoted on (cx,cy)
  private hypoxCore?: Phaser.GameObjects.Ellipse
  private perfGlow?: Phaser.GameObjects.Ellipse
  private vegfGroup?: Phaser.GameObjects.Container
  private sproutGroup?: Phaser.GameObjects.Container
  private therapyGroup?: Phaser.GameObjects.Container
  private sproutTips: Phaser.GameObjects.Arc[] = []

  // loop schedule (ms from top of loop)
  private static readonly T_SPROUT = 3900
  private static readonly T_THERAPY = 8200
  private static readonly T_LOOP = 12400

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
    this.cx = x + Math.round(w * 0.5)
    this.cy = y + Math.round(h * 0.53)
    this.noduleR = Math.round(h * 0.13)
    this.leftVx = x + Math.round(w * 0.08)
    this.rightVx = x + Math.round(w * 0.92)
    this.vesselTop = y + Math.round(h * 0.22)
    this.vesselBot = y + Math.round(h * 0.84)
    this.sproutDy = Math.round(h * 0.15)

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
    this.noduleGroup = undefined
    this.hypoxCore = undefined
    this.perfGlow = undefined
    this.vegfGroup = undefined
    this.sproutGroup = undefined
    this.therapyGroup = undefined
    this.sproutTips = []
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

  private setPhase(str: string): void {
    this.phaseTag?.setText(str)
  }

  private setCaption(str: string): void {
    if (!this.caption) return
    this.caption.setText(str)
    this.caption.setAlpha(0.25)
    this.tw({ targets: this.caption, alpha: 1, duration: 260 })
  }

  // A capillary at the panel edge: a red-orange vessel with a paler lumen, drawn floor-to-ceiling.
  private capillary(c: Phaser.GameObjects.Container, vx: number): void {
    const g = this.scene.add.graphics().setDepth(2)
    g.lineStyle(9, PAL.bad, 0.85).lineBetween(vx, this.vesselTop, vx, this.vesselBot)
    g.lineStyle(3, PAL.cream, 0.28).lineBetween(vx, this.vesselTop, vx, this.vesselBot)
    c.add(g)
  }

  // ------------------------------------------------------------- persistent frame ----
  private drawFrame(c: Phaser.GameObjects.Container): void {
    const { x, y, w, h } = this
    c.add(this.mkText(x + 14, y + 12, 'Angiogenesis', 15, PAL.cream))
    this.phaseTag = this.mkText(x + w - 14, y + 12, 'VEGF', 12, PAL.warn, 1, 0)
    c.add(this.phaseTag)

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
    this.noduleGroup = undefined
    this.hypoxCore = undefined
    this.perfGlow = undefined
    this.vegfGroup = undefined
    this.sproutGroup = undefined
    this.therapyGroup = undefined
    this.sproutTips = []

    this.buildAnatomy()
    this.beatVegf()
    this.at(Angiogenesis.T_SPROUT, () => this.beatSprout())
    this.at(Angiogenesis.T_THERAPY, () => this.beatTherapy())
    this.at(Angiogenesis.T_LOOP, () => this.runSequence())
  }

  // The persistent anatomy for this loop: two flanking capillaries + a hypoxic tumour nodule.
  private buildAnatomy(): void {
    const beat = this.beat
    if (!beat) return
    const s = this.scene
    const { cx, cy, noduleR } = this

    // existing capillaries the tumour is trying to reach
    this.capillary(beat, this.leftVx)
    this.capillary(beat, this.rightVx)
    beat.add(this.mkText(this.leftVx, this.vesselTop - 6, 'capillary', 10, PAL.bad, 0.5, 1).setDepth(3))
    beat.add(this.mkText(this.rightVx, this.vesselTop - 6, 'capillary', 10, PAL.bad, 0.5, 1).setDepth(3))

    // nodule (a cluster of clone cells) sits in a container pivoted on its centre so it can grow/shrink
    const ng = s.add.container(cx, cy).setDepth(5)
    this.noduleGroup = ng
    beat.add(ng)

    // hypoxic core: a cold blue centre, behind the cells, softly pulsing (starved of oxygen)
    const core = s.add.ellipse(0, 0, noduleR * 1.5, noduleR * 1.5, PAL.blanket, 0.55).setDepth(1)
    this.hypoxCore = core
    ng.add(core)
    this.tw({ targets: core, alpha: { from: 0.35, to: 0.6 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' })

    // ring of tumour cells around the core
    const cells = 9
    for (let i = 0; i < cells; i++) {
      const a = (i / cells) * Math.PI * 2
      const rr = noduleR * 0.72
      const cell = s.add
        .circle(Math.cos(a) * rr, Math.sin(a) * rr, Math.round(noduleR * 0.42), PAL.tumor, 0.95)
        .setStrokeStyle(1.5, PAL.cream, 0.35)
        .setDepth(3)
      ng.add(cell)
      cell.setScale(0)
      this.tw({ targets: cell, scale: 1, duration: 260, delay: 120 + i * 45, ease: 'Back.out' })
    }
    const cellC = s.add.circle(0, 0, Math.round(noduleR * 0.44), PAL.tumor, 0.95).setStrokeStyle(1.5, PAL.cream, 0.35).setDepth(2)
    ng.add(cellC)
    cellC.setScale(0)
    this.tw({ targets: cellC, scale: 1, duration: 260, delay: 120, ease: 'Back.out' })

    beat.add(this.mkText(cx, cy + noduleR + 14, 'tumour nodule', 10, PAL.tumor, 0.5, 0).setDepth(3))
  }

  // ---- Beat 1: the nodule outgrows diffusion → hypoxic core → secretes VEGF outward ----
  private beatVegf(): void {
    const beat = this.beat
    if (!beat) return
    this.setPhase('VEGF')
    this.setCaption('Beyond ~0.2 mm the nodule outgrows diffusion → a hypoxic core forms')

    const g = this.scene.add.container(0, 0).setDepth(4)
    this.vegfGroup = g
    beat.add(g)
    g.add(this.mkText(this.cx, this.cy - this.noduleR - 12, 'VEGF', 10, PAL.warn, 0.5, 1).setDepth(4))

    this.at(1200, () => this.setCaption('Hypoxia drives VEGF release → it diffuses to nearby capillaries'))

    // emit waves of VEGF motes that drift out to the two capillaries and are taken up there
    for (let wave = 0; wave < 6; wave++) {
      this.at(1200 + wave * 400, () => {
        this.emitVegf(g, this.leftVx + 14)
        this.emitVegf(g, this.rightVx - 14)
      })
    }
  }

  private emitVegf(g: Phaser.GameObjects.Container, towardVx: number): void {
    const s = this.scene
    const ox = this.cx + Phaser.Math.Between(-8, 8)
    const oy = this.cy + Phaser.Math.Between(-8, 8)
    const mote = s.add.circle(ox, oy, 3, PAL.warn, 0.9).setDepth(4)
    g.add(mote)
    this.tw({
      targets: mote,
      x: towardVx,
      y: this.cy + Phaser.Math.Between(-Math.round(this.h * 0.18), Math.round(this.h * 0.18)),
      alpha: 0,
      duration: 1500,
      ease: 'Sine.out',
    })
  }

  // ---- Beat 2: capillaries sprout tip cells inward, connect, and the nodule perfuses ----
  private beatSprout(): void {
    const beat = this.beat
    if (!beat) return
    this.setPhase('VEGF')
    this.setCaption('Capillaries respond: tip cells sprout and branch toward the tumour')
    if (this.vegfGroup) this.tw({ targets: this.vegfGroup, alpha: 0, duration: 400 })

    const g = this.scene.add.container(0, 0).setDepth(4)
    this.sproutGroup = g
    beat.add(g)

    const { cx, cy, noduleR, leftVx, rightVx, sproutDy } = this
    // rim target for a sprout coming from source (sx,sy): stop just outside the nodule
    const rim = (sx: number, sy: number): { x: number; y: number } => {
      const dx = cx - sx
      const dy = cy - sy
      const d = Math.hypot(dx, dy) || 1
      return { x: cx - (dx / d) * (noduleR + 6), y: cy - (dy / d) * (noduleR + 6) }
    }
    const sprouts: Array<{ sx: number; sy: number; delay: number; fork: boolean }> = [
      { sx: leftVx, sy: cy - sproutDy, delay: 0, fork: true },
      { sx: leftVx, sy: cy + sproutDy, delay: 320, fork: false },
      { sx: rightVx, sy: cy - sproutDy, delay: 620, fork: true },
      { sx: rightVx, sy: cy + sproutDy, delay: 920, fork: false },
    ]
    for (const sp of sprouts) {
      const t = rim(sp.sx, sp.sy)
      this.growSprout(g, sp.sx, sp.sy, t.x, t.y, sp.delay, sp.fork)
    }

    // once the sprouts have connected, the nodule perfuses: reddens, grows, hypoxia clears
    this.at(2200, () => this.perfuse())
    this.at(2200, () => this.setCaption('New vessels feed the tumour → it perfuses (reddens) and grows'))
  }

  // An advancing vessel sprout: bulb-tipped segments popped in one-by-one from source to target.
  private growSprout(g: Phaser.GameObjects.Container, fromX: number, fromY: number, toX: number, toY: number, baseDelay: number, fork: boolean): void {
    const s = this.scene
    const N = 6
    const dx = (toX - fromX) / N
    const dy = (toY - fromY) / N
    const len = Math.hypot(toX - fromX, toY - fromY) || 1
    const px = -(toY - fromY) / len // unit perpendicular (for the forked tip)
    const py = (toX - fromX) / len
    for (let i = 1; i <= N; i++) {
      const ax = fromX + dx * (i - 1)
      const ay = fromY + dy * (i - 1)
      const bx = fromX + dx * i
      const by = fromY + dy * i
      const isTip = i === N
      this.at(baseDelay + i * 140, () => {
        const seg = s.add.graphics().setDepth(3).setAlpha(0)
        seg.lineStyle(4, PAL.bad, 0.9).lineBetween(ax, ay, bx, by)
        g.add(seg)
        this.tw({ targets: seg, alpha: 1, duration: 160 })
        if (isTip && fork) {
          // two tip cells diverge = a branching sprout front
          for (const sgn of [-1, 1]) {
            const tx = bx + px * 7 * sgn
            const ty = by + py * 7 * sgn
            const twig = s.add.graphics().setDepth(3).setAlpha(0)
            twig.lineStyle(3, PAL.bad, 0.85).lineBetween(bx, by, tx, ty)
            g.add(twig)
            this.tw({ targets: twig, alpha: 1, duration: 140 })
            const bulb = s.add.circle(tx, ty, 4.5, PAL.bad).setStrokeStyle(1, PAL.cream, 0.4).setDepth(4).setScale(0)
            g.add(bulb)
            this.sproutTips.push(bulb)
            this.tw({ targets: bulb, scale: 1, duration: 220, ease: 'Back.out' })
          }
        } else {
          const r = isTip ? 5 : 2.6
          const node = s.add.circle(bx, by, r, PAL.bad).setDepth(4).setScale(0)
          if (isTip) node.setStrokeStyle(1, PAL.cream, 0.4)
          g.add(node)
          if (isTip) this.sproutTips.push(node)
          this.tw({ targets: node, scale: 1, duration: 200, delay: 20, ease: 'Back.out' })
        }
      })
    }
  }

  // Nodule perfuses: warm glow blooms behind it, the hypoxic core clears, and it grows a little.
  private perfuse(): void {
    const beat = this.beat
    if (!beat || !this.noduleGroup) return
    const glow = this.scene.add.ellipse(this.cx, this.cy, this.noduleR * 3, this.noduleR * 3, PAL.bad, 0).setDepth(0)
    this.perfGlow = glow
    beat.add(glow)
    beat.sendToBack?.(glow)
    this.tw({ targets: glow, alpha: 0.16, duration: 700 })
    if (this.hypoxCore) this.tw({ targets: this.hypoxCore, alpha: 0, duration: 700 })
    this.tw({ targets: this.noduleGroup, scale: 1.14, duration: 900, ease: 'Sine.inOut' })
    beat.add(this.mkText(this.cx, this.cy - this.noduleR - 26, 'new vessels feed the tumour', 10, PAL.bad, 0.5, 1).setDepth(6))
  }

  // ---- Beat 3: anti-VEGF intercepts VEGF → sprouts prune → nodule pales and stalls ----
  private beatTherapy(): void {
    const beat = this.beat
    if (!beat) return
    this.setPhase('ANTI-VEGF')
    this.setCaption('Anti-VEGF (bevacizumab) mops up VEGF → the pro-angiogenic signal is lost')

    const g = this.scene.add.container(0, 0).setDepth(5)
    this.therapyGroup = g
    beat.add(g)

    // two anti-VEGF tokens flank the nodule and intercept fresh VEGF motes
    const lx = this.cx - Math.round(this.w * 0.2)
    const rx = this.cx + Math.round(this.w * 0.2)
    this.mkAntibody(g, lx, this.cy)
    this.mkAntibody(g, rx, this.cy)
    for (let wave = 0; wave < 4; wave++) {
      this.at(200 + wave * 380, () => {
        this.interceptVegf(g, lx)
        this.interceptVegf(g, rx)
      })
    }

    // the sprouts prune back: whole sprout fades, tips retract to nothing
    this.at(500, () => {
      if (this.sproutGroup) this.tw({ targets: this.sproutGroup, alpha: 0, duration: 1000 })
      for (const tip of this.sproutTips) this.tw({ targets: tip, scale: 0, duration: 700 })
    })

    // the nodule pales back to hypoxia and stops growing
    this.at(700, () => {
      if (this.perfGlow) this.tw({ targets: this.perfGlow, alpha: 0, duration: 900 })
      if (this.noduleGroup) this.tw({ targets: this.noduleGroup, scale: 1, duration: 900, ease: 'Sine.inOut' })
      if (this.hypoxCore) this.tw({ targets: this.hypoxCore, alpha: 0.55, duration: 900 })
    })
    this.at(1600, () => this.setCaption('Vessels prune, the tumour starves → growth slows (usually not curative)'))
  }

  // A small anti-VEGF token: a soft pale disc with a stub arm, labelled below.
  private mkAntibody(g: Phaser.GameObjects.Container, x: number, y: number): void {
    const s = this.scene
    const body = s.add.circle(x, y, 8, PAL.antibody, 0.95).setStrokeStyle(1.5, PAL.line).setDepth(5).setScale(0)
    const arm = s.add.rectangle(x, y - 10, 3, 8, PAL.antibody).setOrigin(0.5, 1).setDepth(5)
    g.add([body, arm])
    this.tw({ targets: body, scale: 1, duration: 260, ease: 'Back.out' })
    g.add(this.mkText(x, y + 12, 'anti-VEGF', 9, PAL.antibody, 0.5, 0).setDepth(5))
  }

  // A VEGF mote that leaves the nodule but is caught by an anti-VEGF token and greyed out.
  private interceptVegf(g: Phaser.GameObjects.Container, towardX: number): void {
    const s = this.scene
    const mote = s.add.circle(this.cx, this.cy, 3, PAL.warn, 0.9).setDepth(4)
    g.add(mote)
    this.tw({
      targets: mote,
      x: towardX,
      y: this.cy + Phaser.Math.Between(-6, 6),
      duration: 700,
      ease: 'Sine.out',
      onComplete: () => {
        mote.setFillStyle(PAL.muted, 0.8)
        this.tw({ targets: mote, alpha: 0, scale: 0.4, duration: 500 })
      },
    })
  }
}
