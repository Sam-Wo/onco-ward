import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'

// CAR-T minigame — design doc §4/§5. Mechanism = mechanic: you BUILD the CAR (CD19 scFv + a costim
//   domain whose 4-1BB↔CD28 trade-off measurably retunes the towers) then DEFEND the marrow — CAR-T
//   towers lyse CD19+ blasts advancing a lane, while you juggle T-cell exhaustion, a cytokine-storm
//   (CRS) meter, and CD19-negative escapees the CAR literally cannot see (antigen-escape resistance).
// INTEGRATION (main agent): scene key 'CarTRoom'; Case 2 (B-ALL/Lymphoma); new texture keys
//   ['cart_tcell','cart_escape','cart_pad'] (reuses 'blob','pip','spark'); persists to State.case('bcell_all')
//   (roomsCleared 'cart', complete, resistance ['cd19_loss']); wire Hub door + case gate.

const CASE2_ID = 'bcell_all'

// ---- Lane / layout geometry ----
const LANE_Y = 250
const LANE_H = 78
const GOAL_X = 122 // a blast breaches the marrow when its centre crosses this line
const SPAWN_X = GAME_W + 30
const RANGE = 150
const PAD_XS = [235, 360, 485, 610, 735, 860]
const PAD_ROWS = [178, 322]
const INIT_BUDGET = 4
const WAVE_BONUS = 2

// ---- The costimulatory-domain trade-off (the whole point of the build phase) ----
interface CarCfg {
  domain: '41bb' | 'cd28'
  label: string
  tint: number
  fireCd: number // s between shots (CD28 fires faster)
  dmg: number // per shot
  range: number
  exhaustPerShot: number // stamina spent per shot (CD28 tires faster)
  recoverRate: number // stamina/s regained while idle
  crsPerKill: number // cytokine spike per kill (CD28 spikes harder)
  crsPerShot: number
  maxStamina: number
}

const CFG_41BB: CarCfg = {
  domain: '41bb',
  label: '4-1BB',
  tint: PAL.scrub,
  fireCd: 0.75,
  dmg: 20,
  range: RANGE,
  exhaustPerShot: 5,
  recoverRate: 15,
  crsPerKill: 5,
  crsPerShot: 0.5,
  maxStamina: 120,
}
const CFG_CD28: CarCfg = {
  domain: 'cd28',
  label: 'CD28',
  tint: PAL.bad,
  fireCd: 0.4,
  dmg: 30,
  range: RANGE,
  exhaustPerShot: 12,
  recoverRate: 22,
  crsPerKill: 12,
  crsPerShot: 1.1,
  maxStamina: 100,
}

// ---- Waves: cd19 = killable blasts, esc = CD19-negative escapees (only appear in later waves) ----
const WAVES = [
  { cd19: 6, esc: 0, speed: 42, interval: 1.1 },
  { cd19: 8, esc: 0, speed: 50, interval: 0.95 },
  { cd19: 8, esc: 2, speed: 55, interval: 0.9 },
  { cd19: 9, esc: 4, speed: 62, interval: 0.8 },
]

const STORM_DUR = 5 // seconds the CAR-T is clinically held during a severe-CRS event (tocilizumab resolves it without disabling the cells)

interface Tower {
  x: number
  y: number
  stamina: number
  exhausted: boolean
  cd: number
  body: Phaser.GameObjects.Image
  stFill: Phaser.GameObjects.Rectangle
  stW: number
}

interface Enemy {
  cd19: boolean
  hp: number
  maxHp: number
  speed: number
  cont: Phaser.GameObjects.Container
  body: Phaser.GameObjects.Image
  hpFill: Phaser.GameObjects.Rectangle | null
  barW: number
  alive: boolean
  taught: boolean
}

interface Pad {
  x: number
  y: number
  taken: boolean
  img: Phaser.GameObjects.Image
}

export default class CarTRoom extends Phaser.Scene {
  private cfg?: CarCfg
  private phase: 'build' | 'defense' | 'done' = 'build'
  private towers: Tower[] = []
  private enemies: Enemy[] = []
  private pads: Pad[] = []

  private crs = 0
  private holdFire = false
  private stormActive = false
  private stormTimer = 0
  private stormCount = 0
  private integrity = 100
  private budget = 0

  private kills = 0
  private escThrough = 0
  private cd19Through = 0

