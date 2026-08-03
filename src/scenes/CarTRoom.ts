import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'
import { howToCard } from '../ui/howto'
import { PatientVitals } from '../systems/PatientVitals'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { Audio } from '../systems/audio'

// CAR-T minigame (Case 2, B-ALL) - v2. Mechanism = mechanic on two axes:
//  1) BUILD: pick the costimulatory domain. CD28 = fast/hard-hitting but drives cytokines hard;
//     4-1BB = slower but gentle. The choice is felt in combat, not just flavor.
//  2) DEFEND a marrow sinusoid: CD19+ blasts stream through the vessel and, if they reach the core,
//     crowd out healthy hematopoiesis (marrow failure = lose). But every CAR-T shot/kill releases
//     cytokines - the CRS meter. Fire too hard and CRS climbs through grades to a fatal storm (the
//     second lose state). You cool it by holding fire (blasts advance) or spending a rationed dose of
//     tocilizumab (anti-IL-6R). The patient panel shows the human cost: fever climbing with CRS.
//     CD19-negative clones can't be targeted at all - antigen-loss resistance.
// Flow directions are chosen to read biologically: the marrow (left) PRODUCES healthy blood, so the
// red cells stream OUT of it, down the vessel to the right; the leukemic blasts home the other way,
// IN toward the marrow niche (a TD abstraction for rising leukemic burden crowding out hematopoiesis
// - real leukemic homing via CXCR4/CXCL12, not blasts "invading from outside").

const CASE2_ID = 'bcell_all'

// ---- Geometry ----
// The vessel is a winding marrow sinusoid (a spline) that blasts follow from the right (spawn) to the
// marrow on the left (goal). Winding + a tighter engagement range makes placement a real decision:
// a CAR-T on the inside of a bend covers more of the path than one on a straight run.
const LANE_H = 70 // vessel bore (px)
const RANGE = 100 // CAR-T engagement radius - tight enough that coverage is a real choice
const PAD_OFFSET = 55 // how far pads sit off the vessel centerline
// serpentine control points, RIGHT (spawn) → LEFT (marrow goal). The right entry stays BELOW the
// patient panel (top-right UI); the path only rises high where x is left of the panel.
const PATH_PTS = [940, 258, 800, 322, 648, 200, 500, 330, 350, 194, 212, 300, 150, 300]
const PAD_TS = [0.09, 0.22, 0.35, 0.5, 0.63, 0.8] // where along the path pads are offered (both sides)
const GOAL = { x: 150, y: 300 } // marrow - path end; blasts crowd it out when they arrive
const INIT_BUDGET = 4
const WAVE_BONUS = 2

// ---- CRS (cytokine release syndrome) tuning ----
const CRS_DECAY = 5 // /s baseline cool-down
const CRS_HOLD_DECAY = 15 // /s extra while holding fire
const CRS_FATAL = 90 // grade-4 danger threshold
const CRS_FATAL_DWELL = 2.6 // s held at grade 4 before the patient decompensates (a window to react)
const TOCI_START = 3
const TOCI_RESUPPLY = 1 // per wave cleared
const TOCI_DROP = 42
const TOCI_CD = 1.2

// ---- Costimulatory-domain trade-off ----
interface CarCfg {
  domain: '41bb' | 'cd28'
  label: string
  tint: number
  fireCd: number
  dmg: number
  crsPerShot: number
  crsPerKill: number
}
// Per-shot damage is deliberately LOW relative to blast HP so no single CAR-T can process the whole
// flow - you need coverage down the vessel, and proliferators survive long enough to actually divide.
const CFG_41BB: CarCfg = { domain: '41bb', label: '4-1BB', tint: PAL.scrub, fireCd: 0.7, dmg: 10, crsPerShot: 0.55, crsPerKill: 7 }
const CFG_CD28: CarCfg = { domain: 'cd28', label: 'CD28', tint: PAL.bad, fireCd: 0.44, dmg: 15, crsPerShot: 0.95, crsPerKill: 10 }

// ---- Enemy archetypes - each is on-mechanism (feeds the CRS dial or the resistance point) ----
//  blast - standard CD19+ leukemic blast.
//  bulky - high tumor-burden blast: lots of HP, slow; lysing it dumps a big cytokine load (high
//            disease burden really does drive worse CRS).
//  prolif - proliferating blast: if not killed by mid-vessel it DIVIDES into two (leukemia grows).
//  escapee - CD19-negative: antigen loss, invisible to the CAR (the resistance point). Un-killable.
type EnemyKind = 'blast' | 'bulky' | 'prolif' | 'escapee'
interface KindCfg {
  hp: number
  size: number
  tint: number
  speedMul: number
  crsKillMul: number // cytokine dump on lysis, relative to the CAR's base crsPerKill
  targetable: boolean
}
const KIND: Record<EnemyKind, KindCfg> = {
  blast: { hp: 34, size: 40, tint: PAL.tumor, speedMul: 1.0, crsKillMul: 1.0, targetable: true },
  bulky: { hp: 115, size: 58, tint: 0x8e2f6f, speedMul: 0.6, crsKillMul: 2.4, targetable: true },
  prolif: { hp: 30, size: 36, tint: 0xd070bd, speedMul: 1.16, crsKillMul: 1.0, targetable: true },
  escapee: { hp: 0, size: 44, tint: PAL.tumorLo, speedMul: 1.0, crsKillMul: 0, targetable: false },
}
// A proliferating blast divides this many seconds after appearing (unless lysed first). Shorter than
// one CAR-T's time-to-kill, so a lone tower can't stop it - you must focus fire to prevent division.
const PROLIF_SPLIT_T = 1.9

