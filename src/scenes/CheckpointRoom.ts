// Checkpoint-inhibitor minigame — design doc §4/§5. Mechanism = mechanic: slash the PD-1/PD-L1 & CTLA-4 "brake" links to free T-cells, which become autonomous boids you can only steer INDIRECTLY (drop a chemokine) — pace the release or immune-related adverse events spike.
// INTEGRATION (main agent): scene key 'CheckpointRoom'; Case 3 (Melanoma); new texture keys ['cp_tcell','cp_glow','cp_attract','cp_mhcloss'] (also guards 'blob'/'pip'/'spark' if Boot skipped); wire Hub door + case gate.

import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { Audio } from '../systems/audio'

// Melanoma checkpoint case id — State.case() creates it lazily, so no data file is required here.
const CASE_ID = 'melanoma_checkpoint'

// ---- Field geometry (bottom 60px reserved for the HUD strip) ----
const FIELD = { x: 26, y: 80, w: GAME_W - 52, h: GAME_H - 80 - 64 }
const CX = GAME_W / 2
const CY = FIELD.y + FIELD.h * 0.45
const CORE_R = 100 // tumour bed radius
const MARGIN_R = 158 // radius at which excluded (cold) T-cells sit

// ---- Population ----
const N_VISIBLE = 8 // MHC-I+ tumour cells (killable)
const N_RESIST = 3 // MHC-I / B2M-loss cells (invisible to T-cells → resistance)
const N_TCELL = 12
const TUM_R = 24
const HP_MAX = 5 // tougher: a lone T-cell can't solo the bed — you must mass the swarm on a target
const TUM_REGEN = 0.75 // hp/s a tumour recovers when the swarm ISN'T actively on it (forces sustained herding)
const REGEN_DELAY = 1.2 // s after the last hit before a tumour starts recovering

// ---- irAE pacing ----
const CUT_IRAE = 17 // each freed brake raises immune-related adverse-event risk
const IRAE_DECAY = 9 // per second — waiting lets it cool
const IRAE_LOCK = 2.4 // seconds cutting is frozen after an irAE event

// ---- Chemokine attractant (the primary, active handle on the swarm) ----
const ATTRACT_LIFE = 3.4
const ATTRACT_CD = 0.45 // drop chemokines often — right-drag paints a trail to herd the swarm

// ---- Boids ----
// Freed T-cells only WEAKLY drift toward prey on their own; you must drop chemokines to concentrate
// the swarm on a tumour (design intent: you nudge the swarm, you don't command it). Without steering
// they mill about, so cutting a brake or two no longer clears the bed by itself.
const B_MAXV = 122
const B_MINV = 34
const SEP_R = 24
const NEI_R = 66
const W_SEP = 1.6
const W_ALI = 0.5
const W_COH = 0.45
const W_SEEK = 0.06 // freed T-cells barely drift on their own — you MUST herd them with chemokines
const W_ATTRACT = 3.8
const ATK_CD = 0.5

type Vec = { x: number; y: number }

interface Tumour {
  x: number
  y: number
  blob: Phaser.GameObjects.Image
  ring: Phaser.GameObjects.Arc
  marker: Phaser.GameObjects.Image
  mhcLoss: boolean
  alive: boolean
  hp: number
  hitT: number // seconds since last hit; drives regen when the swarm leaves
  taught: boolean
}

interface TCell {
  x: number
  y: number
  vx: number
  vy: number
  sprite: Phaser.GameObjects.Image
  glow: Phaser.GameObjects.Image
  freed: boolean
  alive: boolean
  atkCd: number
  link: Link | null
}

interface Link {
  t: TCell
  tumour: Tumour
  kind: 'pd1' | 'ctla4'
  cut: boolean
}

interface Attractant {
  x: number
  y: number
  life: number
  gfx: Phaser.GameObjects.Image
}

export default class CheckpointRoom extends Phaser.Scene {
  // public-ish state (handy for a smoke test / integration)
  tumours: Tumour[] = []
  tcells: TCell[] = []
  playing = false
  cleared = 0
  visibleTotal = N_VISIBLE
  freedCount = 0

  private links: Link[] = []
  private attracts: Attractant[] = []
  private linkGfx!: Phaser.GameObjects.Graphics
  private slashGfx!: Phaser.GameObjects.Graphics
  private slashTrail: Vec[] = []

  private irae = 0
  private cutLocked = false
  private cutLockT = 0
  private attractCd = 0
  private iraeEvents = 0
  private done = false
  private taughtInvisible = false
  private taughtChemo = false
  private taughtDirect = false

  // slash tracking
  private slashing = false
  private downPt: Vec = { x: 0, y: 0 }
  private lastPt: Vec = { x: 0, y: 0 }
  private moved = 0

  // HUD
  private iraeFill!: Phaser.GameObjects.Rectangle
  private tempFill!: Phaser.GameObjects.Rectangle
  private tempLabel!: Phaser.GameObjects.Text
  private counter!: Phaser.GameObjects.Text
  private chemoBtn!: Button
  private lockBadge!: Phaser.GameObjects.Text

  private keyCut!: Phaser.Input.Keyboard.Key
  private keyChemo!: Phaser.Input.Keyboard.Key
  private launch: LaunchData = {}

