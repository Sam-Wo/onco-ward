// Checkpoint-inhibitor minigame - design doc §4/§5. Mechanism = mechanic: slash the PD-1/PD-L1 & CTLA-4 "brake" links to free T-cells, which become autonomous boids you can only steer INDIRECTLY (drop a chemokine) - pace the release or immune-related adverse events spike.
// v2 - MULTI-SITE. Melanoma is metastatic and checkpoint inhibitors act SYSTEMICALLY, so the case is now
// a run of sequential metastatic SITES (skin → lymph node → visceral met). Each site reuses the core
// mechanic. Two things escalate across sites: (1) CUMULATIVE irAE toxicity carries over - the immune
// system stays revved, so releasing a brake costs more and cools slower each site, and a flare adds to a
// running toxicity burden that never resets (the dose-limiting lose clock); (2) more clones lose MHC-I in
// the later sites (resistance grows). WIN when every site is cleared; LOSE if cumulative toxicity maxes.
// INTEGRATION (main agent): scene key 'CheckpointRoom'; Case 3 (Melanoma); new texture keys ['cp_tcell','cp_glow','cp_attract','cp_mhcloss'] (also guards 'blob'/'pip'/'spark' if Boot skipped); wire Hub door + case gate.

import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'
import { howToCard, coachCallout } from '../ui/howto'
import { PatientVitals } from '../systems/PatientVitals'
import { type LaunchData, isPractice, leaveRoom, exitLabel, paceScale, renderLoseActions } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { Audio } from '../systems/audio'
import { t, type I18nKey } from '../i18n'

// Melanoma checkpoint case id - State.case() creates it lazily, so no data file is required here.
const CASE_ID = 'melanoma_checkpoint'

// ---- Field geometry (bottom 60px reserved for the HUD strip) ----
const FIELD = { x: 26, y: 80, w: GAME_W - 52, h: GAME_H - 80 - 64 }
const CX = GAME_W / 2
const CY = FIELD.y + FIELD.h * 0.45
const CORE_R = 100 // tumor bed radius
const MARGIN_R = 158 // radius at which excluded (cold) T-cells sit

// ---- Metastatic sites / rounds --------------------------------------------------------------------
// Each site is one round of the core mechanic. Escalation is baked into the ORDER: the visceral met is
// larger, colder and carries more MHC-I-loss clones than the skin primary. "temp" is a real melanoma
// concept - hot (brisk TILs) tumors respond fast; cold/immune-excluded ones need more herding.
type SiteTemp = 'hot' | 'warm' | 'cold'
interface SiteSpec {
  nameKey: I18nKey
  descrKey: I18nKey
  temp: SiteTemp
  visible: number // MHC-I+ tumor cells (killable)
  resist: number // MHC-I / B2M-loss cells (invisible to T-cells → resistance) - grows over sites
  tcells: number
}
const SITES: SiteSpec[] = [
  { nameKey: 'checkpoint.site.skin.name', descrKey: 'checkpoint.site.skin.descr', temp: 'hot', visible: 4, resist: 0, tcells: 8 },
  { nameKey: 'checkpoint.site.node.name', descrKey: 'checkpoint.site.node.descr', temp: 'warm', visible: 5, resist: 1, tcells: 9 },
  { nameKey: 'checkpoint.site.lung.name', descrKey: 'checkpoint.site.lung.descr', temp: 'cold', visible: 6, resist: 1, tcells: 11 },
  { nameKey: 'checkpoint.site.liver.name', descrKey: 'checkpoint.site.liver.descr', temp: 'cold', visible: 7, resist: 2, tcells: 12 },
]

// ---- Tumor tuning ----
const TUM_R = 24
const HP_MAX = 5 // tougher: a lone T-cell can't solo the bed - you must mass the swarm on a target
const TUM_REGEN = 0.75 // hp/s a tumor recovers when the swarm ISN'T actively on it (forces sustained herding)
const REGEN_DELAY = 1.2 // s after the last hit before a tumor starts recovering

// ---- irAE pacing (per-site values are scaled by the site index; see startSite) ----
// The STEP values are tuned so the ramp spreads evenly across all SITES: each site is a notch harder
// than the last and the final visceral met is the toughest (values below quoted for the 4 sites).
const CUT_IRAE_BASE = 15 // site 1: each freed brake raises transient immune-adverse-event risk this much
const CUT_IRAE_STEP = 3.5 // …and more each later site (immune system more revved) → 15 / 18.5 / 22 / 25.5
const IRAE_DECAY_BASE = 10 // site 1: risk cools this fast (per second) when you wait
const IRAE_DECAY_STEP = 1.3 // …cooling slows each later site (activation lingers) → 10 / 8.7 / 7.4 / 6.1
const IRAE_LOCK = 2.4 // seconds cutting is frozen after a flare

// ---- Cumulative irAE toxicity (the run-long lose clock; does NOT reset between sites) ----
const FLARE_BURDEN_BASE = 14 // site 1: a flare adds this much permanent toxicity burden
const FLARE_BURDEN_STEP = 5.5 // …a flare costs more each later site → 14 / 19.5 / 25 / 30.5
const BURDEN_TRICKLE = 6 // /s burden gained while transient risk is pinned very high
const BURDEN_TRICKLE_AT = 82 // transient-risk threshold above which burden trickles up
const BURDEN_MAX = 100 // colitis / pneumonitis / hepatitis reach dose-limiting → lose

