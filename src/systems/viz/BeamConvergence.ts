import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL — external-beam radiotherapy / cross-fire (Case 7, locally advanced pancreas).
// Looping animation:
//  1) an abdominal cross-section (torso silhouette, anterior up) with a central magenta TUMOUR at the
//     isocentre and two labelled organs-at-risk — the spinal cord (posterior) and a kidney (lateral).
//  2) five collimated amber BEAMS enter from different gantry angles, all aimed at the isocentre. They
//     fire in sequence, then all together. Two of the five happen to pass THROUGH an OAR.
//  3) any SINGLE beam deposits only a faint dose along its path, so an OAR it grazes glows softly green
//     and stays "within tolerance"; but every beam SUMS at the isocentre, so the tumour accumulates a
//     bright ablative dose. A dose read-out shows Tumour = high, each OAR under its tolerance line.
//  4) FRACTIONATION + HYPOXIA beat: the tumour has a dark central HYPOXIC core that survives the first
//     round (no oxygen to "fix" the DNA damage — radioresistant). Over daily fractions normal tissue
//     repairs and the core REOXYGENATES (brightens) until a later fraction can ablate it.
//
// Self-contained: owns every object/tween/timer and tears them all down in destroy() (and at the top of
// play()); nothing leaks when the host swaps panels or hits "replay".

interface DoseBar {
  fill: Phaser.GameObjects.Rectangle
  txt: Phaser.GameObjects.Text
  gy: number
}

interface Beam {
  angle: number // radians, screen space (y-down); the beam is the full chord through the isocentre
  grazes: 'cord' | 'kidney' | null
  band: Phaser.GameObjects.Graphics
  src: Phaser.GameObjects.Rectangle
}

const MAX_GY = 60 // dose read-out axis (Gy)

