import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - RLT / theranostics (Case 5, neuroendocrine tumour).
// Looping explainer that teaches THREE things: (1) the SAME peptide (DOTATATE) images then treats - 
// swap Ga-68 (PET) for Lu-177 (β-therapy); (2) β-crossfire covers a heterogeneous tumour, killing a
// receptor-poor cell that never bound a peptide; (3) renal excretion makes the kidneys dose-limiting.
//
// Beats: intro (SSTR2 density varies) → IMAGE: Ga-68-DOTATATE docks SSTR2, cells light up on a mini-PET
// readout with glow ∝ receptor density → TREAT: Lu-177-DOTATATE docks the SAME receptors, β-sparks kill
// bound cells AND crossfire the low-SSTR2 neighbour → kidney beat: an amber renal-uptake glow accrues.

interface CellRec {
  node: Phaser.GameObjects.Container
  cx: number
  cy: number
  r: number
  density: number
  bind: boolean
  nubs: Phaser.GameObjects.Arc[]
  nubWorld: Array<{ x: number; y: number }>
  glow: Phaser.GameObjects.Arc[]
}

const TAU = Math.PI * 2
const LOOP_MS = 11000

export default class Theranostics implements MechPanel {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number

  private frame?: Phaser.GameObjects.Rectangle
  private content?: Phaser.GameObjects.Container

  // Owned tweens/timers/ephemeral objects - killed in destroy() and at the top of every cycle.
  private tweens: Phaser.Tweens.Tween[] = []
  private timers: Phaser.Time.TimerEvent[] = []
  private cycleObjs: Phaser.GameObjects.GameObject[] = []
  private master?: Phaser.Time.TimerEvent