// ---- Chemokine attractant (the primary, active handle on the swarm) ----
const ATTRACT_LIFE = 3.4
const ATTRACT_CD = 0.45 // drop chemokines often - right-drag paints a trail to herd the swarm
// On-screen brush toggle (the single-pointer / touch twin of right-drag).

// ---- Boids ----
// Freed T-cells only WEAKLY drift toward prey on their own; you must drop chemokines to concentrate
// the swarm on a tumor (design intent: you nudge the swarm, you don't command it). Without steering
// they mill about, so cutting a brake or two no longer clears the bed by itself. Hot sites let the swarm
// hunt a little more autonomously (seekW is set per site in startSite).
const B_MAXV = 122
const B_MINV = 34
const SEP_R = 24
const NEI_R = 66
const W_SEP = 1.6
const W_ALI = 0.5
const W_COH = 0.45
const W_SEEK = 0.06 // cold-site baseline: freed T-cells barely drift on their own - you MUST herd them
const W_ATTRACT = 3.8
const ATK_CD = 0.5

type Vec = { x: number; y: number }

interface Tumor {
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
  tumor: Tumor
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
  tumors: Tumor[] = []
  tcells: TCell[] = []
  playing = false
  cleared = 0
  visibleTotal = SITES[0].visible
  freedCount = 0
  siteIdx = 0
  burden = 0 // cumulative irAE toxicity across all sites (the lose clock)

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
  private transitioning = false
  private taughtInvisible = false
  private taughtChemo = false
  private taughtDirect = false

  // per-site (round) escalation, set in startSite()
  private spec: SiteSpec = SITES[0]
  private cutCost = CUT_IRAE_BASE
  private iraeDecay = IRAE_DECAY_BASE
  private flareBurden = FLARE_BURDEN_BASE
  private seekW = W_SEEK
  private resistTotal = 0 // MHC-I-loss survivors banked as sites are cleared
  private totalKilled = 0
  private proceed?: () => void // the next gated action (begin site 1 / advance to next site)
  private dismissCoach?: () => void

  // slash tracking
  private slashing = false
  private downPt: Vec = { x: 0, y: 0 }
  private lastPt: Vec = { x: 0, y: 0 }
  private moved = 0

  // chemokine brush: an on-screen toggle so a single pointer (touch) can paint the trail that right-drag paints
  private brushOn = false
  private brushPtr?: Phaser.Input.Pointer // the pointer currently painting (held down on the field)
  private brushBtn!: Button

  // HUD
  private iraeFill!: Phaser.GameObjects.Rectangle
  private burdenFill!: Phaser.GameObjects.Rectangle
  private tempFill!: Phaser.GameObjects.Rectangle
  private tempLabel!: Phaser.GameObjects.Text
  private counter!: Phaser.GameObjects.Text
  private lockBadge!: Phaser.GameObjects.Text
  private bedLabel!: Phaser.GameObjects.Text
  private marginLabel!: Phaser.GameObjects.Text
  private patient!: PatientVitals

  private keyCut!: Phaser.Input.Keyboard.Key
  private keyChemo!: Phaser.Input.Keyboard.Key
  private launch: LaunchData = {}

  constructor() {
    super('CheckpointRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    addExitHatch(this, this.launch)
    // reset (scenes are reused across restarts)
    this.tumors = []
    this.tcells = []
    this.links = []
    this.attracts = []
    this.slashTrail = []
    this.playing = false
    this.done = false
    this.transitioning = false
    this.cleared = 0
    this.freedCount = 0
    this.siteIdx = 0
    this.spec = SITES[0]
    this.visibleTotal = SITES[0].visible
    this.irae = 0
    this.burden = 0
    this.cutLocked = false
    this.cutLockT = 0
    this.attractCd = 0
    this.iraeEvents = 0
    this.resistTotal = 0
    this.totalKilled = 0
    this.cutCost = CUT_IRAE_BASE
    this.iraeDecay = IRAE_DECAY_BASE
    this.flareBurden = FLARE_BURDEN_BASE
    this.seekW = W_SEEK
    this.proceed = undefined
    this.dismissCoach = undefined
    this.taughtInvisible = false
    this.taughtChemo = false
    this.taughtDirect = false
    this.slashing = false
    this.brushOn = false
    this.brushPtr = undefined

    this.makeTextures()

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, 456, 20, t('checkpoint.room.title'), 17, PAL.scrub)
    this.add
      .text(456, 39, `${t('checkpoint.room.subtitle')}\n${t('checkpoint.room.subtitle2')}`, {
        fontFamily: FONT,
        fontSize: '10.5px',
        color: css(PAL.muted),
        align: 'center',
        wordWrap: { width: 492 },
        lineSpacing: 2,
      })
      .setOrigin(0.5, 0)

    this.buildBackdrop()
    this.linkGfx = this.add.graphics().setDepth(3)
    this.slashGfx = this.add.graphics().setDepth(41)

    this.buildPatient() // before buildHud(): its closing updateHud() drives the patient panel
    this.buildHud()
    this.setupInput()
    this.startSite(0) // build the first site's population behind the intro scrim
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

    // cp_tcell - a lymphocyte: round body, nucleus hint, ring of pseudopods. White → tinted.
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

    // cp_glow - soft radial white for freed-cell aura and the chemokine cloud.
    if (!this.textures.exists('cp_glow')) {
      g.clear()
      for (let i = 16; i >= 1; i--) g.fillStyle(0xffffff, 0.05).fillCircle(32, 32, i * 2)
      g.generateTexture('cp_glow', 64, 64)
    }

    // cp_attract - chemokine beacon: concentric rings.
    if (!this.textures.exists('cp_attract')) {
      g.clear()
      g.lineStyle(2, 0xffffff, 0.9).strokeCircle(18, 18, 15).strokeCircle(18, 18, 9)
      g.fillStyle(0xffffff, 1).fillCircle(18, 18, 4)
      g.generateTexture('cp_attract', 36, 36)
    }

    // cp_mhcloss - "no MHC-I" mark: a ringed slash (Ø). White → tinted muted.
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
    // tumor bed + the "cold" exclusion margin the T-cells are stuck behind
    this.add.ellipse(CX, CY, CORE_R * 2.1, CORE_R * 2, PAL.tumor, 0.06).setDepth(1)
    this.add.circle(CX, CY, CORE_R + 20).setStrokeStyle(1.5, PAL.line, 0.5).setDepth(1)
    const ring = this.add.circle(CX, CY, MARGIN_R).setStrokeStyle(1.5, PAL.scrub, 0.35).setDepth(1)
    ring.setData('margin', true)
    this.bedLabel = label(this, CX, CY - CORE_R - 30, t('checkpoint.bed.initial'), 11, PAL.muted)
    this.marginLabel = label(this, CX, CY + MARGIN_R + 4, t('checkpoint.margin.cold'), 11, PAL.muted)
  }