export default class BeamConvergence implements MechPanel {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number
  private frame?: Phaser.GameObjects.Rectangle
  private content?: Phaser.GameObjects.Container
  private tws: Phaser.Tweens.Tween[] = []
  private timers: Phaser.Time.TimerEvent[] = []

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
    this.scene = scene
    this.x = x
    this.y = y
    this.w = w
    this.h = h
    this.buildFrame()
  }

  // ---- lifecycle ----------------------------------------------------------
  private buildFrame(): void {
    this.frame = this.scene.add.rectangle(this.x, this.y, this.w, this.h, PAL.ink).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(1)
  }

  private clearAnim(): void {
    for (const t of this.tws) t.stop()
    this.tws.length = 0
    for (const e of this.timers) e.remove(false)
    this.timers.length = 0
    this.content?.destroy()
    this.content = undefined
  }

  destroy(): void {
    this.clearAnim()
    this.frame?.destroy()
    this.frame = undefined
  }

  // ---- small tracked wrappers so nothing outlives the panel ----------------
  private tw(cfg: Phaser.Types.Tweens.TweenBuilderConfig): Phaser.Tweens.Tween {
    const t = this.scene.tweens.add(cfg)
    this.tws.push(t)
    return t
  }

  private at(ms: number, cb: () => void): void {
    this.timers.push(this.scene.time.delayedCall(ms, cb))
  }

  private lerpColor(a: number, b: number, t: number): number {
    const ar = (a >> 16) & 255,
      ag = (a >> 8) & 255,
      ab = a & 255
    const r = Math.round(ar + (((b >> 16) & 255) - ar) * t)
    const g = Math.round(ag + (((b >> 8) & 255) - ag) * t)
    const bl = Math.round(ab + ((b & 255) - ab) * t)
    return (r << 16) | (g << 8) | bl
  }

  // ---- the show -----------------------------------------------------------
  play(): void {
    this.clearAnim()
    if (!this.frame) this.buildFrame()
    const s = this.scene
    const c = s.add.container(0, 0).setDepth(3)
    this.content = c
    const { x, y, w, h } = this

    // title + teaching caption (fixed chrome)
    c.add(s.add.text(x + 14, y + 12, 'External-beam radiotherapy · cross-fire', { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream) }).setDepth(26))
    c.add(s.add.text(x + w - 14, y + 12, 'locally advanced pancreas', { fontFamily: FONT, fontSize: '11px', color: css(PAL.warn) }).setOrigin(1, 0).setDepth(26))
    const caption = s.add
      .text(x + w / 2, y + h - 10, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), align: 'center', wordWrap: { width: w - 40 } })
      .setOrigin(0.5, 1)
      .setDepth(26)
    c.add(caption)

    // ---- geometry -----------------------------------------------------------
    const ax = x + 14
    const ayTop = y + 30
    const ah = h - 30 - 26
    const bcx = ax + (w - 28) * 0.37 // isocentre x (torso centred left of the read-out)
    const bcy = ayTop + ah * 0.52 // isocentre y
    const R = Math.min((w - 28) * 0.27, ah * 0.46)
    const rx = R * 1.12 // torso is wider L–R than A–P at the abdomen
    const ry = R * 0.92
    const rT = R * 0.28 // tumour radius
    const rC = rT * 0.52 // hypoxic core radius

    const cord = { x: bcx, y: bcy + ry * 0.6 } // posterior, on the vertical beam
    const kidney = { x: bcx - rx * 0.58, y: bcy + ry * 0.42 } // lateral, on the ~150° beam

    // ---- body cross-section (dark field + rounded torso + faint spine) ------
    const field = s.add.graphics().setDepth(9)
    field.fillStyle(0x05070a, 1).fillRect(ax, ayTop, bcx + rx + (w - 28) * 0.02 - ax, ah)
    c.add(field)
    const body = s.add.graphics().setDepth(10)
    body.fillStyle(0x1b2532, 1).fillEllipse(bcx, bcy, rx * 2, ry * 2)
    body.lineStyle(1.5, PAL.line, 0.6).strokeEllipse(bcx, bcy, rx * 2, ry * 2)
    body.fillStyle(PAL.muted, 0.1).fillEllipse(bcx, bcy - ry * 0.02, rx * 1.72, ry * 1.72) // soft inner tissue
    c.add(body)
    // orientation key on the right flank — clear of the top-centre tumour label and the bottom-centre cord label
    c.add(s.add.text(bcx + rx * 0.52, bcy - ry * 0.72, 'anterior', { fontFamily: FONT, fontSize: '9px', color: css(PAL.muted) }).setOrigin(0.5, 0.5).setDepth(11))
    c.add(s.add.text(bcx + rx * 0.52, bcy + ry * 0.72, 'posterior', { fontFamily: FONT, fontSize: '9px', color: css(PAL.muted) }).setOrigin(0.5, 0.5).setDepth(11))

    // ---- beams (full chord through the isocentre) ---------------------------
    const a2 = Math.atan2(kidney.y - bcy, kidney.x - bcx) // beam that threads the kidney
    const beams: Beam[] = [
      this.makeBeam(c, bcx, bcy, rx, ry, R, (15 * Math.PI) / 180, null),
      this.makeBeam(c, bcx, bcy, rx, ry, R, (55 * Math.PI) / 180, null),
      this.makeBeam(c, bcx, bcy, rx, ry, R, Math.PI / 2, 'cord'), // vertical — grazes the cord
      this.makeBeam(c, bcx, bcy, rx, ry, R, (120 * Math.PI) / 180, null),
      this.makeBeam(c, bcx, bcy, rx, ry, R, a2, 'kidney'),
    ]

    // ---- isocentre accumulated-dose glow + peak flash -----------------------
    const dose = s.add.graphics().setDepth(18).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0)
    dose.fillStyle(PAL.warn, 0.16).fillCircle(bcx, bcy, rT * 2.3)
    dose.fillStyle(PAL.warn, 0.3).fillCircle(bcx, bcy, rT * 1.5)
    dose.fillStyle(0xfff2c8, 0.5).fillCircle(bcx, bcy, rT * 0.9)
    c.add(dose)
    const flash = s.add.circle(bcx, bcy, rT * 1.35, 0xfff6de).setDepth(20).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0)
    c.add(flash)

    // ---- tumour: viable magenta shell + dark hypoxic core -------------------
    const tumour = s.add.circle(bcx, bcy, rT, PAL.tumor, 0.92).setStrokeStyle(2, 0xe07fce, 0.9).setDepth(16)
    const ash = s.add.circle(bcx, bcy, rT, 0x4a4550, 0.9).setDepth(16).setAlpha(0) // necrotic overlay (rim kill)
    const coreDark = 0x3d1730
    const core = s.add.circle(bcx, bcy, rC, coreDark, 1).setStrokeStyle(1, 0x6a2f57, 0.9).setDepth(16)
    const coreAsh = s.add.circle(bcx, bcy, rC, 0x4a4550, 0.95).setDepth(17).setAlpha(0) // core kill
    c.add([tumour, ash, core, coreAsh])
    this.tw({ targets: tumour, alpha: { from: 0.92, to: 0.7 }, duration: 1100, yoyo: true, repeat: -1 })

    // ---- organs-at-risk (anatomical glyph + soft green tolerance glow) ------
    const cordGlow = s.add.circle(cord.x, cord.y, R * 0.16, PAL.good, 0.9).setDepth(21).setAlpha(0)
    const cordRing = s.add.circle(cord.x, cord.y, R * 0.13, 0x0d141c, 1).setStrokeStyle(2.5, 0x8fa0b0, 0.85).setDepth(22)
    const cordDot = s.add.circle(cord.x, cord.y, R * 0.055, 0xcbd6df, 1).setDepth(22)
    c.add([cordGlow, cordRing, cordDot])
    const kidGlow = s.add.circle(kidney.x, kidney.y, R * 0.19, PAL.good, 0.9).setDepth(21).setAlpha(0)
    const kid = s.add.ellipse(kidney.x, kidney.y, R * 0.34, R * 0.24, 0x8a6f5f, 1).setStrokeStyle(2, 0xb99a86, 0.85).setDepth(22)
    c.add([kidGlow, kid])

    // ---- leader-line labels -------------------------------------------------
    this.label(c, bcx, ayTop + 2, bcx, bcy - rT, 'Tumour · isocentre', PAL.tumor, 0.5, 0)
    this.label(c, cord.x, y + h - 30, cord.x, cord.y + R * 0.13, 'Spinal cord (OAR)', PAL.good, 0.5, 1)
    this.label(c, ax, kidney.y, kidney.x - R * 0.17, kidney.y, 'Kidney (OAR)', PAL.good, 0, 0.5)

    // ---- dose read-out (right column) ---------------------------------------
    const rox = bcx + rx + (w - 28) * 0.05
    const rw = ax + (w - 28) - rox
    const baseY = ayTop + ah * 0.72
    const barMaxH = ah * 0.5
    c.add(s.add.text(rox, ayTop + ah * 0.12, 'DOSE  (Gy)', { fontFamily: FONT, fontSize: '11px', color: css(PAL.cream) }).setDepth(24))
    const tumBar = this.makeBar(c, rox + rw * 0.2, baseY, barMaxH, 'Tumour', PAL.warn, null)
    const cordBar = this.makeBar(c, rox + rw * 0.5, baseY, barMaxH, 'Cord', PAL.good, 45)
    const kidBar = this.makeBar(c, rox + rw * 0.8, baseY, barMaxH, 'Kidney', PAL.good, 18)
    const okNote = s.add.text(rox, baseY + 34, '', { fontFamily: FONT, fontSize: '10px', color: css(PAL.good), align: 'left', wordWrap: { width: rw } }).setDepth(24).setAlpha(0)
    c.add(okNote)

    // ---- timeline -----------------------------------------------------------
    c.setAlpha(0)
    this.tw({ targets: c, alpha: 1, duration: 280 })
    caption.setText('Many angles cross-fire: high dose to the tumour, low dose through any one organ')

    const fire = (b: Beam, tumTo: number): void => {
      this.tw({ targets: b.band, alpha: { from: 0, to: 0.16 }, duration: 260 })
      this.tw({ targets: b.src, scale: { from: 0.2, to: 1 }, alpha: { from: 0.3, to: 0.9 }, duration: 220, ease: 'Back.out' })
      this.setBar(tumBar, tumTo, 260)
      this.tw({ targets: dose, alpha: Math.min(0.55, dose.alpha + 0.11), duration: 260 })
      if (b.grazes === 'cord') {
        this.pulse(cordGlow, 0.4)
        this.setBar(cordBar, 12, 300)
      } else if (b.grazes === 'kidney') {
        this.pulse(kidGlow, 0.4)
        this.setBar(kidBar, 11, 300)
      }
    }

    // sequential beams
    const seqStart = 620
    const seqStep = 520
    beams.forEach((b, i) => this.at(seqStart + i * seqStep, () => fire(b, (i + 1) * 5)))

    // all together — isocentre goes ablative, OARs stay under tolerance
    const together = seqStart + beams.length * seqStep + 160
    this.at(together, () => {
      for (const b of beams) this.tw({ targets: b.band, alpha: 0.24, duration: 320 })
      this.tw({ targets: dose, alpha: 1, duration: 420 })
      this.flashPulse(flash, 0.85)
      this.setBar(tumBar, 54, 520)
      this.setBar(cordBar, 20, 520)
      okNote.setAlpha(1).setText('Cord 20 < 45  ✓   Kidney 11 < 18  ✓')
    })

    // first fraction ablates the well-oxygenated rim; the hypoxic core survives
    const round1 = together + 1050
    this.at(round1, () => {
      this.tw({ targets: ash, alpha: 0.85, duration: 700 })
      this.tw({ targets: tumour, alpha: 0.15, duration: 700 })
      caption.setText('Fractionation spares normal tissue; the hypoxic core is radioresistant and resists the first round')
    })

    // daily fractions: normal tissue repairs, the core reoxygenates (brightens)
    const oxTo = 0xd95cc0
    const fracStart = round1 + 950
    for (let d = 0; d < 3; d++) {
      this.at(fracStart + d * 900, () => {
        caption.setText(`Day ${d + 1} — normal tissue repairs and the hypoxic core reoxygenates`)
        this.pulse(cordGlow, 0.32)
        this.pulse(kidGlow, 0.32)
        for (const b of beams) this.tw({ targets: b.band, alpha: { from: 0.24, to: 0.3 }, duration: 220, yoyo: true })
        const t0 = d / 3
        const t1 = (d + 1) / 3
        const proxy = { v: t0 }
        this.tw({ targets: proxy, v: t1, duration: 700, onUpdate: () => core.setFillStyle(this.lerpColor(coreDark, oxTo, proxy.v), 1) })
      })
    }

    // reoxygenated core is now killable — a later fraction ablates it
    const round2 = fracStart + 3 * 900 + 200
    this.at(round2, () => {
      caption.setText('Reoxygenated core is now radiosensitive — the next fraction ablates it')
      this.flashPulse(flash, 0.7)
      this.tw({ targets: dose, alpha: { from: 1, to: 0.6 }, duration: 400, yoyo: true })
      this.tw({ targets: coreAsh, alpha: 0.9, duration: 700 })
      this.tw({ targets: core, alpha: 0.2, duration: 700 })
    })

    // hold, then loop cleanly
    this.at(round2 + 1500, () => this.play())
  }

  // ---- builders -----------------------------------------------------------
  private makeBeam(
    c: Phaser.GameObjects.Container,
    bcx: number,
    bcy: number,
    rx: number,
    ry: number,
    R: number,
    angle: number,
    grazes: 'cord' | 'kidney' | null,
  ): Beam {
    const s = this.scene
    const dx = Math.cos(angle)
    const dy = Math.sin(angle)
    const t = 1 / Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2) // half-chord to the ellipse edge
    const hw = R * 0.066 // collimated field half-width (thin so anatomy reads through the cross-fire)
    const px = -dy * hw
    const py = dx * hw
    const p1x = bcx + dx * t,
      p1y = bcy + dy * t
    const p2x = bcx - dx * t,
      p2y = bcy - dy * t
    const band = s.add.graphics().setDepth(12).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0)
    band.fillStyle(PAL.warn, 1)
    band.fillPoints(
      [
        { x: p1x + px, y: p1y + py },
        { x: p1x - px, y: p1y - py },
        { x: p2x - px, y: p2y - py },
        { x: p2x + px, y: p2y + py },
      ],
      true,
    )
    // gantry source marker just outside the entry edge
    const src = s.add
      .rectangle(bcx + dx * (t + R * 0.05), bcy + dy * (t + R * 0.05), R * 0.24, R * 0.07, PAL.warn, 0.9)
      .setRotation(angle)
      .setDepth(13)
      .setAlpha(0.3)
    c.add([band, src])
    return { angle, grazes, band, src }
  }

  private makeBar(c: Phaser.GameObjects.Container, cx: number, baseY: number, maxH: number, label: string, color: number, tolGy: number | null): DoseBar {
    const s = this.scene
    const bw = 22
    c.add(s.add.rectangle(cx, baseY, bw, maxH, PAL.panelHi, 0.5).setOrigin(0.5, 1).setDepth(23))
    const fill = s.add.rectangle(cx, baseY, bw, maxH, color, 0.95).setOrigin(0.5, 1).setDepth(23).setScale(1, 0)
    c.add(fill)
    if (tolGy !== null) {
      const ty = baseY - (tolGy / MAX_GY) * maxH
      const tick = s.add.graphics().setDepth(24)
      tick.lineStyle(1.5, PAL.bad, 0.85)
      for (let dxp = -bw / 2 - 3; dxp < bw / 2 + 3; dxp += 5) tick.lineBetween(cx + dxp, ty, cx + dxp + 3, ty)
      c.add(tick)
      c.add(s.add.text(cx + bw / 2 + 5, ty, `tol ${tolGy}`, { fontFamily: FONT, fontSize: '9px', color: css(PAL.bad) }).setOrigin(0, 0.5).setDepth(24))
    }
    const txt = s.add.text(cx, baseY + 4, '0', { fontFamily: FONT, fontSize: '11px', color: css(PAL.cream) }).setOrigin(0.5, 0).setDepth(24)
    c.add(txt)
    c.add(s.add.text(cx, baseY + 18, label, { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setOrigin(0.5, 0).setDepth(24))
    return { fill, txt, gy: 0 }
  }

  private setBar(bar: DoseBar, toGy: number, dur: number): void {
    const proxy = { gy: bar.gy }
    bar.gy = toGy
    this.tw({
      targets: proxy,
      gy: toGy,
      duration: dur,
      ease: 'Cubic.out',
      onUpdate: () => {
        bar.fill.setScale(1, Math.min(1, proxy.gy / MAX_GY))
        bar.txt.setText(String(Math.round(proxy.gy)))
      },
    })
  }

  private pulse(g: Phaser.GameObjects.Arc, to: number): void {
    this.tw({ targets: g, alpha: { from: 0, to }, duration: 260, yoyo: true, hold: 260, repeat: 1 })
  }

  private flashPulse(g: Phaser.GameObjects.Arc, to: number): void {
    this.tw({ targets: g, alpha: { from: 0, to }, duration: 200, yoyo: true, ease: 'Quad.out' })
  }

  private label(c: Phaser.GameObjects.Container, tx: number, ty: number, fromX: number, fromY: number, text: string, color: number, ox: number, oy: number): void {
    const s = this.scene
    const lead = s.add.graphics().setDepth(24)
    lead.lineStyle(1, color, 0.55).lineBetween(fromX, fromY, tx, ty + (oy === 1 ? -2 : oy === 0 ? 12 : 0))
    c.add(lead)
    c.add(s.add.text(tx, ty, text, { fontFamily: FONT, fontSize: '11px', color: css(color) }).setOrigin(ox, oy).setDepth(24))
  }
}
