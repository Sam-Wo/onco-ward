// Radioligand therapy (RLT) minigame — design doc §4/§5. Mechanism = mechanic: a decaying isotope
// is a rhythm/precision clock — deliver a radioligand dose while the sweep is inside the green
// "decay window" to irradiate SSTR+ neuroendocrine cells; mistiming spills the dose to the kidneys.
// INTEGRATION (main agent): scene key 'RltRoom'; Case 5 (Neuroendocrine tumour); new texture keys
// ['rlt_ligand','rlt_kidney'] (reuses 'blob','pip','spark'); wire Hub door + case gate.

import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'

// Case 5 lives as data the main agent will add; this scene only needs a stable id + the sstr_down
// resistance flag (already in GameState.ResistanceFlag). State.case() creates the record on demand.
const CASE_ID = 'nen_sstr'

// ---- Tuning (all in one place) ------------------------------------------------------------------
const TOTAL_CELLS = 9
const TUMOUR_TARGET = 100 // fill the tumour-dose meter to win
const KIDNEY_LIMIT = 100 // renal dose-limiting organ — maxing this is toxicity → fail
const GAIN = 14 // tumour dose from a perfect, full-activity, fully-expressed shot
const K_MISS = 12 // renal spill from a totally mistimed shot (wasted, off-target)
const K_UNBOUND = 10 // renal spill from the UNBOUND fraction of a well-timed shot (rises as SSTR falls)
const MAX_CYCLES = 6
// SSTR expression per cycle — downregulates as the tumour adapts (the resistance beat).
const SSTR_SCHEDULE = [0.9, 0.72, 0.56, 0.42, 0.32, 0.24]
const HALF_LIFE_S = 4.0 // in-game compressed half-life for the decay clock (real Lu-177 ≈ 6.6 days)
const LAMBDA = Math.LN2 / HALF_LIFE_S
const MIN_ACTIVITY = 0.1 // below this the isotope is "spent" — refresh a cycle
const BASE_WINDOW = 0.16 // green half-width (fraction of track) at full activity
const MIN_WINDOW = 0.05 // green half-width once activity has decayed away
const FIRE_CD = 0.22 // s between deliveries

// Gauge / activity-bar geometry
const GX = 60
const GW = GAME_W - 120 // 840
const AY = 368
const AH = 12 // activity (half-life) bar
const GY = 406
const GH = 26 // decay-timing gauge

interface Cell {
  i: number
  x: number
  y: number
  body: Phaser.GameObjects.Image
  ring: Phaser.GameObjects.Arc
  pips: Phaser.GameObjects.Image[]
  alive: boolean
}

export default class RltRoom extends Phaser.Scene {
  // dosimetry
  private tumourDose = 0
  private kidneyDose = 0
  private cycle = 1
  private sstr = SSTR_SCHEDULE[0]

  // decay clock
  private activity = 1
  private activityTime = 0
  private sweepPos = 0.5
  private sweepDir = 1

  // world
  private cells: Cell[] = []
  private cleared = 0
  private done = false

  // gauge objects
  private windowG!: Phaser.GameObjects.Graphics
  private marker!: Phaser.GameObjects.Rectangle
  private actFill!: Phaser.GameObjects.Rectangle
  private tumFill!: Phaser.GameObjects.Rectangle
  private kidFill!: Phaser.GameObjects.Rectangle
  private readout!: Phaser.GameObjects.Text
  private actText!: Phaser.GameObjects.Text

  // controls
  private deliverBtn!: Button
  private cycleBtn!: Button
  private keySpace!: Phaser.Input.Keyboard.Key
  private keyCycle!: Phaser.Input.Keyboard.Key
  private cooldown = 0
  private port = { x: 44, y: 452 } // infusion port — radioligand launches from here

  constructor() {
    super('RltRoom')
  }

  create(): void {
    this.tumourDose = 0
    this.kidneyDose = 0
    this.cycle = 1
    this.sstr = SSTR_SCHEDULE[0]
    this.activity = 1
    this.activityTime = 0
    this.sweepPos = 0.5
    this.sweepDir = 1
    this.cells = []
    this.cleared = 0
    this.done = false
    this.cooldown = 0

    this.makeTextures()

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 22, 'PATIENT ROOM 5 — RADIOLIGAND THERAPY', 18, PAL.scrub)
    label(
      this,
      GAME_W / 2,
      42,
      'Lu-177-DOTATATE: deliver in the green decay window to dose SSTR+ cells — spare the kidneys.',
      12,
      PAL.muted,
    )

