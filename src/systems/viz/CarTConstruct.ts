import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL — the CAR-T receptor construct (Case 2, anti-CD19 for B-ALL).
// A self-contained, looping explainer built in the GeneScape mould (membrane band + receptors +
// labels). The loop runs four teaching beats over ~11.8 s:
//   1 BUILD    — assemble the CAR outside-in on a T-cell surface: scFv → hinge → TM → 4-1BB → CD3ζ.
//   2 CONTRAST — a native TCR needs antigen presented on MHC; the CAR scFv grips CD19 DIRECTLY.
//   3 ENGAGE   — a CD19+ blast binds the scFv → CD3ζ activation (green flash) → in-vivo expansion
//                (1 → several) + a cytokine haze (CRS; IL-6 → tocilizumab aside) → blast is lysed.
//   4 ESCAPE   — a CD19-NEGATIVE blast drifts by; the CAR reaches but cannot grip it → it survives.
//
// Owns every object/tween/timer and tears them all down in destroy(); the frame + CAR live for the
// whole loop, transient beat elements sit in sub-containers that are cleared each time round.
export default class CarTConstruct implements MechPanel {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number

  private border?: Phaser.GameObjects.Rectangle
  private content?: Phaser.GameObjects.Container // title/frame/caption — persists across the inner loop
  private beat?: Phaser.GameObjects.Container // CAR + all per-loop animation; wiped every loop
  private caption?: Phaser.GameObjects.Text
  private phaseTag?: Phaser.GameObjects.Text

  // per-loop timeline (reset every loop and on destroy)
  private tweens: Phaser.Tweens.Tween[] = []
  private timers: Phaser.Time.TimerEvent[] = []

  // layout (computed in play from x/y/w/h)
  private mY = 0 // membrane line
  private carX = 0 // CAR construct column
  private tcrX = 0 // native TCR column (contrast beat)
  private expX = 0 // expansion inset column (engage beat)
  private scFvY = 0 // scFv paratope height (extracellular)
  private hingeTopY = 0
  private costimY = 0
  private cd3zY = 0
  private blastStartY = 0
  private blastBindY = 0
  private blastR = 0

  // CAR part handles reused by the engage beat
  private scFvL?: Phaser.GameObjects.Ellipse
  private scFvR?: Phaser.GameObjects.Ellipse
  private scFvBaseXL = 0
  private scFvBaseXR = 0
  private costimBox?: Phaser.GameObjects.Rectangle
  private cd3zBox?: Phaser.GameObjects.Rectangle
  private itams: Phaser.GameObjects.Rectangle[] = []

  // per-beat transient groups (children of `beat`)
  private contrastGroup?: Phaser.GameObjects.Container
  private engageGroup?: Phaser.GameObjects.Container
  private escapeGroup?: Phaser.GameObjects.Container

  // loop schedule (ms from top of loop)
  private static readonly T_CONTRAST = 3400
  private static readonly T_ENGAGE = 6100
  private static readonly T_ESCAPE = 9200
  private static readonly T_LOOP = 11800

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
    this.mY = y + Math.round(h * 0.5)
    this.carX = x + Math.round(w * 0.3)
    this.tcrX = x + Math.round(w * 0.69)
    this.expX = x + Math.round(w * 0.74)
    this.scFvY = this.mY - Math.round(h * 0.2)
    this.hingeTopY = this.scFvY + Math.round(h * 0.05)
    this.costimY = this.mY + Math.round(h * 0.08)
    this.cd3zY = this.mY + Math.round(h * 0.16)
    this.blastR = Math.round(h * 0.062)
    this.blastStartY = y + Math.round(h * 0.11)
    this.blastBindY = this.scFvY - Math.round(h * 0.055) - this.blastR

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
    this.itams = []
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