  // ============================================================= patient
  private buildPatient(): void {
    this.patient = new PatientVitals(this, GAME_W - 232, 30, 216, t('checkpoint.patient.name'), ['rash', 'nausea', 'fatigue'], 'portrait_sofia')
    this.patient.setVital(t('checkpoint.vital.irae'), t('checkpoint.vital.grade', { n: 0 }), 'good')
  }

  // ============================================================= per-site (round) setup
  private startSite(idx: number): void {
    this.siteIdx = idx
    this.spec = SITES[idx]
    this.clearSite()

    // per-site escalation - scaled gently by General Audience / Calmer Pace
    const pace = paceScale(this.launch)
    this.cutCost = (CUT_IRAE_BASE + CUT_IRAE_STEP * idx) * pace
    this.iraeDecay = IRAE_DECAY_BASE - IRAE_DECAY_STEP * idx
    this.flareBurden = (FLARE_BURDEN_BASE + FLARE_BURDEN_STEP * idx) * pace
    // hot lesions let the swarm hunt more on its own; cold ones must be herded
    this.seekW = this.spec.temp === 'hot' ? W_SEEK * 3 : this.spec.temp === 'warm' ? W_SEEK * 1.7 : W_SEEK

    // round-local state
    this.cleared = 0
    this.freedCount = 0
    this.visibleTotal = this.spec.visible
    this.cutLocked = false
    this.cutLockT = 0
    this.slashing = false
    this.slashTrail = []
    this.transitioning = false
    // residual activation floor: the more toxicity has built up, the "warmer" this site starts
    this.irae = Math.min(40, this.burden * 0.35)

    this.buildTumors(this.spec)
    this.buildTCells(this.spec)
    this.buildLinks()
    this.updateSiteLabels()
    this.redrawLinks()
    this.updateHud()
  }

  private updateSiteLabels(): void {
    this.bedLabel.setText(`${t(this.spec.nameKey)} - ${t(this.spec.descrKey)}`)
    const marginText =
      this.spec.temp === 'hot'
        ? t('checkpoint.margin.hot')
        : this.spec.temp === 'warm'
          ? t('checkpoint.margin.warm')
          : t('checkpoint.margin.cold')
    this.marginLabel.setText(marginText)
  }

  // localized 'hot' / 'warm' / 'cold' word for a site's immune temperature
  private tempWord(temp: SiteTemp): string {
    return temp === 'hot' ? t('checkpoint.temp.hot') : temp === 'warm' ? t('checkpoint.temp.warm') : t('checkpoint.temp.cold')
  }

  private clearSite(): void {
    for (const t of this.tumors) {
      this.tweens.killTweensOf(t.blob)
      this.tweens.killTweensOf(t.marker)
      t.blob.destroy()
      t.ring.destroy()
      t.marker.destroy()
    }
    for (const c of this.tcells) {
      this.tweens.killTweensOf(c.sprite)
      this.tweens.killTweensOf(c.glow)
      c.sprite.destroy()
      c.glow.destroy()
    }
    for (const a of this.attracts) {
      const beacon = a.gfx.getData('beacon') as Phaser.GameObjects.Image | undefined
      this.tweens.killTweensOf(a.gfx)
      a.gfx.destroy()
      beacon?.destroy()
    }
    this.tumors = []
    this.tcells = []
    this.links = []
    this.attracts = []
    if (this.linkGfx) this.linkGfx.clear()
  }