  private cells: CellRec[] = []
  private phaseText?: Phaser.GameObjects.Text
  private captionText?: Phaser.GameObjects.Text
  private kidneyGlow?: Phaser.GameObjects.Arc

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
    this.scene = scene
    this.x = x
    this.y = y
    this.w = w
    this.h = h
    this.drawFrame()
  }

  // ---------------------------------------------------------------- lifecycle
  play(): void {
    this.teardown()
    if (!this.frame || !this.frame.active) this.drawFrame()
    this.build()
    this.master = this.scene.time.addEvent({ delay: LOOP_MS, loop: true, callback: () => this.runCycle() })
    this.runCycle()
  }

  destroy(): void {
    this.teardown()
    this.frame?.destroy()
    this.frame = undefined
  }

  private teardown(): void {
    this.master?.remove(false)
    this.master = undefined
    this.timers.forEach((t) => t.remove(false))
    this.timers = []
    this.tweens.forEach((t) => t.remove())
    this.tweens = []
    this.cycleObjs = [] // owned by content - destroyed with it
    this.content?.destroy(true)
    this.content = undefined
    this.cells = []
    this.phaseText = undefined
    this.captionText = undefined
    this.kidneyGlow = undefined
  }

  private drawFrame(): void {
    this.frame = this.scene.add.rectangle(this.x, this.y, this.w, this.h, PAL.ink).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(1)
  }

  // ---------------------------------------------------------------- helpers
  private tween(cfg: Parameters<Phaser.Tweens.TweenManager['add']>[0]): Phaser.Tweens.Tween {
    const t = this.scene.tweens.add(cfg)
    this.tweens.push(t)
    return t
  }

  private later(ms: number, cb: () => void): void {
    this.timers.push(this.scene.time.delayedCall(ms, cb))
  }

  // Ephemeral object: parented to content (torn down in destroy) AND to cycleObjs (cleared each loop).
  private track<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.content!.add(o)
    this.cycleObjs.push(o)
    return o
  }

  private setPhase(text: string, color: number): void {
    this.phaseText?.setText(text).setColor(css(color))
  }

  private setCaption(text: string, color: number): void {
    this.captionText?.setText(text).setColor(css(color))
  }

  // ---------------------------------------------------------------- static scene
  private build(): void {
    const c = this.scene.add.container(0, 0).setDepth(3)
    this.content = c

    // title + phase badge
    c.add(
      this.scene.add.text(this.x + 12, this.y + 10, 'THERANOSTICS · Lu-177-DOTATATE (RLT)', {
        fontFamily: FONT,
        fontSize: '13px',
        color: css(PAL.cream),
      }),
    )
    this.phaseText = this.scene.add
      .text(this.x + this.w - 12, this.y + 10, 'SSTR2 MAP', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) })
      .setOrigin(1, 0)
    c.add(this.phaseText)

    // teaching caption
    this.captionText = this.scene.add
      .text(this.x + this.w / 2, this.y + this.h - 12, '', {
        fontFamily: FONT,
        fontSize: '12px',
        color: css(PAL.muted),
        align: 'center',
        wordWrap: { width: this.w - 28 },
      })
      .setOrigin(0.5, 1)
    c.add(this.captionText)

    this.buildCells()
    this.buildKidney()
  }

  private buildCells(): void {
    const r = Phaser.Math.Clamp(Math.min(this.w, this.h) * 0.05, 12, 22)
    const unit = r * 2.3
    const clcx = this.x + this.w * 0.4
    const clcy = this.y + this.h * 0.53

    // A small NET cluster with heterogeneous SSTR2 density. bind=false is the receptor-poor cell that
    // never takes up peptide - it dies only by β-crossfire. It sits in the middle, ringed by avid cells.
    const specs: Array<{ ox: number; oy: number; density: number; nubs: number; bind: boolean }> = [
      { ox: -1.35, oy: -1.05, density: 0.92, nubs: 6, bind: true }, // receptor-rich
      { ox: 0.3, oy: -1.45, density: 0.85, nubs: 6, bind: true }, // receptor-rich
      { ox: 1.95, oy: -0.35, density: 0.55, nubs: 3, bind: true }, // medium
      { ox: -1.95, oy: 0.55, density: 0.9, nubs: 6, bind: true }, // receptor-rich
      { ox: -0.1, oy: 0.35, density: 0.08, nubs: 1, bind: false }, // receptor-POOR (centre)
      { ox: 1.7, oy: 1.25, density: 0.6, nubs: 3, bind: true }, // medium
    ]

    for (const s of specs) {
      const cx = clcx + s.ox * unit
      const cy = clcy + s.oy * unit
      const node = this.scene.add.container(cx, cy)

      // amber PET halo (bound cells only) - layered like the whole-body PET, glow ∝ receptor density
      const glow: Phaser.GameObjects.Arc[] = []
      if (s.bind) {
        const outer = this.scene.add.circle(0, 0, r * (1.7 + 0.6 * s.density), PAL.warn, 1).setAlpha(0)
        outer.setData('peak', 0.1 + 0.28 * s.density)
        const inner = this.scene.add.circle(0, 0, r * (1.15 + 0.35 * s.density), PAL.warn, 1).setAlpha(0)
        inner.setData('peak', 0.22 + 0.55 * s.density)
        glow.push(outer, inner)
        node.add([outer, inner])
      }

      // cell body + nucleus (dim magenta body for the low-expresser)
      const body = this.scene.add.circle(0, 0, r, s.bind ? PAL.tumor : PAL.tumorLo, 1).setStrokeStyle(2, PAL.line)
      const nuc = this.scene.add.circle(0, 0, r * 0.4, PAL.ink, 0.55)
      node.add([body, nuc])

      // SSTR2 receptor nubs around the membrane (teal), count ∝ density
      const nubs: Phaser.GameObjects.Arc[] = []
      const nubWorld: Array<{ x: number; y: number }> = []
      for (let k = 0; k < s.nubs; k++) {
        const a = -Math.PI / 2 + (k / s.nubs) * TAU
        const stalk = this.scene.add
          .rectangle(Math.cos(a) * (r + 2), Math.sin(a) * (r + 2), 6, 2, PAL.antigen)
          .setRotation(a)
          .setAlpha(0.6)
        const head = this.scene.add.circle(Math.cos(a) * (r + 5), Math.sin(a) * (r + 5), 2.6, PAL.antigen, 1).setAlpha(0.6)
        node.add([stalk, head])
        nubs.push(head)
        nubWorld.push({ x: cx + Math.cos(a) * (r + 5), y: cy + Math.sin(a) * (r + 5) })
      }

      this.content!.add(node)
      this.cells.push({ node, cx, cy, r, density: s.density, bind: s.bind, nubs, nubWorld, glow })
    }
  }

  private buildKidney(): void {
    const r = Phaser.Math.Clamp(Math.min(this.w, this.h) * 0.05, 12, 22)
    const kx = this.x + this.w * 0.81
    const ky = this.y + this.h * 0.5
    const kr = r * 1.0

    // renal-uptake glow (behind, revealed during the treat phase)
    this.kidneyGlow = this.scene.add.circle(kx, ky, kr * 1.7, PAL.warn, 0.6).setAlpha(0)
    this.content!.add(this.kidneyGlow)

    // bean-shaped kidney glyph: filled ellipse with an ink hilum notch carved on the medial side
    const g = this.scene.add.graphics()
    g.fillStyle(PAL.panelHi, 1).fillEllipse(kx, ky, kr * 1.7, kr * 2.2)
    g.lineStyle(2, PAL.line, 1).strokeEllipse(kx, ky, kr * 1.7, kr * 2.2)
    g.fillStyle(PAL.ink, 1).fillEllipse(kx - kr * 0.85, ky, kr * 0.95, kr * 0.95)
    this.content!.add(g)

    this.content!.add(
      this.scene.add
        .text(kx, ky - kr * 1.35, 'kidneys', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) })
        .setOrigin(0.5, 1),
    )
    this.content!.add(
      this.scene.add
        .text(kx, ky + kr * 1.35, 'dose-limiting', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) })
        .setOrigin(0.5, 0),
    )
  }

  // ---------------------------------------------------------------- animation loop
  private runCycle(): void {
    if (!this.content) return

    // kill the previous cycle's scheduled work and clear its ephemeral objects
    this.timers.forEach((t) => t.remove(false))
    this.timers = []
    this.tweens.forEach((t) => t.remove())
    this.tweens = []
    this.cycleObjs.forEach((o) => o.destroy())
    this.cycleObjs = []
    this.resetVisuals()

    // intro - cells pop in
    this.cells.forEach((cell, i) => {
      cell.node.setScale(0.55).setAlpha(0.15)
      this.tween({ targets: cell.node, scale: 1, alpha: 1, duration: 420, delay: i * 70, ease: 'Back.out' })
    })
    this.setCaption('Neuroendocrine tumour - SSTR2 receptor density varies from cell to cell', PAL.muted)
    this.setPhase('SSTR2 MAP', PAL.muted)

    // PHASE 1 - IMAGE (Ga-68)
    this.later(1500, () => {
      this.setPhase('IMAGE · Ga-68', PAL.scrub)
      this.setCaption('IMAGE - Ga-68-DOTATATE confirms the target on PET (glow tracks receptor density)', PAL.scrub)
      this.launchTokens('image')
    })

    // theranostic pivot note
    this.later(4400, () => this.transitionNote())

    // PHASE 2 - TREAT (Lu-177)
    this.later(5100, () => {
      this.setPhase('TREAT · Lu-177', PAL.warn)
      this.setCaption('TREAT - Lu-177-DOTATATE docks the SAME receptors', PAL.warn)
      this.launchTokens('treat')
    })
    this.later(7000, () => this.betaKill())

    // kidney beat
    this.later(8300, () => this.kidneyBeat())

    // closing teaching line
    this.later(9300, () => {
      this.setCaption('Same peptide images then treats - β-crossfire covers low-SSTR2 cells; kidneys are dose-limiting', PAL.muted)
      this.setPhase('DOSIMETRY', PAL.muted)
    })
  }

  private resetVisuals(): void {
    this.cells.forEach((cell) => {
      cell.node.setScale(1).setAlpha(1)
      cell.nubs.forEach((nb) => nb.setAlpha(0.6).setScale(1))
      cell.glow.forEach((g) => g.setAlpha(0))
    })
    this.kidneyGlow?.setAlpha(0)
  }

  private launchTokens(kind: 'image' | 'treat'): void {
    const payload = kind === 'image' ? PAL.scrub : PAL.warn
    const bound = this.cells.filter((c) => c.bind)
    bound.forEach((cell, i) => {
      const sx = this.x + 12
      const sy = this.y + this.h * 0.26 + (bound.length > 1 ? i / (bound.length - 1) : 0.5) * this.h * 0.5
      const tnode = this.scene.add.container(sx, sy)
      const chip = this.scene.add.circle(0, 0, 5, PAL.cream, 1).setStrokeStyle(1, PAL.line) // targeting peptide (same both phases)
      const dot = this.scene.add.circle(0, 0, 2.6, payload, 1) // radionuclide payload - the only thing that swaps
      tnode.add([chip, dot])
      this.track(tnode)
      tnode.setAlpha(0)

      const target = cell.nubWorld[0] ?? { x: cell.cx, y: cell.cy - cell.r }
      this.tween({
        targets: tnode,
        x: target.x,
        y: target.y,
        alpha: 1,
        delay: i * 160,
        duration: 640,
        ease: 'Cubic.inOut',
        onComplete: () => this.dock(cell, kind, tnode),
      })
    })
  }

  private dock(cell: CellRec, kind: 'image' | 'treat', tnode: Phaser.GameObjects.Container): void {
    // light up the receptors as they are occupied
    cell.nubs.forEach((nb, k) => {
      this.tween({ targets: nb, alpha: 1, duration: 200, delay: k * 25 })
      this.tween({ targets: nb, scale: 1.4, duration: 160, yoyo: true, delay: k * 25, ease: 'Quad.out' })
    })
    // imaging: raise the PET readout to a glow proportional to receptor density
    if (kind === 'image') {
      cell.glow.forEach((g) => this.tween({ targets: g, alpha: g.getData('peak') as number, duration: 520, ease: 'Sine.out' }))
    }
    // the tracer/therapeutic is taken up - the token fades into the cell
    this.tween({ targets: tnode, alpha: 0, scale: 0.4, duration: 260, delay: 120 })
  }

  private betaKill(): void {
    this.setCaption('Lu-177 β-crossfire also kills the low-receptor neighbour that never bound peptide', PAL.warn)
    const bound = this.cells.filter((c) => c.bind)
    const poor = this.cells.find((c) => !c.bind)

    // bound cells emit β-sparks and die, staggered
    bound.forEach((cell, i) => {
      this.later(i * 170, () => {
        this.sparks(cell.cx, cell.cy, cell.r)
        this.killCell(cell)
      })
    })

    // crossfire: the two nearest avid cells irradiate the receptor-poor centre cell - it dies anyway
    if (poor) {
      const near = bound
        .map((c) => ({ c, d: Phaser.Math.Distance.Between(c.cx, c.cy, poor.cx, poor.cy) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 2)
      this.later(bound.length * 170 + 140, () => {
        near.forEach((n) => this.crossbolt(n.c, poor))
        this.sparks(poor.cx, poor.cy, poor.r)
        this.hitFlash(poor.cx, poor.cy, poor.r)
        this.floatLabel(poor.cx, poor.cy - poor.r - 6, 'no receptor - killed by crossfire', PAL.bad)
        this.later(140, () => this.killCell(poor))
      })
    }
  }

  private killCell(cell: CellRec): void {
    this.tween({ targets: cell.node, scale: 0.12, alpha: 0.12, duration: 520, ease: 'Back.in' })
  }

  private sparks(cx: number, cy: number, r: number): void {
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU + Math.random() * 0.5
      const p = this.track(this.scene.add.circle(cx, cy, 2.4, PAL.warn, 1))
      const dist = r * (1.6 + Math.random() * 0.9)
      this.tween({
        targets: p,
        x: cx + Math.cos(a) * dist,
        y: cy + Math.sin(a) * dist,
        alpha: 0,
        scale: 0.3,
        duration: 480,
        ease: 'Quad.out',
      })
    }
  }

  // a short jagged β-track from an avid cell to the receptor-poor neighbour
  private crossbolt(from: CellRec, to: CellRec): void {
    const g = this.track(this.scene.add.graphics())
    g.lineStyle(2, PAL.warn, 0.9)
    const dx = to.cx - from.cx
    const dy = to.cy - from.cy
    const len = Math.max(1, Math.hypot(dx, dy))
    const px = -dy / len
    const py = dx / len
    g.beginPath()
    g.moveTo(from.cx, from.cy)
    const segs = 4
    for (let s = 1; s < segs; s++) {
      const t = s / segs
      const j = (Math.random() - 0.5) * 10
      g.lineTo(from.cx + dx * t + px * j, from.cy + dy * t + py * j)
    }
    g.lineTo(to.cx, to.cy)
    g.strokePath()
    this.tween({ targets: g, alpha: 0, duration: 520, delay: 160 })
  }

  private hitFlash(cx: number, cy: number, r: number): void {
    const ring = this.track(this.scene.add.circle(cx, cy, r * 0.6, PAL.bad, 0).setStrokeStyle(2, PAL.bad, 0.9))
    this.tween({ targets: ring, scale: 2.2, alpha: 0, duration: 520, ease: 'Quad.out' })
  }

  private floatLabel(x: number, y: number, text: string, color: number): void {
    const t = this.track(
      this.scene.add.text(x, y, text, { fontFamily: FONT, fontSize: '10px', color: css(color) }).setOrigin(0.5, 1),
    )
    t.setAlpha(0)
    this.tween({ targets: t, alpha: 1, y: y - 14, duration: 400 })
    this.tween({ targets: t, alpha: 0, duration: 400, delay: 1500 })
  }

  private transitionNote(): void {
    const t = this.track(
      this.scene.add
        .text(this.x + this.w * 0.4, this.y + this.h * 0.14, 'same peptide - swap the payload', {
          fontFamily: FONT,
          fontSize: '11px',
          color: css(PAL.scrub),
        })
        .setOrigin(0.5),
    )
    t.setAlpha(0)
    this.tween({ targets: t, alpha: 1, duration: 320 })
    this.tween({ targets: t, alpha: 0, duration: 400, delay: 900 })
  }

  private kidneyBeat(): void {
    const glow = this.kidneyGlow
    if (!glow) return
    this.tween({ targets: glow, alpha: 0.65, duration: 1200, ease: 'Sine.out' })
    this.later(1200, () => {
      if (this.kidneyGlow) this.tween({ targets: this.kidneyGlow, alpha: 0.42, duration: 700, yoyo: true })
    })
  }
}
