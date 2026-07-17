import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - genome instability & the mutator phenotype (defective DNA repair).
// A replicating DNA duplex is copied by a polymerase, making occasional mismatches. Two lanes
// contrast what repair does with them, built in the GeneScape mould (helix, error ticks, cell
// bodies, drifting marks):
//   TOP    (normal):  DNA-repair / mismatch-repair proofreads each copy - a green MMR patrol sweeps
//                     the new strand and corrects every mismatch → the genome stays clean.
//   BOTTOM (cancer):  repair is DEFECTIVE (dMMR / MSI-high; the MMR patrol is greyed out) → every
//                     mismatch survives; across divisions a clone accumulates a rainbow of mutations
//                     (heterogeneity), one of them a highlighted DRIVER, and its surface fills with
//                     neoantigens that checkpoint inhibitors can exploit.
// Owns every object/tween/timer and tears them down in destroy(); the frame persists, both lanes +
// all transient marks live in `beat` and are wiped & rebuilt each loop.
export default class GenomeInstability implements MechPanel {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number

  private border?: Phaser.GameObjects.Rectangle
  private content?: Phaser.GameObjects.Container // frame (title/tag/caption) - persists across the loop
  private beat?: Phaser.GameObjects.Container // both lanes + marks - wiped and rebuilt every loop
  private caption?: Phaser.GameObjects.Text
  private phaseTag?: Phaser.GameObjects.Text

  // per-loop timeline (reset every loop and on destroy)
  private tweens: Phaser.Tweens.Tween[] = []
  private timers: Phaser.Time.TimerEvent[] = []

  // layout (computed in play from x/y/w/h)
  private topLaneY = 0
  private botLaneY = 0
  private hx0 = 0 // helix span start
  private hx1 = 0 // helix span end

  private hetCell?: Phaser.GameObjects.Container // a heterogeneous clone kept for the neoantigen beat

  // base-pair colours (alternating) + the mismatch/mutation palette
  private static readonly BASE = [0x6fe3c8, 0x5bb3c9] // PAL.antigen, PAL.scrub
  private static readonly MUT = [0xe0674f, 0xe6b34d, 0xe6b34d, 0x7ed957, 0x6fe3c8] // bad / warn / warn / nk / antigen

  // loop schedule (ms from top of loop)
  private static readonly T_CANCER = 3400
  private static readonly T_ACCUM = 6400
  private static readonly T_NEO = 9200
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
    this.clearTimeline()
    this.content?.destroy()
    this.content = undefined
    this.beat = undefined
    if (!this.border || !this.border.active) this.drawBorder()

    const { x, y, w, h } = this
    this.topLaneY = y + Math.round(h * 0.3)
    this.botLaneY = y + Math.round(h * 0.66)
    this.hx0 = x + 40
    this.hx1 = x + Math.round(w * 0.5)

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
    this.hetCell = undefined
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
    c.add(this.mkText(x + 14, y + 12, 'Genome instability', 15, PAL.cream))
    this.phaseTag = this.mkText(x + w - 14, y + 12, 'MUTATOR PHENOTYPE', 12, PAL.tumor, 1, 0)
    c.add(this.phaseTag)