  private currentWave = -1
  private waveActive = false
  private betweenWaves = false
  private spawnQueue: boolean[] = []
  private spawnTimer = 0
  private spawnInterval = 1
  private waveSpeed = 40

  // HUD refs
  private crsFill!: Phaser.GameObjects.Rectangle
  private integFill!: Phaser.GameObjects.Rectangle
  private infoTop!: Phaser.GameObjects.Text
  private infoBot!: Phaser.GameObjects.Text
  private nextBtn!: Button
  private holdBtn!: Button
  private hoverRing!: Phaser.GameObjects.Arc
  private marrow!: Phaser.GameObjects.Rectangle
  private modalObjs: Phaser.GameObjects.GameObject[] = []

  constructor() {
    super('CarTRoom')
  }

  create(): void {
    this.cfg = undefined
    this.phase = 'build'
    this.towers = []
    this.enemies = []
    this.pads = []
    this.crs = 0
    this.holdFire = false
    this.stormActive = false
    this.stormTimer = 0
    this.stormCount = 0
    this.integrity = 100
    this.budget = 0
    this.kills = 0
    this.escThrough = 0
    this.cd19Through = 0
    this.currentWave = -1
    this.waveActive = false
    this.betweenWaves = false
    this.spawnQueue = []
    this.spawnTimer = 0
    this.modalObjs = []

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.ensureTextures()
    this.buildBackground()
    this.buildPads()
    this.buildHud()
    this.setupInput()
    this.showBuildModal()
  }

  // ---- Procedural textures (cart_ prefix; reuse blob/pip/spark from Boot) ----
  private ensureTextures(): void {
    const g = this.add.graphics()

    // CAR-T cell — a lymphocyte body with a Y-shaped CAR receptor on top. White → tinted per domain.
    if (!this.textures.exists('cart_tcell')) {
      g.clear()
      g.fillStyle(0xffffff, 0.18).fillCircle(24, 30, 19)
      g.fillStyle(0xffffff, 1).fillCircle(24, 30, 15)
      g.fillStyle(0x000000, 0.14).fillCircle(28, 32, 6)
      g.lineStyle(3, 0xffffff, 1)
      g.beginPath()
      g.moveTo(24, 16)
      g.lineTo(24, 7)
      g.moveTo(24, 9)
      g.lineTo(18, 2)
      g.moveTo(24, 9)
      g.lineTo(30, 2)
      g.strokePath()
      g.fillStyle(0xffffff, 1).fillCircle(18, 2, 2.5).fillCircle(30, 2, 2.5)
      g.generateTexture('cart_tcell', 48, 48)
    }

    // CD19-negative escapee — a spiky blast with a visibly different silhouette (no antigen studs).
    if (!this.textures.exists('cart_escape')) {
      g.clear()
      g.fillStyle(0xffffff, 1)
      g.beginPath()
      const cx = 24
      const cy = 24
      const spikes = 11
      for (let i = 0; i < spikes * 2; i++) {
        const rr = i % 2 === 0 ? 20 : 13
        const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2
        const px = cx + Math.cos(a) * rr
        const py = cy + Math.sin(a) * rr
        if (i === 0) g.moveTo(px, py)
        else g.lineTo(px, py)
      }
      g.closePath()
      g.fillPath()
      g.fillStyle(0x000000, 0.16).fillCircle(24, 24, 7)
      g.generateTexture('cart_escape', 48, 48)
    }

    // Deployment pad — a dashed-looking rounded slot with a plus. White → tinted.
    if (!this.textures.exists('cart_pad')) {
      g.clear()
      g.lineStyle(2, 0xffffff, 0.85)
      g.strokeRoundedRect(3, 3, 38, 38, 9)
      g.lineStyle(2, 0xffffff, 0.6)
      g.lineBetween(22, 15, 22, 29)
      g.lineBetween(15, 22, 29, 22)
      g.generateTexture('cart_pad', 44, 44)
    }

    g.destroy()
  }

  // ---- Static backdrop: title, lane, marrow goal, legend ----
  private buildBackground(): void {
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 22, 'PATIENT ROOM 2 — CAR-T CELL THERAPY', 18, PAL.scrub)
    label(this, GAME_W / 2, 44, 'Blasts advance down the lane toward the marrow. Deploy CD19 CAR-T on the pads to lyse them.', 12, PAL.muted)

