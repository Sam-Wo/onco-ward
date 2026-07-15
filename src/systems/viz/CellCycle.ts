import Phaser from 'phaser'
import { PAL, css, FONT } from '../../config'
import type { MechPanel } from './types'

// MECHANISM PANEL — cytotoxic chemotherapy / the cell cycle (Case 4, colorectal / FOLFOX).
// Looping animation of an S-phase-specific antimetabolite (5-FU):
//   • a circular G1 → S → G2 → M wheel (S-phase amber & most prominent), with arc labels;
//   • small cells (tumour = magenta, healthy marrow/gut = green) orbiting clockwise at slightly
//     different speeds — each GLOWS amber while crossing the S arc (synthesising DNA = vulnerable);
//   • a periodic DRUG PULSE sweeps the wheel: cells that are in S at that instant are killed
//     (flash amber → shrink/fade), cells in other phases survive — and a healthy cell caught in S
//     dies too (dose-limiting collateral: myelosuppression / mucositis);
//   • over later pulses a surviving tumour cell grows P-glycoprotein efflux pumps that visibly
//     EJECT the drug, so it survives the next pulse = acquired resistance.
// Teaching: phase-specificity, therapeutic-window collateral on fast-turnover tissue, efflux resistance.

type CellState = 'alive' | 'dying' | 'dead'

interface Cell {
  cont: Phaser.GameObjects.Container
  halo: Phaser.GameObjects.Arc
  body: Phaser.GameObjects.Arc
  pumps: Phaser.GameObjects.Container
  color: number
  kind: 'tumor' | 'healthy'
  u: number // phase position around the wheel, 0..1
  speed: number // du per ms
  rOff: number // radial offset within the band
  resistant: boolean
  state: CellState
  deathT: number
  deadUntil: number
}

const DEG = Math.PI / 180
const PULSE_PERIOD = 4200 // ms between drug pulses (first fires after this delay → intro time)
const WAVE_LAND = 360 // ms after a pulse starts before the wave reaches the ring and kills
const DEATH_MS = 340 // shrink/fade duration for a killed cell
const DEAD_MS = 1500 // pause before the tissue repopulates (a fresh, drug-sensitive cell returns)
const MAX_RESISTANT = 2

// Pump glyph offsets around a cell (local angle in degrees) — reused for the eject direction.
const PUMP_ANGLES = [-58, 62, 178]

export default class CellCycle implements MechPanel {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number

  private frame?: Phaser.GameObjects.Rectangle
  private content?: Phaser.GameObjects.Container
  private tweensArr: Phaser.Tweens.Tween[] = []
  private timers: Phaser.Time.TimerEvent[] = []
  private cells: Cell[] = []
  private running = false

  // geometry (computed in play, from x/y/w/h)
  private cx = 0
  private cy = 0
  private ringR = 0
  private band = 0
  private cellR = 0
  private bounds: number[] = [] // cumulative phase boundaries, length 5
  private sIdx = 1 // index of the S phase