    this.caption = this.scene.add
      .text(x + w / 2, y + h - 14, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), align: 'center', wordWrap: { width: w - 28 } })
      .setOrigin(0.5, 1)
      .setDepth(3)
    c.add(this.caption)
  }

  // ---- draw primitives ----

  // A helix backbone strand: a sine curve across [hx0, hx1] at the given phase.
  private backbone(laneY: number, phase: number, color: number): void {
    const g = this.scene.add.graphics().setDepth(3)
    g.lineStyle(2.5, color, 0.8)
    g.beginPath()
    const steps = 60
    const k = (Math.PI * 2 * 3) / (this.hx1 - this.hx0) // 3 turns across the span
    for (let i = 0; i <= steps; i++) {
      const px = this.hx0 + (i / steps) * (this.hx1 - this.hx0)
      const py = laneY + 12 * Math.sin(k * (px - this.hx0) + phase)
      if (i === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    }
    g.strokePath()
    this.beat?.add(g)
  }

  // A labelled proofreader glyph (mismatch-repair). Greyed + crossed out when defective.
  private proofreader(cx: number, laneY: number, defective: boolean): Phaser.GameObjects.Container {
    const s = this.scene
    const col = defective ? PAL.muted : PAL.good
    const box = s.add.rectangle(0, 0, 46, 22, defective ? PAL.panelHi : PAL.good, defective ? 1 : 0.22).setStrokeStyle(2, col).setDepth(6)
    const txt = this.mkText(0, 0, 'MMR', 11, col, 0.5, 0.5).setDepth(7)
    const kids: Phaser.GameObjects.GameObject[] = [box, txt]
    if (defective) {
      const cross = this.mkText(0, 0, '✕', 20, PAL.bad, 0.5, 0.5).setDepth(8)
      kids.push(cross)
    }
    const cont = s.add.container(cx, laneY - 30, kids).setDepth(6)
    this.beat?.add(cont)
    return cont
  }

  // Lay a fresh strand: a polymerase sweeps [hx0, hx1] popping base-pair rungs, some as mismatches.
  // Returns the mismatch rungs (with the correct colour to restore, for the repair beat).
  private layStrand(laneY: number, errorIdx: number[], dur: number): { rung: Phaser.GameObjects.Rectangle; x: number; fix: number }[] {
    const s = this.scene
    const N = 12
    const errors: { rung: Phaser.GameObjects.Rectangle; x: number; fix: number }[] = []

    // the polymerase, sweeping left→right
    const polBox = s.add.rectangle(this.hx0, laneY, 34, 24, PAL.panelHi, 1).setStrokeStyle(2, PAL.cream).setDepth(7)
    const polTxt = this.mkText(this.hx0, laneY, 'pol', 10, PAL.cream, 0.5, 0.5).setDepth(8)
    this.beat?.add([polBox, polTxt])
    this.tw({ targets: [polBox, polTxt], x: this.hx1, duration: dur, ease: 'Sine.inOut' })

    for (let i = 0; i < N; i++) {
      const px = this.hx0 + ((i + 0.5) / N) * (this.hx1 - this.hx0)
      const base = GenomeInstability.BASE[i % 2]
      const isErr = errorIdx.includes(i)
      const rung = s.add.rectangle(px, laneY, 3.5, 22, isErr ? PAL.bad : base).setDepth(4).setScale(1, 0)
      this.beat?.add(rung)
      const t = ((i + 0.5) / N) * dur
      this.at(t, () => this.tw({ targets: rung, scaleY: 1, duration: 160, ease: 'Back.out' }))
      if (isErr) errors.push({ rung, x: px, fix: base })
    }
    return errors
  }

  // A clone cell body speckled with `marks` mutation dots (rainbow = heterogeneity).
  private cloneCell(cx: number, cy: number, r: number, marks: number, driver: boolean): Phaser.GameObjects.Container {
    const s = this.scene
    const body = s.add.circle(0, 0, r, PAL.tumor, 0.9).setStrokeStyle(1.5, PAL.cream, 0.4).setDepth(5)
    const nuc = s.add.circle(0, 0, r * 0.5, PAL.ink, 0.28).setDepth(5)
    const kids: Phaser.GameObjects.GameObject[] = [body, nuc]
    for (let m = 0; m < marks; m++) {
      const a = (m / Math.max(1, marks)) * Math.PI * 2 + m
      const rr = r * 0.55 * (0.4 + ((m * 37) % 60) / 100)
      const col = GenomeInstability.MUT[m % GenomeInstability.MUT.length]
      const dot = s.add.circle(Math.cos(a) * rr, Math.sin(a) * rr, 2.6, col, 1).setDepth(6)
      kids.push(dot)
      if (driver && m === 0) {
        const ring = s.add.circle(Math.cos(a) * rr, Math.sin(a) * rr, 5, PAL.warn, 0).setStrokeStyle(2, PAL.cream).setDepth(6)
        kids.push(ring)
      }
    }
    const cont = s.add.container(cx, cy, kids).setDepth(5).setScale(0)
    this.beat?.add(cont)
    this.tw({ targets: cont, scale: 1, duration: 300, ease: 'Back.out' })
    return cont
  }

  // ---------------------------------------------------------------- the loop ----
  private runSequence(): void {
    this.clearTimeline()
    this.beat?.removeAll(true)
    this.hetCell = undefined
    this.setPhase('MUTATOR PHENOTYPE')

    this.beatNormal()
    this.at(GenomeInstability.T_CANCER, () => this.beatCancer())
    this.at(GenomeInstability.T_ACCUM, () => this.beatAccumulate())
    this.at(GenomeInstability.T_NEO, () => this.beatNeoantigens())
    this.at(GenomeInstability.T_LOOP, () => this.runSequence())
  }

  // ---- Beat 1: normal - polymerase copies DNA, MMR proofreads and fixes every mismatch ----
  private beatNormal(): void {
    const beat = this.beat
    if (!beat) return
    this.setCaption('At every division DNA polymerase copies the genome - and slips occasionally')

    beat.add(this.mkText(this.x + 20, this.topLaneY - 54, 'NORMAL - DNA repair intact', 11, PAL.good, 0, 0))
    this.backbone(this.topLaneY, 0, PAL.muted)
    this.backbone(this.topLaneY, Math.PI, PAL.muted)

    const errors = this.layStrand(this.topLaneY, [3, 7], 1900)

    // the MMR proofreader sweeps behind the polymerase and corrects each mismatch
    const pr = this.proofreader(this.hx0, this.topLaneY, false)
    const PROOF_DUR = 2000
    this.tw({ targets: pr, x: this.hx1, duration: PROOF_DUR, delay: 500, ease: 'Sine.inOut' })
    this.at(1200, () => this.setCaption('Mismatch repair (MMR) proofreads the copy - errors are caught and corrected'))
    for (const e of errors) {
      const t = 500 + ((e.x - this.hx0) / (this.hx1 - this.hx0)) * PROOF_DUR
      this.at(t, () => {
        this.tw({ targets: e.rung, scaleX: 2.4, scaleY: 1.3, duration: 160, yoyo: true, onComplete: () => e.rung.setFillStyle(e.fix) })
      })
    }

    // a clean daughter cell (no mutation marks)
    this.at(2500, () => {
      const cx = this.x + Math.round(this.w * 0.72)
      const arrow = this.scene.add.graphics().setDepth(3)
      arrow.lineStyle(2, PAL.line, 0.9).lineBetween(this.hx1 + 10, this.topLaneY, cx - 34, this.topLaneY)
      arrow.fillStyle(PAL.line, 0.9).fillTriangle(cx - 40, this.topLaneY - 5, cx - 40, this.topLaneY + 5, cx - 30, this.topLaneY)
      beat.add(arrow)
      this.cloneCell(cx, this.topLaneY, 22, 0, false)
      beat.add(this.mkText(cx, this.topLaneY + 30, 'genome stays clean', 10, PAL.good, 0.5, 0))
    })
  }

  // ---- Beat 2: cancer - repair is defective; every mismatch survives the copy ----
  private beatCancer(): void {
    const beat = this.beat
    if (!beat) return
    this.setCaption('In cancer the repair machinery is lost (dMMR / MSI-high)')

    beat.add(this.mkText(this.x + 20, this.botLaneY - 54, 'CANCER - DNA repair DEFECTIVE', 11, PAL.bad, 0, 0))
    this.backbone(this.botLaneY, 0, PAL.muted)
    this.backbone(this.botLaneY, Math.PI, PAL.muted)

    // more errors this time, and they are NOT fixed
    this.layStrand(this.botLaneY, [2, 5, 6, 9], 1900)

    // a greyed-out, crossed proofreader = MMR deficient
    this.proofreader(this.hx0 + Math.round((this.hx1 - this.hx0) * 0.5), this.botLaneY, true)
    this.at(1600, () => this.setCaption('With no proofreading, every mismatch survives into the next generation'))
  }

  // ---- Beat 3: accumulate - mutations pile up across divisions; a driver among them ----
  private beatAccumulate(): void {
    const beat = this.beat
    if (!beat) return
    this.setCaption('Uncorrected, mutations pile up each division - a rainbow of them (heterogeneity)')

    const y = this.botLaneY
    const xs = [0.6, 0.71, 0.82, 0.93].map((f) => this.x + Math.round(this.w * f))
    const marks = [1, 2, 4, 6]
    // a lineage arrow from the strand into the growing clones
    const arrow = this.scene.add.graphics().setDepth(3)
    arrow.lineStyle(2, PAL.line, 0.9).lineBetween(this.hx1 + 10, y, xs[0] - 26, y)
    arrow.fillStyle(PAL.line, 0.9).fillTriangle(xs[0] - 32, y - 5, xs[0] - 32, y + 5, xs[0] - 22, y)
    beat.add(arrow)

    xs.forEach((cx, i) => {
      this.at(i * 480, () => {
        const driver = i === xs.length - 1
        const cell = this.cloneCell(cx, y, 20, marks[i], driver)
        if (driver) {
          this.hetCell = cell
          beat.add(this.mkText(cx, y + 28, 'driver', 10, PAL.warn, 0.5, 0))
        }
      })
    })
    this.at(1700, () => this.setCaption('and among them, DRIVER mutations that push the cancer forward'))
  }

  // ---- Beat 4: neoantigens - the mutated surface that checkpoint inhibitors exploit ----
  private beatNeoantigens(): void {
    const beat = this.beat
    if (!beat) return
    this.setCaption('dMMR / MSI-high tumours flood the cell surface with neoantigens...')

    const cell = this.hetCell
    if (cell) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        const stalk = this.scene.add.rectangle(Math.cos(a) * 20, Math.sin(a) * 20, 2.4, 8, PAL.antigen).setRotation(a + Math.PI / 2).setDepth(7).setScale(0)
        const head = this.scene.add.circle(Math.cos(a) * 26, Math.sin(a) * 26, 3, PAL.antigen).setDepth(7).setScale(0)
        cell.add([stalk, head])
        this.tw({ targets: [stalk, head], scale: 1, duration: 240, delay: i * 70, ease: 'Back.out' })
      }
      const cx = cell.x
      const cy = cell.y
      beat.add(this.mkText(cx, cy - 34, 'neoantigens', 10, PAL.antigen, 0.5, 1))
    }
    this.at(1300, () => this.setCaption('...which checkpoint inhibitors exploit - dMMR/MSI-high tumours respond well'))
  }
}