  constructor() {
    super('CheckpointRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    // reset (scenes are reused across restarts)
    this.tumours = []
    this.tcells = []
    this.links = []
    this.attracts = []
    this.slashTrail = []
    this.playing = false
    this.done = false
    this.cleared = 0
    this.freedCount = 0
    this.irae = 0
    this.cutLocked = false
    this.cutLockT = 0
    this.attractCd = 0
    this.iraeEvents = 0
    this.taughtInvisible = false
    this.taughtChemo = false
    this.taughtDirect = false

    this.makeTextures()

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 24, 'PATIENT ROOM 3 — CHECKPOINT INHIBITOR (MELANOMA)', 18, PAL.scrub)
    label(this, GAME_W / 2, 46, 'Cut the PD-1/PD-L1 & CTLA-4 brakes to free T-cells — then HERD the swarm onto the tumours with chemokines.', 12, PAL.muted)
    label(this, GAME_W / 2, 64, 'Tap or slash a brake line to free a T-cell · TAP the field to drop a chemokine and lead the swarm · tumours recover if you leave them · pace cuts or irAE spikes', 11, PAL.muted)

    this.buildBackdrop()
    this.linkGfx = this.add.graphics().setDepth(3)
    this.slashGfx = this.add.graphics().setDepth(41)

    this.buildTumours()
    this.buildTCells()
    this.buildLinks()
    this.buildHud()
    this.setupInput()
    this.redrawLinks()
    this.showIntro()
  }

  // ============================================================= textures
  private makeTextures(): void {
    const g = this.add.graphics()

    // Defensive: reuse Boot's textures, but regenerate the plain ones if this scene is booted directly.
    if (!this.textures.exists('blob')) {
      g.clear()
      g.fillStyle(0x000000, 0.16).fillEllipse(32, 54, 44, 12)
      g.fillStyle(0xffffff, 1).fillCircle(32, 30, 24)
      g.fillStyle(0xffffff, 0.9).fillCircle(24, 22, 7)
      g.generateTexture('blob', 64, 64)
    }
    if (!this.textures.exists('pip')) {
      g.clear()
      g.fillStyle(0xffffff, 0.28).fillCircle(8, 8, 8)
      g.fillStyle(0xffffff, 0.6).fillCircle(8, 8, 5)
      g.fillStyle(0xffffff, 1).fillCircle(8, 8, 3)
      g.generateTexture('pip', 16, 16)
    }
    if (!this.textures.exists('spark')) {
      g.clear()
      g.fillStyle(0xffffff, 0.35).fillCircle(8, 8, 8)
      g.fillStyle(0xffffff, 1).fillCircle(8, 8, 3)
      g.generateTexture('spark', 16, 16)
    }

    // cp_tcell — a lymphocyte: round body, nucleus hint, ring of pseudopods. White → tinted.
    if (!this.textures.exists('cp_tcell')) {
      g.clear()
      g.fillStyle(0xffffff, 1).fillCircle(14, 14, 10)
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2
        g.fillCircle(14 + Math.cos(a) * 11, 14 + Math.sin(a) * 11, 2.3)
      }
      g.fillStyle(0x000000, 0.16).fillCircle(16, 15, 5) // nucleus
      g.generateTexture('cp_tcell', 28, 28)
    }

    // cp_glow — soft radial white for freed-cell aura and the chemokine cloud.
    if (!this.textures.exists('cp_glow')) {
      g.clear()
      for (let i = 16; i >= 1; i--) g.fillStyle(0xffffff, 0.05).fillCircle(32, 32, i * 2)
      g.generateTexture('cp_glow', 64, 64)
    }

    // cp_attract — chemokine beacon: concentric rings.
    if (!this.textures.exists('cp_attract')) {
      g.clear()
      g.lineStyle(2, 0xffffff, 0.9).strokeCircle(18, 18, 15).strokeCircle(18, 18, 9)
      g.fillStyle(0xffffff, 1).fillCircle(18, 18, 4)
      g.generateTexture('cp_attract', 36, 36)
    }

    // cp_mhcloss — "no MHC-I" mark: a ringed slash (Ø). White → tinted muted.
    if (!this.textures.exists('cp_mhcloss')) {
      g.clear()
      g.lineStyle(2, 0xffffff, 0.95).strokeCircle(11, 11, 8)
      g.lineStyle(2.6, 0xffffff, 1).lineBetween(5, 5, 17, 17)
      g.generateTexture('cp_mhcloss', 22, 22)
    }