  private caption?: Phaser.GameObjects.Text
  private resNote?: Phaser.GameObjects.Text
  private sGlow?: Phaser.GameObjects.Graphics
  private pulseCount = 0
  private resistantCount = 0

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, h: number) {
    this.scene = scene
    this.x = x
    this.y = y
    this.w = w
    this.h = h
    this.drawFrame()
  }

  private drawFrame(): void {
    if (this.frame && this.frame.active) return
    this.frame = this.scene.add.rectangle(this.x, this.y, this.w, this.h, PAL.ink).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(1)
  }

  // ---- lifecycle -----------------------------------------------------------
  play(): void {
    this.teardownContent()
    this.drawFrame()

    const s = this.scene
    const c = s.add.container(0, 0).setDepth(3)
    this.content = c
    this.pulseCount = 0
    this.resistantCount = 0

    // geometry: title band at the top, caption at the bottom, wheel centred in between.
    const bandTop = this.y + 30
    const bandBot = this.y + this.h - 30
    this.cx = this.x + this.w / 2
    this.cy = (bandTop + bandBot) / 2
    const avail = Math.min((bandBot - bandTop) / 2, this.w / 2 - 20)
    this.ringR = avail - 30
    this.band = Phaser.Math.Clamp(this.ringR * 0.22, 16, 30)
    this.cellR = Math.max(4.5, this.band * 0.34)

    // phase arcs, clockwise from 12 o'clock. G1 longest, S a big quarter, G2/M shorter.
    const phases = [
      { name: 'G1', frac: 130 / 360, color: PAL.scrub, note: 'growth' },
      { name: 'S', frac: 90 / 360, color: PAL.warn, note: 'DNA synthesis' },
      { name: 'G2', frac: 80 / 360, color: PAL.antigen, note: 'growth' },
      { name: 'M', frac: 60 / 360, color: PAL.bad, note: 'mitosis' },
    ]
    this.bounds = [0]
    phases.forEach((p) => this.bounds.push(this.bounds[this.bounds.length - 1] + p.frac))

    this.drawWheel(c, phases)
    this.drawChrome(c)
    this.spawnCells(c)

    // per-frame driver for the orbit + S-phase glow + death/repopulation.
    s.events.on(Phaser.Scenes.Events.UPDATE, this.onUpdate)
    // the recurring drug pulse.
    this.timers.push(s.time.addEvent({ delay: PULSE_PERIOD, loop: true, callback: this.pulse, callbackScope: this }))

    this.running = true
    c.setAlpha(0)
    this.track(s.tweens.add({ targets: c, alpha: 1, duration: 300 }))
  }

  destroy(): void {
    this.teardownContent()
    this.frame?.destroy()
    this.frame = undefined
  }

  private teardownContent(): void {
    this.running = false
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.onUpdate)
    this.timers.forEach((t) => t.remove(false))
    this.timers = []
    this.tweensArr.forEach((tw) => tw.stop())
    this.tweensArr = []
    this.cells.forEach((cell) => this.scene.tweens.killTweensOf(cell.cont))
    this.cells = []
    this.content?.destroy()
    this.content = undefined
    this.caption = undefined
    this.resNote = undefined
    this.sGlow = undefined
    this.pulseCount = 0
    this.resistantCount = 0
  }

  private track<T extends Phaser.Tweens.Tween>(tw: T): T {
    this.tweensArr.push(tw)
    return tw
  }

  // ---- static drawing ------------------------------------------------------
  private drawWheel(c: Phaser.GameObjects.Container, phases: { name: string; frac: number; color: number; note: string }[]): void {
    const s = this.scene
    const { cx, cy, ringR, band } = this

    // faint band frame (inner + outer edges)
    const track = s.add.graphics().setDepth(2)
    track.lineStyle(1, PAL.line, 0.5).strokeCircle(cx, cy, ringR + band / 2).strokeCircle(cx, cy, ringR - band / 2)
    c.add(track)

    // S-phase glow (behind the S band, pulsed in onUpdate) — makes S the most prominent arc.
    const sStart = this.bounds[this.sIdx]
    const sEnd = this.bounds[this.sIdx + 1]
    const glow = s.add.graphics().setDepth(2)
    glow.lineStyle(band * 1.9, PAL.warn, 0.14)
    glow.beginPath()
    glow.arc(cx, cy, ringR, (-90 + sStart * 360) * DEG, (-90 + sEnd * 360) * DEG, false)
    glow.strokePath()
    this.sGlow = glow
    c.add(glow)

    // the four coloured arcs, with a small gap between them so they read as segments.
    const gap = 2.2 * DEG
    const arcs = s.add.graphics().setDepth(3)
    phases.forEach((p, i) => {
      const a0 = (-90 + this.bounds[i] * 360) * DEG + gap
      const a1 = (-90 + this.bounds[i + 1] * 360) * DEG - gap
      arcs.lineStyle(i === this.sIdx ? band * 1.12 : band, p.color, i === this.sIdx ? 1 : 0.9)
      arcs.beginPath()
      arcs.arc(cx, cy, ringR, a0, a1, false)
      arcs.strokePath()
    })
    c.add(arcs)

    // arc labels just outside the ring, each with a small sub-note stacked cleanly under the letter.
    // The letter sits at the radial anchor; the note is then offset so it never lands on the letter:
    //   • side (left/right) labels stack the note straight DOWN in screen-space — a radial push there
    //     would be horizontal and slide the note onto the letter (the G1/G2 overlap bug);
    //   • top/bottom labels push the note a little further out along the radius (clean vertical stack).
    phases.forEach((p, i) => {
      const mid = (this.bounds[i] + this.bounds[i + 1]) / 2
      const ang = (-90 + mid * 360) * DEG
      const ca = Math.cos(ang)
      const sa = Math.sin(ang)
      const lr = ringR + band / 2 + 16
      const lx = cx + ca * lr
      const ly = cy + sa * lr
      const isS = i === this.sIdx
      c.add(
        s.add
          .text(lx, ly, p.name, { fontFamily: FONT, fontSize: isS ? '17px' : '14px', color: css(p.color), fontStyle: isS ? 'bold' : 'normal' })
          .setOrigin(0.5)
          .setDepth(4),
      )
      const sideLabel = Math.abs(ca) > Math.abs(sa)
      let nx: number
      let ny: number
      if (sideLabel) {
        nx = lx
        ny = ly + 15
        if (ny > this.y + this.h - 30) ny = ly - 15 // flip above if it would reach the caption
      } else {
        const nr = lr + 15
        nx = cx + ca * nr
        ny = cy + sa * nr
      }
      // draw the note only where it clears the panel edges + the caption (bottom labels degrade to
      // the letter alone rather than crowd the caption line).
      if (nx > this.x + 40 && nx < this.x + this.w - 40 && ny > this.y + 26 && ny < this.y + this.h - 30) {
        c.add(
          s.add
            .text(nx, ny, p.note, { fontFamily: FONT, fontSize: '9px', color: css(isS ? PAL.warn : PAL.muted) })
            .setOrigin(0.5)
            .setDepth(4),
        )
      }
    })

    // hub: anchor the diagram + show the orbit direction.
    c.add(s.add.circle(cx, cy, Math.max(16, ringR - band - 6), PAL.panel, 0.55).setStrokeStyle(1, PAL.line, 0.6).setDepth(2))
    c.add(s.add.text(cx, cy - 6, 'CELL\nCYCLE', { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted), align: 'center' }).setOrigin(0.5).setDepth(3))
    c.add(s.add.text(cx, cy + 12, '↻', { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub) }).setOrigin(0.5).setDepth(3))
  }

  private drawChrome(c: Phaser.GameObjects.Container): void {
    const s = this.scene
    // title (left) + drug tag (right), GeneScape header style.
    c.add(s.add.text(this.x + 14, this.y + 12, 'CELL CYCLE — cytotoxic chemotherapy', { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) }).setDepth(4))
    c.add(
      s.add
        .text(this.x + this.w - 14, this.y + 12, '5-FU · S-phase antimetabolite', { fontFamily: FONT, fontSize: '12px', color: css(PAL.warn) })
        .setOrigin(1, 0)
        .setDepth(4),
    )

    // teaching caption (bottom, centred) — updated on each beat.
    this.caption = s.add
      .text(this.x + this.w / 2, this.y + this.h - 16, '', {
        fontFamily: FONT,
        fontSize: '12px',
        color: css(PAL.muted),
        align: 'center',
        wordWrap: { width: this.w - 40 },
      })
      .setOrigin(0.5, 1)
      .setDepth(4)
    c.add(this.caption)
    this.setCaption('Cells cycle G1 → S → G2 → M — DNA is copied only in S-phase')

    // side legend (only if there is room beside the wheel).
    const leftRoom = this.cx - (this.ringR + this.band / 2) - this.x
    if (leftRoom >= 92) {
      const lx = this.x + 16
      const y0 = this.cy - 32
      const legend: { color: number; label: string }[] = [
        { color: PAL.tumor, label: 'Tumour cell' },
        { color: PAL.good, label: 'Marrow / gut cell' },
        { color: PAL.warn, label: '5-FU (hits S-phase)' },
      ]
      legend.forEach((it, i) => {
        c.add(s.add.circle(lx + 5, y0 + i * 22, 5, it.color, 0.95).setStrokeStyle(1, PAL.ink).setDepth(4))
        c.add(s.add.text(lx + 16, y0 + i * 22, it.label, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setOrigin(0, 0.5).setDepth(4))
      })
    }

    // right-side resistance callout (hidden until efflux pumps emerge).
    const rightRoom = this.x + this.w - (this.cx + this.ringR + this.band / 2)
    if (rightRoom >= 92) {
      this.resNote = s.add
        .text(this.x + this.w - 16, this.cy, 'P-gp efflux\ntumour cells\npersist', { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen), align: 'right' })
        .setOrigin(1, 0.5)
        .setDepth(4)
        .setAlpha(0)
      c.add(this.resNote)
    }
  }

  private setCaption(text: string): void {
    if (!this.caption) return
    this.caption.setText(text)
    this.caption.setAlpha(0.35)
    this.track(this.scene.tweens.add({ targets: this.caption, alpha: 1, duration: 260 }))
  }

  // ---- cells ---------------------------------------------------------------
  private spawnCells(c: Phaser.GameObjects.Container): void {
    const s = this.scene
    const specs: { kind: 'tumor' | 'healthy'; color: number }[] = [
      { kind: 'tumor', color: PAL.tumor },
      { kind: 'tumor', color: PAL.tumor },
      { kind: 'tumor', color: PAL.tumor },
      { kind: 'tumor', color: PAL.tumor },
      { kind: 'tumor', color: PAL.tumor },
      { kind: 'healthy', color: PAL.good },
      { kind: 'healthy', color: PAL.good },
    ]
    const n = specs.length
    specs.forEach((spec, i) => {
      const cont = s.add.container(0, 0).setDepth(5)
      const halo = s.add.circle(0, 0, this.cellR * 2.1, PAL.warn, 0.4).setDepth(5).setAlpha(0)
      const body = s.add.circle(0, 0, this.cellR, spec.color, 0.95).setStrokeStyle(1.5, PAL.cream, 0.55).setDepth(6)
      const nuc = s.add.circle(0, 0, this.cellR * 0.42, PAL.ink, 0.55).setDepth(6)
      const pumps = s.add.container(0, 0).setDepth(7)
      cont.add([halo, body, nuc, pumps])
      c.add(cont)

      const period = 8600 + ((i * 1471) % 4200) // ms per full cycle, varied per cell
      const cell: Cell = {
        cont,
        halo,
        body,
        pumps,
        color: spec.color,
        kind: spec.kind,
        u: (i / n + i * 0.017) % 1,
        speed: 1 / period,
        rOff: ((i % 3) - 1) * this.band * 0.26,
        resistant: false,
        state: 'alive',
        deathT: 0,
        deadUntil: 0,
      }
      this.cells.push(cell)
    })
  }

  private phaseIndex(u: number): number {
    for (let i = 0; i < 4; i++) if (u >= this.bounds[i] && u < this.bounds[i + 1]) return i
    return 0
  }

  // ---- per-frame update ----------------------------------------------------
  private onUpdate = (time: number, delta: number): void => {
    if (!this.running) return
    const dt = Math.min(delta, 50)
    const { cx, cy, ringR } = this

    for (const cell of this.cells) {
      if (cell.state === 'alive') {
        cell.u = (cell.u + cell.speed * dt) % 1
      }
      const ang = (-90 + cell.u * 360) * DEG
      const rr = ringR + cell.rOff
      cell.cont.x = cx + Math.cos(ang) * rr
      cell.cont.y = cy + Math.sin(ang) * rr

      if (cell.state === 'alive') {
        const inS = this.phaseIndex(cell.u) === this.sIdx
        cell.halo.setAlpha(inS ? 0.28 + 0.16 * Math.sin(time * 0.008 + cell.u * 6) : 0)
        cell.cont.setScale(1).setAlpha(1)
      } else if (cell.state === 'dying') {
        cell.deathT += dt
        const p = Math.min(cell.deathT / DEATH_MS, 1)
        cell.cont.setScale(1 - 0.85 * p).setAlpha(1 - p)
        cell.halo.setAlpha(0.6 * (1 - p))
        if (p >= 1) {
          cell.state = 'dead'
          cell.deadUntil = time + DEAD_MS
          cell.cont.setVisible(false)
        }
      } else {
        // dead → repopulate: a fresh, drug-sensitive cell re-enters the cycle (turnover).
        if (time >= cell.deadUntil) {
          cell.state = 'alive'
          cell.resistant = false
          cell.pumps.removeAll(true)
          cell.body.setFillStyle(cell.color, 0.95)
          cell.u = Math.random() * this.bounds[this.sIdx] // start somewhere in G1
          cell.cont.setVisible(true).setScale(1).setAlpha(1)
          cell.halo.setAlpha(0)
        }
      }
    }

    // gentle breathing on the S-phase glow.
    this.sGlow?.setAlpha(0.1 + 0.06 * Math.sin(time * 0.006))
  }

  // ---- the drug pulse ------------------------------------------------------
  private pulse(): void {
    if (!this.running || !this.content) return
    this.pulseCount++
    const s = this.scene
    const c = this.content
    const { cx, cy, ringR, band } = this

    // caption for this beat.
    if (this.pulseCount <= 2) this.setCaption('Antimetabolite kills S-phase cells — tumour AND fast-turnover marrow / gut')
    else this.setCaption('Efflux pumps (P-gp) expel the drug → acquired resistance')

    // expanding drug wave washing over the wheel.
    const wave = s.add.circle(cx, cy, ringR + band, PAL.warn, 0).setStrokeStyle(3, PAL.warn, 0.9).setDepth(4).setScale(0.05)
    c.add(wave)
    this.track(s.tweens.add({ targets: wave, scale: 1.06, alpha: { from: 0.9, to: 0 }, duration: 680, ease: 'Cubic.out', onComplete: () => wave.destroy() }))

    // drug particles flooding in from outside toward the ring.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.3
      const r0 = ringR + band + 26
      const dot = s.add.circle(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, 2.4, PAL.warn, 0.9).setDepth(4)
      c.add(dot)
      this.track(
        s.tweens.add({
          targets: dot,
          x: cx + Math.cos(a) * ringR,
          y: cy + Math.sin(a) * ringR,
          alpha: { from: 0.9, to: 0 },
          duration: 520,
          delay: Math.random() * 120,
          ease: 'Quad.in',
          onComplete: () => dot.destroy(),
        }),
      )
    }

    // the wave lands a moment later → resolve who dies, who ejects, who acquires resistance.
    this.timers.push(s.time.delayedCall(WAVE_LAND, () => this.applyWave()))
  }

  private applyWave(): void {
    if (!this.running) return
    for (const cell of this.cells) {
      if (cell.state !== 'alive') continue
      if (this.phaseIndex(cell.u) !== this.sIdx) continue // only S-phase cells are exposed
      if (cell.resistant) {
        this.ejectDrug(cell) // pump expels the drug — cell survives
      } else {
        cell.state = 'dying'
        cell.deathT = 0
        cell.body.setFillStyle(PAL.warn, 1) // flash amber = drug hit
      }
    }

    // from the 2nd pulse on, a surviving tumour cell acquires P-gp efflux pumps.
    if (this.pulseCount >= 2 && this.resistantCount < MAX_RESISTANT) {
      const candidate = this.cells.find((c) => c.kind === 'tumor' && c.state === 'alive' && !c.resistant)
      if (candidate) this.growPumps(candidate)
    }
  }

  private growPumps(cell: Cell): void {
    const s = this.scene
    cell.resistant = true
    this.resistantCount++
    PUMP_ANGLES.forEach((deg) => {
      const a = deg * DEG
      const px = Math.cos(a) * (this.cellR + 3)
      const py = Math.sin(a) * (this.cellR + 3)
      const pump = s.add.rectangle(px, py, 5, 9, PAL.antigen, 1).setStrokeStyle(1, PAL.ink).setRotation(a + Math.PI / 2).setDepth(7).setScale(0)
      cell.pumps.add(pump)
      this.track(s.tweens.add({ targets: pump, scale: 1, duration: 320, ease: 'Back.out' }))
    })
    if (this.resNote && this.resNote.alpha < 1) this.track(s.tweens.add({ targets: this.resNote, alpha: 1, duration: 400 }))
  }

  private ejectDrug(cell: Cell): void {
    if (!this.content) return
    const s = this.scene
    const c = this.content
    // quick pump bump.
    this.track(s.tweens.add({ targets: cell.pumps, scale: { from: 1, to: 1.25 }, duration: 150, yoyo: true }))
    // fling a drug particle outward from each pump.
    PUMP_ANGLES.forEach((deg) => {
      const a = deg * DEG
      const ox = Math.cos(a)
      const oy = Math.sin(a)
      const sx = cell.cont.x + ox * (this.cellR + 3)
      const sy = cell.cont.y + oy * (this.cellR + 3)
      const dot = s.add.circle(sx, sy, 2.4, PAL.warn, 0.95).setDepth(7)
      c.add(dot)
      this.track(
        s.tweens.add({
          targets: dot,
          x: sx + ox * 26,
          y: sy + oy * 26,
          alpha: { from: 0.95, to: 0 },
          duration: 460,
          ease: 'Quad.out',
          onComplete: () => dot.destroy(),
        }),
      )
    })
  }
}
