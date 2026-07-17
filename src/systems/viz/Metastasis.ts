import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL - invasion & metastasis (the hallmark that causes most cancer death).
// A left-to-right journey across a tissue cross-section built in the GeneScape mould (basement
// membrane, a blood-vessel lumen, cell bodies). One loop follows a single tumour cell through the
// full metastatic cascade, the phase tag advancing with it:
//   1 EMT            - a cuboidal epithelial tumour cell in a tightly-junctioned nest loses its
//                      E-cadherin contacts and rounds/elongates into a motile mesenchymal cell.
//   2 INTRAVASATION  - it secretes MMPs that dissolve the basement membrane, crosses the stroma and
//                      pushes through the endothelium into the vessel lumen.
//   3 EXTRAVASATION  - it drifts with the flow, survives the circulation, exits at a distant organ
//                      and seeds a micro-metastasis (a small new colony buds and grows).
// Owns every object/tween/timer and tears them all down in destroy(); the border + frame persist,
// the whole cross-section lives in `beat` and is wiped & rebuilt each loop. The traveller cell is a
// container kept on a handle so it flows continuously from beat to beat within a loop.
export default class Metastasis implements MechPanel {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number

  private border?: Phaser.GameObjects.Rectangle
  private content?: Phaser.GameObjects.Container // border-internal frame (title/tag/caption) - persists across the loop
  private beat?: Phaser.GameObjects.Container // the cross-section + journey - wiped and rebuilt every loop
  private caption?: Phaser.GameObjects.Text
  private phaseTag?: Phaser.GameObjects.Text

  // per-loop timeline (reset every loop and on destroy)
  private tweens: Phaser.Tweens.Tween[] = []
  private timers: Phaser.Time.TimerEvent[] = []

  // layout (computed in play from x/y/w/h)
  private topY = 0
  private bmY = 0 // basement-membrane line (both tissues sit above it)
  private vesTop = 0
  private vesBot = 0
  private vesMidY = 0
  private cxPrim = 0 // primary tumour nest column
  private xIn = 0 // intravasation column
  private xOut = 0 // extravasation column
  private cxDist = 0 // distant-organ colony column
  private dmY = 0 // distant-organ tissue y

  // the migrating cell (a container so its body shape can be swapped between beats) + handles
  private travCont?: Phaser.GameObjects.Container
  private travSpindle?: Phaser.GameObjects.Ellipse
  private travRound?: Phaser.GameObjects.Arc
  private travLabel?: Phaser.GameObjects.Text
  private bmBeads: Phaser.GameObjects.Arc[] = []

  // loop schedule (ms from top of loop)
  private static readonly T_INTRA = 3600
  private static readonly T_EXTRA = 7000
  private static readonly T_LOOP = 12500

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
    if (!this.border || !this.border.active) this.drawBorder()

    const { x, y, w, h } = this
    this.topY = y + 34
    this.bmY = y + Math.round(h * 0.34)
    this.vesTop = y + Math.round(h * 0.42)
    this.vesBot = y + Math.round(h * 0.7)
    this.vesMidY = Math.round((this.vesTop + this.vesBot) / 2)
    this.cxPrim = x + Math.round(w * 0.13)
    this.xIn = x + Math.round(w * 0.17)
    this.xOut = x + Math.round(w * 0.8)
    this.cxDist = x + Math.round(w * 0.85)
    this.dmY = y + Math.round(h * 0.2)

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
    this.travCont = undefined
    this.travSpindle = undefined
    this.travRound = undefined
    this.travLabel = undefined
    this.bmBeads = []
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

  // A beaded band (row of phospholipid-head dots) drawn as graphics - the endothelial vessel wall.
  private beadedRow(cont: Phaser.GameObjects.Container, x0: number, x1: number, y: number, color: number, alpha = 0.9): void {
    const g = this.scene.add.graphics().setDepth(2)
    g.fillStyle(color, alpha)
    for (let px = x0; px <= x1; px += 8) g.fillCircle(px, y, 2.4)
    g.lineStyle(1, color, alpha * 0.5).lineBetween(x0, y, x1, y)
    cont.add(g)
  }

