// Radioligand therapy (RLT) minigame (Case 5, NEN) - v4, a WAVE-BASED BUBBLE-SHOOTER. The therapy runs
// as three treatment CYCLES, each a fresh lesion that's bigger, more resistant and descends harder than
// the last (rising tumor burden + dedifferentiation over cycles). Mechanism = mechanic:
//   • AIM the Lu-177-DOTATATE launcher (mouse / ◄ ►) and FIRE. The ligand bank-shoots up the field and
//     BINDS the first SSTR-expressing cell it touches, delivering dose; enough dose ABLATES the cell.
//   • SSTR-negative clones carry no receptor - the ligand is invisible to them and flies straight
//     through. They are radioresistant: the ONLY way to clear them is BETA-CROSSFIRE.
//   • BETA-CROSSFIRE / CHAINS: an ablated cell's beta particles irradiate its neighbors (SSTR-negative
//     ones too), which can ablate and chain onward - big chains score a COMBO. Chaining is how you
//     reach the receptor-negative clones.
//   • PRESSURE: within each cycle the lesion PROGRESSES - the cluster creeps toward a progression line
//     and buds new clones. If a cell reaches the line (or growth runs away) it's disease progression → LOSE.
//   • KIDNEY: a shot that binds nothing spills to the kidneys - the renal dose-limiting organ. Max it
//     out and you LOSE. So aimed shots are rewarded and spraying is punished.
//   • WIN when all three cycles are cleared; SSTR-negative survivors are tallied across cycles as the
//     resistance beat.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'
import { howToCard } from '../ui/howto'
import { PatientVitals } from '../systems/PatientVitals'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { Audio } from '../systems/audio'

const CASE_ID = 'nen_sstr'

// ---- dosing ----
const KILL_DOSE = 100
const DOSE_HIGH = 58 // dose per bind on an SSTR-high cell (2 binds ablate)
const DOSE_LOW = 34 // dose per bind on an SSTR-low cell (3 binds ablate)
const CROSSFIRE_DOSE = 44 // beta dose to each neighbor when a cell ablates. Below the 58 a one-hit
// SSTR-high cell already carries, so a single crossfire alone can't detonate a once-dosed cell - 
// chains need setup and don't cascade the whole board.
const CROSSFIRE_DECAY = 0.5 // crossfire weakens each hop from the seed, so cascades burn out fast
const CROSSFIRE_R = 58 // range of the beta crossfire (reaches immediate neighbors only)

// ---- kidney (renal dose-limiting organ) ----
const KIDNEY_LIMIT = 100
const KIDNEY_MISS = 8 // renal spill from a shot that binds nothing
const KIDNEY_LOWSPILL = 2.5 // partial spill from an incomplete SSTR-low bind
const KIDNEY_CLEAR = 1.8 // /s renal clearance (the amino-acid nephroprotection)
const KIDNEY_CYCLE_RECOVERY = 0.5 // fraction of renal dose that clears in the gap BEFORE each new cycle
// (PRRT cycles are ~8 weeks apart so the kidneys recover - but only partly, so dose still carries over)

// ---- pressure (shared caps) ----
const DESCENT_MAX = 24 // px/s ceiling on any cycle's creep
const CELL_CAP = 30 // uncontrolled growth within a cycle = progression (safety lose)

// ---- treatment cycles: each bigger, more SSTR-negative, faster + starting closer to the line ----
interface WaveSpec {
  label: string
  high: number
  low: number
  neg: number
  cols: number
  headStart: number // initial descent offset - later lesions present nearer the progression line
  descentBase: number
  descentAccel: number
  budInterval: number
  budNegChance: number
}
const WAVES: WaveSpec[] = [
  // Cycle 1 - small, gentle: teaches the loop.
  { label: 'Primary lesion', high: 8, low: 3, neg: 2, cols: 5, headStart: 0, descentBase: 4, descentAccel: 0.14, budInterval: 6.5, budNegChance: 0.18 },
  // Cycle 2 - bigger, more resistant, faster.
  { label: 'Nodal spread', high: 11, low: 5, neg: 3, cols: 6, headStart: 14, descentBase: 5.5, descentAccel: 0.18, budInterval: 5.5, budNegChance: 0.26 },
  // Cycle 3 - largest, dedifferentiated, presses from the start.
  { label: 'Dedifferentiated relapse', high: 13, low: 6, neg: 5, cols: 6, headStart: 24, descentBase: 7, descentAccel: 0.22, budInterval: 4.5, budNegChance: 0.36 },
]

// ---- launcher / ligand ----
const FIRE_CD = 0.42
const LIG_SPEED = 470
const LIG_R = 7

