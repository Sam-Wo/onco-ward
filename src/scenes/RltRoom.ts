// Radioligand therapy (RLT) minigame (Case 5, NEN) — v2, an aiming game (design mandate: a fun,
// distinct mechanic, not a chemo-twin timing bar). Mechanism = mechanic:
//   • AIM the injector at the pointer and FIRE Lu-177-DOTATATE. It binds somatostatin receptors
//     (SSTR) — so it only sticks to SSTR+ cells; SSTR-negative clones are invisible to it (resistance).
//   • BETA-CROSSFIRE: a bound cell's radiation has range, irradiating neighbours — the way to clear
//     the SSTR-negative clones is to dose an SSTR+ cell right next to them.
//   • MISSES (ligand that binds nothing) spill to the kidneys — the renal dose-limiting organ.
//   • Higher isotope activity = more dose per shot; firing spends activity, which regenerates.
//   • As you clear cells the tumour downregulates SSTR (resistance) — later cells bind less and spill
//     more to the kidneys.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'
import { PatientVitals } from '../systems/PatientVitals'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { Audio } from '../systems/audio'

const CASE_ID = 'nen_sstr'

// ---- tuning ----
const N_HIGH = 8 // SSTR-high cells
const N_LOW = 3 // SSTR-low cells (bind weakly)
const N_NEG = 3 // SSTR-negative clones — only crossfire can touch them (resistance)
const KILL_DOSE = 100 // dose to ablate a cell
const BASE_DOSE = 66 // dose from a perfect (full activity, full SSTR) direct hit
const CROSSFIRE_R = 74
const CROSSFIRE_FRAC = 0.5 // fraction of the delivered dose the neighbours absorb
const KIDNEY_LIMIT = 100
const KIDNEY_MISS = 3.5 // renal spill from a shot that binds nothing
const UNBOUND_SPILL = 3.5 // renal spill from the unbound fraction of a bound shot (rises as SSTR falls)
const ACT_REGEN = 0.45 // /s isotope activity recovery
const FIRE_COST = 0.15 // activity spent per shot
const FIRE_CD = 0.18
const SSTR_DECAY = 0.94 // global SSTR factor multiplier per cell ablated (downregulation)
const LIG_SPEED = 430
const LX = GAME_W / 2 - 130
const LY = 452

// field
const FX = 24
const FY = 76
const FW = 660
const FH = 344
// right column
const COLX = 704
const COLW = 250

interface Cell {
  kind: 'high' | 'low' | 'neg'
  x: number
  y: number
  sstr: number // baseline receptor level (1 high, 0.5 low, 0 neg)
  dose: number
  alive: boolean
  body: Phaser.GameObjects.Image
  ring: Phaser.GameObjects.Arc
  pips: Phaser.GameObjects.Image[]
}
interface Ligand {
  x: number
  y: number
  vx: number
  vy: number
  img: Phaser.GameObjects.Image
}

export default class RltRoom extends Phaser.Scene {
  private cells: Cell[] = []
  private ligands: Ligand[] = []
  private kidney = 0
  private activity = 1
  private sstrFactor = 1
  private cleared = 0
  private binds = 0
  private misses = 0
  private aim = -Math.PI / 2
  private fireCd = 0
  private playing = false
  private done = false
  private winPending = false
  private outcome: '' | 'win' | 'renal' = ''

  private aimG!: Phaser.GameObjects.Graphics
  private launcher!: Phaser.GameObjects.Container
  private clearedTxt!: Phaser.GameObjects.Text
  private kidFill!: Phaser.GameObjects.Rectangle
  private actFill!: Phaser.GameObjects.Rectangle
  private sstrFill!: Phaser.GameObjects.Rectangle
  private patient!: PatientVitals
  private keyFire!: Phaser.Input.Keyboard.Key
  private keyL!: Phaser.Input.Keyboard.Key
  private keyR!: Phaser.Input.Keyboard.Key
  private launch: LaunchData = {}