// ---- Waves - each has its own character so no two feel the same (label shown in the banner) ----
// Still deliberately unhurried early on so a first-timer can read the CRS mechanism; the later waves
// introduce burden and proliferation, and the finale is a surge.
interface WaveSpec {
  label: string
  blast: number
  bulky: number
  prolif: number
  esc: number
  speed: number
  interval: number
}
const WAVES: WaveSpec[] = [
  { label: 'First blasts', blast: 6, bulky: 0, prolif: 0, esc: 0, speed: 30, interval: 1.3 },
  { label: 'More arriving', blast: 8, bulky: 0, prolif: 0, esc: 1, speed: 34, interval: 1.15 },
  { label: 'A high-burden blast', blast: 7, bulky: 1, prolif: 0, esc: 1, speed: 36, interval: 1.05 },
  { label: 'Proliferating clones', blast: 5, bulky: 0, prolif: 3, esc: 1, speed: 40, interval: 1.0 },
  { label: 'Mixed burden', blast: 7, bulky: 1, prolif: 2, esc: 2, speed: 44, interval: 0.95 },
  { label: 'Burden surge', blast: 9, bulky: 2, prolif: 3, esc: 3, speed: 48, interval: 0.58 },
]

interface Tower {
  x: number
  y: number
  cd: number
  divT: number // seconds to next visible division (CAR-T is a living, proliferating drug)
  body: Phaser.GameObjects.Image
}
interface Enemy {
  kind: EnemyKind
  cd19: boolean // targetable by the CAR (false only for the CD19-negative escapee)
  hp: number
  maxHp: number
  speed: number
  dist: number // distance travelled along the vessel path (px); breach at pathLen
  aliveT: number // seconds this enemy has been on the field (drives proliferation timing)
  split: boolean // (prolif) has it already divided?
  cont: Phaser.GameObjects.Container
  body: Phaser.GameObjects.Image
  hpFill: Phaser.GameObjects.Rectangle | null
  barW: number
  alive: boolean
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
  private rbcs: { img: Phaser.GameObjects.Image; d: number }[] = []
  private path!: Phaser.Curves.Spline
  private pathLen = 1

  private crs = 0
  private stormT = 0
  private stormWarned = false
  private holdFire = false
  private toci = 0
  private tociCd = 0
  private integrity = 100
  private budget = 0

  private kills = 0
  private escThrough = 0
  private cd19Through = 0
  private outcome: '' | 'win' | 'marrow' | 'crs' = ''

  private currentWave = -1
  private waveActive = false
  private betweenWaves = false
  private spawnQueue: EnemyKind[] = []
  private spawnTimer = 0
  private spawnInterval = 1
  private waveSpeed = 40
  private taughtKinds = new Set<EnemyKind>() // each new archetype flashes a one-time hint

  // HUD refs
  private crsFill!: Phaser.GameObjects.Rectangle
  private crsGradeTxt!: Phaser.GameObjects.Text
  private integFill!: Phaser.GameObjects.Rectangle
  private infoTop!: Phaser.GameObjects.Text
  private infoBot!: Phaser.GameObjects.Text
  private nextBtn!: Button
  private holdBtn!: Button
  private tociBtn!: Button
  private hoverRing!: Phaser.GameObjects.Arc
  private marrow!: Phaser.GameObjects.Rectangle
  private patient!: PatientVitals
  private crsHaze!: Phaser.GameObjects.Rectangle // cytokine flush over the field - visualizes CRS
  private crsHint!: Phaser.GameObjects.Text // dynamic "why tocilizumab" explainer next to the patient
  private crsHintGrade = -1
  private modalObjs: Phaser.GameObjects.GameObject[] = []
  private launch: LaunchData = {}