  // ============================================================= tumors
  private buildTumors(spec: SiteSpec): void {
    const pts = this.scatter(spec.visible + spec.resist, CORE_R - 8, 44)
    for (let i = 0; i < pts.length; i++) {
      const mhcLoss = i >= spec.visible
      this.makeTumor(pts[i].x, pts[i].y, mhcLoss, i)
    }
    this.visibleTotal = this.tumors.filter((t) => !t.mhcLoss).length
  }

  private makeTumor(x: number, y: number, mhcLoss: boolean, i: number): void {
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
      // MHC-I / B2M loss - invisible to T-cells. The Ø mark teaches the escape.
      marker = this.add.image(x, y - TUM_R - 6, 'cp_mhcloss').setDisplaySize(18, 18).setTint(PAL.muted).setDepth(4)
    } else {
      // PD-L1 ligand - the checkpoint the tumor uses to press T-cell brakes.
      const ang = Phaser.Math.DegToRad(Phaser.Math.Between(0, 360))
      marker = this.add
        .image(x + Math.cos(ang) * TUM_R, y + Math.sin(ang) * TUM_R, 'pip')
        .setDisplaySize(12, 12)
        .setTint(PAL.bad)
        .setDepth(4)
      this.tweens.add({ targets: marker, alpha: 0.5, duration: 720, yoyo: true, repeat: -1 })
    }