  constructor() {
    super('RltRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    this.cells = []
    this.ligands = []
    this.kidney = 0
    this.activity = 1
    this.sstrFactor = 1
    this.cleared = 0
    this.binds = 0
    this.misses = 0
    this.aim = -Math.PI / 2
    this.fireCd = 0
    this.playing = false
    this.done = false
    this.winPending = false
    this.outcome = ''

    this.makeTextures()
    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)
    label(this, GAME_W / 2, 22, 'PATIENT ROOM 5 — RADIOLIGAND THERAPY', 18, PAL.scrub)
    label(this, GAME_W / 2, 44, 'Aim Lu-177-DOTATATE at SSTR+ cells. Beta-crossfire hits neighbours; misses spill to the kidneys.', 11, PAL.muted)

    this.buildField()
    this.buildLauncher()
    this.buildRightColumn()
    this.patient = new PatientVitals(this, COLX, 64, COLW, 'Greta V., 58', ['nausea', 'fatigue'])
    this.patient.setVital('Renal dose', '0%', 'good')
    this.buildHud()
    this.setupInput()
    this.updateMeters()
    this.showIntro()
  }

  private makeTextures(): void {
    const g = this.add.graphics()
    if (!this.textures.exists('rlt_ligand')) {
      g.clear()
      g.fillStyle(0xffffff, 0.3).fillCircle(8, 8, 8)
      g.fillStyle(0xffffff, 1).fillCircle(8, 8, 4)
      g.generateTexture('rlt_ligand', 16, 16)
    }
    g.destroy()
  }

  // ---- field of neuroendocrine cells ----
  private buildField(): void {
    this.add.rectangle(FX, FY, FW, FH, PAL.panel, 0.4).setOrigin(0).setStrokeStyle(1, PAL.line)
    const spec: Cell['kind'][] = [
      ...Array(N_HIGH).fill('high'),
      ...Array(N_LOW).fill('low'),
      ...Array(N_NEG).fill('neg'),
    ]
    Phaser.Utils.Array.Shuffle(spec)
    // lay cells on a loose grid so crossfire clusters are readable
    const cols = 5
    let i = 0
    for (const kind of spec) {
      const cx = FX + 80 + (i % cols) * ((FW - 160) / (cols - 1)) + Phaser.Math.Between(-18, 18)
      const cy = FY + 54 + Math.floor(i / cols) * 84 + Phaser.Math.Between(-14, 14)
      this.spawnCell(kind, cx, cy)
      i++
    }
    label(this, FX + 8, FY + FH + 12, 'green receptors = SSTR+ (bindable) · dim = SSTR-low · no receptors = SSTR-negative (crossfire only)', 10, PAL.muted, 0)
  }