    this.buildCluster()
    this.buildDosimetry()
    this.buildGauge()
    this.buildHud()
    this.setupKeyboard()
    this.dimCellsForSstr()
    this.updateMeters()
    this.updateReadouts()

    this.centerToast('Cycle 1 — Lu-177-DOTATATE loaded. Catch the green window.', PAL.antigen)
  }

  // ---- Textures (prefixed rlt_; reuse blob/pip/spark) --------------------------------------------
  private makeTextures(): void {
    const g = this.add.graphics()

    if (!this.textures.exists('rlt_ligand')) {
      g.clear()
      g.fillStyle(0xffffff, 0.22).fillCircle(12, 12, 12) // radioactive glow
      g.lineStyle(2, 0xffffff, 0.9) // DOTA chelator ring (hexagon)
      g.beginPath()
      for (let k = 0; k <= 6; k++) {
        const a = (k / 6) * Math.PI * 2
        const px = 12 + Math.cos(a) * 7
        const py = 12 + Math.sin(a) * 7
        if (k === 0) g.moveTo(px, py)
        else g.lineTo(px, py)
      }
      g.strokePath()
      g.fillStyle(0xffffff, 1).fillCircle(12, 12, 3.5) // Lu-177 core
      g.generateTexture('rlt_ligand', 24, 24)
    }

    if (!this.textures.exists('rlt_kidney')) {
      g.clear()
      g.fillStyle(0xffffff, 1).fillRoundedRect(5, 8, 34, 24, 12) // bean silhouette (tinted flesh)
      g.fillStyle(0x000000, 0.18).fillCircle(14, 20, 4) // hilum shadow
      g.generateTexture('rlt_kidney', 44, 40)
    }

    g.destroy()
  }

  // ---- Neuroendocrine tumour cluster with SSTR receptors -----------------------------------------
  private buildCluster(): void {
    const xs = [140, 285, 430]
    const ys = [125, 215, 305]
    let i = 0
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        this.makeCell(i++, xs[c] + Phaser.Math.Between(-8, 8), ys[r] + Phaser.Math.Between(-8, 8))
      }
    }
  }

  private makeCell(i: number, x: number, y: number): void {
    const ring = this.add.circle(x, y, 30).setStrokeStyle(3, PAL.antigen, 0).setDepth(2)
    const body = this.add.image(x, y, 'blob').setDisplaySize(50, 50).setTint(PAL.tumor).setDepth(3)
    this.tweens.add({ targets: body, scale: body.scale * 1.04, duration: 1400 + i * 60, yoyo: true, repeat: -1, ease: 'Sine.inOut' })

    // four SSTR receptors around the rim — teal like every "true target" in the game.
    const pips: Phaser.GameObjects.Image[] = []
    const a0 = Phaser.Math.Between(0, 360)
    for (let k = 0; k < 4; k++) {
      const ang = Phaser.Math.DegToRad(a0 + k * 90)
      const px = x + Math.cos(ang) * 30
      const py = y + Math.sin(ang) * 30
      pips.push(this.add.image(px, py, 'pip').setDisplaySize(12, 12).setTint(PAL.antigen).setDepth(4))
    }
    this.cells.push({ i, x, y, body, ring, pips, alive: true })
  }

  // ---- Dosimetry panel (two horizontal meters, house style) --------------------------------------
  private buildDosimetry(): void {
    const px = 575
    const bw = 320

    // Tumour dose (must reach target)
    label(this, px, 110, 'TUMOUR DOSE', 13, PAL.good).setOrigin(0, 0.5)
    this.add.rectangle(px, 132, bw, 18, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.tumFill = this.add.rectangle(px, 132, 0, 18, PAL.good).setOrigin(0)
    this.add.rectangle(px + bw, 129, 2, 24, PAL.cream).setOrigin(0.5, 0) // target line

    // Kidney dose (must NOT reach the limit)
    this.add.image(px - 6, 182, 'rlt_kidney').setDisplaySize(26, 24).setTint(PAL.skin).setOrigin(1, 0.5)
    label(this, px, 182, 'KIDNEY DOSE — renal limit', 13, PAL.bad).setOrigin(0, 0.5)
    this.add.rectangle(px, 204, bw, 18, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.add.rectangle(px + bw * 0.8, 204, bw * 0.2, 18, PAL.bad, 0.18).setOrigin(0) // danger zone
    this.kidFill = this.add.rectangle(px, 204, 0, 18, PAL.bad).setOrigin(0)
    this.add.rectangle(px + bw, 201, 2, 24, PAL.cream).setOrigin(0.5, 0) // limit line

    this.readout = this.add
      .text(px, 246, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) })
      .setOrigin(0, 0)
    this.add
      .text(px, 300, 'Unbound radioligand is cleared renally — as SSTR falls, more dose lands on the kidneys.', {
        fontFamily: FONT,
        fontSize: '11px',
        color: css(PAL.muted),
        wordWrap: { width: bw },
        lineSpacing: 3,
      })
      .setOrigin(0, 0)
  }

  // ---- Decay clock: activity bar (half-life) + timing gauge (the rhythm core) ---------------------
  private buildGauge(): void {
    // activity / half-life bar
    label(this, GX, AY - 12, 'ISOTOPE ACTIVITY (half-life clock)', 12, PAL.warn).setOrigin(0, 1)
    this.actText = this.add
      .text(GX + GW, AY - 12, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.warn) })
      .setOrigin(1, 1)
    this.add.rectangle(GX, AY, GW, AH, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.actFill = this.add.rectangle(GX, AY, GW, AH, PAL.warn).setOrigin(0)

    // timing gauge
    label(this, GX, GY - 8, 'DECAY-TIMING WINDOW — deliver inside the green (it narrows as the isotope decays)', 12, PAL.antigen).setOrigin(0, 1)
    const track = this.add.rectangle(GX, GY, GW, GH, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(6)
    track.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.deliver()) // click-to-deliver
    this.windowG = this.add.graphics().setDepth(7)
    this.marker = this.add.rectangle(GX, GY + GH / 2, 4, GH + 12, PAL.cream).setDepth(8)
    this.drawWindow()
  }

  // ---- HUD strip (bottom ~60px reserved) ---------------------------------------------------------
  private buildHud(): void {
    this.add.rectangle(0, GAME_H - 60, GAME_W, 60, PAL.ink, 0.9).setOrigin(0).setDepth(15)
    this.add.rectangle(0, GAME_H - 60, GAME_W, 2, PAL.line).setOrigin(0).setDepth(15)

    // infusion port marker (where the radioligand launches from)
    this.add.circle(this.port.x, this.port.y, 9, PAL.panelHi).setStrokeStyle(2, PAL.scrub).setDepth(10)
    label(this, this.port.x, this.port.y - 18, 'IV', 11, PAL.scrub)

    this.deliverBtn = new Button(this, {
      x: 250,
      y: GAME_H - 30,
      w: 230,
      h: 42,
      label: 'Deliver dose (Space)',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.deliver(),
    })
    this.deliverBtn.setDepth(20)

    this.cycleBtn = new Button(this, {
      x: 500,
      y: GAME_H - 30,
      w: 230,
      h: 42,
      label: 'New cycle (Enter)',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => this.newCycle(),
    })
    this.cycleBtn.setDepth(20)

    label(
      this,
      GAME_W - 210,
      GAME_H - 30,
      'Green = peak · amber = partial\nred/late = renal spill',
      11,
      PAL.muted,
    ).setDepth(20)
  }

  private setupKeyboard(): void {
    this.keySpace = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE)
    this.keyCycle = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER)
  }

  // ---- Main loop ---------------------------------------------------------------------------------
  update(_t: number, delta: number): void {
    if (this.done) return
    const dt = Math.min(delta / 1000, 0.05)

    // isotope decays (half-life clock)
    this.activityTime += dt
    this.activity = Math.exp(-LAMBDA * this.activityTime)

    // sweep the marker (ping-pong) — a touch faster each cycle as the beat evolves
    const speed = Math.min(1.1, 0.62 + 0.06 * (this.cycle - 1))
    this.sweepPos += this.sweepDir * speed * dt
    if (this.sweepPos >= 1) {
      this.sweepPos = 1
      this.sweepDir = -1
    } else if (this.sweepPos <= 0) {
      this.sweepPos = 0
      this.sweepDir = 1
    }

    const mx = GX + this.sweepPos * GW
    this.marker.setPosition(mx, GY + GH / 2)
    const hw = this.windowHalf()
    this.marker.setFillStyle(Math.abs(this.sweepPos - 0.5) <= hw ? PAL.good : PAL.cream)

    this.actFill.width = GW * this.activity
    this.drawWindow()

    this.actText.setText(
      `${Math.round(this.activity * 100)}%  ·  half-life ${HALF_LIFE_S.toFixed(1)}s` +
        (this.activity < MIN_ACTIVITY ? '  ·  SPENT — refresh (Enter)' : ''),
    )

    if (this.cooldown > 0) this.cooldown -= dt

    if (Phaser.Input.Keyboard.JustDown(this.keySpace)) this.deliver()
    if (Phaser.Input.Keyboard.JustDown(this.keyCycle)) this.newCycle()
  }

  private windowHalf(): number {
    return MIN_WINDOW + (BASE_WINDOW - MIN_WINDOW) * this.activity
  }

  private drawWindow(): void {
    const hw = this.windowHalf()
    const g = this.windowG
    g.clear()
    // amber flanks (partial) then green centre (peak)
    g.fillStyle(PAL.warn, 0.32).fillRect(GX + (0.5 - 2 * hw) * GW, GY, 4 * hw * GW, GH)
    g.fillStyle(PAL.good, 0.5).fillRect(GX + (0.5 - hw) * GW, GY, 2 * hw * GW, GH)
  }

  // ---- Deliver a dose ----------------------------------------------------------------------------
  private deliver(): void {
    if (this.done || this.cooldown > 0) return
    this.cooldown = FIRE_CD

    const dist = Math.abs(this.sweepPos - 0.5)
    const hw = this.windowHalf()
    const timingQ = Phaser.Math.Clamp(1 - dist / (2 * hw), 0, 1)
    const shot = this.activity

    const onTarget = shot * timingQ * this.sstr * GAIN
    const spill = shot * ((1 - timingQ) * K_MISS + timingQ * (1 - this.sstr) * K_UNBOUND)

    this.tumourDose = Math.min(120, this.tumourDose + onTarget)
    this.kidneyDose = Math.min(120, this.kidneyDose + spill)

    const mx = GX + this.sweepPos * GW
    if (shot < MIN_ACTIVITY) {
      this.flash(mx, GY - 14, 'isotope spent', PAL.muted)
    } else if (dist <= hw) {
      this.flash(mx, GY - 14, `PEAK  +${onTarget.toFixed(1)}`, PAL.good)
    } else if (dist <= 2 * hw) {
      this.flash(mx, GY - 14, `partial  +${onTarget.toFixed(1)}`, PAL.warn)
      this.tweens.add({ targets: this.marker, y: this.marker.y + 4, duration: 50, yoyo: true, repeat: 2 })
    } else {
      this.flash(mx, GY - 14, `off-window → renal spill`, PAL.bad)
      this.tweens.add({ targets: this.marker, y: this.marker.y + 4, duration: 50, yoyo: true, repeat: 2 })
    }
    if (spill > 3) this.flash(575 + 40, 182, `kidney +${spill.toFixed(1)}`, PAL.bad)

    if (onTarget > 0.4) this.launchLigands()

    this.updateMeters()
    this.applyDoseVisuals()

    if (this.kidneyDose >= KIDNEY_LIMIT) {
      this.fail('renal')
      return
    }
    if (this.tumourDose >= TUMOUR_TARGET) this.win()
  }

  // radioligand flies from the IV port to living SSTR+ cells and glows on binding
  private launchLigands(): void {
    const live = this.cells.filter((c) => c.alive)
    if (live.length === 0) return
    const n = Math.min(3, live.length)
    for (let k = 0; k < n; k++) {
      const cell = live[Phaser.Math.Between(0, live.length - 1)]
      const lig = this.add.image(this.port.x, this.port.y, 'rlt_ligand').setDisplaySize(20, 20).setTint(PAL.warn).setDepth(12)
      this.tweens.add({
        targets: lig,
        x: cell.x + Phaser.Math.Between(-14, 14),
        y: cell.y + Phaser.Math.Between(-14, 14),
        duration: 240,
        delay: k * 40,
        ease: 'Sine.in',
        onComplete: () => {
          if (cell.alive) {
            this.tweens.add({ targets: cell.ring, strokeAlpha: 0.9, duration: 120, yoyo: true, onStart: () => cell.ring.setStrokeStyle(3, PAL.antigen, 0.9) })
          }
          this.tweens.add({ targets: lig, alpha: 0, scale: lig.scale * 1.5, duration: 180, onComplete: () => lig.destroy() })
        },
      })
    }
  }

  // clear cells in step with the tumour-dose meter
  private applyDoseVisuals(): void {
    const target = Math.min(TOTAL_CELLS, Math.floor(this.tumourDose / (TUMOUR_TARGET / TOTAL_CELLS)))
    while (this.cleared < target) {
      const cell = this.cells.find((c) => c.alive)
      if (!cell) break
      this.irradiate(cell)
      this.cleared++
    }
  }

  private irradiate(cell: Cell): void {
    cell.alive = false
    const burst = this.add.particles(cell.x, cell.y, 'spark', {
      speed: { min: 40, max: 160 },
      lifespan: 460,
      scale: { start: 0.9, end: 0 },
      quantity: 14,
      tint: PAL.warn,
      blendMode: 'ADD',
      emitting: false,
    })
    burst.explode(14)
    this.time.delayedCall(520, () => burst.destroy())
    this.tweens.add({
      targets: [cell.body, cell.ring],
      scale: 0,
      alpha: 0,
      duration: 300,
      ease: 'Back.in',
      onComplete: () => cell.pips.forEach((p) => p.destroy()),
    })
  }

  // ---- New cycle: refresh the isotope, but the tumour downregulates SSTR (resistance) ------------
  private newCycle(): void {
    if (this.done) return
    if (this.cycle >= MAX_CYCLES) {
      this.fail('escape')
      return
    }
    this.cycle++
    this.sstr = SSTR_SCHEDULE[Math.min(this.cycle - 1, SSTR_SCHEDULE.length - 1)]
    this.activity = 1
    this.activityTime = 0
    this.dimCellsForSstr()
    this.updateReadouts()
    this.centerToast(
      `Cycle ${this.cycle} — isotope refreshed · SSTR downregulated to ${Math.round(this.sstr * 100)}%`,
      PAL.warn,
    )
  }

  // dim SSTR receptors + fade the cell body toward the antigen-low colour as expression falls
  private dimCellsForSstr(): void {
    const bodyTint = this.lerpTumor(this.sstr)
    const visible = Math.max(1, Math.round(this.sstr * 4))
    for (const cell of this.cells) {
      if (!cell.alive) continue
      cell.body.setTint(bodyTint)
      cell.pips.forEach((p, k) => {
        p.setVisible(k < visible)
        p.setAlpha(0.4 + 0.55 * this.sstr)
      })
    }
    this.updateReadouts()
  }

  private lerpTumor(sstr: number): number {
    const lo = Phaser.Display.Color.IntegerToColor(PAL.tumorLo)
    const hi = Phaser.Display.Color.IntegerToColor(PAL.tumor)
    const t = Phaser.Math.Clamp(sstr, 0, 1)
    return Phaser.Display.Color.GetColor(
      Math.round(Phaser.Math.Linear(lo.red, hi.red, t)),
      Math.round(Phaser.Math.Linear(lo.green, hi.green, t)),
      Math.round(Phaser.Math.Linear(lo.blue, hi.blue, t)),
    )
  }

  // ---- HUD updates -------------------------------------------------------------------------------
  private updateMeters(): void {
    const bw = 320
    this.tumFill.width = bw * Math.min(1, this.tumourDose / TUMOUR_TARGET)
    this.kidFill.width = bw * Math.min(1, this.kidneyDose / KIDNEY_LIMIT)
    this.kidFill.setFillStyle(this.kidneyDose >= KIDNEY_LIMIT * 0.8 ? PAL.bad : PAL.decoyB)
  }

  private updateReadouts(): void {
    this.readout.setText(
      `Cycle ${this.cycle}/${MAX_CYCLES}   ·   SSTR expression ${Math.round(this.sstr * 100)}%   ·   ` +
        `tumour ${Math.round(this.tumourDose)}/${TUMOUR_TARGET}   ·   kidney ${Math.round(this.kidneyDose)}/${KIDNEY_LIMIT}`,
    )
  }

  // ---- Win / fail --------------------------------------------------------------------------------
  private win(): void {
    if (this.done) return
    this.done = true
    const survivors = this.cells.filter((c) => c.alive).length
    const c = State.case(CASE_ID)
    if (!c.roomsCleared.includes('rlt')) c.roomsCleared.push('rlt')
    c.complete = true
    c.survivors = survivors
    if (!c.resistance.includes('sstr_down')) c.resistance.push('sstr_down')
    State.save()

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.75).setOrigin(0).setDepth(50).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, 660, 388, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -138, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -110, 'Partial response — dose delivered, kidneys spared', { fontFamily: FONT, fontSize: '21px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -76,
        `You reached the target tumour dose across ${this.cycle} cycle${this.cycle === 1 ? '' : 's'} while keeping renal ` +
          `dose at ${Math.round(this.kidneyDose)}/${KIDNEY_LIMIT}. Timing the decay window put activity into SSTR+ cells; ` +
          `each cycle the tumour downregulated SSTR, so more dose circulated — and more landed on the kidneys.\n\n` +
          `Real-world grounding: Lu-177-DOTATATE targets somatostatin receptor 2 (SSTR2) on neuroendocrine tumours. ` +
          `Kidneys and marrow are the dose-limiting organs — in the clinic a co-infused amino-acid solution (lysine/arginine) ` +
          `blocks renal tubular reabsorption to protect the kidneys (here, timing is the stand-in), and treatment is a fixed ` +
          `few cycles ~8 weeks apart, not caught decay peaks. Loss of SSTR expression is a real route to resistance.`,
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 600 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 152,
      w: 240,
      h: 46,
      label: 'Return to ward →',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => {
        this.registry.set('hubFlash', 'Case 5: RLT partial response — target dose delivered, kidneys spared. ✓')
        this.cameras.main.fadeOut(200, 0, 0, 0)
        this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Hub'))
      },
    }).setDepth(52)
  }

  private fail(reason: 'renal' | 'escape'): void {
    if (this.done) return
    this.done = true
    const renal = reason === 'renal'
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(50).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, 620, 280, PAL.panel).setStrokeStyle(2, PAL.bad)
    const tag = this.add.text(0, -118, renal ? 'DOSE-LIMITING TOXICITY' : 'TARGET LOST', { fontFamily: FONT, fontSize: '13px', color: css(PAL.bad) }).setOrigin(0.5)
    const title = this.add.text(0, -90, renal ? 'Renal dose limit exceeded' : 'The tumour escaped', { fontFamily: FONT, fontSize: '21px', color: css(PAL.cream) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -54,
        renal
          ? 'Too much unbound activity reached the kidneys. Renal dose is the limit in RLT — deliver on the green ' +
              'peak and refresh only when the isotope is spent, so less dose circulates off-target.'
          : 'SSTR fell too far to deliver the remaining dose before the cycles ran out. Downregulation is the ' +
              'resistance mechanism here — bank tumour dose early, while receptor expression is still high.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 540 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 96,
      w: 240,
      h: 46,
      label: 'Reset dosimetry ↺',
      color: PAL.warn,
      textColor: PAL.ink,
      onClick: () => this.scene.restart(),
    }).setDepth(52)
  }

  // ---- little helpers ----------------------------------------------------------------------------
  private flash(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '14px', color: css(color) }).setOrigin(0.5).setDepth(45)
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 720, onComplete: () => t.destroy() })
  }

  private centerToast(text: string, color: number): void {
    const t = this.add.text(GAME_W / 2, 78, text, { fontFamily: FONT, fontSize: '15px', color: css(color), backgroundColor: css(PAL.ink), padding: { x: 12, y: 6 } }).setOrigin(0.5).setDepth(46)
    this.tweens.add({ targets: t, alpha: 0, duration: 2200, delay: 1200, onComplete: () => t.destroy() })
  }
}