// ---- geometry ----
const FX = 20
const FY = 60
const FW = 676
const FBOT = 470
const PROG_Y = 410 // progression line
const LX = FX + FW / 2 // launcher x (field center)
const LY = 446
const CELL_R = 19
const CELL_D = 38
const GRID_CX = 50 // column spacing
const GRID_RY = 40 // row spacing
const TOP_Y = 92 // top row baseline
const COLX = 704
const COLW = 250

type Kind = 'high' | 'low' | 'neg'

interface Cell {
  kind: Kind
  x: number // fixed field x
  baseY: number // y before the descent offset (screen y = baseY + descentY)
  sstr: number
  dose: number
  alive: boolean
  cont: Phaser.GameObjects.Container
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
  private clearedTargets = 0 // SSTR-expressing cells ablated THIS cycle (drives the progress bar)
  private clearedNeg = 0 // SSTR-negative clones ablated via crossfire this cycle
  private bestCombo = 0 // best beta-chain across the whole session
  private progression = 0

  private waveIdx = -1
  private spec: WaveSpec = WAVES[0]
  private escapedTotal = 0 // SSTR-negative clones that escaped, tallied across all cycles
  private resolving = false // guards the wave-clear / transition window

  private descentY = 0
  private descentSpeed = WAVES[0].descentBase
  private elapsed = 0
  private budTimer = WAVES[0].budInterval

  private aim = -Math.PI / 2
  private fireCd = 0
  private playing = false
  private done = false
  private outcome: '' | 'win' | 'renal' | 'progression' = ''

  private aimG!: Phaser.GameObjects.Graphics
  private launcher!: Phaser.GameObjects.Container
  private progLine!: Phaser.GameObjects.Rectangle
  private waveTxt!: Phaser.GameObjects.Text
  private clearedTxt!: Phaser.GameObjects.Text
  private clearFill!: Phaser.GameObjects.Rectangle
  private kidFill!: Phaser.GameObjects.Rectangle
  private progFill!: Phaser.GameObjects.Rectangle
  private comboTxt!: Phaser.GameObjects.Text
  private patient!: PatientVitals
  private keyFire!: Phaser.Input.Keyboard.Key
  private keyL!: Phaser.Input.Keyboard.Key
  private keyR!: Phaser.Input.Keyboard.Key
  private introObjs: Phaser.GameObjects.GameObject[] = []
  private launch: LaunchData = {}

  constructor() {
    super('RltRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    addExitHatch(this, this.launch)
    this.cells = []
    this.ligands = []
    this.kidney = 0
    this.clearedTargets = 0
    this.clearedNeg = 0
    this.bestCombo = 0
    this.progression = 0
    this.waveIdx = -1
    this.spec = WAVES[0]
    this.escapedTotal = 0
    this.resolving = false
    this.descentY = 0
    this.descentSpeed = WAVES[0].descentBase
    this.elapsed = 0
    this.budTimer = WAVES[0].budInterval
    this.aim = -Math.PI / 2
    this.fireCd = 0
    this.playing = false
    this.done = false
    this.outcome = ''
    this.introObjs = []

    this.makeTextures()
    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)
    label(this, GAME_W / 2, 22, 'PATIENT ROOM 5 - RADIOLIGAND THERAPY', 18, PAL.scrub)
    label(this, GAME_W / 2, 44, 'Three treatment cycles, each a bigger, more resistant lesion. Bank Lu-177 into SSTR+ cells; spare the kidneys.', 11, PAL.muted)

    this.buildFieldChrome()
    this.buildLauncher()
    this.buildRightColumn()
    this.patient = new PatientVitals(this, COLX, 64, COLW, 'Greta V., 58', ['nausea', 'fatigue'], 'portrait_greta')
    this.patient.setVital('Renal dose', '0%', 'good')
    this.buildHud()
    this.setupInput()
    this.updateMeters()
    this.showIntro()
  }

  private makeTextures(): void {
    if (!this.textures.exists('rlt_ligand')) {
      const g = this.add.graphics()
      g.fillStyle(0xffffff, 0.28).fillCircle(8, 8, 8)
      g.fillStyle(0xffffff, 1).fillCircle(8, 8, 4)
      g.generateTexture('rlt_ligand', 16, 16)
      g.destroy()
    }
  }