  private spawnCell(kind: Cell['kind'], x: number, y: number): void {
    const sstr = kind === 'high' ? 1 : kind === 'low' ? 0.5 : 0
    const tint = kind === 'neg' ? PAL.tumorLo : PAL.tumor
    const body = this.add.image(x, y, 'blob').setDisplaySize(38, 38).setTint(tint).setDepth(4)
    const ring = this.add.circle(x, y, 24).setStrokeStyle(3, PAL.good, 0).setDepth(3)
    const pips: Phaser.GameObjects.Image[] = []
    const nPip = kind === 'high' ? 4 : kind === 'low' ? 2 : 0
    for (let k = 0; k < nPip; k++) {
      const a = (k / nPip) * Math.PI * 2 + Phaser.Math.FloatBetween(0, 1)
      const pip = this.add.image(x + Math.cos(a) * 19, y + Math.sin(a) * 19, 'pip').setDisplaySize(10, 10).setTint(PAL.antigen).setAlpha(kind === 'low' ? 0.6 : 1).setDepth(5)
      pips.push(pip)
    }
    if (kind === 'neg') this.add.text(x, y + 24, 'SSTR–', { fontFamily: FONT, fontSize: '10px', color: css(PAL.warn) }).setOrigin(0.5).setDepth(5)
    this.tweens.add({ targets: body, scale: body.scale * 1.05, duration: 1100 + Phaser.Math.Between(0, 400), yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    this.cells.push({ kind, x, y, sstr, dose: 0, alive: true, body, ring, pips })
  }

  // ---- launcher ----
  private buildLauncher(): void {
    this.launcher = this.add.container(LX, LY).setDepth(8)
    const base = this.add.circle(0, 0, 16, PAL.scrub).setStrokeStyle(2, PAL.cream)
    const barrel = this.add.rectangle(0, -14, 8, 22, PAL.cream).setOrigin(0.5, 1)
    this.launcher.add([base, barrel])
    label(this, LX, LY + 26, 'Lu-177 injector', 10, PAL.muted)
    this.aimG = this.add.graphics().setDepth(7)
  }

  private buildRightColumn(): void {
    const row = (y: number, name: string, sub: string, color: number) => {
      label(this, COLX, y, name, 12, PAL.cream, 0)
      label(this, COLX + 78, y + 1, sub, 9, PAL.muted, 0)
      this.add.rectangle(COLX, y + 15, COLW, 14, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
      return this.add.rectangle(COLX, y + 15, 0, 14, color).setOrigin(0)
    }
    label(this, COLX, 214, 'TUMOUR CLEARED', 11, PAL.cream, 0)
    this.clearedTxt = this.add.text(COLX + COLW, 214, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.good) }).setOrigin(1, 0)
    this.add.rectangle(COLX, 230, COLW, 12, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    // (cleared bar drawn via clearedTxt + a subtle fill)
    this.kidFill = row(258, 'Kidney', 'renal dose limit', PAL.decoyB)
    this.add.rectangle(COLX + COLW - 2, 270, 3, 20, PAL.bad).setOrigin(0) // renal danger cap
    this.actFill = row(300, 'Activity', 'isotope power', PAL.decoyA)
    this.sstrFill = row(342, 'SSTR', 'downregulates', PAL.antigen)
  }

  private buildHud(): void {
    this.add.rectangle(0, GAME_H - 60, GAME_W, 60, PAL.ink).setOrigin(0).setStrokeStyle(1, PAL.line)
    new Button(this, { x: GAME_W / 2, y: GAME_H - 30, w: 240, h: 44, label: '◎ FIRE (Space / click)', color: PAL.scrub, textColor: PAL.ink, onClick: () => this.fire() }).setDepth(20)
    label(this, 24, GAME_H - 30, 'Aim at the pointer (or ◄ ►).\nHit SSTR+ cells; crossfire clears the SSTR– ones.', 11, PAL.muted, 0)
    label(this, GAME_W - 24, GAME_H - 30, 'Missed shots spill to the kidneys.\nWatch the renal dose.', 11, PAL.muted, 1)
  }

  private setupInput(): void {
    this.keyFire = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE)
    this.keyL = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT)
    this.keyR = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT)
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.y < LY) this.aim = Phaser.Math.Angle.Between(LX, LY, p.x, p.y)
    })
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.y < GAME_H - 60) this.fire()
    })
  }

  // ---- loop ----
  update(_t: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05)
    if (this.fireCd > 0) this.fireCd -= dt
    if (this.playing && !this.done) {
      this.activity = Math.min(1, this.activity + ACT_REGEN * dt)
      const rot = 2.6 * dt
      if (this.keyL.isDown) this.aim -= rot
      if (this.keyR.isDown) this.aim += rot
      this.aim = Phaser.Math.Clamp(this.aim, -Math.PI * 0.97, -Math.PI * 0.03)
      if (Phaser.Input.Keyboard.JustDown(this.keyFire)) this.fire()
    }
    this.stepLigands(dt)
    this.launcher.setRotation(this.aim + Math.PI / 2)
    this.redrawAim()
    this.updateMeters()
  }

  private redrawAim(): void {
    const g = this.aimG
    g.clear()
    if (!this.playing || this.done) return
    g.lineStyle(1, PAL.cream, 0.28)
    const dx = Math.cos(this.aim)
    const dy = Math.sin(this.aim)
    for (let d = 24; d < 260; d += 22) g.fillStyle(PAL.cream, 0.22).fillCircle(LX + dx * d, LY + dy * d, 1.6)
  }

  private fire(): void {
    if (!this.playing || this.done || this.fireCd > 0) return
    this.fireCd = FIRE_CD
    this.activity = Math.max(0, this.activity - FIRE_COST)
    Audio.sfx('fire')
    const dx = Math.cos(this.aim)
    const dy = Math.sin(this.aim)
    const img = this.add.image(LX + dx * 20, LY + dy * 20, 'rlt_ligand').setDisplaySize(14, 14).setTint(PAL.warn).setDepth(9)
    this.ligands.push({ x: LX + dx * 20, y: LY + dy * 20, vx: dx * LIG_SPEED, vy: dy * LIG_SPEED, img })
  }

  private stepLigands(dt: number): void {
    for (let i = this.ligands.length - 1; i >= 0; i--) {
      const lg = this.ligands[i]
      lg.x += lg.vx * dt
      lg.y += lg.vy * dt
      lg.img.setPosition(lg.x, lg.y)
      // bind the first SSTR-expressing cell it reaches (SSTR-negative cells are invisible to it)
      let bound = false
      for (const c of this.cells) {
        if (!c.alive || c.kind === 'neg') continue
        if (Phaser.Math.Distance.Between(lg.x, lg.y, c.x, c.y) < 22) {
          this.deliverToCell(c)
          bound = true
          break
        }
      }
      const off = lg.x < FX - 10 || lg.x > FX + FW + 10 || lg.y < FY - 10 || lg.y > LY + 20
      if (bound) {
        this.binds++
        lg.img.destroy()
        this.ligands.splice(i, 1)
      } else if (off) {
        this.misses++
        lg.img.destroy()
        this.ligands.splice(i, 1)
        this.addKidney(KIDNEY_MISS, lg.x, Math.max(FY, lg.y)) // unbound activity → renal spill
      }
    }
  }

  private deliverToCell(c: Cell): void {
    Audio.sfx('lyse')
    const eff = c.sstr * this.sstrFactor
    const dose = BASE_DOSE * this.activity * eff
    c.dose += dose
    this.spark(c.x, c.y, PAL.warn)
    // unbound fraction spills to the kidneys — worse as SSTR falls
    this.addKidney(UNBOUND_SPILL * (1 - eff), c.x, c.y)
    // beta-crossfire: neighbours (including SSTR-negative clones) absorb a fraction
    for (const o of this.cells) {
      if (o === c || !o.alive) continue
      if (Phaser.Math.Distance.Between(c.x, c.y, o.x, o.y) <= CROSSFIRE_R) {
        o.dose += dose * CROSSFIRE_FRAC
        this.spark(o.x, o.y, PAL.antigen)
        if (o.dose >= KILL_DOSE) this.killCell(o)
      }
    }
    this.refreshCell(c)
    if (c.dose >= KILL_DOSE) this.killCell(c)
  }

  private refreshCell(c: Cell): void {
    const f = Math.min(1, c.dose / KILL_DOSE)
    c.ring.setStrokeStyle(3, PAL.good, f * 0.9)
    c.ring.setScale(1 + f * 0.15)
  }

  private killCell(c: Cell): void {
    if (!c.alive) return
    c.alive = false
    this.cleared++
    this.sstrFactor = Math.max(0.15, this.sstrFactor * SSTR_DECAY) // the tumour downregulates SSTR
    const burst = this.add.particles(c.x, c.y, 'spark', { speed: { min: 40, max: 150 }, lifespan: 420, scale: { start: 0.9, end: 0 }, quantity: 12, tint: PAL.warn, blendMode: 'ADD', emitting: false })
    burst.explode(12)
    this.time.delayedCall(460, () => burst.destroy())
    c.pips.forEach((p) => p.destroy())
    this.tweens.add({ targets: [c.body, c.ring], scale: 0, alpha: 0, duration: 260, ease: 'Back.in', onComplete: () => { c.body.destroy(); c.ring.destroy() } })
    this.checkWin()
  }

  private addKidney(amount: number, x: number, y: number): void {
    if (amount <= 0) return
    this.kidney = Math.min(KIDNEY_LIMIT, this.kidney + amount)
    if (amount > 3) {
      Audio.sfx('alarm')
      this.flash(x, y - 16, `kidney +${amount.toFixed(0)}`, PAL.bad)
    }
    if (this.kidney >= KIDNEY_LIMIT && !this.done) this.fail('renal')
  }

  private checkWin(): void {
    // win when every SSTR-expressing (targetable) cell is ablated; SSTR-negative survivors = resistance
    if (this.cells.every((c) => c.kind === 'neg' || !c.alive) && !this.winPending && !this.done) {
      this.winPending = true
      this.playing = false
      this.revealResistance(() => this.win())
    }
  }

  private updateMeters(): void {
    const total = N_HIGH + N_LOW + N_NEG
    this.clearedTxt.setText(`${this.cleared}/${total}`)
    this.kidFill.width = (this.kidney / KIDNEY_LIMIT) * COLW
    this.kidFill.setFillStyle(this.kidney >= 85 ? PAL.bad : this.kidney >= 55 ? PAL.warn : PAL.decoyB)
    this.actFill.width = this.activity * COLW
    this.sstrFill.width = this.sstrFactor * COLW
    this.patient.setDistress(this.kidney / 100)
    this.patient.setVital('Renal dose', `${Math.round(this.kidney)}%`, this.kidney >= 85 ? 'bad' : this.kidney >= 55 ? 'warn' : 'good')
    this.patient.setEffect('fatigue', this.kidney >= 40, this.kidney >= 85 ? 'bad' : 'warn')
    this.patient.setEffect('nausea', this.kidney >= 65, 'warn')
  }

  // ---- resistance reveal + end ----
  private revealResistance(then: () => void): void {
    const survivors = this.cells.filter((c) => c.alive && c.kind === 'neg')
    if (survivors.length === 0) {
      then()
      return
    }
    const banner = this.add.text(GAME_W / 2, 108, '⚠ SSTR-negative clones escaped — the ligand never bound them', { fontFamily: FONT, fontSize: '16px', color: css(PAL.warn), backgroundColor: css(PAL.ink) }).setOrigin(0.5).setPadding(9, 5, 9, 5).setDepth(46).setAlpha(0)
    this.tweens.add({ targets: banner, alpha: 1, duration: 300 })
    survivors.forEach((c) => {
      c.ring.setStrokeStyle(3, PAL.warn, 1)
      this.tweens.add({ targets: c.ring, scale: { from: 1, to: 1.4 }, duration: 520, yoyo: true, repeat: 2, ease: 'Sine.inOut' })
    })
    this.time.delayedCall(2200, () => {
      banner.destroy()
      then()
    })
  }

  private win(): void {
    if (this.done) return
    Audio.sfx('win')
    this.done = true
    this.outcome = 'win'
    const survivors = this.cells.filter((c) => c.alive).length
    if (!isPractice(this.launch)) {
      const c = State.case(CASE_ID)
      if (!c.roomsCleared.includes('rlt')) c.roomsCleared.push('rlt')
      c.complete = true
      c.survivors = survivors
      if (!c.resistance.includes('sstr_down')) c.resistance.push('sstr_down')
      State.save()
    }

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(50).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, 664, 360, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -150, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -122, 'Partial response — kidneys spared', { fontFamily: FONT, fontSize: '21px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -88,
        `You ablated the SSTR-expressing tumour with a renal dose of ${Math.round(this.kidney)}/${KIDNEY_LIMIT}` +
          `${survivors > 0 ? `; ${survivors} SSTR-negative clone${survivors === 1 ? '' : 's'} slipped through crossfire.` : ' — and crossfire even cleared the SSTR-negative clones.'}\n\n` +
          'Real-world grounding: Lu-177-DOTATATE binds somatostatin receptor 2 (SSTR2) on neuroendocrine tumours; the ' +
          'beta particles cross-fire neighbouring cells. The kidneys are the dose-limiting organ — protected in the clinic ' +
          'by a co-infused amino-acid solution (lysine/arginine) that blocks tubular reabsorption. Treatment is a fixed few ' +
          'cycles ~8 weeks apart, and loss of SSTR expression (downregulation / dedifferentiation) is a real resistance route.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 604 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 150,
      w: 240,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, `Case 5: RLT partial response — kidneys spared (renal ${Math.round(this.kidney)}%). ✓`),
    }).setDepth(52)
  }

  private fail(reason: 'renal'): void {
    if (this.done) return
    Audio.sfx('lose')
    this.done = true
    this.outcome = reason
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(50).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, 600, 264, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add.text(0, -96, 'Renal dose limit exceeded', { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -58,
        'Too much unbound activity reached the kidneys — the dose-limiting organ in RLT. Aim to bind SSTR+ cells (misses ' +
          'spill renally), lean on crossfire to clear clusters, and remember that as SSTR downregulates more of each shot ' +
          'goes unbound to the kidneys — so bank tumour dose early while receptor expression is high.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 540 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, title, body])
    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 96, w: 210, h: 46, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(52)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 96,
      w: 210,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'Case 5: RLT — renal dose limit exceeded. Spare the kidneys and try again.'),
    }).setDepth(52)
  }

  // ---- intro / helpers ----
  private showIntro(): void {
    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 660, 314, PAL.panel).setStrokeStyle(2, PAL.scrub)
    const tag = this.add.text(0, -132, 'CASE 5 — NEUROENDOCRINE TUMOUR', { fontFamily: FONT, fontSize: '12px', color: css(PAL.scrub) }).setOrigin(0.5)
    const title = this.add.text(0, -104, 'Radioligand therapy (PRRT)', { fontFamily: FONT, fontSize: '22px', color: css(PAL.cream) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -70,
        'Lu-177-DOTATATE is a targeted radiopharmaceutical: a somatostatin analogue carries a beta-emitter straight to ' +
          'cells that display the SSTR receptor. AIM the injector and FIRE — the ligand binds SSTR+ cells and its ' +
          'radiation cross-fires the neighbours (the only way to reach SSTR-negative clones).\n\n' +
          'Shots that bind nothing spill to the kidneys — the dose-limiting organ. And as you clear cells the tumour ' +
          'downregulates SSTR, so later cells bind less and spill more. Ablate the tumour without maxing the kidneys.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 600 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    const start = new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 122,
      w: 240,
      h: 46,
      label: '▶ Begin therapy',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => {
        scrim.destroy()
        cont.destroy()
        start.destroy()
        this.playing = true
      },
    })
    start.setDepth(62)
  }

  private spark(x: number, y: number, color: number): void {
    const p = this.add.circle(x, y, 4, color, 0.9).setDepth(10)
    this.tweens.add({ targets: p, scale: 2.4, alpha: 0, duration: 240, onComplete: () => p.destroy() })
  }

  private flash(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '12px', color: css(color) }).setOrigin(0.5).setDepth(45)
    this.tweens.add({ targets: t, y: y - 20, alpha: 0, duration: 700, onComplete: () => t.destroy() })
  }
}