  constructor() {
    super('CarTRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    addExitHatch(this, this.launch)
    this.cfg = undefined
    this.phase = 'build'
    this.towers = []
    this.enemies = []
    this.pads = []
    this.rbcs = []
    this.crs = 0
    this.stormT = 0
    this.stormWarned = false
    this.holdFire = false
    this.toci = TOCI_START
    this.tociCd = 0
    this.integrity = 100
    this.budget = 0
    this.kills = 0
    this.escThrough = 0
    this.cd19Through = 0
    this.outcome = ''
    this.currentWave = -1
    this.waveActive = false
    this.betweenWaves = false
    this.spawnQueue = []
    this.spawnTimer = 0
    this.taughtKinds.clear()
    this.modalObjs = []

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.path = new Phaser.Curves.Spline(PATH_PTS)
    this.pathLen = this.path.getLength()
    this.ensureTextures()
    this.buildVessel()
    this.buildPads()
    this.buildPatient() // before buildHud(): its closing updateHud() drives the patient panel
    this.buildHud()
    this.setupInput()
    // Onboarding first, then the construct-build choice (4-1BB vs CD28). phase stays 'build' so
    // nothing spawns behind the card.
    howToCard(this, 'cart', () => this.showBuildModal())
  }

  // ---- Procedural textures ----
  private ensureTextures(): void {
    const g = this.add.graphics()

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

    if (!this.textures.exists('cart_pad')) {
      g.clear()
      g.lineStyle(2, 0xffffff, 0.85)
      g.strokeRoundedRect(3, 3, 38, 38, 9)
      g.lineStyle(2, 0xffffff, 0.6)
      g.lineBetween(22, 15, 22, 29)
      g.lineBetween(15, 22, 29, 22)
      g.generateTexture('cart_pad', 44, 44)
    }

    // red blood cell - biconcave disc (darker rim, lighter dimple). White base → tinted red.
    if (!this.textures.exists('cart_rbc')) {
      g.clear()
      g.fillStyle(0xffffff, 1).fillCircle(11, 11, 10)
      g.fillStyle(0x000000, 0.22).fillCircle(11, 11, 5)
      g.generateTexture('cart_rbc', 22, 22)
    }

    g.destroy()
  }

  // ---- Blood-vessel backdrop: a winding lumen (spline) → marrow sinusoid, drifting RBCs ----
  private buildVessel(): void {
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 22, 'PATIENT ROOM 2 - CAR-T CELL THERAPY', 18, PAL.scrub)
    label(this, GAME_W / 2, 44, 'Lyse CD19+ blasts as they wind toward the marrow - mind the cytokines.', 11, PAL.muted)

    // draw the vessel as overlapping discs along the path: a soft endothelial wall, then the plasma
    // lumen on top - gives a smooth round tube through the bends with no faceted joints.
    const pts = this.path.getPoints(180)
    const g = this.add.graphics().setDepth(0)
    g.fillStyle(0x6b4a52, 0.5)
    for (const p of pts) g.fillCircle(p.x, p.y, LANE_H / 2 + 6)
    g.fillStyle(0x2a1519, 0.95)
    for (const p of pts) g.fillCircle(p.x, p.y, LANE_H / 2)
    // faint highlight down the middle so the tube reads as a lumen
    const gh = this.add.graphics().setDepth(0)
    gh.fillStyle(0x7a3540, 0.18)
    for (const p of pts) gh.fillCircle(p.x, p.y, LANE_H / 2 - 10)

    // drifting red blood cells flowing along the vessel (spawn → marrow)
    for (let i = 0; i < 16; i++) {
      const d = (this.pathLen * i) / 16
      const pt = this.path.getPoint(d / this.pathLen)
      const r = this.add.image(pt.x, pt.y, 'cart_rbc').setDisplaySize(15, 15).setTint(0xc0463f).setAlpha(0.5).setDepth(1)
      this.rbcs.push({ img: r, d })
    }

    // marrow sinusoid at the path end (left) - the healthy hematopoiesis you protect
    this.marrow = this.add
      .rectangle(GOAL.x - 6, GOAL.y, 92, LANE_H + 40, 0xd9c27a, 0.14)
      .setStrokeStyle(2, 0xd9c27a, 0.4)
      .setDepth(1)
    const marrowCells = [PAL.nk, PAL.antigen, PAL.decoyA, PAL.scrub, PAL.good]
    for (let i = 0; i < 5; i++) {
      this.add
        .image(GOAL.x - 20 + (i % 2) * 26, GOAL.y - 26 + i * 13, 'blob')
        .setDisplaySize(11, 11)
        .setTint(marrowCells[i])
        .setAlpha(0.75)
        .setDepth(2)
    }
    label(this, GOAL.x, GOAL.y - LANE_H / 2 - 32, 'HEALTHY MARROW', 11, 0xd9c27a)
    label(this, GOAL.x, GOAL.y + LANE_H / 2 + 30, 'don’t let blasts crowd it out', 10, PAL.muted)
    // spawn label near the right entry
    label(this, GAME_W - 40, PATH_PTS[1] - 30, 'blasts →', 12, PAL.tumor)

    // legend
    const lx = 176
    const ly = 428
    this.add.image(lx, ly, 'blob').setDisplaySize(16, 16).setTint(PAL.tumor).setDepth(2)
    label(this, lx + 12, ly, 'CD19+ blast (killable)', 11, PAL.muted, 0)
    this.add.image(lx + 210, ly, 'cart_escape').setDisplaySize(18, 18).setTint(PAL.tumorLo).setDepth(2)
    label(this, lx + 222, ly, 'CD19– escapee (antigen-loss - invisible to the CAR)', 11, PAL.warn, 0)
    // second row: the setting itself
    const ly2 = ly + 22
    this.add.image(lx, ly2, 'cart_rbc').setDisplaySize(15, 15).setTint(0xc0463f).setDepth(2)
    label(this, lx + 12, ly2, 'erythrocyte - marrow output', 11, PAL.muted, 0)
    this.add.rectangle(lx + 210, ly2, 18, 12, 0x2a1519).setStrokeStyle(1, 0x6b4a52, 0.9).setDepth(2)
    label(this, lx + 222, ly2, 'blood vessel - the marrow sinusoid', 11, PAL.muted, 0)

    this.hoverRing = this.add.circle(0, 0, RANGE).setStrokeStyle(2, PAL.scrub, 0.4).setDepth(2).setVisible(false)

    // Cytokine haze: a field-wide flush (above the play art, below the HUD) whose intensity tracks the
    // CRS meter - so "firing releases cytokines" is felt, not just read off a bar. Starts invisible.
    this.crsHaze = this.add.rectangle(0, 0, GAME_W, GAME_H - 60, PAL.bad, 0).setOrigin(0).setDepth(12)
  }