    // the lane
    this.add
      .rectangle(GOAL_X, LANE_Y, GAME_W - GOAL_X + 30, LANE_H, PAL.ink, 0.55)
      .setOrigin(0, 0.5)
      .setStrokeStyle(1, PAL.line)
      .setDepth(0)
    // defensive line marker
    this.add.rectangle(GOAL_X, LANE_Y, 2, LANE_H, PAL.bad, 0.5).setOrigin(0.5).setDepth(1)

    // marrow goal on the left
    this.marrow = this.add
      .rectangle(64, LANE_Y, 74, LANE_H + 26, PAL.bad, 0.14)
      .setStrokeStyle(2, PAL.bad, 0.45)
      .setDepth(1)
    label(this, 64, LANE_Y - LANE_H / 2 - 24, 'MARROW', 12, PAL.cream)
    label(this, 64, LANE_Y + LANE_H / 2 + 20, 'protect', 11, PAL.muted)

    // entrance hint
    label(this, GAME_W - 70, LANE_Y - LANE_H / 2 - 16, 'blasts →', 12, PAL.tumor)

    // legend
    const lx = 150
    const ly = 470
    this.add.image(lx, ly, 'blob').setDisplaySize(16, 16).setTint(PAL.tumor).setDepth(2)
    label(this, lx + 12, ly, 'CD19+ blast (killable)', 11, PAL.muted, 0)
    this.add.image(lx + 210, ly, 'cart_escape').setDisplaySize(18, 18).setTint(PAL.tumorLo).setDepth(2)
    label(this, lx + 222, ly, 'CD19– escapee (antigen-loss — invisible to the CAR)', 11, PAL.warn, 0)