    g.destroy()
  }

  // ============================================================= backdrop
  private buildBackdrop(): void {
    // tumour bed + the "cold" exclusion margin the T-cells are stuck behind
    this.add.ellipse(CX, CY, CORE_R * 2.1, CORE_R * 2, PAL.tumor, 0.06).setDepth(1)
    this.add.circle(CX, CY, CORE_R + 20).setStrokeStyle(1.5, PAL.line, 0.5).setDepth(1)
    const ring = this.add.circle(CX, CY, MARGIN_R).setStrokeStyle(1.5, PAL.scrub, 0.35).setDepth(1)
    ring.setData('margin', true)
    label(this, CX, CY - CORE_R - 30, 'tumour bed', 11, PAL.muted)
    label(this, CX, CY + MARGIN_R + 4, 'cold: T-cells excluded at the margin', 11, PAL.muted)
  }

  // ============================================================= tumours
  private buildTumours(): void {
    const pts = this.scatter(N_VISIBLE + N_RESIST, CORE_R - 8, 44)
    for (let i = 0; i < pts.length; i++) {
      const mhcLoss = i >= N_VISIBLE
      this.makeTumour(pts[i].x, pts[i].y, mhcLoss, i)
    }
    this.visibleTotal = this.tumours.filter((t) => !t.mhcLoss).length
  }

  private makeTumour(x: number, y: number, mhcLoss: boolean, i: number): void {
    const ring = this.add
      .circle(x, y, TUM_R + 4)
      .setStrokeStyle(2, mhcLoss ? PAL.muted : PAL.tumor, mhcLoss ? 0.5 : 0.8)
      .setDepth(2)
    const blob = this.add
      .image(x, y, 'blob')
      .setDisplaySize(TUM_R * 2, TUM_R * 2)
      .setTint(mhcLoss ? PAL.tumorLo : PAL.tumor)
      .setAlpha(mhcLoss ? 0.72 : 1)
      .setDepth(3)
    this.tweens.add({ targets: blob, scale: blob.scale * 1.04, duration: 1400 + i * 60, yoyo: true, repeat: -1, ease: 'Sine.inOut' })

    let marker: Phaser.GameObjects.Image
    if (mhcLoss) {
      // MHC-I / B2M loss — invisible to T-cells. The Ø mark teaches the escape.
      marker = this.add.image(x, y - TUM_R - 6, 'cp_mhcloss').setDisplaySize(18, 18).setTint(PAL.muted).setDepth(4)
    } else {
      // PD-L1 ligand — the checkpoint the tumour uses to press T-cell brakes.
      const ang = Phaser.Math.DegToRad(Phaser.Math.Between(0, 360))
      marker = this.add
        .image(x + Math.cos(ang) * TUM_R, y + Math.sin(ang) * TUM_R, 'pip')
        .setDisplaySize(12, 12)
        .setTint(PAL.bad)
        .setDepth(4)
      this.tweens.add({ targets: marker, alpha: 0.5, duration: 720, yoyo: true, repeat: -1 })
    }

    this.tumours.push({ x, y, blob, ring, marker, mhcLoss, alive: true, hp: HP_MAX, hitT: 99, taught: false })
  }

  // Poisson-ish scatter of n points inside a radius. Separation relaxes if packing gets tight,
  // so we always return exactly n points (keeps the visible/resistant split correct).
  private scatter(n: number, radius: number, minSep: number): Vec[] {
    const out: Vec[] = []
    let sep = minSep
    let guard = 0
    while (out.length < n) {
      const a = Phaser.Math.FloatBetween(0, Math.PI * 2)
      const r = Math.sqrt(Phaser.Math.FloatBetween(0, 1)) * radius
      const p = { x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r * 0.92 }
      if (out.every((q) => Phaser.Math.Distance.Between(p.x, p.y, q.x, q.y) >= sep)) out.push(p)
      if (guard++ > 600) {
        guard = 0
        sep *= 0.85 // couldn't place at this spacing — loosen and keep going
      }
    }
    return out
  }

  // ============================================================= T-cells
  private buildTCells(): void {
    for (let i = 0; i < N_TCELL; i++) {
      const a = (i / N_TCELL) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.12, 0.12)
      const r = MARGIN_R + Phaser.Math.Between(-8, 14)
      const x = CX + Math.cos(a) * r
      const y = Phaser.Math.Clamp(CY + Math.sin(a) * r, FIELD.y + 14, FIELD.y + FIELD.h - 14)
      const glow = this.add.image(x, y, 'cp_glow').setDisplaySize(46, 46).setTint(PAL.nk).setAlpha(0).setDepth(6)
      const sprite = this.add.image(x, y, 'cp_tcell').setDisplaySize(22, 22).setTint(PAL.muted).setDepth(8)
      this.tcells.push({ x, y, vx: 0, vy: 0, sprite, glow, freed: false, alive: true, atkCd: 0, link: null })
    }
  }

  private buildLinks(): void {
    const visible = this.tumours.filter((t) => !t.mhcLoss)
    this.tcells.forEach((t, i) => {
      // tether each excluded T-cell to its nearest PD-L1+ tumour
      let near = visible[0]
      let best = Infinity
      for (const tu of visible) {
        const d = Phaser.Math.Distance.Between(t.x, t.y, tu.x, tu.y)
        if (d < best) {
          best = d
          near = tu
        }
      }
      const kind: Link['kind'] = i % 4 === 0 ? 'ctla4' : 'pd1'
      const link: Link = { t, tumour: near, kind, cut: false }
      t.link = link
      this.links.push(link)
    })
  }

  // ============================================================= HUD
  private buildHud(): void {
    const top = GAME_H - 60
    this.add.rectangle(0, top, GAME_W, 60, PAL.ink).setOrigin(0).setDepth(30)
    this.add.rectangle(0, top, GAME_W, 2, PAL.line).setOrigin(0).setDepth(30)

    // irAE risk meter
    label(this, 20, top + 10, 'irAE risk', 12, PAL.muted, 0)
    this.add.rectangle(20, top + 30, 190, 12, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(31)
    this.iraeFill = this.add.rectangle(20, top + 30, 0, 12, PAL.warn).setOrigin(0).setDepth(32)
    this.lockBadge = this.add
      .text(214, top + 8, '', { fontFamily: FONT, fontSize: '11px', color: css(PAL.bad) })
      .setOrigin(0, 0)
      .setDepth(32)

    // Tumour temperature gauge (cold → hot)
    this.tempLabel = this.add
      .text(240, top + 10, 'Tumour: COLD', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) })
      .setOrigin(0, 0)
      .setDepth(32)
    this.add.rectangle(240, top + 30, 190, 12, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(31)
    this.tempFill = this.add.rectangle(240, top + 30, 0, 12, PAL.scrub).setOrigin(0).setDepth(32)

    this.counter = this.add
      .text(460, top + 18, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) })
      .setOrigin(0, 0)
      .setDepth(32)

    label(this, GAME_W - 24, top + 22, 'Tap the field → drop chemokine (herd the swarm)', 11, PAL.scrub, 1)
    label(this, GAME_W - 24, top + 40, 'Tap / slash a brake line → free a T-cell', 11, PAL.muted, 1)
    this.updateHud()
  }

  // ============================================================= input
  private setupInput(): void {
    this.input.mouse?.disableContextMenu()

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!this.playing || this.done) return
      if (p.y >= GAME_H - 60) return // don't slash over the HUD
      if (p.rightButtonDown()) {
        this.dropAttractant(p.x, p.y)
        return
      }
      this.slashing = true
      this.moved = 0
      this.downPt = { x: p.x, y: p.y }
      this.lastPt = { x: p.x, y: p.y }
      this.slashTrail = [{ x: p.x, y: p.y }]
    })

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.slashing) return
      const seg = { ax: this.lastPt.x, ay: this.lastPt.y, bx: p.x, by: p.y }
      this.moved += Phaser.Math.Distance.Between(seg.ax, seg.ay, seg.bx, seg.by)
      this.trySlash(seg.ax, seg.ay, seg.bx, seg.by)
      this.lastPt = { x: p.x, y: p.y }
      this.slashTrail.push({ x: p.x, y: p.y })
      if (this.slashTrail.length > 10) this.slashTrail.shift()
    })

    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (this.slashing && this.moved < 8) this.handleClick(p.x, p.y) // a tap = precision cut
      this.slashing = false
      this.slashTrail = []
    })

    this.keyCut = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE)
    this.keyChemo = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.A)
  }

  // Cut any brake whose segment the slash crossed.
  private trySlash(ax: number, ay: number, bx: number, by: number): void {
    if (this.cutLocked) return
    const slash = new Phaser.Geom.Line(ax, ay, bx, by)
    for (const link of this.links) {
      if (link.cut) continue
      const line = new Phaser.Geom.Line(link.t.x, link.t.y, link.tumour.x, link.tumour.y)
      if (Phaser.Geom.Intersects.LineToLine(slash, line)) this.cutLink(link)
    }
  }

  // A tap near a brake's midpoint also cuts it (precision alternative to slashing).
  private handleClick(x: number, y: number): void {
    if (!this.cutLocked) {
      let near: Link | null = null
      let best = 22
      for (const link of this.links) {
        if (link.cut) continue
        const d = this.pointToSeg(x, y, link.t.x, link.t.y, link.tumour.x, link.tumour.y)
        if (d < best) {
          best = d
          near = link
        }
      }
      if (near) {
        this.cutLink(near)
        return
      }
    }
    // tapped open field → drop a chemokine here to steer the swarm (you can't command T-cells directly)
    this.dropAttractant(x, y)
    if (!this.taughtDirect) {
      this.taughtDirect = true
      this.flashText(x, y - 16, 'chemokine — the swarm drifts toward it', PAL.scrub)
    }
  }

  private pointToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
    const dx = bx - ax
    const dy = by - ay
    const len2 = dx * dx + dy * dy || 1
    let t = ((px - ax) * dx + (py - ay) * dy) / len2
    t = Phaser.Math.Clamp(t, 0, 1)
    return Phaser.Math.Distance.Between(px, py, ax + dx * t, ay + dy * t)
  }

  // ============================================================= cutting a brake
  private cutLink(link: Link): void {
    if (link.cut || this.cutLocked || this.done) return
    link.cut = true

    const t = link.t
    if (!t.freed) {
      t.freed = true
      t.link = null
      this.freedCount++
      t.sprite.setTint(PAL.nk).setDisplaySize(24, 24)
      this.tweens.add({ targets: t.glow, alpha: 0.6, duration: 200 })
      this.tweens.add({ targets: t.glow, scale: { from: 1.4, to: 1 }, duration: 260, ease: 'Back.out' })
      // give it an initial shove toward the tumour bed (it rushes in)
      const a = Phaser.Math.Angle.Between(t.x, t.y, CX, CY)
      t.vx = Math.cos(a) * B_MAXV * 0.7
      t.vy = Math.sin(a) * B_MAXV * 0.7
    }

    // snap spark at the brake midpoint
    const mx = (link.t.x + link.tumour.x) / 2
    const my = (link.t.y + link.tumour.y) / 2
    const burst = this.add.particles(mx, my, 'spark', {
      speed: { min: 30, max: 110 },
      lifespan: 320,
      scale: { start: 0.7, end: 0 },
      quantity: 8,
      tint: link.kind === 'ctla4' ? PAL.warn : PAL.bad,
      blendMode: 'ADD',
      emitting: false,
    })
    burst.explode(8)
    this.time.delayedCall(360, () => burst.destroy())
    this.flashText(mx, my - 8, link.kind === 'ctla4' ? 'CTLA-4 released' : 'PD-1 released', PAL.good)

    // irAE cost of releasing a brake
    this.irae = Math.min(120, this.irae + CUT_IRAE)
    if (this.irae >= 100) this.iraeEvent()
    this.updateHud()
  }

  private iraeEvent(): void {
    Audio.sfx('alarm')
    this.iraeEvents++
    this.cutLocked = true
    this.cutLockT = IRAE_LOCK
    this.irae = 55 // vents, but not to zero — over-activation lingers

    this.cameras.main.flash(180, 224, 103, 79) // PAL.bad-ish
    const banner = this.add
      .text(GAME_W / 2, 150, 'IMMUNE-RELATED ADVERSE EVENT — pace the release', {
        fontFamily: FONT,
        fontSize: '17px',
        color: css(PAL.bad),
        backgroundColor: css(PAL.ink),
        padding: { x: 10, y: 6 },
      })
      .setOrigin(0.5)
      .setDepth(46)
    this.tweens.add({ targets: banner, alpha: 0, y: 132, delay: 1200, duration: 500, onComplete: () => banner.destroy() })

    // over-activation exhausts a freed T-cell — but never strand the swarm while tumour remains
    const boids = this.tcells.filter((t) => t.freed && t.alive)
    const tumoursLeft = this.tumours.some((t) => t.alive && !t.mhcLoss)
    if (boids.length > (tumoursLeft ? 3 : 0)) {
      const victim = boids[boids.length - 1]
      victim.alive = false
      this.freedCount = Math.max(0, this.freedCount - 1)
      this.flashText(victim.x, victim.y - 16, 'T-cell exhausted', PAL.bad)
      this.tweens.add({
        targets: [victim.sprite, victim.glow],
        alpha: 0,
        scale: 0,
        duration: 320,
        onComplete: () => {
          victim.sprite.destroy()
          victim.glow.destroy()
        },
      })
    }
  }

  // ============================================================= chemokine (indirect control)
  private dropAttractant(x: number, y: number): void {
    if (!this.playing || this.done) return
    if (this.attractCd > 0) return
    this.attractCd = ATTRACT_CD
    x = Phaser.Math.Clamp(x, FIELD.x, FIELD.x + FIELD.w)
    y = Phaser.Math.Clamp(y, FIELD.y, FIELD.y + FIELD.h)

    const gfx = this.add.image(x, y, 'cp_glow').setDisplaySize(104, 104).setTint(PAL.scrub).setAlpha(0.5).setDepth(5)
    this.tweens.add({ targets: gfx, scale: gfx.scale * 1.12, duration: 620, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    const beacon = this.add.image(x, y, 'cp_attract').setDisplaySize(30, 30).setTint(PAL.scrub).setDepth(6)
    this.tweens.add({ targets: beacon, alpha: 0.2, duration: 500, yoyo: true, repeat: -1 })
    const pop = this.add.circle(x, y, 10).setStrokeStyle(2, PAL.scrub, 0.9).setDepth(6)
    this.tweens.add({ targets: pop, radius: 64, alpha: 0, duration: 640, onComplete: () => pop.destroy() })
    gfx.setData('beacon', beacon)

    this.attracts.push({ x, y, life: ATTRACT_LIFE, gfx })

    if (!this.taughtChemo) {
      this.taughtChemo = true
      this.flashText(x, y - 60, 'Indirect: the swarm CHOOSES to follow (not CAR-T direct control)', PAL.scrub)
    }
  }

  // ============================================================= intro gate
  private showIntro(): void {
    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(50).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, 640, 320, PAL.panel).setStrokeStyle(2, PAL.scrub)
    const tag = this.add.text(0, -136, 'IMMUNOTHERAPY', { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub) }).setOrigin(0.5)
    const title = this.add.text(0, -108, 'Release the brakes', { fontFamily: FONT, fontSize: '22px', color: css(PAL.cream) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -74,
        "This melanoma is COLD: T-cells are stuck at the margin, held back by checkpoint 'brakes'. Tumour cells " +
          'show PD-L1 that presses PD-1 on the T-cells (and CTLA-4 dials them down too).\n\n' +
          'A checkpoint inhibitor antibody SEVERS those brakes. Slash a brake line to free that T-cell — but each ' +
          'release raises immune-related adverse-event risk, so pace it. Freed T-cells hunt on their own; you can only ' +
          'lure them with a chemokine. Some cells hide by losing MHC-I — the swarm never sees them.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 580 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    let startBtn: Button
    startBtn = new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 126,
      w: 260,
      h: 46,
      label: '▶ Begin releasing brakes',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => {
        scrim.destroy()
        cont.destroy()
        startBtn.destroy()
        this.playing = true
      },
    })
    startBtn.setDepth(52)
  }

  // ============================================================= main loop
  update(_t: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05)

    // cooldowns / decay (run even before "playing" so the HUD is stable)
    if (this.irae > 0) this.irae = Math.max(0, this.irae - IRAE_DECAY * dt)
    if (this.attractCd > 0) this.attractCd = Math.max(0, this.attractCd - dt)
    if (this.cutLocked) {
      this.cutLockT -= dt
      if (this.cutLockT <= 0) this.cutLocked = false
    }

    if (this.playing && !this.done) {
      if (Phaser.Input.Keyboard.JustDown(this.keyCut)) this.keyboardCut()
      if (Phaser.Input.Keyboard.JustDown(this.keyChemo)) this.dropAttractant(this.input.activePointer.x, this.input.activePointer.y)
      // hold right-mouse to paint a chemokine trail and herd the swarm
      const ptr = this.input.activePointer
      if (ptr.rightButtonDown() && ptr.y < GAME_H - 60) this.dropAttractant(ptr.x, ptr.y)
      this.stepAttractants(dt)
      this.stepBoids(dt)
      this.stepTumours(dt)
    }

    this.redrawLinks()
    this.redrawSlash()
    this.updateHud()
  }

  private keyboardCut(): void {
    // cut the still-restrained brake nearest the pointer
    const px = this.input.activePointer.x
    const py = this.input.activePointer.y
    let near: Link | null = null
    let best = 90
    for (const link of this.links) {
      if (link.cut) continue
      const d = this.pointToSeg(px, py, link.t.x, link.t.y, link.tumour.x, link.tumour.y)
      if (d < best) {
        best = d
        near = link
      }
    }
    if (near) this.cutLink(near)
  }

  private stepAttractants(dt: number): void {
    for (let i = this.attracts.length - 1; i >= 0; i--) {
      const a = this.attracts[i]
      a.life -= dt
      if (a.life <= 0) {
        const beacon = a.gfx.getData('beacon') as Phaser.GameObjects.Image | undefined
        this.tweens.killTweensOf(a.gfx)
        this.tweens.add({
          targets: [a.gfx, beacon].filter(Boolean) as Phaser.GameObjects.GameObject[],
          alpha: 0,
          duration: 260,
          onComplete: () => {
            a.gfx.destroy()
            beacon?.destroy()
          },
        })
        this.attracts.splice(i, 1)
      }
    }
  }

  // Tumours recover HP when the swarm isn't actively on them — so you must keep herding, not fire-and-forget.
  private stepTumours(dt: number): void {
    for (const t of this.tumours) {
      if (!t.alive || t.mhcLoss) continue
      t.hitT += dt
      if (t.hitT > REGEN_DELAY && t.hp < HP_MAX) t.hp = Math.min(HP_MAX, t.hp + TUM_REGEN * dt)
      // a faint ring warns when a tumour is un-pressured and recovering — go back to it
      const recovering = t.hitT > REGEN_DELAY && t.hp < HP_MAX
      t.ring.setStrokeStyle(3, PAL.tumorLo, recovering ? 0.55 : 0)
    }
  }

  // ---- boids: separation + alignment + cohesion + seek-nearest-visible-tumour ----
  private stepBoids(dt: number): void {
    const boids = this.tcells.filter((t) => t.freed && t.alive)

    for (const b of boids) {
      let sx = 0
      let sy = 0 // separation
      let ax = 0
      let ay = 0 // alignment
      let cx = 0
      let cy = 0 // cohesion
      let n = 0

      for (const o of boids) {
        if (o === b) continue
        const d = Phaser.Math.Distance.Between(b.x, b.y, o.x, o.y)
        if (d < SEP_R && d > 0.001) {
          sx += (b.x - o.x) / d
          sy += (b.y - o.y) / d
        }
        if (d < NEI_R) {
          ax += o.vx
          ay += o.vy
          cx += o.x
          cy += o.y
          n++
        }
      }

      let fx = sx * W_SEP
      let fy = sy * W_SEP
      if (n > 0) {
        fx += (ax / n) * W_ALI * 0.02
        fy += (ay / n) * W_ALI * 0.02
        fx += (cx / n - b.x) * W_COH * 0.02
        fy += (cy / n - b.y) * W_COH * 0.02
      }

      // seek nearest VISIBLE tumour (MHC-I-loss cells are invisible → skipped)
      const target = this.nearestVisible(b.x, b.y)
      if (target) {
        const a = Phaser.Math.Angle.Between(b.x, b.y, target.x, target.y)
        fx += Math.cos(a) * W_SEEK
        fy += Math.sin(a) * W_SEEK
      } else {
        // no visible prey left — mill about the bed
        const a = Phaser.Math.Angle.Between(b.x, b.y, CX, CY)
        fx += Math.cos(a) * 0.2
        fy += Math.sin(a) * 0.2
      }

      // chemokine pull (indirect steering)
      const at = this.nearestAttractant(b.x, b.y)
      if (at) {
        const a = Phaser.Math.Angle.Between(b.x, b.y, at.x, at.y)
        fx += Math.cos(a) * W_ATTRACT
        fy += Math.sin(a) * W_ATTRACT
      }

      // integrate velocity
      b.vx += fx * 60 * dt
      b.vy += fy * 60 * dt

      // clamp speed
      let sp = Math.hypot(b.vx, b.vy)
      if (sp > B_MAXV) {
        b.vx = (b.vx / sp) * B_MAXV
        b.vy = (b.vy / sp) * B_MAXV
      } else if (sp < B_MINV) {
        const a = sp > 0.01 ? Math.atan2(b.vy, b.vx) : Phaser.Math.FloatBetween(0, Math.PI * 2)
        b.vx = Math.cos(a) * B_MINV
        b.vy = Math.sin(a) * B_MINV
      }

      b.x += b.vx * dt
      b.y += b.vy * dt

      // keep inside the field (bounce)
      if (b.x < FIELD.x) {
        b.x = FIELD.x
        b.vx = Math.abs(b.vx)
      } else if (b.x > FIELD.x + FIELD.w) {
        b.x = FIELD.x + FIELD.w
        b.vx = -Math.abs(b.vx)
      }
      if (b.y < FIELD.y) {
        b.y = FIELD.y
        b.vy = Math.abs(b.vy)
      } else if (b.y > FIELD.y + FIELD.h) {
        b.y = FIELD.y + FIELD.h
        b.vy = -Math.abs(b.vy)
      }

      b.sprite.setPosition(b.x, b.y).setRotation(Math.atan2(b.vy, b.vx) + Math.PI / 2)
      b.glow.setPosition(b.x, b.y)

      // ---- contact kill ----
      if (b.atkCd > 0) b.atkCd -= dt
      this.tryAttack(b)
    }
  }

  private nearestVisible(x: number, y: number): Tumour | null {
    let near: Tumour | null = null
    let best = Infinity
    for (const t of this.tumours) {
      if (!t.alive || t.mhcLoss) continue
      const d = Phaser.Math.Distance.Between(x, y, t.x, t.y)
      if (d < best) {
        best = d
        near = t
      }
    }
    return near
  }

  private nearestAttractant(x: number, y: number): Attractant | null {
    let near: Attractant | null = null
    let best = Infinity
    for (const a of this.attracts) {
      const d = Phaser.Math.Distance.Between(x, y, a.x, a.y)
      if (d < best) {
        best = d
        near = a
      }
    }
    return near
  }

  private tryAttack(b: TCell): void {
    for (const t of this.tumours) {
      if (!t.alive) continue
      const d = Phaser.Math.Distance.Between(b.x, b.y, t.x, t.y)
      if (d > TUM_R + 12) continue

      if (t.mhcLoss) {
        // resistance made visible: the swarm literally passes over — cannot engage
        if (!t.taught && !this.taughtInvisible) {
          this.taughtInvisible = true
          t.taught = true
          this.flashText(t.x, t.y - TUM_R - 18, 'no MHC-I — invisible to T-cells', PAL.muted)
        }
        continue
      }

      if (b.atkCd <= 0) {
        b.atkCd = ATK_CD
        t.hp--
        t.hitT = 0 // under active attack → regen paused
        // knock the boid back so the swarm circles rather than stacks
        const a = Phaser.Math.Angle.Between(t.x, t.y, b.x, b.y)
        b.vx += Math.cos(a) * 90
        b.vy += Math.sin(a) * 90
        this.tweens.add({ targets: t.blob, scale: t.blob.scale * 0.9, duration: 90, yoyo: true })
        const hit = this.add.particles(b.x, b.y, 'spark', {
          speed: { min: 20, max: 80 },
          lifespan: 240,
          scale: { start: 0.5, end: 0 },
          quantity: 4,
          tint: PAL.nk,
          blendMode: 'ADD',
          emitting: false,
        })
        hit.explode(4)
        this.time.delayedCall(280, () => hit.destroy())
        if (t.hp <= 0) this.killTumour(t)
      }
    }
  }

  private killTumour(t: Tumour): void {
    if (!t.alive) return
    t.alive = false
    Audio.sfx('lyse')
    this.cleared++
    const burst = this.add.particles(t.x, t.y, 'spark', {
      speed: { min: 50, max: 170 },
      lifespan: 460,
      scale: { start: 1, end: 0 },
      quantity: 16,
      tint: PAL.nk,
      blendMode: 'ADD',
      emitting: false,
    })
    burst.explode(16)
    this.time.delayedCall(520, () => burst.destroy())
    this.tweens.add({
      targets: [t.blob, t.ring, t.marker],
      scale: 0,
      alpha: 0,
      duration: 300,
      ease: 'Back.in',
      onComplete: () => {
        t.blob.destroy()
        t.ring.destroy()
        t.marker.destroy()
      },
    })
    this.updateHud()
    if (this.cleared >= this.visibleTotal && !this.done) this.time.delayedCall(500, () => this.win())
  }

  // ============================================================= drawing
  private redrawLinks(): void {
    this.linkGfx.clear()
    for (const link of this.links) {
      if (link.cut) continue
      const color = link.kind === 'ctla4' ? PAL.warn : PAL.bad
      this.linkGfx.lineStyle(2, color, 0.85)
      this.linkGfx.lineBetween(link.t.x, link.t.y, link.tumour.x, link.tumour.y)
      // little inhibitory "bar" cap at the T-cell end (⊣ = suppression)
      const a = Phaser.Math.Angle.Between(link.tumour.x, link.tumour.y, link.t.x, link.t.y)
      const bx = link.t.x - Math.cos(a) * 12
      const by = link.t.y - Math.sin(a) * 12
      this.linkGfx.lineStyle(3, color, 0.9)
      this.linkGfx.lineBetween(bx + Math.cos(a + Math.PI / 2) * 5, by + Math.sin(a + Math.PI / 2) * 5, bx - Math.cos(a + Math.PI / 2) * 5, by - Math.sin(a + Math.PI / 2) * 5)
    }
  }

  private redrawSlash(): void {
    this.slashGfx.clear()
    if (this.slashTrail.length < 2) return
    for (let i = 1; i < this.slashTrail.length; i++) {
      const alpha = i / this.slashTrail.length
      this.slashGfx.lineStyle(3, PAL.cream, alpha * 0.9)
      this.slashGfx.lineBetween(this.slashTrail[i - 1].x, this.slashTrail[i - 1].y, this.slashTrail[i].x, this.slashTrail[i].y)
    }
  }

  private updateHud(): void {
    // irAE bar
    const iraeT = Phaser.Math.Clamp(this.irae / 100, 0, 1)
    this.iraeFill.width = 190 * iraeT
    this.iraeFill.setFillStyle(this.lerp(PAL.warn, PAL.bad, iraeT))
    this.lockBadge.setText(this.cutLocked ? 'BRAKES LOCKED — cooling' : '')

    // temperature: how many freed T-cells are inside the tumour bed
    const boids = this.tcells.filter((t) => t.freed && t.alive)
    let inside = 0
    for (const b of boids) if (Phaser.Math.Distance.Between(b.x, b.y, CX, CY) < CORE_R + 30) inside++
    const temp = Phaser.Math.Clamp(inside / 6, 0, 1)
    this.tempFill.width = 190 * temp
    this.tempFill.setFillStyle(temp < 0.5 ? this.lerp(PAL.scrub, PAL.warn, temp * 2) : this.lerp(PAL.warn, PAL.bad, (temp - 0.5) * 2))
    const word = temp < 0.33 ? 'COLD' : temp < 0.7 ? 'WARMING' : 'HOT'
    this.tempLabel.setText(`Tumour: ${word}`)

    if (this.counter) {
      this.counter.setText(`Cleared ${this.cleared}/${this.visibleTotal}   ·   T-cells freed ${this.freedCount}/${N_TCELL}   ·   MHC-I-loss escape: ${N_RESIST}`)
    }
    if (this.chemoBtn) this.chemoBtn.setDisabled(this.attractCd > 0 || !this.playing || this.done)
  }

  private lerp(a: number, b: number, t: number): number {
    const c = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.IntegerToColor(a),
      Phaser.Display.Color.IntegerToColor(b),
      100,
      Math.round(Phaser.Math.Clamp(t, 0, 1) * 100),
    )
    return Phaser.Display.Color.GetColor(c.r, c.g, c.b)
  }

  private flashText(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '13px', color: css(color) }).setOrigin(0.5).setDepth(45)
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 900, onComplete: () => t.destroy() })
  }

  // ============================================================= win / epilogue
  private win(): void {
    if (this.done) return
    this.done = true
    Audio.sfx('win')

    if (!isPractice(this.launch)) {
      const c = State.case(CASE_ID)
      if (!c.roomsCleared.includes('checkpoint')) c.roomsCleared.push('checkpoint')
      c.complete = true
      c.survivors = N_RESIST
      State.save()
    }

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.76).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 660, 342, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -150, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub) }).setOrigin(0.5)
    const title = this.add.text(0, -122, 'Checkpoint blockade — response', { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -88,
        `You cut the PD-1/PD-L1 and CTLA-4 brakes; the freed T-cells warmed a cold tumour and swarmed it — cleared ` +
          `${this.cleared}/${this.visibleTotal} of the visible cells with ${this.iraeEvents} irAE flare${this.iraeEvents === 1 ? '' : 's'}. ` +
          `${N_RESIST} cells that lost MHC-I/B2M stayed invisible and survived.\n\n` +
          `Key ideas: a checkpoint inhibitor RELEASES the immune brakes rather than attacking directly; you steer the ` +
          `swarm only INDIRECTLY (chemokine), unlike CAR-T's direct control; and over-activation causes irAEs, so pacing matters.\n\n` +
          `Real-world grounding: anti-PD-1 (pembrolizumab/nivolumab) and anti-CTLA-4 (ipilimumab) have transformed metastatic ` +
          `melanoma survival — but 'cold' tumours with few infiltrating T-cells, and tumours that downregulate MHC-I/B2M to ` +
          `hide from those T-cells, remain major routes of resistance.`,
        { fontFamily: FONT, fontSize: '13.5px', color: css(PAL.cream), align: 'center', wordWrap: { width: 600 }, lineSpacing: 4 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 138,
      w: 240,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, `Checkpoint blockade cleared the melanoma — ${N_RESIST} MHC-I-loss clones escaped. ✓`),
    }).setDepth(62)
  }
}
