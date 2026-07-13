// Chemotherapy minigame (Case 4, CRC) — v2, a rhythm / cell-cycle game (design mandate: fun mechanic
// that still maps to the biology). Cytotoxic chemo (esp. antimetabolites) kills cells in S-phase and
// can't tell tumour from healthy — it hits whatever is dividing right now. So:
//   • Every cell cycles G1→S→G2→M and GLOWS while in S-phase (replicating DNA = vulnerable).
//   • PULSE the drug (Space / click) to strike every cell currently glowing — you can't aim it.
//   • Tumour cells cycle fast (glow often); healthy tissue (marrow/gut/hair) cycles slow (glows
//     rarely) and recovers. Time pulses to tumour-lit / healthy-dark moments; mashing spikes toxicity.
//   • Clean pulses (tumour only) build a combo → more kill. Efflux pumps blunt the drug as you go
//     (resistance). Max out marrow or gut (dose-limiting) and it's over; alopecia is reversible.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'
import { PatientVitals } from '../systems/PatientVitals'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { Audio } from '../systems/audio'

const CASE4_ID = 'crc_hcc'

// tuning
const N_TUMOR = 26
const HEALTHY: { kind: 'marrow' | 'gut' | 'hair'; tint: number }[] = [
  { kind: 'marrow', tint: PAL.nk },
  { kind: 'marrow', tint: PAL.nk },
  { kind: 'marrow', tint: PAL.nk },
  { kind: 'gut', tint: PAL.decoyA },
  { kind: 'gut', tint: PAL.decoyA },
  { kind: 'gut', tint: PAL.decoyA },
  { kind: 'hair', tint: PAL.scrub },
  { kind: 'hair', tint: PAL.scrub },
]
const S_LO = 0.42
const S_HI = 0.6 // S-phase window (~18% of the cycle) — widened slightly for more forgiving timing
const TUMOR_PERIOD = 1.9 // s per full cycle (fast, but readable)
const HEALTHY_PERIOD = 4.8 // s (slow)
const TUMOR_HP = 2.6
const BASE_DMG = 1.35
const PULSE_CD = 0.26
const TOX = { marrow: 15, gut: 14, hair: 11 }
const TOX_DECAY = 4.2 // /s recovery (eased slightly)
const EFF_EVERY = 5 // kills between efflux tightenings
const EFF_DECAY = 0.86
const EFF_MIN = 0.55
const COMBO_STEP = 0.07
const COMBO_CAP = 12
const PROLIF_INTERVAL = 6.8 // s between tumour divisions (cancer proliferates → out-kill it; eased slightly)
const PROLIF_MAX = 34 // cap on total tumour cells
const PROLIF_MIN = 4 // don't divide once few cells remain, so the endgame is clearable

// field / layout
const FX = 30
const FY = 84
const FW = 606
const FH = 380
const COLX = 662 // right column
const COLW = 286

interface Cell {
  kind: 'tumor' | 'marrow' | 'gut' | 'hair'
  phase: number
  speed: number
  hp: number
  x: number
  y: number
  alive: boolean
  img: Phaser.GameObjects.Image
  glow: Phaser.GameObjects.Arc
}

export default class ChemoRoom extends Phaser.Scene {
  private cells: Cell[] = []
  private marrow = 0
  private gut = 0
  private hair = 0
  private killEff = 1
  private kills = 0
  private combo = 0
  private bestCombo = 0
  private pulseCd = 0
  private playing = false
  private done = false
  private winPending = false
  private outcome: '' | 'win' | 'marrow' | 'gut' = ''

  private burdenFill!: Phaser.GameObjects.Rectangle
  private burdenTxt!: Phaser.GameObjects.Text
  private marrowFill!: Phaser.GameObjects.Rectangle
  private gutFill!: Phaser.GameObjects.Rectangle
  private hairFill!: Phaser.GameObjects.Rectangle
  private effluxFill!: Phaser.GameObjects.Rectangle
  private effluxTxt!: Phaser.GameObjects.Text
  private comboTxt!: Phaser.GameObjects.Text
  private patient!: PatientVitals
  private keySpace!: Phaser.Input.Keyboard.Key
  private phaseG!: Phaser.GameObjects.Graphics
  private prolifT = 0
  private tumZone = { x: 0, y: 0, w: 0, h: 0 }
  private launch: LaunchData = {}