    this.tumors.push({ x, y, blob, ring, marker, mhcLoss, alive: true, hp: HP_MAX, hitT: 99, taught: false })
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
        sep *= 0.85 // couldn't place at this spacing - loosen and keep going
      }
    }
    return out
  }

  // ============================================================= T-cells
  private buildTCells(spec: SiteSpec): void {
    for (let i = 0; i < spec.tcells; i++) {
      const a = (i / spec.tcells) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.12, 0.12)
      const r = MARGIN_R + Phaser.Math.Between(-8, 14)
      const x = CX + Math.cos(a) * r
      const y = Phaser.Math.Clamp(CY + Math.sin(a) * r, FIELD.y + 14, FIELD.y + FIELD.h - 14)
      const glow = this.add.image(x, y, 'cp_glow').setDisplaySize(46, 46).setTint(PAL.nk).setAlpha(0).setDepth(6)
      const sprite = this.add.image(x, y, 'cp_tcell').setDisplaySize(22, 22).setTint(PAL.muted).setDepth(8)
      this.tcells.push({ x, y, vx: 0, vy: 0, sprite, glow, freed: false, alive: true, atkCd: 0, link: null })
    }
  }

  private buildLinks(): void {
    const visible = this.tumors.filter((t) => !t.mhcLoss)
    if (visible.length === 0) return
    this.tcells.forEach((t, i) => {
      // tether each excluded T-cell to its nearest PD-L1+ tumor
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
      const link: Link = { t, tumor: near, kind, cut: false }
      t.link = link
      this.links.push(link)
    })
  }

  // ============================================================= HUD
  private buildHud(): void {
    const top = GAME_H - 60
    this.add.rectangle(0, top, GAME_W, 60, PAL.ink).setOrigin(0).setDepth(30)
    this.add.rectangle(0, top, GAME_W, 2, PAL.line).setOrigin(0).setDepth(30)

    // transient irAE flare risk (per-cut spike; cools when you wait)
    label(this, 16, top + 8, t('checkpoint.hud.flarerisk'), 11, PAL.muted, 0).setDepth(32)
    this.add.rectangle(16, top + 28, 150, 12, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(31)
    this.iraeFill = this.add.rectangle(16, top + 28, 0, 12, PAL.warn).setOrigin(0).setDepth(32)

    // cumulative irAE toxicity - the run-long lose clock (never resets between sites)
    label(this, 182, top + 8, t('checkpoint.hud.toxicity'), 11, PAL.muted, 0).setDepth(32)
    this.add.rectangle(182, top + 28, 150, 12, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(31)
    this.burdenFill = this.add.rectangle(182, top + 28, 0, 12, PAL.bad).setOrigin(0).setDepth(32)

    // tumor temperature gauge (cold → hot)
    this.tempLabel = this.add
      .text(348, top + 8, t('checkpoint.tempgauge.label', { word: t('checkpoint.tempgauge.cold') }), { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) })
      .setOrigin(0, 0)
      .setDepth(32)
    this.add.rectangle(348, top + 28, 110, 12, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(31)
    this.tempFill = this.add.rectangle(348, top + 28, 0, 12, PAL.scrub).setOrigin(0).setDepth(32)

    this.counter = this.add
      .text(476, top + 8, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream), lineSpacing: 3 })
      .setOrigin(0, 0)
      .setDepth(32)

    // floating "brakes locked" badge over the field (only shows during the post-flare cool-down)
    this.lockBadge = this.add
      .text(CX, 100, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.bad), backgroundColor: css(PAL.ink), padding: { x: 8, y: 3 } })
      .setOrigin(0.5)
      .setDepth(44)

    this.updateHud()
  }

  // ============================================================= input
  private setupInput(): void {
    this.input.mouse?.disableContextMenu()

    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (!this.playing || this.done || this.transitioning) return
      if (p.y >= GAME_H - 60) return // don't slash over the HUD
      if (over.length) return // pressed a button (brush toggle, Help, Begin...) - not the field
      if (p.rightButtonDown()) {
        this.dropAttractant(p.x, p.y)
        return
      }
      if (this.brushOn) {
        // brush mode: press + drag paints a chemokine trail (the single-pointer twin of right-drag)
        this.brushPtr = p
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
      if (this.brushPtr === p) this.brushPtr = undefined
    })

    this.keyCut = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE)
    this.keyChemo = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.A)

    // on-screen chemokine-brush toggle (bottom-left of the field, clear of the tumor ring)
    this.brushBtn = new Button(this, {
      x: FIELD.x + 92,
      y: GAME_H - 88,
      w: 172,
      h: 40,
      label: t('checkpoint.btn.brushOff'),
      fontSize: 13,
      color: PAL.panelHi,
      textColor: PAL.scrub,
      onClick: () => this.setBrush(!this.brushOn),
    })
    this.brushBtn.setDepth(35)
  }

  private setBrush(on: boolean): void {
    this.brushOn = on
    this.brushPtr = undefined
    this.brushBtn.setLabel(on ? t('checkpoint.btn.brushOn') : t('checkpoint.btn.brushOff'))
  }

  // Cut any brake whose segment the slash crossed.
  private trySlash(ax: number, ay: number, bx: number, by: number): void {
    if (this.cutLocked) return
    const slash = new Phaser.Geom.Line(ax, ay, bx, by)
    for (const link of this.links) {
      if (link.cut) continue
      const line = new Phaser.Geom.Line(link.t.x, link.t.y, link.tumor.x, link.tumor.y)
      if (Phaser.Geom.Intersects.LineToLine(slash, line)) this.cutLink(link)
    }
  }

  // A tap near a brake's midpoint cuts it; clicking directly on a tumor when T-cells are free drops a chemokine on it!
  private handleClick(x: number, y: number): void {
    const onTumor = this.freedCount > 0 && this.tumors.some((tu) => tu.alive && Phaser.Math.Distance.Between(x, y, tu.x, tu.y) <= TUM_R + 8)
    if (!onTumor && !this.cutLocked) {
      let near: Link | null = null
      let best = 22
      for (const link of this.links) {
        if (link.cut) continue
        const d = this.pointToSeg(x, y, link.t.x, link.t.y, link.tumor.x, link.tumor.y)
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
    // tapped a tumor or open field → drop a chemokine here to steer the swarm
    this.dismissCoach?.()
    this.dismissCoach = undefined
    this.dropAttractant(x, y)
    if (!this.taughtDirect) {
      this.taughtDirect = true
      this.flashText(x, y - 16, t('checkpoint.flash.chemodrift'), PAL.scrub)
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
    if (link.cut || this.cutLocked || this.done || this.transitioning) return
    link.cut = true

    const tc = link.t
    if (!tc.freed) {
      tc.freed = true
      tc.link = null
      this.freedCount++
      if (this.dismissCoach) {
        this.dismissCoach()
        this.dismissCoach = undefined
        const tu = this.tumors.find((x) => x.alive && !x.mhcLoss)
        if (tu && !this.taughtDirect) {
          this.dismissCoach = coachCallout(this, {
            text: t('coach.checkpoint2'),
            x: 520,
            y: 446,
            ringX: tu.x,
            ringY: tu.y,
            ringR: TUM_R + 8,
            accent: PAL.scrub,
          })
        }
      }
      Audio.sfx('bind')
      tc.sprite.setTint(PAL.nk).setDisplaySize(24, 24)
      this.tweens.add({ targets: tc.glow, alpha: 0.6, duration: 200 })
      this.tweens.add({ targets: tc.glow, scale: { from: 1.4, to: 1 }, duration: 260, ease: 'Back.out' })
      // give it an initial shove toward the tumor bed (it rushes in)
      const a = Phaser.Math.Angle.Between(tc.x, tc.y, CX, CY)
      tc.vx = Math.cos(a) * B_MAXV * 0.7
      tc.vy = Math.sin(a) * B_MAXV * 0.7
    }

    // snap spark at the brake midpoint
    const mx = (link.t.x + link.tumor.x) / 2
    const my = (link.t.y + link.tumor.y) / 2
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
    this.flashText(mx, my - 8, link.kind === 'ctla4' ? t('checkpoint.flash.ctla4released') : t('checkpoint.flash.pd1released'), PAL.good)

    // transient irAE risk of releasing a brake (scaled up at later sites)
    this.irae = Math.min(120, this.irae + this.cutCost)
    if (this.irae >= 100) this.iraeEvent()
    this.updateHud()
  }

  private iraeEvent(): void {
    Audio.sfx('alarm')
    this.iraeEvents++
    this.cutLocked = true
    this.cutLockT = IRAE_LOCK
    this.irae = 55 // vents, but not to zero - over-activation lingers

    // a flare deposits PERMANENT toxicity into the cumulative burden (grows each site)
    this.addBurden(this.flareBurden)

    this.cameras.main.flash(180, 224, 103, 79) // PAL.bad-ish
    const banner = this.add
      .text(GAME_W / 2, 150, t('checkpoint.banner.irae'), {
        fontFamily: FONT,
        fontSize: '17px',
        color: css(PAL.bad),
        backgroundColor: css(PAL.ink),
        padding: { x: 10, y: 6 },
      })
      .setOrigin(0.5)
      .setDepth(46)
    this.tweens.add({ targets: banner, alpha: 0, y: 132, delay: 1200, duration: 500, onComplete: () => banner.destroy() })

    // over-activation exhausts a freed T-cell - but never strand the swarm while tumor remains
    const boids = this.tcells.filter((t) => t.freed && t.alive)
    const tumorsLeft = this.tumors.some((t) => t.alive && !t.mhcLoss)
    if (boids.length > (tumorsLeft ? 3 : 0)) {
      const victim = boids[boids.length - 1]
      victim.alive = false
      this.freedCount = Math.max(0, this.freedCount - 1)
      this.flashText(victim.x, victim.y - 16, t('checkpoint.flash.exhausted'), PAL.bad)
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

  // Cumulative toxicity climbs (and only climbs) - reaching the ceiling is dose-limiting → lose.
  private addBurden(amt: number): void {
    if (this.done) return
    this.burden = Math.min(BURDEN_MAX, this.burden + amt)
    if (this.burden >= BURDEN_MAX) this.lose()
  }

  // ============================================================= chemokine (indirect control)
  private dropAttractant(x: number, y: number): void {
    if (!this.playing || this.done || this.transitioning) return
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
      this.flashText(x, y - 60, t('checkpoint.flash.indirect'), PAL.scrub)
    }
  }

  // ============================================================= intro gate
  private showIntro(): void {
    // proceed() is the real start; kept as a field so proceedForTest() can trigger it headlessly.
    this.proceed = () => {
      this.proceed = undefined
      this.playing = true
      this.banner(t('checkpoint.banner.site', { n: 1, total: SITES.length, name: t(SITES[0].nameKey) }), PAL.scrub)
      const firstLink = this.links[0]
      if (firstLink) {
        this.dismissCoach = coachCallout(this, {
          text: t('coach.checkpoint1'),
          x: 520,
          y: 446,
          ringX: (firstLink.t.x + firstLink.tumor.x) / 2,
          ringY: (firstLink.t.y + firstLink.tumor.y) / 2,
          ringR: 22,
          accent: PAL.warn,
        })
      }
    }
    howToCard(this, 'checkpoint', () => this.proceed?.())
  }

  // ============================================================= main loop
  update(_t: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05)

    // cooldowns / decay (run even before "playing" so the HUD is stable)
    if (this.irae > 0) this.irae = Math.max(0, this.irae - this.iraeDecay * dt)
    if (this.attractCd > 0) this.attractCd = Math.max(0, this.attractCd - dt)
    if (this.cutLocked) {
      this.cutLockT -= dt
      if (this.cutLockT <= 0) this.cutLocked = false
    }

    if (this.playing && !this.done && !this.transitioning) {
      // pinning transient risk very high leaks a little permanent toxicity (low-grade smouldering irAE)
      if (this.irae >= BURDEN_TRICKLE_AT) this.addBurden(BURDEN_TRICKLE * dt)
      if (Phaser.Input.Keyboard.JustDown(this.keyCut)) this.keyboardCut()
      if (Phaser.Input.Keyboard.JustDown(this.keyChemo)) this.dropAttractant(this.input.activePointer.x, this.input.activePointer.y)
      // hold right-mouse (or press with the on-screen brush on) to paint a chemokine trail and herd the swarm
      const ptr = this.input.activePointer
      if (ptr.rightButtonDown() && ptr.y < GAME_H - 60) this.dropAttractant(ptr.x, ptr.y)
      const bp = this.brushPtr
      if (bp && bp.isDown && bp.y < GAME_H - 60) this.dropAttractant(bp.x, bp.y)
      this.stepAttractants(dt)
      this.stepBoids(dt)
      this.stepTumors(dt)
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
      const d = this.pointToSeg(px, py, link.t.x, link.t.y, link.tumor.x, link.tumor.y)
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

  // Tumors recover HP when the swarm isn't actively on them - so you must keep herding, not fire-and-forget.
  private stepTumors(dt: number): void {
    for (const t of this.tumors) {
      if (!t.alive || t.mhcLoss) continue
      t.hitT += dt
      if (t.hitT > REGEN_DELAY && t.hp < HP_MAX) t.hp = Math.min(HP_MAX, t.hp + TUM_REGEN * dt)
      // a faint ring warns when a tumor is un-pressured and recovering - go back to it
      const recovering = t.hitT > REGEN_DELAY && t.hp < HP_MAX
      t.ring.setStrokeStyle(3, PAL.tumorLo, recovering ? 0.55 : 0)
    }
  }

  // ---- boids: separation + alignment + cohesion + seek-nearest-visible-tumor ----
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

      // seek nearest VISIBLE tumor (MHC-I-loss cells are invisible → skipped). Hot sites seek harder.
      const target = this.nearestVisible(b.x, b.y)
      if (target) {
        const a = Phaser.Math.Angle.Between(b.x, b.y, target.x, target.y)
        fx += Math.cos(a) * this.seekW
        fy += Math.sin(a) * this.seekW
      } else {
        // no visible prey left - mill about the bed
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

  private nearestVisible(x: number, y: number): Tumor | null {
    let near: Tumor | null = null
    let best = Infinity
    for (const t of this.tumors) {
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
    const nomhcMsg = t('checkpoint.flash.nomhc') // resolved here: the loop var below shadows the i18n t()
    for (const t of this.tumors) {
      if (!t.alive) continue
      const d = Phaser.Math.Distance.Between(b.x, b.y, t.x, t.y)
      if (d > TUM_R + 12) continue

      if (t.mhcLoss) {
        // resistance made visible: the swarm literally passes over - cannot engage
        if (!t.taught && !this.taughtInvisible) {
          this.taughtInvisible = true
          t.taught = true
          this.flashText(t.x, t.y - TUM_R - 18, nomhcMsg, PAL.muted)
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
        if (t.hp <= 0) this.killTumor(t)
      }
    }
  }

  private killTumor(t: Tumor): void {
    if (!t.alive) return
    t.alive = false
    Audio.sfx('lyse')
    this.cleared++
    this.totalKilled++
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
    if (this.cleared >= this.visibleTotal && !this.done && !this.transitioning) this.time.delayedCall(450, () => this.siteCleared())
  }

  // ============================================================= site clear → transition / win
  private siteCleared(): void {
    if (this.done || this.transitioning) return
    this.transitioning = true
    this.playing = false
    this.resistTotal += this.spec.resist // MHC-I-loss clones that stay behind at this site
    Audio.sfx('confirm')

    // systemic-response beat: clearing one site tracks with regression elsewhere
    this.cameras.main.flash(240, 111, 207, 127) // PAL.good-ish
    this.flashText(GAME_W - 124, 176, t('checkpoint.flash.systemic'), PAL.good)

    if (this.siteIdx >= SITES.length - 1) this.time.delayedCall(750, () => this.win())
    else this.time.delayedCall(750, () => this.showIntermission())
  }

  private showIntermission(): void {
    if (this.done) return
    const nextIdx = this.siteIdx + 1
    const next = SITES[nextIdx]
    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(50).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, 640, 300, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -118, t('checkpoint.inter.tag'), { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub) }).setOrigin(0.5)
    const title = this.add.text(0, -90, t('checkpoint.inter.title', { name: t(this.spec.nameKey) }), { fontFamily: FONT, fontSize: '21px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -56,
        t('checkpoint.inter.body', { pct: Math.round(this.burden) }),
        { fontFamily: FONT, fontSize: '13.5px', color: css(PAL.cream), align: 'center', wordWrap: { width: 560 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    const btn = new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 118,
      w: 360,
      h: 46,
      label: t('checkpoint.inter.next', { name: t(next.nameKey), temp: this.tempWord(next.temp) }),
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.proceed?.(),
    })
    btn.setDepth(52)

    this.proceed = () => {
      this.proceed = undefined
      scrim.destroy()
      cont.destroy()
      btn.destroy()
      this.startSite(nextIdx)
      this.playing = true
      this.banner(t('checkpoint.banner.site', { n: nextIdx + 1, total: SITES.length, name: t(next.nameKey) }), PAL.scrub)
    }
  }

  // ============================================================= drawing
  private redrawLinks(): void {
    this.linkGfx.clear()
    for (const link of this.links) {
      if (link.cut) continue
      const color = link.kind === 'ctla4' ? PAL.warn : PAL.bad
      this.linkGfx.lineStyle(2, color, 0.85)
      this.linkGfx.lineBetween(link.t.x, link.t.y, link.tumor.x, link.tumor.y)
      // little inhibitory "bar" cap at the T-cell end (⊣ = suppression)
      const a = Phaser.Math.Angle.Between(link.tumor.x, link.tumor.y, link.t.x, link.t.y)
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
    // transient irAE flare risk
    const iraeT = Phaser.Math.Clamp(this.irae / 100, 0, 1)
    this.iraeFill.width = 150 * iraeT
    this.iraeFill.setFillStyle(this.lerp(PAL.warn, PAL.bad, iraeT))
    if (this.lockBadge) this.lockBadge.setText(this.cutLocked ? t('checkpoint.hud.brakeslocked') : '').setVisible(this.cutLocked)

    // cumulative toxicity - the lose clock
    const burdenT = Phaser.Math.Clamp(this.burden / BURDEN_MAX, 0, 1)
    if (this.burdenFill) {
      this.burdenFill.width = 150 * burdenT
      this.burdenFill.setFillStyle(this.lerp(PAL.warn, PAL.bad, burdenT))
    }

    // temperature: how many freed T-cells are inside the tumor bed
    const boids = this.tcells.filter((t) => t.freed && t.alive)
    let inside = 0
    for (const b of boids) if (Phaser.Math.Distance.Between(b.x, b.y, CX, CY) < CORE_R + 30) inside++
    const temp = Phaser.Math.Clamp(inside / 6, 0, 1)
    this.tempFill.width = 110 * temp
    this.tempFill.setFillStyle(temp < 0.5 ? this.lerp(PAL.scrub, PAL.warn, temp * 2) : this.lerp(PAL.warn, PAL.bad, (temp - 0.5) * 2))
    const word = temp < 0.33 ? t('checkpoint.tempgauge.cold') : temp < 0.7 ? t('checkpoint.tempgauge.warming') : t('checkpoint.tempgauge.hot')
    this.tempLabel.setText(t('checkpoint.tempgauge.label', { word }))

    if (this.counter) {
      this.counter.setText(
        t('checkpoint.hud.counter', {
          n: this.siteIdx + 1,
          total: SITES.length,
          name: t(this.spec.nameKey),
          cleared: this.cleared,
          visible: this.visibleTotal,
          freed: this.freedCount,
          tcells: this.tcells.length,
          resist: this.spec.resist,
        }),
      )
    }

    // patient panel - distress tracks live risk, but cumulative toxicity sets the floor & the chips
    if (this.patient) {
      const tox = this.burden / BURDEN_MAX
      this.patient.setDistress(Math.min(1, Math.max(tox, iraeT * 0.7)))
      const grade = tox < 0.2 ? 0 : tox < 0.45 ? 1 : tox < 0.7 ? 2 : tox < 0.9 ? 3 : 4
      this.patient.setVital(t('checkpoint.vital.irae'), t('checkpoint.vital.grade', { n: grade }), grade >= 3 ? 'bad' : grade >= 2 ? 'warn' : 'good')
      this.patient.setEffect('rash', tox >= 0.25, tox >= 0.7 ? 'bad' : 'warn') // dermatitis
      this.patient.setEffect('nausea', tox >= 0.45, tox >= 0.8 ? 'bad' : 'warn') // colitis / diarrhoea
      this.patient.setEffect('fatigue', tox >= 0.6, tox >= 0.9 ? 'bad' : 'warn') // endocrinopathy
    }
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

  private banner(text: string, color: number): void {
    const t = this.add.text(GAME_W / 2, 110, text, { fontFamily: FONT, fontSize: '18px', color: css(color), align: 'center' }).setOrigin(0.5).setDepth(45).setAlpha(0)
    this.tweens.add({ targets: t, alpha: 1, y: 100, duration: 200 })
    this.time.delayedCall(1500, () => this.tweens.add({ targets: t, alpha: 0, duration: 400, onComplete: () => t.destroy() }))
  }

  private flashText(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '13px', color: css(color) }).setOrigin(0.5).setDepth(45)
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 900, onComplete: () => t.destroy() })
  }

  // ============================================================= win / epilogue
  private win(): void {
    if (this.done) return
    this.done = true
    this.transitioning = false
    this.playing = false
    Audio.sfx('win')

    if (!isPractice(this.launch)) {
      const c = State.case(CASE_ID)
      if (!c.roomsCleared.includes('checkpoint')) c.roomsCleared.push('checkpoint')
      // Two-act case (KEYNOTE-942 arc): Act 1 clears the inflamed bulk; Act 2 (MelanomaVaccineRoom -> VaccineRoom)
      // matures on Day 3 to eradicate unrecognized subclones and mark `c.complete = true`.
      c.survivors = this.resistTotal
      State.save()
    }

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.76).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 690, 388, PAL.panel).setStrokeStyle(2, PAL.good)
    const flareWord = t(this.iraeEvents === 1 ? 'checkpoint.word.flare_one' : 'checkpoint.word.flare_other')
    const cloneWord = t(this.resistTotal === 1 ? 'checkpoint.word.clone_one' : 'checkpoint.word.clone_other')
    const tag = this.add.text(0, -174, t('checkpoint.win.tag'), { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub) }).setOrigin(0.5)
    const title = this.add.text(0, -148, t('checkpoint.win.title'), { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -116,
        t('checkpoint.win.body', {
          sites: SITES.length,
          killed: this.totalKilled,
          flares: this.iraeEvents,
          flareword: flareWord,
          pct: Math.round(this.burden),
          clones: this.resistTotal,
          cloneword: cloneWord,
        }),
        { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream), align: 'center', wordWrap: { width: 628 }, lineSpacing: 4 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 164,
      w: 240,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, t('checkpoint.win.leave', { sites: SITES.length, clones: this.resistTotal, cloneword: cloneWord })),
    }).setDepth(62)
  }

  // ============================================================= lose (cumulative toxicity)
  private lose(): void {
    if (this.done) return
    this.done = true
    this.transitioning = false
    this.playing = false
    Audio.sfx('lose')
    this.updateHud()

    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 620, 300, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add.text(0, -116, t('checkpoint.lose.title'), { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -78,
        t('checkpoint.lose.body', { site: this.siteIdx + 1, total: SITES.length }),
        { fontFamily: FONT, fontSize: '13.5px', color: css(PAL.cream), align: 'center', wordWrap: { width: 560 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, title, body])

    renderLoseActions(this, this.launch, {
      y: GAME_H / 2 + 112,
      retryLabel: t('checkpoint.btn.retry'),
      onAssist: () => {
        scrim.destroy()
        cont.destroy()
        this.done = false
        this.win()
      },
      onLeave: () => leaveRoom(this, this.launch, t('checkpoint.lose.leave')),
    })
  }

  // ============================================================= test hooks (headless verification)
  // Advance the current gate (dismiss the intro, or move to the next site from the intermission).
  public proceedForTest(): void {
    this.proceed?.()
  }

  // Instantly lyse every killable tumor at the current site - drives siteCleared() → transition / win.
  public clearVisibleForTest(): void {
    for (const t of this.tumors) if (t.alive && !t.mhcLoss) this.killTumor(t)
  }

  // Push cumulative toxicity (drives the lose path in a headless run).
  public addBurdenForTest(amt: number): void {
    this.addBurden(amt)
  }
}