  // Move the travelling cell (and its trailing label) to a point.
  private moveTravel(px: number, py: number, dur: number, delay = 0): void {
    if (this.travCont) this.tw({ targets: this.travCont, x: px, y: py, duration: dur, delay, ease: 'Sine.inOut' })
    if (this.travLabel) this.tw({ targets: this.travLabel, x: px + 24, y: py - 20, duration: dur, delay, ease: 'Sine.inOut' })
  }

  // ------------------------------------------------------------- persistent frame ----
  private drawFrame(c: Phaser.GameObjects.Container): void {
    const { x, y, w, h } = this
    c.add(this.mkText(x + 14, y + 12, 'Invasion & metastasis', 15, PAL.cream))
    this.phaseTag = this.mkText(x + w - 14, y + 12, 'EMT', 12, PAL.tumor, 1, 0)
    c.add(this.phaseTag)

    this.caption = this.scene.add
      .text(x + w / 2, y + h - 14, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), align: 'center', wordWrap: { width: w - 28 } })
      .setOrigin(0.5, 1)
      .setDepth(3)
    c.add(this.caption)
  }

  // ---------------------------------------------------------------- the loop ----
  private runSequence(): void {
    this.clearTimeline()
    this.beat?.removeAll(true)
    this.travCont = undefined
    this.travSpindle = undefined
    this.travRound = undefined
    this.travLabel = undefined
    this.bmBeads = []

    this.buildStage()
    this.beatEMT()
    this.at(Metastasis.T_INTRA, () => this.beatIntravasation())
    this.at(Metastasis.T_EXTRA, () => this.beatExtravasation())
    this.at(Metastasis.T_LOOP, () => this.runSequence())
  }

  // The static tissue cross-section: two tissue fields above a blood vessel, with a drifting flow.
  private buildStage(): void {
    const beat = this.beat
    if (!beat) return
    const s = this.scene
    const { x, w } = this
    const x0 = x + 20
    const x1 = x + w - 20

    // vessel lumen (a soft plasma fill between two endothelial walls) + flow label
    const lumen = s.add.graphics().setDepth(1)
    lumen.fillStyle(PAL.bad, 0.05).fillRect(x0, this.vesTop, x1 - x0, this.vesBot - this.vesTop)
    beat.add(lumen)
    this.beadedRow(beat, x0, x1, this.vesTop, PAL.scrub)
    this.beadedRow(beat, x0, x1, this.vesBot, PAL.scrub)
    beat.add(this.mkText(x1, this.vesTop + 6, 'blood vessel (lumen) - flow →', 10, PAL.scrub, 1, 0))

    // red cells drifting left→right = the circulation
    for (let i = 0; i < 6; i++) {
      const ry = this.vesTop + 14 + ((i * 37) % (this.vesBot - this.vesTop - 28))
      const rx = x0 + ((i * 151) % (x1 - x0))
      const rbc = s.add.ellipse(rx, ry, 13, 8, PAL.bad, 0.32).setDepth(1)
      beat.add(rbc)
      this.tw({ targets: rbc, x: x1 + 20, duration: 3200 + (i % 3) * 700, delay: i * 380, repeat: -1, ease: 'Linear' })
    }

    // primary tumour field label + basement membrane (fadeable beads so a gap can dissolve)
    beat.add(this.mkText(x0 + 2, this.topY, 'primary tumour (epithelium)', 10, PAL.tumor, 0, 0))
    const bmX1 = x + Math.round(w * 0.36)
    for (let px = x0; px <= bmX1; px += 8) {
      const bead = s.add.circle(px, this.bmY, 2.6, PAL.warn, 0.9).setDepth(2)
      this.bmBeads.push(bead)
      beat.add(bead)
    }
    beat.add(this.mkText(x0 + 2, this.bmY + 4, 'basement membrane', 10, PAL.warn, 0, 0))

    // distant organ field (right)
    const dmX0 = x + Math.round(w * 0.64)
    this.beadedRow(beat, dmX0, x1, this.bmY, PAL.warn, 0.8)
    beat.add(this.mkText(x1, this.topY, 'distant organ', 10, PAL.antigen, 1, 0))
  }

  // ---- Beat 1: EMT - a nested epithelial cell breaks its junctions and turns mesenchymal ----
  private beatEMT(): void {
    const beat = this.beat
    if (!beat) return
    const s = this.scene
    this.setPhase('EMT')
    this.setCaption('A tumour epithelial nest, held together by E-cadherin junctions')

    const cw = 30
    const ch = 26
    const cols = [this.cxPrim - cw, this.cxPrim, this.cxPrim + cw]
    const ry0 = this.topY + 22
    const rows = [ry0, ry0 + ch]

    // the tightly-packed cuboidal nest (the chosen cell = bottom middle, kept for EMT)
    for (let r = 0; r < 2; r++) {
      for (const cxx of cols) {
        const isChosen = r === 1 && cxx === this.cxPrim
        const body = s.add.rectangle(cxx, rows[r], cw - 3, ch - 3, isChosen ? PAL.tumor : PAL.tumorLo, isChosen ? 0.95 : 0.8).setStrokeStyle(1.5, PAL.cream, 0.3).setDepth(4).setScale(0)
        const nuc = s.add.circle(cxx, rows[r], 5, PAL.ink, 0.45).setDepth(5).setScale(0)
        beat.add([body, nuc])
        this.tw({ targets: [body, nuc], scale: 1, duration: 240, delay: 120, ease: 'Back.out' })
        if (isChosen) {
          body.setName('chosenBody')
          nuc.setName('chosenNuc')
        }
      }
    }
    // E-cadherin junction ticks between neighbours (teal), a couple around the chosen cell
    const jY = ry0 + ch / 2
    const junctions: Phaser.GameObjects.Rectangle[] = []
    junctions.push(s.add.rectangle(this.cxPrim - cw / 2, jY + ch, 4, 10, PAL.antigen).setDepth(6))
    junctions.push(s.add.rectangle(this.cxPrim + cw / 2, jY + ch, 4, 10, PAL.antigen).setDepth(6))
    junctions.push(s.add.rectangle(this.cxPrim, ry0 + ch / 2, 10, 4, PAL.antigen).setDepth(6))
    for (const j of junctions) {
      j.setScale(0)
      beat.add(j)
      this.tw({ targets: j, scale: 1, duration: 220, delay: 500, ease: 'Back.out' })
    }

    // ~1.3s in: junctions dissolve, the chosen cell rounds up and elongates into a spindle
    this.at(1300, () => {
      this.setCaption('EMT: it loses E-cadherin, breaks free and turns motile (mesenchymal)')
      for (const j of junctions) this.tw({ targets: j, alpha: 0, scale: 0.2, duration: 500 })
      const chosen = beat.getByName('chosenBody') as Phaser.GameObjects.Rectangle | null
      const chosenNuc = beat.getByName('chosenNuc') as Phaser.GameObjects.Arc | null
      const cy2 = rows[1] + 6
      if (chosen) this.tw({ targets: chosen, alpha: 0, scaleX: 1.2, scaleY: 0.6, duration: 600 })
      if (chosenNuc) this.tw({ targets: chosenNuc, alpha: 0, duration: 600 })

      // fade in the motile mesenchymal traveller (an angled spindle body inside a container)
      const spindle = s.add.ellipse(0, 0, 34, 15, PAL.tumor, 0.96).setStrokeStyle(1.5, PAL.cream, 0.4).setAngle(-16)
      const round = s.add.circle(0, 0, 12, PAL.tumor, 0.94).setStrokeStyle(1.5, PAL.cream, 0.4).setAlpha(0)
      const sNuc = s.add.circle(0, 0, 4.5, PAL.ink, 0.5)
      const cont = s.add.container(this.cxPrim, cy2, [spindle, round, sNuc]).setDepth(7).setAlpha(0)
      beat.add(cont)
      this.travCont = cont
      this.travSpindle = spindle
      this.travRound = round
      this.tw({ targets: cont, alpha: 1, duration: 500, delay: 300 })
      this.travLabel = this.mkText(this.cxPrim + 24, cy2 - 20, 'mesenchymal (motile)', 10, PAL.tumor, 0, 0.5).setDepth(8).setAlpha(0)
      beat.add(this.travLabel)
      this.tw({ targets: this.travLabel, alpha: 1, duration: 400, delay: 500 })
    })
  }

  // ---- Beat 2: intravasation - MMPs digest the basement membrane; the cell enters the lumen ----
  private beatIntravasation(): void {
    const beat = this.beat
    if (!beat || !this.travCont) return
    const s = this.scene
    this.setPhase('INTRAVASATION')
    this.setCaption('It secretes MMPs that digest the basement membrane and invades the stroma')

    // approach the basement membrane at the breach column
    this.moveTravel(this.xIn, this.bmY - 16, 700)

    // MMP motes nibble the membrane; the beads near the breach dissolve into a gap
    this.at(700, () => {
      for (let k = 0; k < 6; k++) {
        const mote = s.add.circle(this.xIn + Phaser.Math.Between(-14, 14), this.bmY - 10, 2.4, PAL.warn, 0.9).setDepth(7)
        beat.add(mote)
        this.tw({ targets: mote, y: this.bmY, alpha: 0, duration: 500, delay: k * 60, ease: 'Sine.in', onComplete: () => mote.destroy() })
      }
      for (const bead of this.bmBeads) {
        if (Math.abs(bead.x - this.xIn) < 20) this.tw({ targets: bead, alpha: 0, scale: 0.3, duration: 450 })
      }
    })

    // squeeze through the endothelium into the lumen (deforms through the wall, then rounds up as a CTC)
    this.at(1150, () => {
      this.setCaption('It pushes through the endothelium and intravasates into the circulation')
      const gap = s.add.rectangle(this.xIn, this.vesTop, 30, 8, PAL.ink).setDepth(2)
      beat.add(gap)
      if (this.travCont) this.tw({ targets: this.travCont, scaleX: 0.7, scaleY: 1.15, duration: 450, yoyo: true })
      this.moveTravel(this.xIn, this.vesMidY, 900, 200)
      // crossfade spindle → rounded circulating tumour cell
      if (this.travSpindle) this.tw({ targets: this.travSpindle, alpha: 0, duration: 500, delay: 300 })
      if (this.travRound) this.tw({ targets: this.travRound, alpha: 0.94, duration: 500, delay: 300 })
    })
  }

  // ---- Beat 3: extravasation - survive the flow, exit at a distant organ, seed a micro-met ----
  private beatExtravasation(): void {
    const beat = this.beat
    if (!beat || !this.travCont) return
    const s = this.scene
    this.setPhase('EXTRAVASATION')
    this.setCaption('It survives the shear of the circulation, drifting with the flow to a distant organ')

    if (this.travLabel) this.tw({ targets: this.travLabel, alpha: 0, duration: 300 })

    // drift with the flow to the exit column, tumbling gently
    this.moveTravel(this.xOut, this.vesMidY, 2000, 300)
    this.tw({ targets: this.travCont, y: this.vesMidY + 10, duration: 520, delay: 300, yoyo: true, repeat: 3, ease: 'Sine.inOut' })

    // exit the vessel at the distant site (extravasation)
    this.at(2500, () => {
      this.setCaption('It extravasates - crossing the vessel wall out into the distant tissue')
      const gap = s.add.rectangle(this.xOut, this.vesTop, 30, 8, PAL.ink).setDepth(2)
      beat.add(gap)
      if (this.travCont) this.tw({ targets: this.travCont, scaleX: 0.7, scaleY: 1.15, duration: 450, yoyo: true })
      this.moveTravel(this.cxDist, this.dmY, 900, 200)
    })

    // seed a micro-metastasis: the founder is joined by a small growing colony
    this.at(3700, () => {
      this.setPhase('METASTASIS')
      this.setCaption('It colonises the distant organ - a micro-metastasis; metastasis causes most cancer death')
      const seeds = [
        [this.cxDist - 18, this.dmY + 12],
        [this.cxDist + 16, this.dmY + 14],
        [this.cxDist + 2, this.dmY + 26],
        [this.cxDist - 22, this.dmY - 8],
      ]
      seeds.forEach(([sx, sy], i) => {
        const cell = s.add.circle(sx, sy, 9, PAL.tumor, 0.92).setStrokeStyle(1.2, PAL.cream, 0.35).setDepth(7).setScale(0)
        const cn = s.add.circle(sx, sy, 3.4, PAL.ink, 0.5).setDepth(8).setScale(0)
        beat.add([cell, cn])
        this.tw({ targets: [cell, cn], scale: 1, duration: 320, delay: 200 + i * 260, ease: 'Back.out' })
      })
      const halo = s.add.circle(this.cxDist, this.dmY + 10, 40, PAL.tumor, 0.06).setDepth(6).setScale(0.3)
      beat.add(halo)
      this.tw({ targets: halo, scale: 1, alpha: { from: 0.12, to: 0.05 }, duration: 1400, ease: 'Sine.out' })
    })
  }
}