  // Pads flank the vessel: at each sample point along the path, offer a pad on each side, set back
  // perpendicular to the flow. Bends put some pads on the concave side (they'll cover more path).
  private buildPads(): void {
    for (const t of PAD_TS) {
      const pt = this.path.getPoint(t)
      const tan = this.path.getTangent(t)
      const nx = -tan.y
      const ny = tan.x
      for (const s of [1, -1]) {
        const px = pt.x + nx * PAD_OFFSET * s
        const py = pt.y + ny * PAD_OFFSET * s
        if (px < 170 || px > GAME_W - 30 || py < 96 || py > 412) continue // keep pads on-field
        if (px > 718 && py < 216) continue // clear of the patient panel (top-right)
        const img = this.add.image(px, py, 'cart_pad').setDisplaySize(40, 40).setTint(PAL.line).setDepth(2)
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
      this.flashText(pad.x, pad.y - 26, 'CAR-T still expanding - clear a wave for more', PAL.warn)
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
    const ring = this.add.circle(x, y, RANGE).setStrokeStyle(2, cfg.tint, 0.5).setDepth(2)
    this.tweens.add({ targets: ring, alpha: 0, duration: 650, onComplete: () => ring.destroy() })
    this.towers.push({ x, y, cd: 0, divT: Phaser.Math.FloatBetween(2, 5), body })
  }

  // Cytokines made visible: little IL-6 motes puff off the engagement and drift up, so the player
  // literally sees the CAR-T shedding cytokines every time it fires or lyses a blast.
  private emitCytokines(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const dot = this.add
        .circle(x + Phaser.Math.Between(-8, 8), y + Phaser.Math.Between(-8, 8), Phaser.Math.FloatBetween(2, 3.4), PAL.warn, 0.9)
        .setDepth(11)
      this.tweens.add({
        targets: dot,
        y: dot.y - Phaser.Math.Between(24, 46),
        x: dot.x + Phaser.Math.Between(-12, 12),
        alpha: 0,
        duration: Phaser.Math.Between(700, 1100),
        ease: 'Sine.out',
        onComplete: () => dot.destroy(),
      })
    }
  }

  // a small daughter cell buds off and fades - the CAR-T population expanding in vivo
  private divideFx(x: number, y: number): void {
    if (!this.cfg) return
    const a = Phaser.Math.FloatBetween(0, Math.PI * 2)
    const bud = this.add.image(x, y, 'cart_tcell').setDisplaySize(16, 16).setTint(this.cfg.tint).setAlpha(0.85).setDepth(5)
    this.tweens.add({ targets: bud, x: x + Math.cos(a) * 15, y: y + Math.sin(a) * 15, alpha: 0, scale: 0, duration: 520, ease: 'Quad.out', onComplete: () => bud.destroy() })
  }

  // ---- HUD strip ----
  private buildHud(): void {
    this.add.rectangle(0, GAME_H - 60, GAME_W, 60, PAL.ink).setOrigin(0).setDepth(14)
    this.add.rectangle(0, GAME_H - 60, GAME_W, 2, PAL.line).setOrigin(0).setDepth(14)

    label(this, 18, 496, 'CRS', 12, PAL.cream, 0)
    this.add.rectangle(66, 490, 150, 13, PAL.panel).setOrigin(0).setDepth(15).setStrokeStyle(1, PAL.line)
    this.crsFill = this.add.rectangle(66, 490, 0, 13, PAL.good).setOrigin(0).setDepth(16)
    // grade band ticks at 25/50/75
    for (const gx of [25, 50, 75]) this.add.rectangle(66 + 150 * (gx / 100), 490, 1, 13, PAL.bg, 0.8).setOrigin(0, 0).setDepth(17)
    this.crsGradeTxt = this.add.text(224, 489, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(16)

    label(this, 18, 520, 'Marrow', 12, PAL.cream, 0)
    this.add.rectangle(66, 514, 150, 13, PAL.panel).setOrigin(0).setDepth(15).setStrokeStyle(1, PAL.line)
    this.integFill = this.add.rectangle(66, 514, 150, 13, PAL.good).setOrigin(0).setDepth(16)

    this.infoTop = this.add.text(300, 488, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setDepth(16)
    this.infoBot = this.add.text(300, 512, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(16)

    this.tociBtn = new Button(this, {
      x: 636,
      y: GAME_H - 30,
      w: 150,
      h: 44,
      label: 'Tocilizumab',
      color: PAL.antigen,
      textColor: PAL.ink,
      onClick: () => this.giveToci(),
    })
    this.tociBtn.setDepth(16)

    this.holdBtn = new Button(this, {
      x: 772,
      y: GAME_H - 30,
      w: 120,
      h: 44,
      label: 'HOLD ⏸',
      color: PAL.panelHi,
      textColor: PAL.cream,
      onClick: () => this.toggleHoldFire(),
    })
    this.holdBtn.setDepth(16)

    this.nextBtn = new Button(this, {
      x: 890,
      y: GAME_H - 30,
      w: 120,
      h: 44,
      label: 'Wave 1 ▶',
      color: PAL.good,
      textColor: PAL.ink,
      disabled: true,
      onClick: () => this.startNextWave(),
    })
    this.nextBtn.setDepth(16)

    this.updateHud()
  }

  private buildPatient(): void {
    this.patient = new PatientVitals(this, GAME_W - 232, 30, 216, 'Milo T., 9', ['fever', 'chills'], 'portrait_milo', { strained: 'portrait_milo_strained', flushed: 'portrait_milo_flushed' })
    this.patient.setVital('Temp', '37.0°C', 'good')

    // CRS explainer, docked under the patient (kept clear of the vessel below) - it names the
    // mechanism (CAR-T kills → IL-6 → fever) and WHY tocilizumab helps. The line escalates by grade.
    const px = GAME_W - 232
    const py = 164
    const pw = 216
    this.add.rectangle(px, py, pw, 46, PAL.panel, 0.94).setOrigin(0).setStrokeStyle(1, PAL.antigen, 0.5).setDepth(20)
    this.add.text(px + 12, py + 7, 'CYTOKINE RELEASE (CRS)', { fontFamily: FONT, fontSize: '9px', color: css(PAL.antigen) }).setDepth(21)
    this.crsHint = this.add
      .text(px + 12, py + 20, '', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted), wordWrap: { width: pw - 24 }, lineSpacing: 2 })
      .setDepth(21)
  }

  private setupInput(): void {
    label(this, GAME_W / 2, GAME_H - 74, 'Place infused CAR-T on a pad (they expand over waves)   ·   Space: hold fire   ·   T: tocilizumab   ·   Enter: next wave', 12, PAL.muted)
    this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE).on('down', () => {
      if (this.phase === 'defense') this.toggleHoldFire()
    })
    this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.T).on('down', () => {
      if (this.phase === 'defense') this.giveToci()
    })
    this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER).on('down', () => {
      if (this.phase === 'defense' && this.betweenWaves) this.startNextWave()
    })
  }

  // ---- Build phase ----
  private showBuildModal(): void {
    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(50).setInteractive()
    this.modalObjs.push(scrim)
    const cx = GAME_W / 2
    const cy = GAME_H / 2
    const panel = this.add.rectangle(cx, cy, 760, 400, PAL.panel).setStrokeStyle(2, PAL.scrub).setDepth(51)
    this.modalObjs.push(panel)
    this.modalObjs.push(this.add.text(cx, cy - 168, 'DESIGN THE CAR', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5).setDepth(52))
    this.modalObjs.push(this.add.text(cx, cy - 142, 'Case 2 - B-ALL / B-cell Lymphoma', { fontFamily: FONT, fontSize: '22px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(52))
    this.modalObjs.push(
      this.add
        .text(cx, cy - 116, 'scFv binder → CD19 (locked): your CAR only recognizes CD19. Cells that lose CD19 become invisible to it.', {
          fontFamily: FONT,
          fontSize: '13px',
          color: css(PAL.muted),
          align: 'center',
          wordWrap: { width: 680 },
        })
        .setOrigin(0.5)
        .setDepth(52),
    )
    this.modalObjs.push(this.add.text(cx, cy - 86, 'Choose the costimulatory domain - you’ll feel it in combat:', { fontFamily: FONT, fontSize: '14px', color: css(PAL.warn) }).setOrigin(0.5).setDepth(52))

    this.buildCard(cx - 180, cy + 22, '4-1BB (CD137)', 'PERSISTENCE', PAL.scrub, ['Slower kill', 'Gentle cytokine release', 'Easier CRS to manage'])
    this.buildCard(cx + 180, cy + 22, 'CD28', 'SPEED', PAL.bad, ['Fast, hard-hitting kills', 'Spikes cytokines hard', 'CRS is a real problem'])

    const b1 = new Button(this, { x: cx - 180, y: cy + 150, w: 260, h: 46, label: 'Build with 4-1BB', color: PAL.scrub, textColor: PAL.ink, onClick: () => this.chooseDomain(CFG_41BB) })
    b1.setDepth(53)
    this.modalObjs.push(b1)
    const b2 = new Button(this, { x: cx + 180, y: cy + 150, w: 260, h: 46, label: 'Build with CD28', color: PAL.bad, textColor: PAL.cream, onClick: () => this.chooseDomain(CFG_CD28) })
    b2.setDepth(53)
    this.modalObjs.push(b2)
  }

  private buildCard(x: number, y: number, name: string, tag: string, color: number, bullets: string[]): void {
    const card = this.add.rectangle(x, y, 300, 168, PAL.ink).setStrokeStyle(2, color).setDepth(51)
    this.modalObjs.push(card)
    this.modalObjs.push(this.add.text(x, y - 62, tag, { fontFamily: FONT, fontSize: '11px', color: css(color) }).setOrigin(0.5).setDepth(52))
    this.modalObjs.push(this.add.text(x, y - 42, name, { fontFamily: FONT, fontSize: '19px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(52))
    bullets.forEach((b, i) => {
      this.modalObjs.push(this.add.text(x - 128, y - 12 + i * 24, '• ' + b, { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), wordWrap: { width: 258 } }).setOrigin(0, 0).setDepth(52))
    })
  }

  private chooseDomain(cfg: CarCfg): void {
    this.cfg = cfg
    this.modalObjs.forEach((o) => o.destroy())
    this.modalObjs = []
    this.phase = 'defense'
    this.betweenWaves = true
    this.budget = INIT_BUDGET
    this.nextBtn.setDisabled(false).setLabel('Wave 1 ▶').setPulse(true) // pulse the start control so it isn't missed
    this.banner(`CAR built: CD19 · ${cfg.label}. Infuse on the pads - the cells expand as they hit antigen.`, cfg.tint)
    this.updateHud()
  }

  // ---- Waves ----
  private startNextWave(): void {
    if (!this.betweenWaves || this.waveActive) return
    this.currentWave++
    const w = WAVES[this.currentWave]
    this.spawnQueue = this.buildQueue(w)
    this.spawnInterval = w.interval
    this.waveSpeed = w.speed
    this.spawnTimer = 0.6
    this.waveActive = true
    this.betweenWaves = false
    this.nextBtn.setDisabled(true)
    this.banner(`Wave ${this.currentWave + 1} / ${WAVES.length} - ${w.label}`, PAL.scrub)
    this.updateHud()
  }

  private buildQueue(w: WaveSpec): EnemyKind[] {
    const arr: EnemyKind[] = []
    for (let i = 0; i < w.blast; i++) arr.push('blast')
    for (let i = 0; i < w.bulky; i++) arr.push('bulky')
    for (let i = 0; i < w.prolif; i++) arr.push('prolif')
    for (let i = 0; i < w.esc; i++) arr.push('escapee')
    Phaser.Utils.Array.Shuffle(arr)
    // don't lead with an un-killable escapee (reads as a bug)
    if (arr.length > 0 && arr[0] === 'escapee') {
      const j = arr.findIndex((k) => k !== 'escapee')
      if (j > 0) {
        arr[0] = arr[j]
        arr[j] = 'escapee'
      }
    }
    return arr
  }

  private onWaveClear(): void {
    this.waveActive = false
    if (this.currentWave >= WAVES.length - 1) {
      // hold a beat on the resistance before the epilogue
      this.banner(`Resistance: ${this.escThrough} CD19-negative clone${this.escThrough === 1 ? '' : 's'} escaped - the CAR never saw them.`, PAL.warn)
      this.time.delayedCall(2200, () => this.win())
      return
    }
    this.betweenWaves = true
    this.budget += WAVE_BONUS
    this.toci += TOCI_RESUPPLY
    // the infused population expands after meeting antigen - pulse the deployed cells
    this.towers.forEach((tw) => this.tweens.add({ targets: tw.body, scale: { from: tw.body.scale * 1.3, to: tw.body.scale }, duration: 320, ease: 'Back.out' }))
    this.nextBtn.setDisabled(false).setLabel(`Wave ${this.currentWave + 2} ▶`).setPulse(true)
    this.banner(`Wave ${this.currentWave + 1} cleared - CAR-T expanded +${WAVE_BONUS}, +${TOCI_RESUPPLY} tocilizumab.`, PAL.good)
    this.updateHud()
  }

  private spawnEnemy(kind: EnemyKind, startDist = 0): void {
    const k = KIND[kind]
    const pt = this.path.getPoint(startDist / this.pathLen)
    const cont = this.add.container(pt.x, pt.y).setDepth(6)
    let body: Phaser.GameObjects.Image
    let hpFill: Phaser.GameObjects.Rectangle | null = null
    const barW = kind === 'bulky' ? 46 : 32

    if (k.targetable) {
      body = this.add.image(0, 0, 'blob').setDisplaySize(k.size, k.size).setTint(k.tint)
      cont.add(body)
      const pipR = k.size * 0.42
      for (let i = 0; i < 3; i++) {
        const a = Phaser.Math.DegToRad(i * 120 + Phaser.Math.Between(0, 40))
        cont.add(this.add.image(Math.cos(a) * pipR, Math.sin(a) * pipR, 'pip').setDisplaySize(11, 11).setTint(PAL.antigen))
      }
      const barY = -(k.size / 2 + 7)
      const hpBg = this.add.rectangle(0, barY, barW, 5, PAL.ink).setStrokeStyle(1, PAL.line)
      hpFill = this.add.rectangle(-barW / 2, barY, barW, 5, PAL.bad).setOrigin(0, 0.5)
      cont.add(hpBg)
      cont.add(hpFill)
      if (kind === 'bulky') cont.add(this.add.text(0, k.size / 2 + 4, 'high burden', { fontFamily: FONT, fontSize: '10px', color: css(PAL.bad) }).setOrigin(0.5))
      if (kind === 'prolif') cont.add(this.add.text(0, k.size / 2 + 4, 'proliferating', { fontFamily: FONT, fontSize: '10px', color: css(PAL.warn) }).setOrigin(0.5))
    } else {
      body = this.add.image(0, 0, 'cart_escape').setDisplaySize(k.size, k.size).setTint(k.tint)
      cont.add(body)
      const mark = this.add.graphics()
      mark.lineStyle(2.5, PAL.cream, 0.9).strokeCircle(15, -13, 6)
      mark.lineBetween(11, -9, 19, -17)
      cont.add(mark)
      cont.add(this.add.text(0, 26, 'CD19–', { fontFamily: FONT, fontSize: '11px', color: css(PAL.warn) }).setOrigin(0.5))
    }
    const beat = kind === 'prolif' ? 520 : 900
    this.tweens.add({ targets: body, scale: body.scale * (kind === 'prolif' ? 1.14 : 1.06), duration: beat, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    this.enemies.push({ kind, cd19: k.targetable, hp: k.hp, maxHp: k.hp || 1, speed: this.waveSpeed * k.speedMul, dist: startDist, aliveT: 0, split: false, cont, body, hpFill, barW, alive: true })
  }

  // ---- Main loop ----
  update(_t: number, delta: number): void {
    if (this.phase !== 'defense') return
    const dt = Math.min(delta / 1000, 0.05)

    if (this.tociCd > 0) this.tociCd -= dt

    if (this.waveActive) {
      this.spawnTimer -= dt
      if (this.spawnQueue.length > 0 && this.spawnTimer <= 0) {
        this.spawnEnemy(this.spawnQueue.shift()!)
        this.spawnTimer = this.spawnInterval
      }
    }

    this.driftRbcs(dt)
    this.updateEnemies(dt)
    if (this.phase !== 'defense') return
    this.updateTowers(dt)

    // CRS cools when you're not firing; holding fire cools it faster.
    const decay = CRS_DECAY + (this.holdFire ? CRS_HOLD_DECAY : 0)
    this.crs = Phaser.Math.Clamp(this.crs - decay * dt, 0, 100)
    // Grade-4 CRS that isn't brought down decompensates the patient - a window to react, not instant death.
    if (this.crs >= CRS_FATAL) {
      if (!this.stormWarned) {
        this.stormWarned = true
        Audio.sfx('alarm')
        this.banner('⚠ GRADE 4 CRS - give tocilizumab or hold fire!', PAL.bad)
      }
      this.stormT += dt
      if (this.stormT >= CRS_FATAL_DWELL) {
        this.lose('crs')
        return
      }
    } else {
      this.stormT = Math.max(0, this.stormT - dt * 2)
      if (this.stormT === 0) this.stormWarned = false
    }

    if (this.waveActive && this.spawnQueue.length === 0 && this.enemies.length === 0) this.onWaveClear()

    this.updateHud()
  }

  // RBCs flow OUT of the marrow (the marrow makes them): dist decreases from the marrow end toward the
  // right. They fade in as they're released and fade out downstream (sin fall-off), which also hides
  // the wrap. This is the opposite direction to the blasts - healthy output vs. leukemic homing.
  private driftRbcs(dt: number): void {
    for (const r of this.rbcs) {
      r.d -= 26 * dt
      if (r.d < 0) r.d += this.pathLen
      const u = r.d / this.pathLen // 1 at the marrow (source), 0 at the far right
      const pt = this.path.getPoint(u)
      r.img.setPosition(pt.x, pt.y).setAlpha(0.5 * Math.sin(Math.PI * u))
    }
  }

  private updateEnemies(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]
      if (!e.alive) continue
      e.aliveT += dt
      e.dist += e.speed * dt
      if (e.dist >= this.pathLen) {
        this.breach(e)
        if (this.phase !== 'defense') return
        continue
      }
      const pt = this.path.getPoint(e.dist / this.pathLen)
      e.cont.setPosition(pt.x, pt.y)
      // proliferating blast divides once ~2s after it appears unless it's been lysed by then - a
      // single CAR-T can't kill it in time (it must be focused down), so it usually does divide.
      if (e.kind === 'prolif' && !e.split && e.aliveT >= PROLIF_SPLIT_T) this.splitProlif(e)
      // teach each new archetype once, shortly after it reaches the field
      if (e.kind !== 'blast' && !this.taughtKinds.has(e.kind) && e.dist > this.pathLen * 0.06) {
        this.taughtKinds.add(e.kind)
        const msg =
          e.kind === 'escapee'
            ? 'CD19– escapee - nothing for the CAR to grab'
            : e.kind === 'bulky'
              ? 'High-burden blast - heavy HP, and lysing it dumps cytokines'
              : 'Proliferating blast - lyse it fast or it divides'
        this.flashText(e.cont.x, e.cont.y - 46, msg, e.kind === 'bulky' ? PAL.bad : PAL.warn)
      }
    }
  }

  // A proliferating blast that isn't cleared in time buds off a daughter blast (leukemia grows).
  private splitProlif(e: Enemy): void {
    e.split = true
    this.spawnEnemy('blast', Math.max(8, e.dist - 24)) // a daughter just behind it
    this.flashText(e.cont.x, e.cont.y - 30, 'divides →', PAL.warn)
    const puff = this.add.particles(e.cont.x, e.cont.y, 'spark', { speed: { min: 30, max: 90 }, lifespan: 340, scale: { start: 0.6, end: 0 }, quantity: 8, tint: KIND.prolif.tint, blendMode: 'ADD', emitting: false })
    puff.explode(8)
    this.time.delayedCall(380, () => puff.destroy())
  }

  private updateTowers(dt: number): void {
    for (const tw of this.towers) {
      tw.divT -= dt
      if (tw.divT <= 0) {
        this.divideFx(tw.x, tw.y)
        tw.divT = Phaser.Math.FloatBetween(3, 5.5)
      }
      tw.cd -= dt
      if (this.holdFire) continue
      const target = this.acquire(tw)
      if (target && tw.cd <= 0) this.fire(tw, target)
    }
  }

  private acquire(tw: Tower): Enemy | null {
    let best = RANGE
    let found: Enemy | null = null
    for (const e of this.enemies) {
      if (!e.alive || !e.cd19) continue // escapees are un-targetable - the resistance point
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
    Audio.sfx('fire')
    this.crs = Math.min(100, this.crs + cfg.crsPerShot)

    const g = this.add.graphics().setDepth(7)
    g.lineStyle(3, cfg.tint, 0.9).lineBetween(tw.x, tw.y, e.cont.x, e.cont.y)
    g.fillStyle(cfg.tint, 1).fillCircle(e.cont.x, e.cont.y, 3)
    this.tweens.add({ targets: g, alpha: 0, duration: 130, onComplete: () => g.destroy() })

    e.hp -= cfg.dmg
    if (e.hpFill) e.hpFill.width = Math.max(0, e.barW * (e.hp / e.maxHp))
    this.tweens.add({ targets: e.body, scale: e.body.scale * 0.9, duration: 60, yoyo: true })
    this.emitCytokines(e.cont.x, e.cont.y, 2)
    if (e.hp <= 0) this.killEnemy(e)
  }

  private killEnemy(e: Enemy): void {
    if (!e.alive) return
    e.alive = false
    Audio.sfx('lyse')
    const killMul = KIND[e.kind].crsKillMul
    this.crs = Math.min(100, this.crs + this.cfg!.crsPerKill * killMul)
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
    // bulky (high-burden) blasts dump a much bigger cytokine load when they lyse
    this.emitCytokines(e.cont.x, e.cont.y, e.kind === 'bulky' ? 14 : 6)
    this.tweens.add({ targets: e.cont, scale: 0, alpha: 0, duration: 220, ease: 'Back.in', onComplete: () => e.cont.destroy() })
    this.removeEnemy(e)
  }

  private breach(e: Enemy): void {
    if (!e.alive) return
    e.alive = false
    if (e.cd19) {
      this.integrity -= 12
      this.cd19Through++
      this.flashText(GOAL.x + 30, GOAL.y - 44, 'CD19+ blast crowds the marrow!', PAL.bad)
    } else {
      this.integrity -= 6
      this.escThrough++
      this.flashText(GOAL.x + 30, GOAL.y - 44, 'CD19– escapee slipped through', PAL.warn)
    }
    this.tweens.add({ targets: this.marrow, fillAlpha: 0.5, duration: 90, yoyo: true })
    this.cameras.main.shake(140, 0.006)
    this.tweens.add({ targets: e.cont, alpha: 0, x: e.cont.x - 40, duration: 200, onComplete: () => e.cont.destroy() })
    this.removeEnemy(e)
    this.updateHud()
    if (this.integrity <= 0) this.lose('marrow')
  }

  private removeEnemy(e: Enemy): void {
    const i = this.enemies.indexOf(e)
    if (i >= 0) this.enemies.splice(i, 1)
  }

  // ---- CRS management ----
  private giveToci(): void {
    if (this.phase !== 'defense') return
    if (this.toci <= 0) {
      this.flashText(636, GAME_H - 62, 'no tocilizumab left', PAL.warn)
      return
    }
    if (this.tociCd > 0) return
    this.toci--
    this.tociCd = TOCI_CD
    this.crs = Math.max(0, this.crs - TOCI_DROP)
    this.flashText(636, GAME_H - 62, 'tocilizumab - cytokines cooling', PAL.antigen)
    this.updateHud()
  }

  private crsGrade(): number {
    if (this.crs < 25) return 1
    if (this.crs < 50) return 2
    if (this.crs < 75) return 3
    return 4
  }

  private toggleHoldFire(): void {
    if (this.phase !== 'defense') return
    this.holdFire = !this.holdFire
    this.holdBtn.setLabel(this.holdFire ? 'RESUME ▶' : 'HOLD ⏸')
    this.flashText(772, GAME_H - 62, this.holdFire ? 'holding fire - cytokines cooling' : 'firing resumed', this.holdFire ? PAL.warn : PAL.good)
  }

  private updateHud(): void {
    const c = this.crs
    this.crsFill.width = 150 * (c / 100)
    const grade = this.crsGrade()
    this.crsFill.setFillStyle(grade >= 4 ? PAL.bad : grade === 3 ? PAL.warn : grade === 2 ? PAL.decoyA : PAL.good)
    this.crsGradeTxt.setText(`G${grade}`).setColor(css(grade >= 4 ? PAL.bad : grade === 3 ? PAL.warn : PAL.muted))

    const ig = Math.max(this.integrity, 0)
    this.integFill.width = 150 * (ig / 100)
    this.integFill.setFillStyle(ig <= 30 ? PAL.bad : ig <= 60 ? PAL.warn : PAL.good)

    const waveTxt = this.currentWave < 0 ? `0/${WAVES.length}` : `${this.currentWave + 1}/${WAVES.length}`
    this.infoTop.setText(`Wave ${waveTxt}     CAR: CD19 · ${this.cfg?.label ?? ' - '}${this.holdFire ? '   ⏸ HOLD' : ''}`)
    this.infoBot.setText(`CAR-T ready ${this.budget}   ·   Tocilizumab ${this.toci}   ·   Lysed ${this.kills}   ·   Escaped ${this.escThrough}`)
    this.tociBtn.setLabel(`Tocilizumab (${this.toci})`)

    // patient reflects CRS: fever climbs, chips light by grade
    const temp = 37 + (c / 100) * 3.4
    this.patient.setDistress(c / 100)
    this.patient.setVital('Temp', `${temp.toFixed(1)}°C`, temp >= 39.5 ? 'bad' : temp >= 38 ? 'warn' : 'good')
    this.patient.setEffect('fever', grade >= 2, grade >= 4 ? 'bad' : 'warn')
    this.patient.setEffect('chills', grade >= 3, grade >= 4 ? 'bad' : 'warn')

    // cytokine haze over the field flushes with the CRS level (visual reinforcement of the meter)
    this.crsHaze.setFillStyle(grade >= 4 ? PAL.bad : PAL.warn, 1)
    this.crsHaze.setAlpha((c / 100) * 0.26)

    // escalating "why tocilizumab" line next to the patient (only rewrites when the grade changes)
    if (grade !== this.crsHintGrade) {
      this.crsHintGrade = grade
      const hint =
        grade >= 4
          ? 'Cytokine storm! Tocilizumab now - it blocks IL-6 without disabling the CAR-T.'
          : grade === 3
            ? 'Cytokines high. Give tocilizumab (anti–IL-6R) or hold fire to cool it.'
            : grade === 2
              ? 'IL-6 climbing → fever. Tocilizumab blocks IL-6 to calm the response.'
              : 'Each CAR-T kill sheds cytokines (IL-6). Low for now - Milo is stable.'
      this.crsHint.setText(hint).setColor(css(grade >= 4 ? PAL.bad : grade === 3 ? PAL.warn : PAL.muted))
    }
  }

  // ---- Win ----
  private win(): void {
    if (this.phase === 'done') return
    Audio.sfx('win')
    this.phase = 'done'
    this.outcome = 'win'
    if (!isPractice(this.launch)) {
      const c = State.case(CASE2_ID)
      if (!c.roomsCleared.includes('cart')) c.roomsCleared.push('cart')
      // Single act now (flow-cytometry diagnosis → CAR-T): CD19 was confirmed on every blast, and CAR-T
      // clears the marrow → cured. (The old CD19+ relapse → BiTE arc moved off Milo; the relapse gravitas
      // now lives on the sarcoma case. BiteRoom stays a standalone/practice scene for a future lymphoma case.)
      c.complete = true
      c.survivors = this.escThrough
      State.save()
    }

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 664, 340, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -148, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -120, 'Remission - the marrow recovered', { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -86,
        `Your ${this.cfg?.label} CAR-T lysed ${this.kills} CD19+ blasts across ${WAVES.length} waves and kept the cytokines survivable. ` +
          `${this.escThrough} CD19-negative escapee${this.escThrough === 1 ? '' : 's'} slipped through - the CAR literally could not see them.\n\n` +
          'Real-world grounding: CD19 CAR-T (e.g. tisagenlecleucel) is a living drug - a single infusion expands massively in ' +
          'vivo (why one dose can cure) and drives deep remissions in B-ALL. Cytokine release syndrome is a signature toxicity - ' +
          'graded by fever/hypotension/hypoxia and reined in with tocilizumab (anti–IL-6R), which cools the storm without ' +
          'disabling the cells. Antigen-loss relapse from CD19-negative clones is why next-gen CARs add a second target (e.g. CD22).',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 604 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 140,
      w: 240,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, `Milo’s in remission - the marrow recovered. Keep an eye on his counts.`),
    }).setDepth(62)
  }

  // ---- Lose (two ways) ----
  private lose(reason: 'marrow' | 'crs'): void {
    if (this.phase === 'done') return
    Audio.sfx('lose')
    this.phase = 'done'
    this.outcome = reason
    const marrowFail = reason === 'marrow'
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 604, 292, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add
      .text(0, -110, marrowFail ? 'Marrow failure - the leukemia won the race' : 'Fatal cytokine storm - grade 4 CRS', { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) })
      .setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -72,
        marrowFail
          ? 'Too many CD19+ blasts crowded out healthy hematopoiesis before the CAR-T could clear them. Deploy more CAR-T, ' +
              'spread coverage down the vessel, and spend firepower on the CD19+ blasts you can actually kill - a few CD19-negative escapees getting through is expected.'
          : 'Cytokines ran away to a grade-4 storm and the patient decompensated. Fire aggression drives CRS - hold fire to cool it, ' +
              'and spend tocilizumab (anti–IL-6R) before it hits grade 4. CD28 spikes cytokines far harder than 4-1BB.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 544 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, title, body])
    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 108, w: 210, h: 46, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(62)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 108,
      w: 210,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, marrowFail ? 'Case 2 - marrow failure. Regroup and redesign the CAR-T.' : 'Case 2 - fatal CRS. Manage the cytokines and try again.'),
    }).setDepth(62)
  }

  // ---- helpers ----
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