    // reusable range preview ring (hidden until hovering a pad)
    this.hoverRing = this.add
      .circle(0, 0, RANGE)
      .setStrokeStyle(2, PAL.scrub, 0.4)
      .setDepth(2)
      .setVisible(false)
  }

  private buildPads(): void {
    for (const py of PAD_ROWS) {
      for (const px of PAD_XS) {
        const img = this.add.image(px, py, 'cart_pad').setDisplaySize(42, 42).setTint(PAL.line).setDepth(2)
        const pad: Pad = { x: px, y: py, taken: false, img }
        img.setInteractive({ useHandCursor: true })
        img.on('pointerover', () => {
          if (this.phase !== 'defense' || pad.taken) return
          img.setTint(this.budget > 0 ? PAL.scrub : PAL.warn)
          this.hoverRing.setPosition(px, py).setVisible(true)
        })
        img.on('pointerout', () => {
          if (!pad.taken) img.setTint(PAL.line)
          this.hoverRing.setVisible(false)
        })
        img.on('pointerdown', () => this.tryPlace(pad))
        this.pads.push(pad)
      }
    }
  }

  private tryPlace(pad: Pad): void {
    if (this.phase !== 'defense' || pad.taken) return
    if (this.budget <= 0) {
      this.flashText(pad.x, pad.y - 26, 'no CAR-T doses — clear a wave to resupply', PAL.warn)
      return
    }
    pad.taken = true
    this.budget--
    pad.img.setTint(PAL.line).setAlpha(0.22)
    this.hoverRing.setVisible(false)
    this.placeTower(pad.x, pad.y)
    this.updateHud()
  }

  private placeTower(x: number, y: number): void {
    const cfg = this.cfg!
    const body = this.add.image(x, y, 'cart_tcell').setDisplaySize(42, 42).setTint(cfg.tint).setDepth(5)
    this.tweens.add({ targets: body, scale: { from: body.scale * 0.5, to: body.scale }, duration: 220, ease: 'Back.out' })

    const stW = 32
    this.add.rectangle(x, y + 25, stW, 5, PAL.ink).setStrokeStyle(1, PAL.line).setDepth(5)
    const stFill = this.add.rectangle(x - stW / 2, y + 25, stW, 5, PAL.good).setOrigin(0, 0.5).setDepth(6)

    const ring = this.add.circle(x, y, cfg.range).setStrokeStyle(2, cfg.tint, 0.5).setDepth(2)
    this.tweens.add({ targets: ring, alpha: 0, duration: 650, onComplete: () => ring.destroy() })

    this.towers.push({ x, y, stamina: cfg.maxStamina, exhausted: false, cd: 0, body, stFill, stW })
  }

  // ---- HUD strip (bottom 60px) ----
  private buildHud(): void {
    this.add.rectangle(0, GAME_H - 60, GAME_W, 60, PAL.ink).setOrigin(0).setDepth(14)
    this.add.rectangle(0, GAME_H - 60, GAME_W, 2, PAL.line).setOrigin(0).setDepth(14)

    label(this, 18, 496, 'CRS', 12, PAL.cream, 0)
    this.add.rectangle(92, 490, 150, 13, PAL.panel).setOrigin(0).setDepth(15).setStrokeStyle(1, PAL.line)
    this.crsFill = this.add.rectangle(92, 490, 0, 13, PAL.good).setOrigin(0).setDepth(16)

    label(this, 18, 520, 'Marrow', 12, PAL.cream, 0)
    this.add.rectangle(92, 514, 150, 13, PAL.panel).setOrigin(0).setDepth(15).setStrokeStyle(1, PAL.line)
    this.integFill = this.add.rectangle(92, 514, 150, 13, PAL.good).setOrigin(0).setDepth(16)

    this.infoTop = this.add.text(300, 488, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setDepth(16)
    this.infoBot = this.add.text(300, 512, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(16)

    this.holdBtn = new Button(this, {
      x: 700,
      y: GAME_H - 30,
      w: 140,
      h: 44,
      label: 'HOLD FIRE ⏸',
      color: PAL.panelHi,
      textColor: PAL.cream,
      onClick: () => this.toggleHoldFire(),
    })
    this.holdBtn.setDepth(16)

    this.nextBtn = new Button(this, {
      x: 858,
      y: GAME_H - 30,
      w: 160,
      h: 44,
      label: 'Start Wave 1 ▶',
      color: PAL.good,
      textColor: PAL.ink,
      disabled: true,
      onClick: () => this.startNextWave(),
    })
    this.nextBtn.setDepth(16)

    this.updateHud()
  }

  private setupInput(): void {
    label(this, GAME_W / 2, GAME_H - 74, 'Mouse: click a pad to deploy CAR-T   ·   Space: hold / resume fire   ·   Enter: start next wave', 12, PAL.muted)
    this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE).on('down', () => {
      if (this.phase === 'defense') this.toggleHoldFire()
    })
    this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER).on('down', () => {
      if (this.phase === 'defense' && this.betweenWaves) this.startNextWave()
    })
  }

  // ---- Build phase: choose the costimulatory domain (CD19 scFv is locked = the target) ----
  private showBuildModal(): void {
    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(50).setInteractive()
    this.modalObjs.push(scrim)

    const cx = GAME_W / 2
    const cy = GAME_H / 2
    const panel = this.add.rectangle(cx, cy, 760, 400, PAL.panel).setStrokeStyle(2, PAL.scrub).setDepth(51)
    this.modalObjs.push(panel)
    this.modalObjs.push(this.add.text(cx, cy - 168, 'DESIGN THE CAR', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5).setDepth(52))
    this.modalObjs.push(this.add.text(cx, cy - 142, 'Case 2 — B-ALL / B-cell Lymphoma', { fontFamily: FONT, fontSize: '22px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(52))
    this.modalObjs.push(
      this.add
        .text(cx, cy - 108, 'scFv binder → CD19 (locked): your CAR only recognises CD19. Cells that lose CD19 become invisible to it.', {
          fontFamily: FONT,
          fontSize: '13px',
          color: css(PAL.muted),
          align: 'center',
          wordWrap: { width: 680 },
        })
        .setOrigin(0.5)
        .setDepth(52),
    )
    this.modalObjs.push(this.add.text(cx, cy - 74, 'Choose the costimulatory domain — a real trade-off:', { fontFamily: FONT, fontSize: '14px', color: css(PAL.warn) }).setOrigin(0.5).setDepth(52))

    this.buildCard(cx - 180, cy + 6, '4-1BB (CD137)', 'PERSISTENCE', PAL.scrub, [
      'Slower kill, sustained fire',
      'Exhausts slowly — stays online',
      'Gentler cytokine release (low CRS)',
    ])
    this.buildCard(cx + 180, cy + 6, 'CD28', 'SPEED', PAL.bad, [
      'Fast, hard-hitting kills',
      'Exhausts quickly — needs to rest',
      'Spikes cytokines fast (CRS risk)',
    ])

    const b1 = new Button(this, {
      x: cx - 180,
      y: cy + 150,
      w: 260,
      h: 46,
      label: 'Build with 4-1BB',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => this.chooseDomain(CFG_41BB),
    })
    b1.setDepth(53)
    this.modalObjs.push(b1)
    const b2 = new Button(this, {
      x: cx + 180,
      y: cy + 150,
      w: 260,
      h: 46,
      label: 'Build with CD28',
      color: PAL.bad,
      textColor: PAL.cream,
      onClick: () => this.chooseDomain(CFG_CD28),
    })
    b2.setDepth(53)
    this.modalObjs.push(b2)
  }

  private buildCard(x: number, y: number, name: string, tag: string, color: number, bullets: string[]): void {
    const card = this.add.rectangle(x, y, 300, 168, PAL.ink).setStrokeStyle(2, color).setDepth(51)
    this.modalObjs.push(card)
    this.modalObjs.push(this.add.text(x, y - 62, tag, { fontFamily: FONT, fontSize: '11px', color: css(color) }).setOrigin(0.5).setDepth(52))
    this.modalObjs.push(this.add.text(x, y - 42, name, { fontFamily: FONT, fontSize: '19px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(52))
    bullets.forEach((b, i) => {
      this.modalObjs.push(
        this.add.text(x - 128, y - 12 + i * 24, '• ' + b, { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), wordWrap: { width: 258 } }).setOrigin(0, 0).setDepth(52),
      )
    })
  }

  private chooseDomain(cfg: CarCfg): void {
    this.cfg = cfg
    this.modalObjs.forEach((o) => o.destroy())
    this.modalObjs = []
    this.phase = 'defense'
    this.betweenWaves = true
    this.budget = INIT_BUDGET
    this.nextBtn.setDisabled(false).setLabel('Start Wave 1 ▶')
    this.banner(`CAR built: CD19 · ${cfg.label}. Deploy on the pads, then Start Wave 1.`, cfg.tint)
    this.updateHud()
  }

  // ---- Waves ----
  private startNextWave(): void {
    if (!this.betweenWaves || this.waveActive) return
    this.currentWave++
    const w = WAVES[this.currentWave]
    this.spawnQueue = this.buildQueue(w.cd19, w.esc)
    this.spawnInterval = w.interval
    this.waveSpeed = w.speed
    this.spawnTimer = 0.6
    this.waveActive = true
    this.betweenWaves = false
    this.nextBtn.setDisabled(true)
    this.banner(`Wave ${this.currentWave + 1} / ${WAVES.length}`, PAL.scrub)
    this.updateHud()
  }

  private buildQueue(cd19: number, esc: number): boolean[] {
    const arr: boolean[] = []
    for (let i = 0; i < cd19; i++) arr.push(true)
    for (let i = 0; i < esc; i++) arr.push(false)
    Phaser.Utils.Array.Shuffle(arr)
    // always lead with a killable blast so the escapee lesson lands after the loop is understood
    if (arr.length > 0 && !arr[0]) {
      const j = arr.indexOf(true)
      if (j > 0) {
        arr[0] = true
        arr[j] = false
      }
    }
    return arr
  }

  private onWaveClear(): void {
    this.waveActive = false
    if (this.currentWave >= WAVES.length - 1) {
      this.win()
      return
    }
    this.betweenWaves = true
    this.budget += WAVE_BONUS
    this.nextBtn.setDisabled(false).setLabel(`Start Wave ${this.currentWave + 2} ▶`)
    this.banner(`Wave ${this.currentWave + 1} cleared — +${WAVE_BONUS} doses. Reinforce, then Start Wave ${this.currentWave + 2}.`, PAL.good)
    this.updateHud()
  }

  private spawnEnemy(cd19: boolean): void {
    const cont = this.add.container(SPAWN_X, LANE_Y).setDepth(6)
    let body: Phaser.GameObjects.Image
    let hpFill: Phaser.GameObjects.Rectangle | null = null
    const barW = 32

    if (cd19) {
      body = this.add.image(0, 0, 'blob').setDisplaySize(40, 40).setTint(PAL.tumor)
      cont.add(body)
      // three CD19 antigen studs — the thing the CAR grabs
      for (let k = 0; k < 3; k++) {
        const a = Phaser.Math.DegToRad(k * 120 + Phaser.Math.Between(0, 40))
        const stud = this.add.image(Math.cos(a) * 17, Math.sin(a) * 17, 'pip').setDisplaySize(11, 11).setTint(PAL.antigen)
        cont.add(stud)
      }
      const hpBg = this.add.rectangle(0, -27, barW, 5, PAL.ink).setStrokeStyle(1, PAL.line)
      hpFill = this.add.rectangle(-barW / 2, -27, barW, 5, PAL.bad).setOrigin(0, 0.5)
      cont.add(hpBg)
      cont.add(hpFill)
    } else {
      body = this.add.image(0, 0, 'cart_escape').setDisplaySize(44, 44).setTint(PAL.tumorLo)
      cont.add(body)
      // an unmistakable "no CD19" marker so the escapee reads as antigen-loss, not just a re-skin
      const mark = this.add.graphics()
      mark.lineStyle(2.5, PAL.cream, 0.9).strokeCircle(15, -13, 6)
      mark.lineBetween(11, -9, 19, -17)
      cont.add(mark)
      const lbl = this.add.text(0, 26, 'CD19–', { fontFamily: FONT, fontSize: '11px', color: css(PAL.warn) }).setOrigin(0.5)
      cont.add(lbl)
    }
    this.tweens.add({ targets: body, scale: body.scale * 1.06, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' })

    this.enemies.push({ cd19, hp: cd19 ? 26 : 0, maxHp: 26, speed: this.waveSpeed, cont, body, hpFill, barW, alive: true, taught: false })
  }

  // ---- Main loop ----
  update(_t: number, delta: number): void {
    if (this.phase !== 'defense') return
    const dt = Math.min(delta / 1000, 0.05)

    if (this.stormActive) {
      this.stormTimer -= dt
      if (this.stormTimer <= 0) this.endStorm()
    }

    const decay = this.holdFire ? 18 : this.stormActive ? 24 : 7
    this.crs = Math.max(0, this.crs - decay * dt)

    if (this.waveActive) {
      this.spawnTimer -= dt
      if (this.spawnQueue.length > 0 && this.spawnTimer <= 0) {
        this.spawnEnemy(this.spawnQueue.shift()!)
        this.spawnTimer = this.spawnInterval
      }
    }

    this.updateEnemies(dt)
    if (this.phase !== 'defense') return
    this.updateTowers(dt)

    if (this.crs >= 100 && !this.stormActive) this.triggerStorm()

    if (this.waveActive && this.spawnQueue.length === 0 && this.enemies.length === 0) this.onWaveClear()

    this.updateHud()
  }

  private updateEnemies(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]
      if (!e.alive) continue
      e.cont.x -= e.speed * dt
      if (!e.cd19 && !e.taught && e.cont.x < 540) {
        e.taught = true
        this.flashText(e.cont.x, e.cont.y - 40, 'CD19– : nothing for the CAR to grab', PAL.warn)
      }
      if (e.cont.x <= GOAL_X) {
        this.breach(e)
        if (this.phase !== 'defense') return
      }
    }
  }

  private updateTowers(dt: number): void {
    const cfg = this.cfg!
    for (const tw of this.towers) {
      tw.cd -= dt
      const target = this.acquire(tw)
      const engaged = !!target && !this.holdFire && !this.stormActive && !tw.exhausted
      if (engaged) {
        if (tw.cd <= 0) this.fire(tw, target!)
      } else {
        tw.stamina = Math.min(cfg.maxStamina, tw.stamina + cfg.recoverRate * dt)
        if (tw.exhausted && tw.stamina >= cfg.maxStamina * 0.6) tw.exhausted = false
      }
      const frac = tw.stamina / cfg.maxStamina
      tw.stFill.width = tw.stW * frac
      tw.stFill.setFillStyle(tw.exhausted ? PAL.bad : frac < 0.35 ? PAL.warn : PAL.good)
      tw.body.setAlpha(tw.exhausted ? 0.45 : 1)
    }
  }

  private acquire(tw: Tower): Enemy | null {
    const cfg = this.cfg!
    let best = cfg.range
    let found: Enemy | null = null
    for (const e of this.enemies) {
      if (!e.alive || !e.cd19) continue // escapees are un-targetable — the whole resistance point
      const d = Phaser.Math.Distance.Between(tw.x, tw.y, e.cont.x, e.cont.y)
      if (d <= best) {
        best = d
        found = e
      }
    }
    return found
  }

  private fire(tw: Tower, e: Enemy): void {
    const cfg = this.cfg!
    tw.cd = cfg.fireCd
    tw.stamina -= cfg.exhaustPerShot
    if (tw.stamina <= 0) {
      tw.stamina = 0
      tw.exhausted = true
    }
    this.crs += cfg.crsPerShot

    // immune-synapse bolt
    const g = this.add.graphics().setDepth(7)
    g.lineStyle(3, cfg.tint, 0.9).lineBetween(tw.x, tw.y, e.cont.x, e.cont.y)
    g.fillStyle(cfg.tint, 1).fillCircle(e.cont.x, e.cont.y, 3)
    this.tweens.add({ targets: g, alpha: 0, duration: 130, onComplete: () => g.destroy() })

    e.hp -= cfg.dmg
    if (e.hpFill) e.hpFill.width = Math.max(0, e.barW * (e.hp / e.maxHp))
    this.tweens.add({ targets: e.body, scale: e.body.scale * 0.9, duration: 60, yoyo: true })
    if (e.hp <= 0) this.killEnemy(e)
  }

  private killEnemy(e: Enemy): void {
    if (!e.alive) return
    e.alive = false
    this.crs += this.cfg!.crsPerKill
    this.kills++

    const burst = this.add.particles(e.cont.x, e.cont.y, 'spark', {
      speed: { min: 40, max: 150 },
      lifespan: 380,
      scale: { start: 0.8, end: 0 },
      quantity: 12,
      tint: this.cfg!.tint,
      blendMode: 'ADD',
      emitting: false,
    })
    burst.explode(12)
    this.time.delayedCall(440, () => burst.destroy())

    this.tweens.add({
      targets: e.cont,
      scale: 0,
      alpha: 0,
      duration: 220,
      ease: 'Back.in',
      onComplete: () => e.cont.destroy(),
    })
    this.removeEnemy(e)
  }

  private breach(e: Enemy): void {
    if (!e.alive) return
    e.alive = false
    if (e.cd19) {
      this.integrity -= 14
      this.cd19Through++
      this.flashText(GOAL_X + 20, LANE_Y - 30, 'CD19+ blast breached!', PAL.bad)
    } else {
      this.integrity -= 7
      this.escThrough++
      this.flashText(GOAL_X + 20, LANE_Y - 30, 'CD19– escapee slipped through', PAL.warn)
    }
    this.tweens.add({ targets: this.marrow, fillAlpha: 0.5, duration: 90, yoyo: true })
    this.cameras.main.shake(140, 0.006)
    this.tweens.add({ targets: e.cont, alpha: 0, x: e.cont.x - 40, duration: 200, onComplete: () => e.cont.destroy() })
    this.removeEnemy(e)
    this.updateHud()
    if (this.integrity <= 0) this.lose()
  }

  private removeEnemy(e: Enemy): void {
    const i = this.enemies.indexOf(e)
    if (i >= 0) this.enemies.splice(i, 1)
  }

  // ---- Cytokine-storm (CRS) risk/reward ----
  private triggerStorm(): void {
    this.stormActive = true
    this.stormTimer = STORM_DUR
    this.stormCount++
    this.crs = 40 // tocilizumab dampens IL-6 signalling
    this.banner('⚠ CYTOKINE STORM — grade-3 CRS holds the line; giving tocilizumab (anti–IL-6R)', PAL.bad)
    this.cameras.main.shake(300, 0.01)
    this.towers.forEach((tw) => this.tweens.add({ targets: tw.body, alpha: 0.3, duration: 200 }))
  }

  private endStorm(): void {
    this.stormActive = false
    this.banner('CAR-T back online', PAL.good)
    this.towers.forEach((tw) => tw.body.setAlpha(tw.exhausted ? 0.45 : 1))
  }

  private toggleHoldFire(): void {
    if (this.phase !== 'defense') return
    this.holdFire = !this.holdFire
    this.holdBtn.setLabel(this.holdFire ? 'RESUME ▶' : 'HOLD FIRE ⏸')
    this.flashText(700, GAME_H - 62, this.holdFire ? 'Holding fire — cytokines cooling' : 'Firing resumed', this.holdFire ? PAL.warn : PAL.good)
  }

  private updateHud(): void {
    const c = Math.min(this.crs, 100)
    this.crsFill.width = 150 * (c / 100)
    this.crsFill.setFillStyle(c >= 85 ? PAL.bad : c >= 55 ? PAL.warn : PAL.good)
    const ig = Math.max(this.integrity, 0)
    this.integFill.width = 150 * (ig / 100)
    this.integFill.setFillStyle(ig <= 30 ? PAL.bad : ig <= 60 ? PAL.warn : PAL.good)

    const waveTxt = this.currentWave < 0 ? `0/${WAVES.length}` : `${this.currentWave + 1}/${WAVES.length}`
    const flags = `${this.stormActive ? '   ⚠ STORM' : ''}${this.holdFire ? '   ⏸ HOLD' : ''}`
    this.infoTop.setText(`Wave ${waveTxt}     CAR: CD19 · ${this.cfg?.label ?? '—'}${flags}`)
    this.infoBot.setText(`Doses ${this.budget}   ·   Towers ${this.towers.length}   ·   Lysed ${this.kills}   ·   Escaped ${this.escThrough}`)
  }

  // ---- Win / epilogue ----
  private win(): void {
    if (this.phase === 'done') return
    this.phase = 'done'
    const c = State.case(CASE2_ID)
    if (!c.roomsCleared.includes('cart')) c.roomsCleared.push('cart')
    c.complete = true
    c.survivors = this.escThrough
    c.resistance = ['cd19_loss']
    State.save()

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 660, 336, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -146, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -118, 'Remission — the marrow held', { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -84,
        `Your ${this.cfg?.label} CAR-T lysed ${this.kills} CD19+ blasts across ${WAVES.length} waves` +
          `${this.stormCount > 0 ? `, weathering ${this.stormCount} cytokine storm${this.stormCount === 1 ? '' : 's'}` : ' with cytokines controlled'}. ` +
          `${this.escThrough} CD19-negative escapee${this.escThrough === 1 ? '' : 's'} slipped through — the CAR literally could not see them.\n\n` +
          'Real-world grounding: CD19 CAR-T (e.g. tisagenlecleucel) drives deep remissions in B-ALL and B-cell lymphoma, but ' +
          'cytokine release syndrome is a signature toxicity — reined in with tocilizumab, an anti–IL-6-receptor antibody that cools the storm without disabling the CAR-T cells — ' +
          'and antigen-loss relapse from CD19-negative clones is why next-gen CARs add a second target (e.g. CD22).',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 600 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 138,
      w: 240,
      h: 46,
      label: 'Return to ward →',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => {
        this.registry.set('hubFlash', `Case 2 — remission. ${this.cfg?.label} CAR-T held; ${this.escThrough} CD19– escapee${this.escThrough === 1 ? '' : 's'} remain. ✓`)
        this.cameras.main.fadeOut(200, 0, 0, 0)
        this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Hub'))
      },
    }).setDepth(62)
  }

  // ---- Lose (marrow overrun) ----
  private lose(): void {
    if (this.phase === 'done') return
    this.phase = 'done'
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 600, 280, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add.text(0, -104, 'The marrow was overrun', { fontFamily: FONT, fontSize: '22px', color: css(PAL.bad) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -66,
        `Too many blasts reached the marrow. Deploy more CAR-T, spread coverage down the lane, and ` +
          `manage the cytokine meter with Hold Fire so a storm doesn't take your towers offline at the wrong moment.\n\n` +
          `Remember: a few CD19-negative escapees getting through is expected — spend your firepower on the CD19+ blasts you can actually kill.`,
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 540 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, title, body])
    new Button(this, {
      x: GAME_W / 2 - 130,
      y: GAME_H / 2 + 104,
      w: 210,
      h: 46,
      label: '↻ Retry',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.scene.restart(),
    }).setDepth(62)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 104,
      w: 210,
      h: 46,
      label: 'Return to ward →',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => {
        this.registry.set('hubFlash', 'Case 2 — the marrow was overrun. Regroup and try the CAR-T design again.')
        this.cameras.main.fadeOut(200, 0, 0, 0)
        this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Hub'))
      },
    }).setDepth(62)
  }

  // ---- little helpers ----
  private banner(text: string, color: number): void {
    const t = this.add.text(GAME_W / 2, 118, text, { fontFamily: FONT, fontSize: '19px', color: css(color), align: 'center' }).setOrigin(0.5).setDepth(45).setAlpha(0)
    this.tweens.add({ targets: t, alpha: 1, y: 108, duration: 200 })
    this.time.delayedCall(1500, () => this.tweens.add({ targets: t, alpha: 0, duration: 400, onComplete: () => t.destroy() }))
  }

  private flashText(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '13px', color: css(color) }).setOrigin(0.5).setDepth(45)
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 800, onComplete: () => t.destroy() })
  }
}