  // Scale-pop a shape into view (graphics scale about screen origin, so only use this on shapes).
  private pop(o: Phaser.GameObjects.Shape, delay: number, to = 1): void {
    o.setScale(0)
    this.tw({ targets: o, scale: to, duration: 240, delay, ease: 'Back.out' })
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

  // A CD19 antigen nub: a short stalk + head protruding from a blast toward the T-cell (downward).
  private antigenNub(group: Phaser.GameObjects.Container, cx: number, topY: number, len: number): void {
    const stalk = this.scene.add.rectangle(cx, topY, 3, len, PAL.antigen).setOrigin(0.5, 0).setDepth(3)
    const head = this.scene.add.circle(cx, topY + len, 3.6, PAL.antigen).setDepth(3)
    group.add([stalk, head])
  }

  // ------------------------------------------------------------- persistent frame ----
  private drawFrame(c: Phaser.GameObjects.Container): void {
    const { x, y, w, h } = this
    c.add(this.mkText(x + 14, y + 12, 'CAR-T · anti-CD19 construct', 15, PAL.cream))
    this.phaseTag = this.mkText(x + w - 14, y + 12, 'BUILD', 12, PAL.scrub, 1, 0)
    c.add(this.phaseTag)

    // T-cell cytoplasm — a soft scrub-teal body below the membrane
    const cyto = this.scene.add.graphics().setDepth(2)
    cyto.fillStyle(PAL.scrub, 0.08).fillRoundedRect(x + 14, this.mY, w - 28, y + h - 22 - this.mY, 14)
    cyto.fillStyle(PAL.scrub, 0.06).fillRoundedRect(x + 14, this.mY, w - 28, Math.round(h * 0.12), 10)
    c.add(cyto)

    // lipid-bilayer membrane band (two rows of phospholipid heads), à la GeneScape
    const mem = this.scene.add.graphics().setDepth(2)
    const x0 = x + 20
    const x1 = x + w - 20
    mem.fillStyle(PAL.scrub, 0.9)
    for (let px = x0; px <= x1; px += 8) {
      mem.fillCircle(px, this.mY, 2.4)
      mem.fillCircle(px, this.mY + 7, 2.4)
    }
    mem.lineStyle(1, PAL.scrub, 0.5).lineBetween(x0, this.mY + 3.5, x1, this.mY + 3.5)
    c.add(mem)

    c.add(this.mkText(x + 22, this.mY - 8, 'T-CELL SURFACE', 10, PAL.scrub, 0, 1))
    c.add(this.mkText(x + 22, y + h - 22, 'CAR-T cell (cytoplasm)', 10, PAL.muted, 0, 1))
    c.add(this.mkText(x + 22, y + Math.round(h * 0.1), 'extracellular space', 10, PAL.muted, 0, 0.5))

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
    this.itams = []
    this.contrastGroup = undefined
    this.engageGroup = undefined
    this.escapeGroup = undefined

    this.beatBuild()
    this.at(CarTConstruct.T_CONTRAST, () => this.beatContrast())
    this.at(CarTConstruct.T_ENGAGE, () => this.beatEngage())
    this.at(CarTConstruct.T_ESCAPE, () => this.beatEscape())
    this.at(CarTConstruct.T_LOOP, () => this.runSequence())
  }

  // ---- Beat 1: build the CAR outside-in, part by part, each with a label ----
  private beatBuild(): void {
    const beat = this.beat
    if (!beat) return
    this.setPhase('BUILD')
    this.setCaption('Building the CAR: scFv → hinge → transmembrane → 4-1BB → CD3ζ')

    const { carX } = this
    const s = this.scene
    const labX = carX + Math.round(this.w * 0.09) // labels sit to the right of the stalk

    // scFv paratope — two variable domains (VH·VL) in antigen-teal, tips up to grip CD19
    this.scFvBaseXL = carX - 7
    this.scFvBaseXR = carX + 7
    const scFvL = s.add.ellipse(this.scFvBaseXL, this.scFvY, 13, 18, PAL.antigen).setStrokeStyle(1.5, PAL.ink).setAngle(-18).setDepth(4)
    const scFvR = s.add.ellipse(this.scFvBaseXR, this.scFvY, 13, 18, PAL.antigen).setStrokeStyle(1.5, PAL.ink).setAngle(18).setDepth(4)
    this.scFvL = scFvL
    this.scFvR = scFvR
    beat.add([scFvL, scFvR])
    this.pop(scFvL, 0)
    this.pop(scFvR, 60)
    beat.add(this.mkText(labX, this.scFvY, 'scFv (anti-CD19)', 10, PAL.antigen, 0, 0.5))

    // hinge — a slim spacer stalk from the scFv down to the membrane
    const hinge = s.add.rectangle(carX, this.hingeTopY, 3, this.mY - 3 - this.hingeTopY, PAL.muted).setOrigin(0.5, 0).setDepth(3)
    beat.add(hinge)
    this.pop(hinge, 500)
    beat.add(this.mkText(labX, (this.hingeTopY + this.mY) / 2, 'hinge', 10, PAL.muted, 0, 0.5))

    // transmembrane domain — a scrub bar spanning the lipid bilayer
    const tm = s.add.rectangle(carX, this.mY + 3.5, 10, 18, PAL.scrub).setStrokeStyle(1, PAL.ink).setDepth(4)
    beat.add(tm)
    this.pop(tm, 1000)
    beat.add(this.mkText(labX, this.mY + Math.round(this.h * 0.045), 'transmembrane', 10, PAL.scrub, 0, 0.5))

    // 4-1BB costimulatory domain — intracellular, outlined in green (drives activation/persistence)
    const costim = s.add.rectangle(carX, this.costimY, 46, 18, PAL.panelHi).setStrokeStyle(2, PAL.good).setDepth(4)
    this.costimBox = costim
    beat.add(costim)
    this.pop(costim, 1500)
    beat.add(this.mkText(labX, this.costimY, '4-1BB costim', 10, PAL.good, 0, 0.5))

    // CD3ζ signalling tail — box with three ITAM ticks that will phosphorylate (flash) on engagement
    const cd3z = s.add.rectangle(carX, this.cd3zY, 46, 30, PAL.panelHi).setStrokeStyle(2, PAL.scrub).setDepth(4)
    this.cd3zBox = cd3z
    beat.add(cd3z)
    this.pop(cd3z, 2000)
    for (let i = 0; i < 3; i++) {
      const tick = s.add.rectangle(carX, this.cd3zY - 8 + i * 8, 26, 3, PAL.muted).setDepth(5)
      this.itams.push(tick)
      beat.add(tick)
      this.pop(tick, 2150 + i * 90)
    }
    beat.add(this.mkText(labX, this.cd3zY, 'CD3ζ (ITAMs)', 10, PAL.scrub, 0, 0.5))
  }

  // ---- Beat 2: contrast — native TCR needs peptide on MHC; the CAR grips CD19 directly ----
  private beatContrast(): void {
    const beat = this.beat
    if (!beat) return
    this.setPhase('MHC-INDEPENDENT')
    this.setCaption('The CAR sees CD19 directly — no MHC needed')

    const g = this.scene.add.container(0, 0)
    this.contrastGroup = g
    beat.add(g)
    const s = this.scene
    const { tcrX } = this

    // --- native TCR side (right): an antigen-presenting/tumour cell shows peptide in an MHC groove ---
    const apcY = this.scFvY - Math.round(this.h * 0.08)
    const apc = s.add.rectangle(tcrX, apcY - 6, 128, 12, PAL.tumor, 0.85).setStrokeStyle(1, PAL.ink).setDepth(3)
    g.add(apc)
    g.add(this.mkText(tcrX, apcY - 16, 'tumour / APC', 10, PAL.tumor, 0.5, 1))
    // MHC platform + a processed peptide sitting in its groove
    const mhc = s.add.rectangle(tcrX, apcY + 6, 30, 9, PAL.panelHi).setStrokeStyle(2, PAL.line).setDepth(4)
    const peptide = s.add.circle(tcrX, apcY + 4, 3.6, PAL.antigen).setDepth(5)
    g.add([mhc, peptide])
    g.add(this.mkText(tcrX + 22, apcY + 6, 'peptide–MHC', 10, PAL.muted, 0, 0.5))

    // the TCR itself — two chains rising from the membrane to read the peptide-MHC
    const tcr = s.add.graphics().setDepth(3)
    tcr.lineStyle(3, PAL.scrub, 1)
    tcr.lineBetween(tcrX - 8, this.mY, tcrX, apcY + 16)
    tcr.lineBetween(tcrX + 8, this.mY, tcrX, apcY + 16)
    g.add(tcr)
    g.add(this.mkText(tcrX, this.mY + 10, 'native TCR — needs MHC', 10, PAL.scrub, 0.5, 0))

    // the CAR side (left): a free CD19 molecule the scFv grabs with no presentation at all
    const cd19 = s.add.circle(this.carX, this.scFvY - Math.round(this.h * 0.055), 5, PAL.antigen).setStrokeStyle(1, PAL.ink).setDepth(6)
    g.add(cd19)
    g.add(this.mkText(this.carX, this.scFvY - Math.round(this.h * 0.11), 'CD19 — grabbed directly', 10, PAL.antigen, 0.5, 1))

    g.setAlpha(0)
    this.tw({ targets: g, alpha: 1, duration: 300 })
    // gentle "reading" bob of the peptide against the TCR
    this.tw({ targets: [mhc, peptide], y: '+=2', duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
  }

  // ---- Beat 3: engage — CD19+ blast binds → activation → expansion + CRS → lysis ----
  private beatEngage(): void {
    const beat = this.beat
    if (!beat) return
    this.setPhase('ENGAGE · CRS')
    this.setCaption('CD19+ blast binds the scFv — the CAR-T cell activates')

    // clear the contrast comparison
    if (this.contrastGroup) this.tw({ targets: this.contrastGroup, alpha: 0, duration: 350 })

    const g = this.scene.add.container(0, 0)
    this.engageGroup = g
    beat.add(g)
    const s = this.scene
    const { carX, blastR } = this

    // the CD19+ B-ALL blast drifts down toward the scFv, studded with CD19 antigen
    const blast = s.add.circle(carX, this.blastStartY, blastR, PAL.tumor, 0.92).setStrokeStyle(2, PAL.cream, 0.4).setDepth(6)
    g.add(blast)
    const label = this.mkText(carX, this.blastStartY - blastR - 4, 'CD19+ blast (B-ALL)', 10, PAL.tumor, 0.5, 1)
    g.add(label)
    // antigen nubs around the lower rim; the centre nub is the one the scFv will clamp
    const nubs = s.add.container(0, 0)
    g.add(nubs)
    for (let i = -2; i <= 2; i++) {
      this.antigenNub(nubs, carX + i * 11, this.blastStartY + blastR - 4, 8)
    }
    // blast/label carry absolute y; the nub container carries a relative offset (its children hold
    // absolute coords), so it travels the same delta from 0.
    this.tw({ targets: blast, y: this.blastBindY, duration: 1200, delay: 200, ease: 'Sine.inOut' })
    this.tw({ targets: label, y: this.blastBindY - blastR - 4, duration: 1200, delay: 200, ease: 'Sine.inOut' })
    this.tw({ targets: nubs, y: this.blastBindY - this.blastStartY, duration: 1200, delay: 200, ease: 'Sine.inOut' })

    // BIND — scFv clamps shut on CD19, then fire CD3ζ
    this.at(1400, () => {
      if (this.scFvL && this.scFvR) {
        this.beat?.bringToTop(this.scFvL)
        this.beat?.bringToTop(this.scFvR)
        this.tw({ targets: this.scFvL, x: this.scFvBaseXL + 4, angle: -6, duration: 220, yoyo: false })
        this.tw({ targets: this.scFvR, x: this.scFvBaseXR - 4, angle: 6, duration: 220, yoyo: false })
      }
      // synapse flash
      const ring = s.add.circle(carX, this.scFvY, blastR * 0.5, PAL.good, 0.5).setDepth(7)
      g.add(ring)
      this.tw({ targets: ring, scale: 2.4, alpha: 0, duration: 600, ease: 'Cubic.out' })

      // green activation pulse travels down the tail
      const pulse = s.add.circle(carX, this.scFvY, 5, PAL.good, 0.95).setDepth(7)
      g.add(pulse)
      this.tw({ targets: pulse, y: this.cd3zY, alpha: { from: 1, to: 0.2 }, duration: 650, ease: 'Sine.in' })
    })

    // CD3ζ phosphorylation: ITAM ticks + costim glow green
    this.at(2050, () => {
      for (const tick of this.itams) {
        tick.setFillStyle(PAL.good)
        this.tw({ targets: tick, alpha: { from: 0.5, to: 1 }, duration: 380, yoyo: true, repeat: -1 })
      }
      if (this.cd3zBox) this.tw({ targets: this.cd3zBox, scale: { from: 1, to: 1.08 }, duration: 320, yoyo: true, repeat: 2 })
      if (this.costimBox) {
        this.costimBox.setFillStyle(PAL.good, 0.22)
        this.tw({ targets: this.costimBox, alpha: { from: 1, to: 0.6 }, duration: 500, yoyo: true, repeat: -1 })
      }
      this.setCaption('CD3ζ fires → the CAR-T expands in vivo, releasing cytokines (CRS)')
    })

    // in-vivo expansion inset (1 → 2 → 4) — a "living drug"
    this.expansionInset(g)

    // cytokine haze (CRS) + an IL-6 → tocilizumab aside
    this.at(2200, () => this.crsHaze(g))

    // the bound CD19+ blast is lysed — shrinks and fades
    this.at(2700, () => {
      this.tw({ targets: blast, alpha: 0, scale: 0.3, duration: 700, ease: 'Cubic.in' }) // scales about its own centre
      this.tw({ targets: [nubs, label], alpha: 0, duration: 500 })
    })
  }

  // A small labelled inset where one CAR-T cell doubles to several (in-vivo expansion).
  private expansionInset(g: Phaser.GameObjects.Container): void {
    const s = this.scene
    const cx = this.expX
    const cy = this.mY + Math.round(this.h * 0.11)
    const r = Math.max(6, Math.round(this.h * 0.02))
    g.add(this.mkText(cx, cy - Math.round(this.h * 0.12), 'expands in vivo\n(living drug)', 10, PAL.good, 0.5, 0.5).setAlign('center'))

    const makeCell = (px: number, py: number): Phaser.GameObjects.Container => {
      const cell = s.add.circle(px, py, r, PAL.scrub, 0.9).setStrokeStyle(1.5, PAL.antigen, 0.7).setDepth(5)
      const nub = s.add.circle(px, py - r, 2.4, PAL.antigen).setDepth(5)
      const holder = s.add.container(0, 0, [cell, nub])
      g.add(holder)
      return holder
    }

    const spread = Math.round(this.w * 0.07)
    const gen1 = makeCell(cx, cy)
    gen1.setScale(0)
    this.tw({ targets: gen1, scale: 1, duration: 300, delay: 0, ease: 'Back.out' })

    this.at(600, () => {
      this.tw({ targets: gen1, scale: { from: 1, to: 1.25 }, duration: 160, yoyo: true })
      const a = makeCell(cx - spread * 0.5, cy + Math.round(this.h * 0.05))
      const b = makeCell(cx + spread * 0.5, cy + Math.round(this.h * 0.05))
      for (const cc of [a, b]) {
        cc.setScale(0.3)
        this.tw({ targets: cc, scale: 1, duration: 300, ease: 'Back.out' })
      }
      this.at(600, () => {
        for (let i = 0; i < 4; i++) {
          const c4 = makeCell(cx - spread + (i / 3) * spread * 2, cy + Math.round(this.h * 0.11))
          c4.setScale(0.25)
          this.tw({ targets: c4, scale: 0.78, duration: 300, delay: i * 60, ease: 'Back.out' })
        }
      })
    })
  }

  // Amber cytokine motes + a soft haze = cytokine release syndrome; with the clinical aside.
  private crsHaze(g: Phaser.GameObjects.Container): void {
    const s = this.scene
    const cx = (this.carX + this.expX) / 2
    const hazeY = this.mY - Math.round(this.h * 0.02)
    const haze = s.add.ellipse(cx, hazeY, Math.round(this.w * 0.5), Math.round(this.h * 0.4), PAL.warn, 0.05).setDepth(2)
    g.add(haze)
    this.tw({ targets: haze, alpha: { from: 0.03, to: 0.1 }, scale: { from: 0.9, to: 1.05 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' })

    g.add(this.mkText(cx, this.scFvY - Math.round(this.h * 0.04), 'cytokines → CRS', 10, PAL.warn, 0.5, 1))
    g.add(this.mkText(cx, this.scFvY - Math.round(this.h * 0.005), 'IL-6 ↑ · tocilizumab', 9, PAL.muted, 0.5, 1))

    // emit a few waves of drifting motes
    for (let wv = 0; wv < 6; wv++) {
      this.at(wv * 320, () => {
        for (let k = 0; k < 2; k++) {
          const ox = cx + Phaser.Math.Between(-Math.round(this.w * 0.16), Math.round(this.w * 0.16))
          const oy = hazeY + Phaser.Math.Between(-8, 16)
          const mote = s.add.circle(ox, oy, Phaser.Math.Between(2, 4), PAL.warn, 0.85).setDepth(6)
          g.add(mote)
          this.tw({
            targets: mote,
            y: oy - Phaser.Math.Between(24, 44),
            x: ox + Phaser.Math.Between(-14, 14),
            alpha: 0,
            scale: 0.4,
            duration: 1100,
            ease: 'Sine.out',
          })
        }
      })
    }
  }

  // ---- Beat 4: escape — a CD19-negative blast the CAR cannot grip ----
  private beatEscape(): void {
    const beat = this.beat
    if (!beat) return
    this.setPhase('ANTIGEN ESCAPE')
    this.setCaption('A CD19-negative blast drifts in — no antigen for the scFv to grab')

    // wind down the engagement (haze, motes, expansion) so escape reads cleanly
    if (this.engageGroup) this.tw({ targets: this.engageGroup, alpha: 0, duration: 500 })
    // relax the scFv clamp back open
    if (this.scFvL && this.scFvR) {
      this.tw({ targets: this.scFvL, x: this.scFvBaseXL, angle: -18, duration: 400 })
      this.tw({ targets: this.scFvR, x: this.scFvBaseXR, angle: 18, duration: 400 })
    }

    const g = this.scene.add.container(0, 0)
    this.escapeGroup = g
    beat.add(g)
    const s = this.scene
    const { carX, blastR } = this

    // dim-magenta blast, NO antigen nubs — it enters from the upper right
    const startX = carX + Math.round(this.w * 0.24)
    const blast = s.add.circle(startX, this.blastStartY, blastR, PAL.tumorLo, 0.95).setStrokeStyle(2, PAL.cream, 0.3).setDepth(6)
    g.add(blast)
    const label = this.mkText(startX, this.blastStartY - blastR - 4, 'CD19-negative blast', 10, PAL.tumorLo, 0.5, 1)
    g.add(label)

    // drift toward the CAR
    this.tw({ targets: blast, x: carX, y: this.blastBindY, duration: 1400, delay: 200, ease: 'Sine.inOut' })
    this.tw({ targets: label, x: carX, y: this.blastBindY - blastR - 4, duration: 1400, delay: 200, ease: 'Sine.inOut' })

    // the CAR reaches up hopefully…
    this.at(1200, () => {
      if (this.scFvL && this.scFvR) {
        this.tw({ targets: [this.scFvL, this.scFvR], y: this.scFvY - Math.round(this.h * 0.03), duration: 300, yoyo: true, repeat: 1, ease: 'Sine.inOut' })
      }
      // a "no grip" mark at the synapse
      const miss = this.mkText(carX, this.scFvY - Math.round(this.h * 0.02), '✕ no CD19', 10, PAL.tumorLo, 0.5, 1).setDepth(7)
      miss.setAlpha(0)
      g.add(miss)
      this.tw({ targets: miss, alpha: 1, duration: 260 })
    })

    // …but cannot bind: the blast survives and drifts off, intact
    this.at(1800, () => {
      this.setCaption('CD19-negative escape → antigen-loss relapse')
      this.tw({ targets: blast, x: this.x + this.w + blastR, y: this.blastStartY, duration: 1800, ease: 'Sine.in' })
      this.tw({ targets: label, x: this.x + this.w + blastR, y: this.blastStartY - blastR - 4, duration: 1800, ease: 'Sine.in' })
      this.tw({ targets: blast, scale: { from: 1, to: 1.06 }, duration: 700, yoyo: true, repeat: -1 })
    })
  }
}