  constructor() {
    super('ChemoRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    this.cells = []
    this.marrow = this.gut = this.hair = 0
    this.killEff = 1
    this.kills = 0
    this.combo = 0
    this.bestCombo = 0
    this.pulseCd = 0
    this.prolifT = 0
    this.playing = false
    this.done = false
    this.winPending = false
    this.outcome = ''

    this.makeTextures()
    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 22, 'PATIENT ROOM 4 — CYTOTOXIC CHEMOTHERAPY', 18, PAL.scrub)
    label(this, GAME_W / 2, 44, 'Cells glow in S-phase. Pulse the drug to hit every glowing cell — catch tumour, spare marrow/gut/hair.', 11, PAL.muted)

    this.buildField()
    this.buildRightColumn()
    this.buildPatient()
    this.buildHud()

    this.keySpace = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE)
    // click anywhere in the field pulses too
    this.add
      .rectangle(FX, FY, FW, FH, 0xffffff, 0.001)
      .setOrigin(0)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.pulse())

    this.updateMeters()
    this.showIntro()
  }

  private makeTextures(): void {
    const g = this.add.graphics()
    if (!this.textures.exists('chemo_cell')) {
      g.clear()
      g.fillStyle(0x000000, 0.15).fillEllipse(24, 40, 34, 9)
      g.fillStyle(0xffffff, 1).fillCircle(24, 22, 17)
      g.fillStyle(0xffffff, 0.9).fillCircle(18, 16, 5)
      g.generateTexture('chemo_cell', 48, 48)
    }
    if (!this.textures.exists('chemo_spark')) {
      g.clear()
      g.fillStyle(0xffffff, 0.35).fillCircle(6, 6, 6)
      g.fillStyle(0xffffff, 1).fillCircle(6, 6, 2.5)
      g.generateTexture('chemo_spark', 12, 12)
    }
    g.destroy()
  }

  // ---- the cycling field (grouped by tissue for readability) ----
  private buildField(): void {
    this.add.rectangle(FX, FY, FW, FH, PAL.panel, 0.4).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.phaseG = this.add.graphics().setDepth(3) // per-cell cell-cycle clocks

    // tumour on the left, the three healthy tissues stacked on the right
    const splitX = FX + FW * 0.64
    this.add.rectangle(splitX, FY + 12, 1, FH - 24, PAL.line, 0.5).setOrigin(0)
    this.tumZone = { x: FX + 22, y: FY + 48, w: splitX - FX - 44, h: FH - 70 }
    label(this, this.tumZone.x + this.tumZone.w / 2, FY + 28, 'TUMOUR — kill', 11, PAL.tumor)
    const cohorts = 4
    for (let i = 0; i < N_TUMOR; i++) {
      const p = (i % cohorts) / cohorts + Phaser.Math.FloatBetween(-0.04, 0.04)
      const x = Phaser.Math.Between(this.tumZone.x, this.tumZone.x + this.tumZone.w)
      const y = Phaser.Math.Between(this.tumZone.y, this.tumZone.y + this.tumZone.h)
      this.spawnCell('tumor', PAL.tumor, TUMOR_HP, TUMOR_PERIOD * Phaser.Math.FloatBetween(0.94, 1.06), (p + 1) % 1, x, y)
    }
    const hx = splitX + 18
    const hw = FX + FW - hx - 16
    const bands: { kind: 'marrow' | 'gut' | 'hair'; name: string; tint: number; cy: number }[] = [
      { kind: 'marrow', name: 'Marrow', tint: PAL.nk, cy: FY + FH * 0.22 },
      { kind: 'gut', name: 'Gut', tint: PAL.decoyA, cy: FY + FH * 0.52 },
      { kind: 'hair', name: 'Hair', tint: PAL.scrub, cy: FY + FH * 0.82 },
    ]
    for (const b of bands) {
      label(this, hx + hw / 2, b.cy - 38, `${b.name} — spare`, 10, b.tint)
      const n = HEALTHY.filter((h) => h.kind === b.kind).length
      for (let k = 0; k < n; k++) {
        const x = hx + hw * ((k + 0.5) / n) + Phaser.Math.Between(-8, 8)
        const y = b.cy + Phaser.Math.Between(-14, 14)
        this.spawnCell(b.kind, b.tint, 999, HEALTHY_PERIOD * Phaser.Math.FloatBetween(0.9, 1.1), Phaser.Math.FloatBetween(0, 1), x, y)
      }
    }
    label(this, GAME_W / 2, 62, 'each cell’s ring is its cell-cycle clock — the green arc is S-phase (vulnerable). Pulse when tumours are lit, healthy is dark.', 10, PAL.muted)
  }

  private spawnCell(kind: Cell['kind'], tint: number, hp: number, period: number, phase: number, x: number, y: number): void {
    const glow = this.add.circle(x, y, 19).setStrokeStyle(3, PAL.cream, 0.9).setDepth(4).setVisible(false)
    const img = this.add.image(x, y, 'chemo_cell').setDisplaySize(kind === 'tumor' ? 24 : 28, kind === 'tumor' ? 24 : 28).setTint(tint).setDepth(5)
    this.cells.push({ kind, phase, speed: 1 / period, hp, x, y, alive: true, img, glow })
  }

  private inS(phase: number): boolean {
    return phase >= S_LO && phase <= S_HI
  }

  // per-cell cell-cycle "clock": a ring with the S-phase window in green and a marker at the current
  // phase — so you can SEE each cell approach S-phase and time your pulse (predictability).
  private drawPhaseClocks(): void {
    const g = this.phaseG
    g.clear()
    const R = 15
    const a0 = -Math.PI / 2
    const TWO = Math.PI * 2
    for (const c of this.cells) {
      if (!c.alive) continue
      g.lineStyle(2, PAL.line, 0.55)
      g.beginPath()
      g.arc(c.x, c.y, R, 0, TWO)
      g.strokePath()
      g.lineStyle(3, PAL.good, 0.85) // the S-phase window on the clock face
      g.beginPath()
      g.arc(c.x, c.y, R, a0 + S_LO * TWO, a0 + S_HI * TWO)
      g.strokePath()
      const ang = a0 + c.phase * TWO
      const lit = this.inS(c.phase)
      g.fillStyle(lit ? PAL.warn : PAL.cream, 1)
      g.fillCircle(c.x + Math.cos(ang) * R, c.y + Math.sin(ang) * R, lit ? 3.4 : 2.4)
    }
  }

  private divideTumour(): void {
    const tumours = this.cells.filter((c) => c.alive && c.kind === 'tumor')
    if (tumours.length < PROLIF_MIN || tumours.length >= PROLIF_MAX) return
    const parent = tumours[Phaser.Math.Between(0, tumours.length - 1)]
    const x = Phaser.Math.Clamp(parent.x + Phaser.Math.Between(-26, 26), this.tumZone.x, this.tumZone.x + this.tumZone.w)
    const y = Phaser.Math.Clamp(parent.y + Phaser.Math.Between(-26, 26), this.tumZone.y, this.tumZone.y + this.tumZone.h)
    this.spawnCell('tumor', PAL.tumor, TUMOR_HP, TUMOR_PERIOD * Phaser.Math.FloatBetween(0.94, 1.06), Phaser.Math.FloatBetween(0, 0.15), x, y)
    const pop = this.add.circle(x, y, 4, PAL.tumor, 0.7).setDepth(6)
    this.tweens.add({ targets: pop, scale: 3, alpha: 0, duration: 300, onComplete: () => pop.destroy() })
    this.flash(x, y - 16, 'divided', PAL.tumor)
  }

  // ---- right column: burden, toxicities, efflux, combo ----
  private buildRightColumn(): void {
    label(this, COLX, 214, 'TUMOUR BURDEN', 11, PAL.cream, 0)
    this.add.rectangle(COLX, 230, COLW, 18, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.burdenFill = this.add.rectangle(COLX, 230, COLW, 18, PAL.tumor).setOrigin(0)
    this.burdenTxt = this.add.text(COLX + COLW + 6, 239, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setOrigin(0, 0.5)

    this.marrowFill = this.toxRow(268, 'Marrow', 'myelosuppression · DLT')
    this.gutFill = this.toxRow(304, 'Gut', 'mucositis · DLT')
    this.hairFill = this.toxRow(340, 'Hair', 'alopecia · reversible')

    label(this, COLX, 380, 'Kill / dose', 11, PAL.antigen, 0)
    label(this, COLX + 78, 380, '(efflux pumps blunt it)', 9, PAL.muted, 0)
    this.add.rectangle(COLX, 394, COLW, 14, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.effluxFill = this.add.rectangle(COLX, 394, COLW, 14, PAL.antigen).setOrigin(0)
    this.effluxTxt = this.add.text(COLX + COLW + 6, 401, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setOrigin(0, 0.5)

    this.comboTxt = this.add.text(COLX, 424, '', { fontFamily: FONT, fontSize: '18px', color: css(PAL.good) }).setOrigin(0, 0)
  }

  private toxRow(y: number, name: string, sub: string): Phaser.GameObjects.Rectangle {
    label(this, COLX, y, name, 12, PAL.cream, 0)
    label(this, COLX + 58, y + 1, sub, 9, PAL.muted, 0)
    this.add.rectangle(COLX, y + 15, COLW, 14, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.add.rectangle(COLX + COLW - 2, y + 12, 3, 20, PAL.bad).setOrigin(0) // danger cap
    return this.add.rectangle(COLX, y + 15, 0, 14, PAL.good).setOrigin(0)
  }

  private buildPatient(): void {
    this.patient = new PatientVitals(this, COLX, 70, COLW, 'Arun P., 61', ['nausea', 'hairloss', 'fatigue'])
    this.patient.setVital('Toxicity', 'none', 'good')
  }

  private buildHud(): void {
    this.add.rectangle(0, GAME_H - 60, GAME_W, 60, PAL.ink).setOrigin(0).setStrokeStyle(1, PAL.line)
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H - 30,
      w: 260,
      h: 44,
      label: '◉ PULSE (Space)',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => this.pulse(),
    }).setDepth(20)
    label(this, 24, GAME_H - 30, 'Pulse the drug when tumour cells are lit\nand marrow/gut/hair are dark.', 11, PAL.muted, 0)
    label(this, GAME_W - 24, GAME_H - 30, 'Clean pulses build a combo → more kill.\nEfflux blunts the drug as you go.', 11, PAL.muted, 1)
  }

  // ---- loop ----
  update(_t: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05)
    // cells cycle continuously (the field is alive even during the intro)
    for (const c of this.cells) {
      if (!c.alive) continue
      c.phase = (c.phase + c.speed * dt) % 1
      const lit = this.inS(c.phase)
      c.glow.setVisible(lit)
      if (lit) {
        c.glow.setStrokeStyle(3, c.kind === 'tumor' ? PAL.warn : c.img.tintTopLeft, 0.95)
        c.glow.setScale(0.9 + 0.15 * Math.sin(_t / 60))
      }
    }
    this.drawPhaseClocks()
    if (!this.playing || this.done) return

    if (this.pulseCd > 0) this.pulseCd -= dt
    if (Phaser.Input.Keyboard.JustDown(this.keySpace)) this.pulse()

    // proliferation: uncleared tumour cells divide — out-kill them or the burden grows
    this.prolifT += dt
    if (this.prolifT > PROLIF_INTERVAL) {
      this.prolifT = 0
      this.divideTumour()
    }

    // healthy tissue recovers (nadir → recovery)
    this.marrow = Math.max(0, this.marrow - TOX_DECAY * dt)
    this.gut = Math.max(0, this.gut - TOX_DECAY * dt)
    this.hair = Math.max(0, this.hair - TOX_DECAY * dt)
    this.updateMeters()
  }

  private pulse(): void {
    if (!this.playing || this.done || this.pulseCd > 0) return
    this.pulseCd = PULSE_CD
    Audio.sfx('pulse')
    const mult = 1 + Math.min(this.combo, COMBO_CAP) * COMBO_STEP
    let tumorHits = 0
    let healthyHit = false
    for (const c of this.cells) {
      if (!c.alive || !this.inS(c.phase)) continue
      if (c.kind === 'tumor') {
        c.hp -= BASE_DMG * this.killEff * mult
        tumorHits++
        this.spark(c.x, c.y, PAL.warn)
        this.tweens.add({ targets: c.img, scale: c.img.scale * 0.85, duration: 70, yoyo: true })
        if (c.hp <= 0) this.killCell(c)
      } else {
        healthyHit = true
        this.addTox(c.kind, c.x, c.y)
      }
    }
    this.pulseFx(tumorHits > 0 && !healthyHit)

    if (healthyHit) {
      this.combo = 0
    } else if (tumorHits > 0) {
      this.combo++
      this.bestCombo = Math.max(this.bestCombo, this.combo)
    }
    this.updateMeters()
    if (this.marrow >= 100) this.lose('marrow')
    else if (this.gut >= 100) this.lose('gut')
  }

  private killCell(c: Cell): void {
    c.alive = false
    Audio.sfx('lyse')
    c.glow.destroy()
    this.kills++
    if (this.kills % EFF_EVERY === 0) this.killEff = Math.max(EFF_MIN, this.killEff * EFF_DECAY)
    const burst = this.add.particles(c.x, c.y, 'chemo_spark', {
      speed: { min: 30, max: 120 },
      lifespan: 360,
      scale: { start: 0.9, end: 0 },
      quantity: 8,
      tint: PAL.warn,
      blendMode: 'ADD',
      emitting: false,
    })
    burst.explode(8)
    this.time.delayedCall(400, () => burst.destroy())
    this.tweens.add({ targets: c.img, scale: 0, alpha: 0, duration: 220, ease: 'Back.in', onComplete: () => c.img.destroy() })
    if (this.cells.every((x) => x.kind !== 'tumor' || !x.alive) && !this.winPending && !this.done) {
      this.winPending = true
      this.playing = false // freeze the board for the resistance beat
      const b = this.add
        .text(GAME_W / 2, 74, `Resistance: efflux pumps blunted the drug — kill/dose fell to ${Math.round(this.killEff * 100)}%.`, {
          fontFamily: FONT,
          fontSize: '16px',
          color: css(PAL.warn),
          backgroundColor: css(PAL.ink),
        })
        .setOrigin(0.5)
        .setPadding(8, 5, 8, 5)
        .setDepth(48)
      this.time.delayedCall(1900, () => b.destroy())
      this.time.delayedCall(2000, () => this.win())
    }
  }

  private addTox(kind: 'marrow' | 'gut' | 'hair', x: number, y: number): void {
    const before = kind === 'marrow' ? this.marrow : kind === 'gut' ? this.gut : this.hair
    if (kind === 'marrow') this.marrow = Math.min(100, this.marrow + TOX.marrow)
    else if (kind === 'gut') this.gut = Math.min(100, this.gut + TOX.gut)
    else this.hair = Math.min(100, this.hair + TOX.hair)
    const after = kind === 'marrow' ? this.marrow : kind === 'gut' ? this.gut : this.hair
    // dose-limiting warning: a DLT tissue (marrow/gut) crosses into the danger zone
    if ((kind === 'marrow' || kind === 'gut') && before < 85 && after >= 85) Audio.sfx('alarm')
    this.spark(x, y, PAL.bad)
    this.flash(x, y - 20, kind === 'marrow' ? 'marrow!' : kind === 'gut' ? 'gut!' : 'hair', PAL.bad)
  }

  private aliveTumor(): number {
    return this.cells.filter((c) => c.kind === 'tumor' && c.alive).length
  }

  private updateMeters(): void {
    const burden = Math.min(100, (this.aliveTumor() / N_TUMOR) * 100)
    this.burdenFill.width = (burden / 100) * COLW
    this.burdenTxt.setText(`${Math.round(burden)}%`)
    const tox = (fill: Phaser.GameObjects.Rectangle, v: number) => {
      fill.width = (v / 100) * COLW
      fill.setFillStyle(v >= 85 ? PAL.bad : v >= 60 ? PAL.warn : PAL.good)
    }
    tox(this.marrowFill, this.marrow)
    tox(this.gutFill, this.gut)
    tox(this.hairFill, this.hair)
    this.effluxFill.width = this.killEff * COLW
    this.effluxTxt.setText(`${Math.round(this.killEff * 100)}%`)
    this.comboTxt.setText(this.combo >= 2 ? `combo ×${this.combo}` : '')

    // patient reflects the worst dose-limiting toxicity
    const worst = Math.max(this.marrow, this.gut)
    this.patient.setDistress(Math.max(worst, this.hair) / 100)
    this.patient.setVital('Toxicity', worst < 20 ? 'mild' : worst < 55 ? 'moderate' : worst < 85 ? 'marked' : 'severe', worst >= 85 ? 'bad' : worst >= 55 ? 'warn' : 'good')
    this.patient.setEffect('nausea', this.gut >= 40, this.gut >= 85 ? 'bad' : 'warn')
    this.patient.setEffect('fatigue', this.marrow >= 40, this.marrow >= 85 ? 'bad' : 'warn')
    this.patient.setEffect('hairloss', this.hair >= 50)
  }

  private pulseFx(clean: boolean): void {
    this.cameras.main.flash(90, 30, 50, 60)
    const ring = this.add.circle(FX + FW / 2, FY + FH / 2, 10).setStrokeStyle(3, clean ? PAL.good : PAL.scrub, 0.5).setDepth(2)
    this.tweens.add({ targets: ring, radius: FW / 2, alpha: 0, duration: 320, onComplete: () => ring.destroy() })
  }

  // ---- intro / end ----
  private showIntro(): void {
    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(50).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, 660, 320, PAL.panel).setStrokeStyle(2, PAL.scrub)
    const tag = this.add.text(0, -134, 'CASE 4 — COLORECTAL CANCER', { fontFamily: FONT, fontSize: '12px', color: css(PAL.scrub) }).setOrigin(0.5)
    const title = this.add.text(0, -106, 'Cytotoxic chemotherapy', { fontFamily: FONT, fontSize: '22px', color: css(PAL.cream) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -72,
        'A classic cytotoxic kills cells while they replicate DNA in S-phase — and it can’t tell tumour from healthy, ' +
          'so it hits whatever is dividing: the tumour AND fast-turnover tissue (marrow, gut, hair).\n\n' +
          'Each cell glows in S-phase. PULSE the drug to strike every glowing cell at once. Tumour cells cycle fast, ' +
          'healthy tissue cycles slow — so time your pulses to tumour-lit moments. Clean pulses build a combo; efflux ' +
          'pumps blunt the drug as you go. Max out marrow or gut and it’s over.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 600 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    const start = new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 128,
      w: 240,
      h: 46,
      label: '▶ Begin treatment',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => {
        scrim.destroy()
        cont.destroy()
        start.destroy()
        this.playing = true
      },
    })
    start.setDepth(52)
  }

  private win(): void {
    if (this.done) return
    this.done = true
    Audio.sfx('win')
    this.outcome = 'win'
    if (!isPractice(this.launch)) {
      const c = State.case(CASE4_ID)
      if (!c.roomsCleared.includes('chemo')) c.roomsCleared.push('chemo')
      if (!c.resistance.includes('efflux')) c.resistance.push('efflux')
      c.complete = true
      State.save()
    }

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 662, 320, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -138, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -110, 'Response achieved', { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -76,
        `Tumour cleared — best combo ×${this.bestCombo}, worst toxicity ${Math.round(Math.max(this.marrow, this.gut))}%.\n\n` +
          'Real-world grounding: cell-cycle-specific cytotoxics (e.g. 5-FU) hit dividing cells, so the dose is capped by ' +
          'dose-limiting toxicity to fast-turnover tissue — marrow (myelosuppression) and gut (mucositis); alopecia comes ' +
          'too but is reversible. The gap between helping and harming is the THERAPEUTIC WINDOW, and efflux pumps ' +
          '(ABCB1/MRP1) narrow it over time — the rationale for combination regimens and cycle scheduling.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 604 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 130,
      w: 240,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, `Chemo: tumour cleared (best combo ×${this.bestCombo}). ✓`),
    }).setDepth(62)
  }

  private lose(reason: 'marrow' | 'gut'): void {
    if (this.done) return
    this.done = true
    Audio.sfx('lose')
    this.outcome = reason
    const organ = reason === 'marrow' ? 'bone marrow (myelosuppression)' : 'gut lining (mucositis)'
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 600, 264, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add.text(0, -96, 'Dose-limiting toxicity', { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -58,
        `You maxed out the ${organ} — the toxicity that caps a cytotoxic's dose. Your pulses were catching healthy ` +
          'dividing tissue, not just tumour. Wait for tumour-lit moments, let toxicity recover between pulses, and lean on ' +
          'clean-pulse combos for kill instead of spamming the drug.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 540 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, title, body])
    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 96, w: 210, h: 46, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(62)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 96,
      w: 210,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'Chemo: dose-limiting toxicity — ease the pulses and try again.'),
    }).setDepth(62)
  }

  private spark(x: number, y: number, color: number): void {
    const p = this.add.circle(x, y, 4, color, 0.9).setDepth(6)
    this.tweens.add({ targets: p, scale: 2.4, alpha: 0, duration: 240, onComplete: () => p.destroy() })
  }

  private flash(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '12px', color: css(color) }).setOrigin(0.5).setDepth(45)
    this.tweens.add({ targets: t, y: y - 20, alpha: 0, duration: 700, onComplete: () => t.destroy() })
  }
}