  // ---- static field chrome (built once; the cluster itself is rebuilt each cycle) ----
  private buildFieldChrome(): void {
    this.add.rectangle(FX, FY, FW, FBOT - FY, PAL.panel, 0.32).setOrigin(0).setStrokeStyle(1, PAL.line)

    // progression line: cross it and the tumor has progressed
    this.progLine = this.add.rectangle(FX, PROG_Y, FW, 3, PAL.bad, 0.55).setOrigin(0).setDepth(2)
    for (let x = FX + 6; x < FX + FW; x += 26) this.add.rectangle(x, PROG_Y - 4, 12, 2, PAL.bad, 0.35).setOrigin(0).setDepth(2)
    this.add.text(FX + FW - 6, PROG_Y - 16, 'PROGRESSION LINE', { fontFamily: FONT, fontSize: '10px', color: css(PAL.bad) }).setOrigin(1, 0).setDepth(2)

    // cycle counter, top-left of the field
    this.waveTxt = this.add.text(FX + 8, FY + 8, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub) }).setOrigin(0, 0).setDepth(6)
    label(this, FX + 8, FBOT + 4, 'green pips = SSTR+ (bindable) · dim pips = SSTR-low · no pips = SSTR-negative (crossfire only)', 10, PAL.muted, 0)
  }

  // ---- per-cycle cluster ----
  private buildCluster(): void {
    const kinds: Kind[] = [...Array(this.spec.high).fill('high'), ...Array(this.spec.low).fill('low'), ...Array(this.spec.neg).fill('neg')]
    Phaser.Utils.Array.Shuffle(kinds)
    const cols = this.spec.cols
    const startX = FX + FW / 2 - ((cols - 1) * GRID_CX) / 2
    let i = 0
    for (const kind of kinds) {
      const row = Math.floor(i / cols)
      const col = i % cols
      const x = startX + col * GRID_CX + (row % 2) * (GRID_CX / 2)
      const baseY = TOP_Y + row * GRID_RY
      this.spawnCell(kind, x, baseY)
      i++
    }
  }

  private spawnCell(kind: Kind, x: number, baseY: number): void {
    const sstr = kind === 'high' ? 1 : kind === 'low' ? 0.5 : 0
    const tint = kind === 'neg' ? PAL.tumorLo : PAL.tumor
    const cont = this.add.container(x, baseY + this.descentY).setDepth(4)
    const ring = this.add.circle(0, 0, CELL_R + 3, PAL.good, 0).setStrokeStyle(3, PAL.good, 0)
    const body = this.add.image(0, 0, 'blob').setDisplaySize(CELL_D, CELL_D).setTint(tint)
    cont.add([ring, body])
    const pips: Phaser.GameObjects.Image[] = []
    const nPip = kind === 'high' ? 4 : kind === 'low' ? 2 : 0
    for (let k = 0; k < nPip; k++) {
      const a = (k / nPip) * Math.PI * 2 + Phaser.Math.FloatBetween(0, 1)
      const pip = this.add.image(Math.cos(a) * 18, Math.sin(a) * 18, 'pip').setDisplaySize(10, 10).setTint(PAL.antigen).setAlpha(kind === 'low' ? 0.55 : 1)
      cont.add(pip)
      pips.push(pip)
    }
    if (kind === 'neg') cont.add(this.add.text(0, CELL_R + 2, 'SSTR–', { fontFamily: FONT, fontSize: '10px', color: css(PAL.warn) }).setOrigin(0.5))
    this.tweens.add({ targets: body, scale: body.scale * 1.05, duration: 1100 + Phaser.Math.Between(0, 400), yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    this.cells.push({ kind, x, baseY, sstr, dose: 0, alive: true, cont, body, ring, pips })
  }

  // ---- launcher ----
  private buildLauncher(): void {
    this.aimG = this.add.graphics().setDepth(7)
    this.launcher = this.add.container(LX, LY).setDepth(8)
    const base = this.add.circle(0, 0, 16, PAL.scrub).setStrokeStyle(2, PAL.cream)
    const barrel = this.add.rectangle(0, -14, 8, 22, PAL.cream).setOrigin(0.5, 1)
    this.launcher.add([base, barrel])
    label(this, LX, LY + 26, 'Lu-177 launcher', 10, PAL.muted)
  }

  private buildRightColumn(): void {
    const rowBar = (y: number, name: string, sub: string, color: number): Phaser.GameObjects.Rectangle => {
      label(this, COLX, y, name, 12, PAL.cream, 0)
      label(this, COLX + 92, y + 1, sub, 9, PAL.muted, 0)
      this.add.rectangle(COLX, y + 15, COLW, 14, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
      return this.add.rectangle(COLX, y + 15, 0, 14, color).setOrigin(0)
    }
    label(this, COLX, 218, 'SSTR+ CLEARED (cycle)', 11, PAL.cream, 0)
    this.clearedTxt = this.add.text(COLX + COLW, 218, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.good) }).setOrigin(1, 0)
    this.add.rectangle(COLX, 234, COLW, 12, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.clearFill = this.add.rectangle(COLX, 234, 0, 12, PAL.good).setOrigin(0)

    this.kidFill = rowBar(260, 'Kidney', 'renal dose limit', PAL.decoyB)
    this.add.rectangle(COLX + COLW - 2, 275, 3, 14, PAL.bad).setOrigin(0) // renal danger cap
    this.progFill = rowBar(300, 'Progression', 'toward the line', PAL.warn)
    this.comboTxt = this.add.text(COLX, 342, 'Best β-chain: - ', { fontFamily: FONT, fontSize: '12px', color: css(PAL.antigen) }).setOrigin(0, 0)
  }

  private buildHud(): void {
    this.add.rectangle(0, GAME_H - 60, GAME_W, 60, PAL.ink).setOrigin(0).setStrokeStyle(1, PAL.line)
    new Button(this, { x: GAME_W / 2, y: GAME_H - 30, w: 240, h: 44, label: '◎ FIRE (Space / click)', color: PAL.scrub, textColor: PAL.ink, onClick: () => this.fire() }).setDepth(20)
    label(this, 24, GAME_H - 30, 'Aim at the pointer (or ◄ ►); shots bank off the walls.\nBind SSTR+ cells; crossfire clears the SSTR– ones.', 11, PAL.muted, 0)
    label(this, GAME_W - 24, GAME_H - 30, 'Missed shots spill to the kidneys.\nClear each cycle before it crosses the line.', 11, PAL.muted, 1)
  }

  private setupInput(): void {
    this.keyFire = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE)
    this.keyL = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT)
    this.keyR = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT)
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.y < LY - 4) this.aimAtPoint(p.x, p.y)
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
      const rot = 2.6 * dt
      if (this.keyL.isDown) this.aim -= rot
      if (this.keyR.isDown) this.aim += rot
      this.aim = Phaser.Math.Clamp(this.aim, -Math.PI * 0.9, -Math.PI * 0.1)
      if (Phaser.Input.Keyboard.JustDown(this.keyFire)) this.fire()
      this.kidney = Math.max(0, this.kidney - KIDNEY_CLEAR * dt)
      this.stepPressure(dt)
    }
    this.stepLigands(dt)
    this.launcher.setRotation(this.aim + Math.PI / 2)
    this.redrawAim()
    this.updateMeters()
  }

  // tumor progression within a cycle: the cluster creeps toward the line and buds new clones
  private stepPressure(dt: number): void {
    this.elapsed += dt
    this.descentSpeed = Math.min(DESCENT_MAX, this.spec.descentBase + this.spec.descentAccel * this.elapsed)
    this.descentY += this.descentSpeed * dt

    this.budTimer -= dt
    const live = this.liveCount()
    if (this.budTimer <= 0 && live > 0) {
      this.budTimer = this.spec.budInterval
      if (live < CELL_CAP) this.bud()
    }

    let maxSy = TOP_Y
    let reached = false
    for (const c of this.cells) {
      if (!c.alive) continue
      const sy = c.baseY + this.descentY
      c.cont.setY(sy)
      if (sy > maxSy) maxSy = sy
      if (sy >= PROG_Y) reached = true
    }
    this.progression = Phaser.Math.Clamp((maxSy - TOP_Y) / (PROG_Y - TOP_Y), 0, 1)
    if (reached || this.liveCount() > CELL_CAP) this.fail('progression')
  }

  // a living clone divides, seeding a daughter in the first free adjacent slot
  private bud(): void {
    const living = this.cells.filter((c) => c.alive)
    if (living.length === 0) return
    const parent = living[Phaser.Math.Between(0, living.length - 1)]
    const offs = [
      [GRID_CX, 0],
      [-GRID_CX, 0],
      [GRID_CX / 2, GRID_RY],
      [-GRID_CX / 2, GRID_RY],
      [GRID_CX / 2, -GRID_RY],
      [-GRID_CX / 2, -GRID_RY],
    ]
    Phaser.Utils.Array.Shuffle(offs)
    for (const [dx, dy] of offs) {
      const nx = parent.x + dx
      const nbaseY = parent.baseY + dy
      const sy = nbaseY + this.descentY
      if (nx < FX + CELL_R || nx > FX + FW - CELL_R) continue
      if (sy < FY + CELL_R || sy > PROG_Y - GRID_RY) continue
      if (this.cellNear(nx, sy, GRID_CX * 0.7)) continue
      const kind: Kind = Math.random() < this.spec.budNegChance ? 'neg' : Math.random() < 0.7 ? 'high' : 'low'
      this.spawnCell(kind, nx, nbaseY)
      const nc = this.cells[this.cells.length - 1]
      this.tweens.add({ targets: nc.cont, scale: { from: 0, to: 1 }, duration: 260, ease: 'Back.out' })
      this.flash(nx, sy - CELL_R - 6, 'clone buds', PAL.warn)
      return
    }
  }

  private cellNear(x: number, sy: number, r: number): boolean {
    return this.cells.some((c) => c.alive && Phaser.Math.Distance.Between(x, sy, c.cont.x, c.cont.y) < r)
  }

  private redrawAim(): void {
    const g = this.aimG
    g.clear()
    if (!this.playing || this.done) return
    let x = LX + Math.cos(this.aim) * 20
    let y = LY + Math.sin(this.aim) * 20
    let vx = Math.cos(this.aim)
    let vy = Math.sin(this.aim)
    let hit: { x: number; y: number } | null = null
    for (let step = 0; step < 240; step++) {
      x += vx * 4
      y += vy * 4
      if (x <= FX + LIG_R && vx < 0) {
        x = FX + LIG_R
        vx = -vx
      } else if (x >= FX + FW - LIG_R && vx > 0) {
        x = FX + FW - LIG_R
        vx = -vx
      }
      if (y <= FY + LIG_R) break
      if (this.targetAt(x, y)) {
        hit = { x, y }
        break
      }
      if (step % 3 === 0) g.fillStyle(PAL.cream, 0.22).fillCircle(x, y, 1.8)
    }
    if (hit) {
      g.lineStyle(1.5, PAL.antigen, 0.8).strokeCircle(hit.x, hit.y, CELL_R + 2)
    }
  }

  // the first SSTR-expressing cell within reach of a point (SSTR-negative cells are invisible)
  private targetAt(x: number, y: number): Cell | null {
    let best = CELL_R + LIG_R
    let found: Cell | null = null
    for (const c of this.cells) {
      if (!c.alive || c.kind === 'neg') continue
      const d = Phaser.Math.Distance.Between(x, y, c.cont.x, c.cont.y)
      if (d <= best) {
        best = d
        found = c
      }
    }
    return found
  }

  private fire(): void {
    if (!this.playing || this.done || this.fireCd > 0) return
    this.fireCd = FIRE_CD
    Audio.sfx('fire')
    const dx = Math.cos(this.aim)
    const dy = Math.sin(this.aim)
    const img = this.add.image(LX + dx * 20, LY + dy * 20, 'rlt_ligand').setDisplaySize(14, 14).setTint(PAL.warn).setDepth(9)
    this.ligands.push({ x: LX + dx * 20, y: LY + dy * 20, vx: dx * LIG_SPEED, vy: dy * LIG_SPEED, img })
  }

  private stepLigands(dt: number): void {
    for (let i = this.ligands.length - 1; i >= 0; i--) {
      const lg = this.ligands[i]
      const steps = Math.max(1, Math.ceil((LIG_SPEED * dt) / LIG_R))
      const sdt = dt / steps
      let result: 'fly' | 'bind' | 'miss' = 'fly'
      for (let s = 0; s < steps; s++) {
        lg.x += lg.vx * sdt
        lg.y += lg.vy * sdt
        if (lg.x <= FX + LIG_R && lg.vx < 0) {
          lg.x = FX + LIG_R
          lg.vx = -lg.vx
        } else if (lg.x >= FX + FW - LIG_R && lg.vx > 0) {
          lg.x = FX + FW - LIG_R
          lg.vx = -lg.vx
        }
        const c = this.targetAt(lg.x, lg.y)
        if (c) {
          this.bindCell(c)
          result = 'bind'
          break
        }
        if (lg.y <= FY + LIG_R) {
          result = 'miss'
          break
        }
      }
      lg.img.setPosition(lg.x, lg.y)
      if (result === 'bind') {
        lg.img.destroy()
        this.ligands.splice(i, 1)
      } else if (result === 'miss') {
        lg.img.destroy()
        this.ligands.splice(i, 1)
        if (this.playing) this.addKidney(KIDNEY_MISS, lg.x, Math.max(FY + 8, lg.y)) // unbound activity → renal spill
      }
    }
  }

  private bindCell(c: Cell): void {
    const dose = c.kind === 'high' ? DOSE_HIGH : DOSE_LOW
    c.dose += dose
    this.spark(c.cont.x, c.cont.y, PAL.antigen)
    if (c.kind === 'low') this.addKidney(KIDNEY_LOWSPILL, c.cont.x, c.cont.y) // weak binding → some spill
    this.refreshCell(c)
    if (c.dose >= KILL_DOSE) {
      const combo = this.processAblation(c)
      Audio.sfx('lyse')
      if (combo >= 2) this.comboBanner(combo, c.x, c.baseY + this.descentY)
      this.checkWaveClear()
    } else {
      Audio.sfx('bind')
    }
  }

  // ablate a seed cell and propagate beta-crossfire outward (BFS), returning the chain size. The
  // crossfire weakens with each hop from the seed (CROSSFIRE_DECAY), so a chain reaches the immediate
  // pre-dosed cells and then burns out instead of cascading the whole board.
  private processAblation(first: Cell): number {
    const queue: { c: Cell; depth: number }[] = [{ c: first, depth: 0 }]
    let combo = 0
    while (queue.length > 0) {
      const { c, depth } = queue.shift()!
      if (!c.alive) continue
      this.doAblate(c)
      combo++
      const cf = CROSSFIRE_DOSE * Math.pow(CROSSFIRE_DECAY, depth)
      if (cf < 4) continue // negligibly weak this deep - stop propagating
      for (const o of this.cells) {
        if (!o.alive || o === c) continue
        if (Phaser.Math.Distance.Between(c.cont.x, c.cont.y, o.cont.x, o.cont.y) <= CROSSFIRE_R) {
          o.dose += cf
          this.crossSpark(c, o)
          this.refreshCell(o)
          if (o.dose >= KILL_DOSE) queue.push({ c: o, depth: depth + 1 })
        }
      }
    }
    if (combo > this.bestCombo) this.bestCombo = combo
    return combo
  }

  private doAblate(c: Cell): void {
    if (!c.alive) return
    c.alive = false
    if (c.kind === 'neg') this.clearedNeg++
    else this.clearedTargets++
    const wx = c.cont.x
    const wy = c.cont.y
    const burst = this.add.particles(wx, wy, 'spark', { speed: { min: 40, max: 150 }, lifespan: 420, scale: { start: 0.9, end: 0 }, quantity: 12, tint: c.kind === 'neg' ? PAL.antigen : PAL.warn, blendMode: 'ADD', emitting: false })
    burst.explode(12)
    this.time.delayedCall(460, () => burst.destroy())
    c.pips.forEach((p) => p.destroy())
    this.tweens.add({ targets: c.cont, scale: 0, alpha: 0, duration: 260, ease: 'Back.in', onComplete: () => c.cont.destroy() })
  }

  private refreshCell(c: Cell): void {
    const f = Math.min(1, c.dose / KILL_DOSE)
    c.ring.setStrokeStyle(3, PAL.good, f * 0.9)
    c.ring.setScale(1 + f * 0.14)
  }

  private crossSpark(from: Cell, to: Cell): void {
    const g = this.add.graphics().setDepth(9)
    g.lineStyle(2, PAL.antigen, 0.8).lineBetween(from.cont.x, from.cont.y, to.cont.x, to.cont.y)
    this.tweens.add({ targets: g, alpha: 0, duration: 200, onComplete: () => g.destroy() })
    this.spark(to.cont.x, to.cont.y, PAL.antigen)
  }

  private comboBanner(n: number, x: number, y: number): void {
    Audio.sfx('confirm')
    this.cameras.main.shake(120, 0.003 + Math.min(n, 6) * 0.0008)
    const t = this.add
      .text(x, y - 30, `β CROSSFIRE CHAIN ×${n}`, { fontFamily: FONT, fontSize: '16px', color: css(PAL.antigen), backgroundColor: css(PAL.ink) })
      .setOrigin(0.5)
      .setPadding(6, 3, 6, 3)
      .setDepth(30)
      .setScale(0.6)
    this.tweens.add({ targets: t, scale: 1, y: y - 46, duration: 260, ease: 'Back.out' })
    this.time.delayedCall(900, () => this.tweens.add({ targets: t, alpha: 0, duration: 300, onComplete: () => t.destroy() }))
  }

  private addKidney(amount: number, x: number, y: number): void {
    if (amount <= 0) return
    this.kidney = Math.min(KIDNEY_LIMIT, this.kidney + amount)
    if (amount >= KIDNEY_MISS) {
      if (this.kidney >= 60) Audio.sfx('alarm')
      this.flash(x, y - 12, `renal +${amount.toFixed(0)}`, PAL.bad)
    }
    if (this.kidney >= KIDNEY_LIMIT && !this.done) this.fail('renal')
  }

  private liveCount(): number {
    let n = 0
    for (const c of this.cells) if (c.alive) n++
    return n
  }

  private liveTargets(): number {
    let n = 0
    for (const c of this.cells) if (c.alive && c.kind !== 'neg') n++
    return n
  }

  // ---- wave lifecycle ----
  private startWave(n: number): void {
    this.clearField()
    if (n > 0) this.kidney *= 1 - KIDNEY_CYCLE_RECOVERY // kidneys recover (partly) in the gap between cycles
    this.waveIdx = n
    this.spec = WAVES[n]
    this.descentY = this.spec.headStart
    this.descentSpeed = this.spec.descentBase
    this.elapsed = 0
    this.budTimer = this.spec.budInterval
    this.clearedTargets = 0
    this.clearedNeg = 0
    this.resolving = false
    this.buildCluster()
    this.playing = true
    this.banner(`CYCLE ${n + 1} / ${WAVES.length} - ${this.spec.label}`, PAL.scrub)
    this.updateMeters()
  }

  // called after every ablation: when a cycle's SSTR+ cells are all cleared, advance or win
  private checkWaveClear(): void {
    if (this.resolving || this.done || !this.playing) return
    if (this.liveTargets() !== 0) return
    this.resolving = true
    this.playing = false
    this.clearLigands()
    const negSurvivors = this.cells.filter((c) => c.alive && c.kind === 'neg').length

    if (this.waveIdx >= WAVES.length - 1) {
      // final cycle: dramatise the resistant survivors, then win (tallying them into the total)
      this.revealResistance(() => {
        this.escapedTotal += negSurvivors
        this.win()
      })
      return
    }
    // non-final cycle: tally escapees and run a short "next lesion" beat before the next cycle
    this.escapedTotal += negSurvivors
    Audio.sfx('confirm')
    this.transitionBeat(negSurvivors, () => this.startWave(this.waveIdx + 1))
  }

  private transitionBeat(escaped: number, then: () => void): void {
    this.clearField()
    const next = this.waveIdx + 2
    const nextSpec = WAVES[this.waveIdx + 1]
    const cont = this.add.container(GAME_W / 2, 214).setDepth(40).setAlpha(0)
    const t1 = this.add.text(0, -30, `CYCLE ${next} - NEXT LESION`, { fontFamily: FONT, fontSize: '24px', color: css(PAL.scrub) }).setOrigin(0.5)
    const t2 = this.add.text(0, 2, nextSpec.label, { fontFamily: FONT, fontSize: '16px', color: css(PAL.cream) }).setOrigin(0.5)
    const t3 = this.add
      .text(0, 30, escaped > 0 ? `${escaped} SSTR-negative clone${escaped === 1 ? '' : 's'} escaped this cycle` : 'lesion cleared - no clones escaped', {
        fontFamily: FONT,
        fontSize: '12px',
        color: css(escaped > 0 ? PAL.warn : PAL.good),
      })
      .setOrigin(0.5)
    const t4 = this.add.text(0, 50, '~8-week gap - kidneys partly recover', { fontFamily: FONT, fontSize: '11px', color: css(PAL.scrub) }).setOrigin(0.5)
    cont.add([t1, t2, t3, t4])
    this.tweens.add({ targets: cont, alpha: 1, duration: 300 })
    this.time.delayedCall(1600, () => this.tweens.add({ targets: cont, alpha: 0, duration: 300, onComplete: () => { cont.destroy(); then() } }))
  }

  private clearLigands(): void {
    for (const lg of this.ligands) lg.img.destroy()
    this.ligands = []
  }

  private clearField(): void {
    for (const c of this.cells) {
      this.tweens.killTweensOf(c.body)
      this.tweens.killTweensOf(c.cont)
      c.pips.forEach((p) => p.destroy())
      c.cont.destroy()
    }
    this.cells = []
    this.clearLigands()
  }

  private updateMeters(): void {
    const cleared = this.clearedTargets
    const remaining = this.liveTargets()
    const denom = Math.max(1, cleared + remaining)
    this.waveTxt.setText(this.waveIdx < 0 ? '' : `CYCLE ${this.waveIdx + 1} / ${WAVES.length} - ${this.spec.label}`)
    this.clearedTxt.setText(`${cleared} · ${remaining} left`)
    this.clearFill.width = (cleared / denom) * COLW

    this.kidFill.width = (this.kidney / KIDNEY_LIMIT) * COLW
    this.kidFill.setFillStyle(this.kidney >= 85 ? PAL.bad : this.kidney >= 55 ? PAL.warn : PAL.decoyB)

    this.progFill.width = this.progression * COLW
    this.progFill.setFillStyle(this.progression >= 0.8 ? PAL.bad : this.progression >= 0.55 ? PAL.warn : PAL.good)
    this.progLine.setFillStyle(PAL.bad, 0.35 + this.progression * 0.5)

    this.comboTxt.setText(this.bestCombo >= 2 ? `Best β-chain: ×${this.bestCombo}` : 'Best β-chain: - ')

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
    const banner = this.add
      .text(GAME_W / 2, 108, '⚠ SSTR-negative clones escaped - the ligand never bound them', { fontFamily: FONT, fontSize: '16px', color: css(PAL.warn), backgroundColor: css(PAL.ink) })
      .setOrigin(0.5)
      .setPadding(9, 5, 9, 5)
      .setDepth(46)
      .setAlpha(0)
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
    this.playing = false
    this.outcome = 'win'
    const escaped = this.escapedTotal
    if (!isPractice(this.launch)) {
      const c = State.case(CASE_ID)
      if (!c.roomsCleared.includes('rlt')) c.roomsCleared.push('rlt')
      c.complete = true
      c.survivors = escaped
      if (!c.resistance.includes('sstr_down')) c.resistance.push('sstr_down')
      State.save()
    }

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(50).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, 664, 372, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -158, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -130, 'Partial response - kidneys spared', { fontFamily: FONT, fontSize: '21px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -96,
        `Over ${WAVES.length} treatment cycles you ablated the SSTR-expressing tumor with a renal dose of ${Math.round(this.kidney)}/${KIDNEY_LIMIT}` +
          `${escaped > 0 ? `; ${escaped} SSTR-negative clone${escaped === 1 ? '' : 's'} escaped the crossfire across the cycles.` : ' - and beta-crossfire cleared the SSTR-negative clones too.'}` +
          `${this.bestCombo >= 3 ? ` Best beta-chain: ×${this.bestCombo}.` : ''}\n\n` +
          'Real-world grounding: Lu-177-DOTATATE binds somatostatin receptor 2 (SSTR2) on neuroendocrine tumors; its ' +
          'beta particles have a short tissue range, so an ablated cell cross-fires its neighbors - including receptor-negative ' +
          'clones the ligand cannot target. PRRT is given as a fixed course of cycles (~4, eight weeks apart); the kidneys are ' +
          'the dose-limiting organ, protected in the clinic by a co-infused amino-acid solution (lysine/arginine) that blocks ' +
          'tubular reabsorption. Loss of SSTR expression (downregulation / dedifferentiation) is a real route to resistance - ' +
          'later cycles harbour more receptor-negative clones.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 604 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 156,
      w: 240,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, `Case 5: RLT partial response over ${WAVES.length} cycles - kidneys spared (renal ${Math.round(this.kidney)}%). ✓`),
    }).setDepth(52)
  }

  private fail(reason: 'renal' | 'progression'): void {
    if (this.done) return
    Audio.sfx('lose')
    this.done = true
    this.playing = false
    this.outcome = reason
    const renal = reason === 'renal'
    const cycle = this.waveIdx + 1
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(50).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, 604, 280, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add
      .text(0, -108, renal ? 'Renal dose limit exceeded' : `Tumor progression - cycle ${cycle}`, { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) })
      .setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -70,
        renal
          ? 'Too much unbound activity reached the kidneys - the dose-limiting organ in RLT. They recover only partly between ' +
              'cycles, so dose carries over. Aim your shots so the ligand binds SSTR+ cells (misses spill renally, and each ' +
              'weak SSTR-low bind spills a little), bank off the walls to reach cover, and lean on crossfire to spend fewer shots.'
          : `The lesion in cycle ${cycle} crossed the progression line before you cleared it. Later cycles are bigger and descend ` +
              'sooner, so clear cells faster: chain your ablations so one shot triggers a beta-crossfire cascade, cut down misses, ' +
              'and prioritize the lowest cells - they reach the line first.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 544 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, title, body])
    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 108, w: 210, h: 46, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(52)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 108,
      w: 210,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, renal ? 'Case 5: RLT - renal dose limit exceeded. Spare the kidneys and try again.' : `Case 5: RLT - tumor progressed in cycle ${cycle}. Clear faster and try again.`),
    }).setDepth(52)
  }

  // ---- intro ----
  private showIntro(): void {
    howToCard(this, 'rlt', () => this.beginTherapy())
  }

  // ---- public API (also used by the headless smoke test) ----
  public beginTherapy(): void {
    if (this.playing || this.done || this.waveIdx >= 0) return
    this.introObjs.forEach((o) => o.destroy())
    this.introObjs = []
    this.startWave(0)
  }

  public aimAtPoint(x: number, y: number): void {
    this.aim = Phaser.Math.Clamp(Phaser.Math.Angle.Between(LX, LY, x, y), -Math.PI * 0.9, -Math.PI * 0.1)
  }

  public fireNow(): void {
    this.fire()
  }

  // live SSTR-expressing cell positions - lets a headless driver aim and win
  public targetPoints(): { x: number; y: number }[] {
    return this.cells.filter((c) => c.alive && c.kind !== 'neg').map((c) => ({ x: c.cont.x, y: c.cont.y }))
  }

  public getDebug(): {
    playing: boolean
    done: boolean
    outcome: string
    wave: number
    waveCount: number
    kidney: number
    cleared: number
    liveTargets: number
    liveNeg: number
    progression: number
    bestCombo: number
    escapedTotal: number
  } {
    return {
      playing: this.playing,
      done: this.done,
      outcome: this.outcome,
      wave: this.waveIdx + 1,
      waveCount: WAVES.length,
      kidney: this.kidney,
      cleared: this.clearedTargets,
      liveTargets: this.liveTargets(),
      liveNeg: this.cells.filter((c) => c.alive && c.kind === 'neg').length,
      progression: this.progression,
      bestCombo: this.bestCombo,
      escapedTotal: this.escapedTotal,
    }
  }

  // ---- fx helpers ----
  private banner(text: string, color: number): void {
    const t = this.add
      .text(GAME_W / 2, 118, text, { fontFamily: FONT, fontSize: '18px', color: css(color), align: 'center', backgroundColor: css(PAL.ink) })
      .setOrigin(0.5)
      .setPadding(8, 4, 8, 4)
      .setDepth(45)
      .setAlpha(0)
    this.tweens.add({ targets: t, alpha: 1, y: 110, duration: 200 })
    this.time.delayedCall(1400, () => this.tweens.add({ targets: t, alpha: 0, duration: 400, onComplete: () => t.destroy() }))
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
