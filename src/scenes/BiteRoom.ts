import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { howToCard } from '../ui/howto'
import { PatientVitals } from '../systems/PatientVitals'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { State } from '../state/GameState'
import { Audio } from '../systems/audio'

const CASE2_ID = 'lymphoma_bite' // campaign case id - the BiTE is now the lymphoma case (CD20 bispecific, glofitamab)

// BiTE minigame (Case 2, B-cell lymphoma - second-line after CAR-T relapse). Mechanism = mechanic:
// glofitamab is a tiny bispecific antibody with TWO arms - one grabs CD3 on the patient's OWN
// T-cell, the other grabs CD20 on the B-cell lymphoma blast - and it physically BRIDGES them into an immune
// synapse, so the endogenous T-cell lyses the blast. No engineering; the drug just matchmakes.
// So this is a CONNECT / matchmaker game: click a drifting T-cell, then a nearby CD20+ lymphoma cell, and a
// dumbbell BiTE forms the synapse; after a short engagement beat the blast lyses and the T-cell is
// FREED to be re-bridged onto the next blast (serial killing - one T-cell can process many).
//   * CD20 dependency: a CD20-dim/negative blast has nothing for the CD20 arm to grab - un-bridgeable
//     (foreshadows antigen-escape; kept rare).
//   * DUAL FAIL. (1) Blasts PROLIFERATE and, unchecked, overrun the marrow → disease progression.
//     (2) Firing too MANY synapses at once (concurrency) floods cytokines - the CRS / neurotoxicity
//     meter - and if it maxes the infusion is dose-limiting. The elegant line is that SERIAL killing
//     with one T-cell (only ever one live synapse) is cheap, while lighting up many synapses
//     simultaneously to blitz the field is what spikes CRS. So the skill is a RHYTHM: engage fast
//     enough to outpace regrowth, but pace how many fire together.
// Continuous IV: the whole thing runs as a steady infusion - CRS baseline-clears over time (steady
// state), and it's the transient over-engagement that runs away.
// INTEGRATION (main agent): scene key 'BiteRoom'; wire it as Case 2's second-line room. This file
// does NOT write campaign completion - it's self-contained/replayable; the second-act flow owns that.

// ---- Field geometry (top strip = title, top-right = patient panel, bottom 60px = HUD) ----
const HUD_H = 60
const FIELD = { x: 24, y: 78, w: GAME_W - 48, h: GAME_H - 78 - HUD_H } // lymph-node field
// The patient panel (and its slim explainer) live top-right; cells are kept out of this rectangle.
const PANEL_KEEPOUT = { x1: 714, y1: FIELD.y, x2: GAME_W - 6, y2: 202 }

// ---- Entity sizes ----
const BLAST_R = 18 // blast display radius
const TCELL_R = 12 // T-cell display radius
const BLAST_PICK = 26 // click tolerance
const TCELL_PICK = 20

// ---- Populations ----
const TCELL_N = 10 // patient's endogenous T-cells (they are the effector - never consumed)
const DIM_MAX = 2 // hard cap on organic CD20-dim daughters (a level's escape wave is scripted, separate)
const BLAST_CAP = 20 // CD20+ lymphoma cells at/over this = nodal overrun → LOSE

// ---- Bridging / synapse ----
const BRIDGE_RANGE = 160 // how far a BiTE can reach a T-cell to a blast
const ENGAGE_T = 0.8 // seconds a synapse charges before the blast lyses
const COMBO_WINDOW = 2.2 // a T-cell keeps its serial-kill combo if re-bridged within this

// ---- Proliferation (escalates as the infusion runs; base/min/ramp are per-level - see LEVELS) ----
const PROLIF_GRACE = 3.0 // seconds before any blast divides (a calm opening, refreshed each level)
const DIM_SPLIT_CHANCE = 0.08 // chance a daughter emerges CD20-dim (antigen escape creeping in)

// ---- CRS / neurotoxicity (the toxicity lose clock) ----
const CRS_MAX = 100 // maxes out → dose-limiting → LOSE
const CRS_DECAY = 8 // /s baseline clearance (continuous-infusion steady state)
const CRS_SYNAPSE_K = 1.5 // continuous gain = K * activeSynapses^2 /s - quadratic in CONCURRENCY
const CRS_LYSE_BURST = 3 // small cytokine puff per lysis
const CRS_HINT_AT = 55 // first-spike teaching hint fires here
const CRS_WARN = 78 // danger banner + alarm

// ---- Levels (a short escalating arc: clear each to advance, win only after the last) ----
// Each level escalates along the axes the room already models - a denser starting field, faster /
// tighter proliferation, and a lower CRS ceiling. The final level also injects a CD20-NEGATIVE
// escape wave once the field is nearly clear, so "antigen escape can still happen" lands as a beat.
interface LevelCfg {
  blasts: number // starting CD20+ lymphoma cells
  dim: number // starting CD20-dim cells (rare; un-bridgeable - foreshadows escape)
  prolifBase: number // starting per-blast division interval (s)
  prolifMin: number // fastest the interval ramps to (s)
  prolifRamp: number // interval shrinks this many s per second elapsed → escalating pressure
  crsCeiling: number // CRS at/over this = dose-limiting → LOSE (≤ CRS_MAX)
  escape: number // CD20-negative escape cells injected once the level is nearly cleared (0 = none)
}
const LEVELS: LevelCfg[] = [
  // 1 - teaching round: a sparse field, lazy regrowth, full CRS headroom. Learn the bridge/serial loop.
  { blasts: 5, dim: 0, prolifBase: 8.0, prolifMin: 4.4, prolifRamp: 0.02, crsCeiling: CRS_MAX, escape: 0 },
  // 2 - denser and faster, a first un-bridgeable CD20-dim cell, and a tighter cytokine ceiling.
  { blasts: 7, dim: 1, prolifBase: 6.5, prolifMin: 3.4, prolifRamp: 0.03, crsCeiling: 92, escape: 0 },
  // 3 - the squeeze: most blasts, lowest ceiling, and a CD20-negative escape wave. Regrowth eased back
  // from the first pass (it outran the player); still faster than L2, and the extra blasts + escape carry
  // the difficulty.
  { blasts: 8, dim: 0, prolifBase: 6.2, prolifMin: 3.4, prolifRamp: 0.03, crsCeiling: 84, escape: 3 },
]

type Outcome = '' | 'win' | 'overrun' | 'crs'

interface TCell {
  x: number
  y: number
  heading: number
  wanderT: number
  sprite: Phaser.GameObjects.Image
  ring: Phaser.GameObjects.Arc // lit while engaged
  busy: boolean
  bridge: Bridge | null
  combo: number
  comboT: number
}

interface Blast {
  x: number
  y: number
  heading: number
  wanderT: number
  cont: Phaser.GameObjects.Container
  body: Phaser.GameObjects.Image
  cd19: boolean // false = CD20-dim/negative → un-bridgeable
  engaged: boolean
  bridge: Bridge | null
  prolifT: number
  alive: boolean
  taughtDim: boolean
}

interface Bridge {
  tcell: TCell
  blast: Blast
  t: number // engagement progress (0..ENGAGE_T)
}

export default class BiteRoom extends Phaser.Scene {
  // ---- public-ish state (headless test hooks read these) ----
  phase: 'intro' | 'playing' | 'done' = 'intro'
  outcome: Outcome = ''
  crs = 0
  blastCount = 0 // live CD20+ lymphoma cells
  killCount = 0
  bestCombo = 0
  level = 0 // current level index (0-based); HUD shows level+1 / LEVELS.length

  private tcells: TCell[] = []
  private blasts: Blast[] = []
  private bridges: Bridge[] = []
  private elapsed = 0
  private advancing = false // true during the brief between-levels beat (pauses stepping + win checks)
  private escapeSpawned = false // final level: the CD20-negative escape wave fires once

  private selected: TCell | null = null
  private dragging = false

  private bridgeGfx!: Phaser.GameObjects.Graphics
  private previewGfx!: Phaser.GameObjects.Graphics
  private selRing!: Phaser.GameObjects.Arc
  private haze!: Phaser.GameObjects.Rectangle

  private taughtCrs = false
  private taughtDim = false
  private crsWarned = false

  // HUD
  private crsFill!: Phaser.GameObjects.Rectangle
  private crsTag!: Phaser.GameObjects.Text
  private crsCap!: Phaser.GameObjects.Rectangle // per-level CRS ceiling tick on the meter
  private burdenFill!: Phaser.GameObjects.Rectangle
  private levelTag!: Phaser.GameObjects.Text
  private info!: Phaser.GameObjects.Text
  private neuroHint!: Phaser.GameObjects.Text
  private neuroGrade = -1
  private patient!: PatientVitals

  private proceed?: () => void
  private launch: LaunchData = {}

  constructor() {
    super('BiteRoom')
  }

  private get cfg(): LevelCfg {
    return LEVELS[this.level]
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    addExitHatch(this, this.launch)
    // reset (scenes are reused across restarts)
    this.tcells = []
    this.blasts = []
    this.bridges = []
    this.elapsed = 0
    this.phase = 'intro'
    this.outcome = ''
    this.crs = 0
    this.blastCount = 0
    this.killCount = 0
    this.bestCombo = 0
    this.level = 0
    this.advancing = false
    this.escapeSpawned = false
    this.selected = null
    this.dragging = false
    this.taughtCrs = false
    this.taughtDim = false
    this.crsWarned = false
    this.neuroGrade = -1
    this.proceed = undefined

    this.makeTextures()

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 22, 'PATIENT ROOM - BiTE (GLOFITAMAB · B-CELL LYMPHOMA)', 17, PAL.scrub)
    label(this, GAME_W / 2, 44, 'Bridge a T-cell to a CD20+ lymphoma cell - CD3 arm on the T-cell, CD20 arm on the cell - to form the synapse.', 11, PAL.muted)
    label(this, GAME_W / 2, 60, 'One T-cell serially kills many. Pace how many synapses fire at once - concurrency spikes CRS / neurotoxicity.', 11, PAL.muted)

    this.buildBackdrop()
    this.bridgeGfx = this.add.graphics().setDepth(7)
    this.previewGfx = this.add.graphics().setDepth(16)
    this.selRing = this.add.circle(0, 0, 16).setStrokeStyle(2, PAL.scrub, 0.9).setDepth(16).setVisible(false)
    // cytokine haze: field-wide amber flush whose intensity tracks the CRS meter (over the cells,
    // under the HUD and patient panel) - so "too many synapses floods cytokines" is felt, not read.
    this.haze = this.add.rectangle(0, 0, GAME_W, GAME_H - HUD_H, PAL.warn, 0).setOrigin(0).setDepth(12)

    this.buildPatient() // before buildHud(): its closing updateHud() drives the patient panel
    this.buildHud()
    this.setupInput()

    // T-cells persist for the whole arc; blasts are (re)seeded per level, behind the intro scrim
    this.spawnTCells()
    this.startLevel(0)
    this.showIntro()
    this.updateHud()
  }

  // ============================================================= textures
  private makeTextures(): void {
    const g = this.add.graphics()

    // bite_blast - a leukemic blast body (white base → tinted magenta / dim mauve).
    if (!this.textures.exists('bite_blast')) {
      g.clear()
      g.fillStyle(0x000000, 0.16).fillEllipse(32, 54, 44, 12)
      g.fillStyle(0xffffff, 1).fillCircle(32, 30, 22)
      g.fillStyle(0xffffff, 0.85).fillCircle(24, 22, 7)
      g.generateTexture('bite_blast', 64, 64)
    }

    // bite_tcell - a lymphocyte: round body, pseudopod ring, nucleus hint (white → tinted teal).
    if (!this.textures.exists('bite_tcell')) {
      g.clear()
      g.fillStyle(0xffffff, 1).fillCircle(14, 14, 10)
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2
        g.fillCircle(14 + Math.cos(a) * 11, 14 + Math.sin(a) * 11, 2.3)
      }
      g.fillStyle(0x000000, 0.16).fillCircle(16, 15, 5)
      g.generateTexture('bite_tcell', 28, 28)
    }

    // bite_nub - a CD20 receptor knob on the blast surface (white → tinted antigen-teal).
    if (!this.textures.exists('bite_nub')) {
      g.clear()
      g.fillStyle(0xffffff, 1).fillRect(4.5, 5, 3, 6)
      g.fillStyle(0xffffff, 1).fillCircle(6, 4, 3.4)
      g.generateTexture('bite_nub', 12, 14)
    }

    // bite_glow - soft radial white for the selection aura and the synapse flash.
    if (!this.textures.exists('bite_glow')) {
      g.clear()
      for (let i = 16; i >= 1; i--) g.fillStyle(0xffffff, 0.05).fillCircle(32, 32, i * 2)
      g.generateTexture('bite_glow', 64, 64)
    }

    // bite_spark - lyse particle.
    if (!this.textures.exists('bite_spark')) {
      g.clear()
      g.fillStyle(0xffffff, 0.35).fillCircle(8, 8, 8)
      g.fillStyle(0xffffff, 1).fillCircle(8, 8, 3)
      g.generateTexture('bite_spark', 16, 16)
    }

    g.destroy()
  }

  // ============================================================= backdrop
  private buildBackdrop(): void {
    // a soft marrow wash + a faint sinusoid tint, kept low-key so the cells read clearly
    this.add.rectangle(FIELD.x, FIELD.y, FIELD.w, FIELD.h, 0x2a1519, 0.4).setOrigin(0).setDepth(0)
    this.add.rectangle(FIELD.x, FIELD.y, FIELD.w, FIELD.h, 0x000000, 0).setOrigin(0).setStrokeStyle(1, PAL.line, 0.5).setDepth(0)
    label(this, FIELD.x + 8, FIELD.y + FIELD.h - 14, 'lymph-node field - continuous glofitamab infusion', 10, PAL.muted, 0)
  }

  // ============================================================= patient
  private buildPatient(): void {
    this.patient = new PatientVitals(this, GAME_W - 232, 30, 216, 'Nadia R., 62', ['fever', 'chills', 'fatigue'], 'portrait_nadia')
    this.patient.setVital('Temp', '37.0°C', 'good')

    // slim CRS / neurotox explainer under the panel - names the mechanism and escalates by grade
    const px = GAME_W - 232
    const py = 166
    const pw = 216
    this.add.rectangle(px, py, pw, 34, PAL.panel, 0.94).setOrigin(0).setStrokeStyle(1, PAL.warn, 0.5).setDepth(20)
    this.add.text(px + 10, py + 5, 'CRS / NEUROTOXICITY', { fontFamily: FONT, fontSize: '9px', color: css(PAL.warn) }).setDepth(21)
    this.neuroHint = this.add
      .text(px + 10, py + 17, '', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted), wordWrap: { width: pw - 20 } })
      .setDepth(21)
  }

  // ============================================================= population
  private spawnTCells(): void {
    const tPts = this.scatter(TCELL_N, 42)
    for (const p of tPts) this.makeTCell(p.x, p.y)
  }

  // (re)seed the field for a level: clear any leftover blasts (e.g. a prior level's inert CD20-dim
  // survivors), reset the proliferation clock, then scatter this level's CD20+ / CD20-dim population.
  // T-cells persist across levels (the patient's own effectors), so they are untouched here.
  private startLevel(i: number): void {
    this.level = i
    this.elapsed = 0
    this.escapeSpawned = false
    for (const b of [...this.blasts]) {
      if (b.bridge) {
        const t = b.bridge.tcell
        this.removeBridge(b.bridge)
        t.busy = false
        t.bridge = null
        t.ring.setStrokeStyle(2.5, PAL.good, 0)
      }
      b.cont.destroy()
    }
    this.blasts = []
    const cfg = this.cfg
    const bPts = this.scatter(cfg.blasts + cfg.dim, 54)
    for (let k = 0; k < bPts.length; k++) this.makeBlast(bPts[k].x, bPts[k].y, k >= cfg.blasts ? false : true)
    this.updateHud()
  }

  private makeTCell(x: number, y: number): void {
    const ring = this.add.circle(x, y, TCELL_R + 5).setStrokeStyle(2.5, PAL.good, 0).setDepth(8)
    const sprite = this.add.image(x, y, 'bite_tcell').setDisplaySize(TCELL_R * 2, TCELL_R * 2).setTint(PAL.scrub).setDepth(9)
    this.tweens.add({ targets: sprite, scale: sprite.scale * 1.06, duration: 1300 + Math.random() * 500, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    this.tcells.push({ x, y, heading: Phaser.Math.FloatBetween(0, Math.PI * 2), wanderT: Phaser.Math.FloatBetween(1, 2.6), sprite, ring, busy: false, bridge: null, combo: 0, comboT: 0 })
  }

  private makeBlast(x: number, y: number, cd19: boolean): void {
    const cont = this.add.container(x, y).setDepth(6)
    const body = this.add
      .image(0, 0, 'bite_blast')
      .setDisplaySize(BLAST_R * 2, BLAST_R * 2)
      .setTint(cd19 ? PAL.tumor : PAL.tumorLo)
      .setAlpha(cd19 ? 1 : 0.82)
    cont.add(body)
    if (cd19) {
      // CD20 nubs - the epitope the CD20 arm grabs
      for (let i = 0; i < 4; i++) {
        const a = Phaser.Math.DegToRad(i * 90 + Phaser.Math.Between(-18, 18))
        const nub = this.add.image(Math.cos(a) * BLAST_R, Math.sin(a) * BLAST_R, 'bite_nub').setDisplaySize(9, 11).setTint(PAL.antigen)
        nub.setRotation(a + Math.PI / 2)
        cont.add(nub)
      }
    } else {
      // CD20-dim: no nubs to grab - label the escape route
      cont.add(this.add.text(0, BLAST_R + 6, 'CD20-low', { fontFamily: FONT, fontSize: '9px', color: css(PAL.muted) }).setOrigin(0.5))
    }
    this.tweens.add({ targets: body, scale: body.scale * 1.05, duration: 1400 + Math.random() * 400, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    this.blasts.push({
      x,
      y,
      heading: Phaser.Math.FloatBetween(0, Math.PI * 2),
      wanderT: Phaser.Math.FloatBetween(1, 3),
      cont,
      body,
      cd19,
      engaged: false,
      bridge: null,
      prolifT: this.cfg.prolifBase + Phaser.Math.FloatBetween(0, 2),
      alive: true,
      taughtDim: false,
    })
  }

  // scatter n points across the field, avoiding the panel keep-out and (loosely) each other
  private scatter(n: number, minSep: number): { x: number; y: number }[] {
    const out: { x: number; y: number }[] = []
    let sep = minSep
    let guard = 0
    const m = 22
    while (out.length < n) {
      const p = { x: Phaser.Math.Between(FIELD.x + m, FIELD.x + FIELD.w - m), y: Phaser.Math.Between(FIELD.y + m, FIELD.y + FIELD.h - m) }
      const inPanel = p.x > PANEL_KEEPOUT.x1 - 20 && p.y < PANEL_KEEPOUT.y2 + 6
      const ok = !inPanel && out.every((q) => Phaser.Math.Distance.Between(p.x, p.y, q.x, q.y) >= sep)
      if (ok) out.push(p)
      if (guard++ > 500) {
        guard = 0
        sep *= 0.85
      }
    }
    return out
  }

  // ============================================================= HUD
  private buildHud(): void {
    const top = GAME_H - HUD_H
    this.add.rectangle(0, top, GAME_W, HUD_H, PAL.ink).setOrigin(0).setDepth(30)
    this.add.rectangle(0, top, GAME_W, 2, PAL.line).setOrigin(0).setDepth(30)

    // CRS / neurotox meter (the toxicity lose clock)
    label(this, 16, top + 8, 'CRS / neurotox', 11, PAL.muted, 0)
    this.add.rectangle(16, top + 28, 180, 13, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(31)
    this.crsFill = this.add.rectangle(16, top + 28, 0, 13, PAL.good).setOrigin(0).setDepth(32)
    this.crsTag = this.add.text(200, top + 27, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(32)
    // per-level CRS ceiling tick - the red line this level must stay under (lower in later levels)
    this.crsCap = this.add.rectangle(16, top + 25, 2, 19, PAL.bad).setOrigin(0.5, 0).setDepth(33)

    // leukemic burden (the overrun lose clock)
    label(this, 258, top + 8, 'leukemic burden', 11, PAL.muted, 0)
    this.add.rectangle(258, top + 28, 180, 13, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(31)
    this.burdenFill = this.add.rectangle(258, top + 28, 0, 13, PAL.good).setOrigin(0).setDepth(32)

    this.info = this.add
      .text(470, top + 12, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream), lineSpacing: 3 })
      .setOrigin(0, 0)
      .setDepth(32)

    // level indicator (this room is a short escalating arc) - far right of the HUD
    this.add.text(GAME_W - 16, top + 6, 'level', { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setOrigin(1, 0).setDepth(32)
    this.levelTag = this.add.text(GAME_W - 16, top + 22, '', { fontFamily: FONT, fontSize: '17px', color: css(PAL.antigen) }).setOrigin(1, 0).setDepth(32)
  }

  // ============================================================= input
  private setupInput(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.phase !== 'playing' || this.advancing) return
      if (p.y >= GAME_H - HUD_H) return
      Audio.unlock()
      const blast = this.blastAt(p.x, p.y)
      const tcell = this.freeTCellAt(p.x, p.y)
      // click-click completion: a T-cell is already selected and we clicked a blast
      if (this.selected && blast) {
        this.attemptBridge(this.selected, blast)
        this.clearSelection()
        return
      }
      // pick up a free T-cell (and start a possible drag)
      if (tcell) {
        this.select(tcell)
        this.dragging = true
        return
      }
      // clicked a blast with nothing selected
      if (blast) {
        this.flashText(blast.x, blast.y - BLAST_R - 12, 'pick a T-cell first', PAL.muted)
        return
      }
      this.clearSelection()
    })

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.dragging || !this.selected) return
      this.previewTo = { x: p.x, y: p.y }
    })

    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (this.dragging && this.selected) {
        const blast = this.blastAt(p.x, p.y)
        if (blast) {
          this.attemptBridge(this.selected, blast)
          this.clearSelection()
        }
        // else: keep the T-cell selected so a following click on a blast still works (click-click)
      }
      this.dragging = false
    })
  }

  private previewTo: { x: number; y: number } | null = null

  private select(t: TCell): void {
    this.selected = t
    this.selRing.setPosition(t.x, t.y).setVisible(true)
    Audio.sfx('hover')
  }

  private clearSelection(): void {
    this.selected = null
    this.dragging = false
    this.previewTo = null
    this.selRing.setVisible(false)
  }

  private blastAt(x: number, y: number): Blast | null {
    let near: Blast | null = null
    let best = BLAST_PICK
    for (const b of this.blasts) {
      if (!b.alive) continue
      const d = Phaser.Math.Distance.Between(x, y, b.x, b.y)
      if (d < best) {
        best = d
        near = b
      }
    }
    return near
  }

  private freeTCellAt(x: number, y: number): TCell | null {
    let near: TCell | null = null
    let best = TCELL_PICK
    for (const t of this.tcells) {
      if (t.busy) continue
      const d = Phaser.Math.Distance.Between(x, y, t.x, t.y)
      if (d < best) {
        best = d
        near = t
      }
    }
    return near
  }

  // ============================================================= bridging
  private attemptBridge(t: TCell, b: Blast): void {
    if (this.phase !== 'playing' || t.busy || !b.alive || b.engaged) return
    if (!b.cd19) {
      // the CD20 arm has nothing to grab - the antigen-loss escape
      Audio.sfx('back')
      this.flashText(b.x, b.y - BLAST_R - 12, 'CD20-low - nothing for the CD20 arm to grab', PAL.warn)
      if (!this.taughtDim) {
        this.taughtDim = true
        this.banner('CD20-low cells are invisible to the BiTE - antigen escape, foreshadowing further resistance.', PAL.warn)
      }
      return
    }
    if (Phaser.Math.Distance.Between(t.x, t.y, b.x, b.y) > BRIDGE_RANGE) {
      Audio.sfx('back')
      this.flashText((t.x + b.x) / 2, (t.y + b.y) / 2, 'out of reach - bridge a nearer T-cell', PAL.muted)
      return
    }
    this.formBridge(t, b)
  }

  private formBridge(t: TCell, b: Blast): void {
    const bridge: Bridge = { tcell: t, blast: b, t: 0 }
    t.busy = true
    t.bridge = bridge
    t.ring.setStrokeStyle(2.5, PAL.good, 0.9)
    b.engaged = true
    b.bridge = bridge
    this.bridges.push(bridge)
    Audio.sfx('bind')
  }

  // engagement complete → the T-cell lyses this blast, then is freed to re-bridge (serial killing)
  private completeSynapse(bridge: Bridge): void {
    const t = bridge.tcell
    const b = bridge.blast
    this.removeBridge(bridge)
    t.busy = false
    t.bridge = null
    t.ring.setStrokeStyle(2.5, PAL.good, 0)

    // serial-kill combo: chained if this T-cell killed again within the window
    const chaining = t.comboT > 0
    t.combo = chaining ? t.combo + 1 : 1
    t.comboT = COMBO_WINDOW
    if (t.combo > this.bestCombo) this.bestCombo = t.combo
    if (t.combo >= 2) this.flashText(b.x, b.y - BLAST_R - 10, `serial kill ×${t.combo}`, PAL.antigen)

    this.crs = Math.min(CRS_MAX, this.crs + CRS_LYSE_BURST)
    this.lyseBlast(b)
  }

  private lyseBlast(b: Blast): void {
    if (!b.alive) return
    b.alive = false
    // detach any live bridge (used by the headless clear hook, which bypasses completeSynapse)
    if (b.bridge) {
      const t = b.bridge.tcell
      this.removeBridge(b.bridge)
      t.busy = false
      t.bridge = null
      t.ring.setStrokeStyle(2.5, PAL.good, 0)
    }
    Audio.sfx('lyse')
    this.killCount++

    // synapse flash + burst
    const flash = this.add.image(b.x, b.y, 'bite_glow').setDisplaySize(30, 30).setTint(PAL.antigen).setDepth(11).setAlpha(0.9)
    this.tweens.add({ targets: flash, scale: 3, alpha: 0, duration: 320, ease: 'Quad.out', onComplete: () => flash.destroy() })
    const burst = this.add.particles(b.x, b.y, 'bite_spark', {
      speed: { min: 40, max: 150 },
      lifespan: 380,
      scale: { start: 0.8, end: 0 },
      quantity: 12,
      tint: PAL.antigen,
      blendMode: 'ADD',
      emitting: false,
    })
    burst.explode(12)
    this.time.delayedCall(440, () => burst.destroy())

    this.tweens.add({ targets: b.cont, scale: 0, alpha: 0, duration: 240, ease: 'Back.in', onComplete: () => b.cont.destroy() })
    const i = this.blasts.indexOf(b)
    if (i >= 0) this.blasts.splice(i, 1)
    this.updateHud()
  }

  private removeBridge(bridge: Bridge): void {
    const i = this.bridges.indexOf(bridge)
    if (i >= 0) this.bridges.splice(i, 1)
  }

  // ============================================================= intro gate
  private showIntro(): void {
    // proceed() is the real start; kept as a field so beginForTest()/spamBridgesForTest() can trigger
    // it headlessly. The shared how-to card's Begin just calls it.
    this.proceed = () => {
      this.proceed = undefined
      this.phase = 'playing'
      this.banner('Continuous infusion running - bridge T-cells onto the CD20+ lymphoma cells.', PAL.scrub)
    }
    howToCard(this, 'bite', () => this.proceed?.())
  }

  // ============================================================= main loop
  update(_t: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05)

    // CRS baseline clearance runs even before play so the HUD is stable
    if (this.crs > 0) this.crs = Math.max(0, this.crs - CRS_DECAY * dt)

    if (this.phase === 'playing' && !this.advancing) {
      this.elapsed += dt
      this.stepTCells(dt)
      this.stepBlasts(dt)
      this.stepBridges(dt)
      this.maybeSpawnEscape()
      this.checkWinLose()
    }

    this.redrawBridges()
    this.redrawPreview()
    this.updateHud()
  }

  private stepTCells(dt: number): void {
    for (const t of this.tcells) {
      if (t.comboT > 0) {
        t.comboT -= dt
        if (t.comboT <= 0) t.combo = 0
      }
      if (t.busy && t.bridge) {
        // the synapse holds the pair together - ease the T-cell toward its blast
        const b = t.bridge.blast
        t.x += (b.x - t.x) * Math.min(1, 2.2 * dt) * 0.5
        t.y += (b.y - t.y) * Math.min(1, 2.2 * dt) * 0.5
      } else {
        this.wander(t, dt, 16)
      }
      t.sprite.setPosition(t.x, t.y)
      t.ring.setPosition(t.x, t.y)
    }
  }

  private stepBlasts(dt: number): void {
    const interval = Math.max(this.cfg.prolifMin, this.cfg.prolifBase - this.elapsed * this.cfg.prolifRamp)
    const dimCount = this.blasts.filter((b) => b.alive && !b.cd19).length
    for (const b of this.blasts) {
      if (!b.alive) continue
      if (!b.engaged) this.wander(b, dt, 12)
      b.cont.setPosition(b.x, b.y)
      // proliferation - CD20+ lymphoma cells divide; CD20-dim ones sit inert (kept rare)
      if (b.cd19 && this.elapsed > PROLIF_GRACE) {
        b.prolifT -= dt
        if (b.prolifT <= 0) {
          b.prolifT = interval
          const cd19Now = this.blasts.filter((x) => x.alive && x.cd19).length
          if (cd19Now < BLAST_CAP) {
            const dim = Math.random() < DIM_SPLIT_CHANCE && dimCount < DIM_MAX
            const a = Phaser.Math.FloatBetween(0, Math.PI * 2)
            const nx = Phaser.Math.Clamp(b.x + Math.cos(a) * 34, FIELD.x + 20, FIELD.x + FIELD.w - 20)
            const ny = Phaser.Math.Clamp(b.y + Math.sin(a) * 34, FIELD.y + 20, FIELD.y + FIELD.h - 20)
            this.makeBlast(nx, ny, !dim)
            const puff = this.add.particles(b.x, b.y, 'bite_spark', { speed: { min: 20, max: 70 }, lifespan: 300, scale: { start: 0.5, end: 0 }, quantity: 6, tint: PAL.tumor, blendMode: 'ADD', emitting: false })
            puff.explode(6)
            this.time.delayedCall(340, () => puff.destroy())
          }
        }
      }
    }
  }

  // slow Brownian drift, bounded to the field and pushed out of the panel keep-out
  private wander(e: { x: number; y: number; heading: number; wanderT: number }, dt: number, speed: number): void {
    e.wanderT -= dt
    if (e.wanderT <= 0) {
      e.wanderT = Phaser.Math.FloatBetween(1.2, 2.8)
      e.heading += Phaser.Math.FloatBetween(-1, 1)
    }
    e.x += Math.cos(e.heading) * speed * dt
    e.y += Math.sin(e.heading) * speed * dt
    const m = 16
    if (e.x < FIELD.x + m) {
      e.x = FIELD.x + m
      e.heading = Math.PI - e.heading
    } else if (e.x > FIELD.x + FIELD.w - m) {
      e.x = FIELD.x + FIELD.w - m
      e.heading = Math.PI - e.heading
    }
    if (e.y < FIELD.y + m) {
      e.y = FIELD.y + m
      e.heading = -e.heading
    } else if (e.y > FIELD.y + FIELD.h - m) {
      e.y = FIELD.y + FIELD.h - m
      e.heading = -e.heading
    }
    // stay out of the patient-panel corner
    if (e.x > PANEL_KEEPOUT.x1 && e.y < PANEL_KEEPOUT.y2) {
      const leftDist = e.x - PANEL_KEEPOUT.x1
      const downDist = PANEL_KEEPOUT.y2 - e.y
      if (leftDist < downDist) e.x = PANEL_KEEPOUT.x1
      else e.y = PANEL_KEEPOUT.y2
      e.heading += Math.PI
    }
  }

  private stepBridges(dt: number): void {
    const active = this.bridges.length
    // CRS climbs with the SQUARE of concurrent synapses - one live synapse (serial killing) barely
    // moves it; many at once runs away. This is the whole rhythm of the game.
    if (active > 0) this.crs = Math.min(CRS_MAX, this.crs + CRS_SYNAPSE_K * active * active * dt)

    for (let i = this.bridges.length - 1; i >= 0; i--) {
      const br = this.bridges[i]
      br.t += dt
      if (br.t >= ENGAGE_T) this.completeSynapse(br)
    }

    // teaching + danger cues on the CRS meter
    if (!this.taughtCrs && this.crs >= CRS_HINT_AT) {
      this.taughtCrs = true
      this.banner('Space out the engagements - too many synapses at once spikes cytokine release / neurotoxicity.', PAL.warn)
    }
    if (this.crs >= CRS_WARN) {
      if (!this.crsWarned) {
        this.crsWarned = true
        Audio.sfx('alarm')
        this.banner('⚠ CRS / neurotoxicity climbing - let synapses finish before opening more.', PAL.bad)
      }
    } else if (this.crs < CRS_WARN - 12) {
      this.crsWarned = false
    }
  }

  private checkWinLose(): void {
    const cd19 = this.blasts.filter((b) => b.alive && b.cd19).length
    this.blastCount = cd19
    if (this.crs >= this.cfg.crsCeiling) {
      this.lose('crs')
      return
    }
    if (cd19 >= BLAST_CAP) {
      this.lose('overrun')
      return
    }
    // field clear: advance to the next level, or win once the last is cleared
    if (cd19 === 0 && this.killCount > 0) {
      if (this.level < LEVELS.length - 1) this.advanceLevel()
      else this.win()
    }
  }

  // Final level: once the CD20+ field is nearly clear, a wave of CD20-NEGATIVE blasts emerges - the
  // BiTE has nothing to grab on them. They do NOT block the clear (only CD20+ count matters), so the
  // level still ends; they simply persist to the debrief as the antigen-escape lesson.
  private maybeSpawnEscape(): void {
    const cfg = this.cfg
    if (cfg.escape <= 0 || this.escapeSpawned) return
    if (this.blasts.filter((b) => b.alive && b.cd19).length > 3) return
    this.escapeSpawned = true
    const pts = this.scatter(cfg.escape, 54)
    for (const p of pts) this.makeBlast(p.x, p.y, false)
    Audio.sfx('back')
    this.banner('CD20-negative escape - under selection the leukemia dropped its CD20. The BiTE cannot grab these.', PAL.warn)
  }

  // A level is clear but it is not the last - show a brief beat, then seed the next level. The scene
  // keeps running (CRS keeps clearing) so the pause reads as a breath before the pressure ramps.
  private advanceLevel(): void {
    if (this.advancing) return
    this.advancing = true
    this.clearSelection()
    Audio.sfx('win')
    const cleared = this.level + 1 // 1-based number of the level just finished

    const fieldH = GAME_H - FIELD.y - HUD_H
    const scrim = this.add.rectangle(0, FIELD.y, GAME_W, fieldH, PAL.bg, 0.6).setOrigin(0).setDepth(50)
    const cont = this.add.container(GAME_W / 2, FIELD.y + fieldH / 2).setDepth(51).setAlpha(0)
    const bg = this.add.rectangle(0, 0, 470, 128, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -42, `LEVEL ${cleared} / ${LEVELS.length} CLEARED`, { fontFamily: FONT, fontSize: '20px', color: css(PAL.good) }).setOrigin(0.5)
    const sub = this.add.text(0, -6, this.beatLine(cleared), { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: 430 }, lineSpacing: 4 }).setOrigin(0.5)
    const go = this.add.text(0, 42, 'next level starting...', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setOrigin(0.5)
    cont.add([bg, tag, sub, go])
    this.tweens.add({ targets: cont, alpha: 1, duration: 200 })

    this.time.delayedCall(1700, () => {
      this.tweens.add({ targets: [cont, scrim], alpha: 0, duration: 260, onComplete: () => { cont.destroy(); scrim.destroy() } })
      this.startLevel(this.level + 1)
      this.advancing = false
      this.banner(`Level ${this.level + 1} of ${LEVELS.length} - denser disease, faster regrowth, tighter cytokine ceiling.`, PAL.scrub)
    })
  }

  // one-line teaser for the level about to start (hardcoded English for now)
  private beatLine(clearedLevel: number): string {
    const next = LEVELS[clearedLevel] // clearedLevel is 1-based → indexes the NEXT level
    if (next?.escape) return "Nadia's disease runs deeper now - and under pressure some cells may shed CD20 entirely."
    return 'The lymphoma cells come denser and divide faster from here. Keep the serial rhythm and pace the synapses.'
  }

  // ============================================================= drawing
  private redrawBridges(): void {
    const g = this.bridgeGfx
    g.clear()
    for (const br of this.bridges) {
      const t = br.tcell
      const b = br.blast
      // the linker
      g.lineStyle(3, PAL.cream, 0.9)
      g.lineBetween(t.x, t.y, b.x, b.y)
      const ang = Phaser.Math.Angle.Between(t.x, t.y, b.x, b.y)
      // CD3 arm cap at the T-cell end (teal)
      this.drawArm(t.x, t.y, ang, PAL.scrub)
      // CD20 arm cap at the blast end (antigen-teal)
      this.drawArm(b.x, b.y, ang + Math.PI, PAL.antigen)
      // central node
      g.fillStyle(PAL.warn, 1).fillCircle((t.x + b.x) / 2, (t.y + b.y) / 2, 3)
      // engagement charge ring around the blast
      g.lineStyle(2.5, PAL.antigen, 0.9)
      g.beginPath()
      g.arc(b.x, b.y, BLAST_R + 6, -Math.PI / 2, -Math.PI / 2 + (br.t / ENGAGE_T) * Math.PI * 2, false)
      g.strokePath()
    }
  }

  private drawArm(x: number, y: number, angTowardMid: number, color: number): void {
    const g = this.bridgeGfx
    const px = x + Math.cos(angTowardMid) * 9
    const py = y + Math.sin(angTowardMid) * 9
    const perp = angTowardMid + Math.PI / 2
    g.lineStyle(3, color, 0.95)
    g.lineBetween(px + Math.cos(perp) * 5, py + Math.sin(perp) * 5, px - Math.cos(perp) * 5, py - Math.sin(perp) * 5)
  }

  private redrawPreview(): void {
    const g = this.previewGfx
    g.clear()
    if (!this.selected || this.phase !== 'playing') {
      this.selRing.setVisible(false)
      return
    }
    const s = this.selected
    this.selRing.setPosition(s.x, s.y).setVisible(true)
    // reach ring so the player can see how far this T-cell can bridge
    g.lineStyle(1.5, PAL.scrub, 0.28)
    g.strokeCircle(s.x, s.y, BRIDGE_RANGE)
    if (this.dragging && this.previewTo) {
      const target = this.blastAt(this.previewTo.x, this.previewTo.y)
      const valid = !!target && target.cd19 && !target.engaged && Phaser.Math.Distance.Between(s.x, s.y, target.x, target.y) <= BRIDGE_RANGE
      const col = valid ? PAL.good : PAL.bad
      g.lineStyle(2.5, col, 0.9)
      g.lineBetween(s.x, s.y, this.previewTo.x, this.previewTo.y)
      g.strokeCircle(this.previewTo.x, this.previewTo.y, 10)
    }
  }

  private updateHud(): void {
    // CRS meter
    const c = Phaser.Math.Clamp(this.crs / CRS_MAX, 0, 1)
    this.crsFill.width = 180 * c
    const crsCol = this.crs >= CRS_WARN ? PAL.bad : this.crs >= 40 ? PAL.warn : PAL.good
    this.crsFill.setFillStyle(crsCol)
    if (this.crsTag) this.crsTag.setText(`${Math.round(this.crs)}%`).setColor(css(crsCol))
    // ceiling tick + level chip
    if (this.crsCap) {
      const ceil = this.cfg.crsCeiling
      this.crsCap.setX(16 + 180 * Phaser.Math.Clamp(ceil / CRS_MAX, 0, 1)).setVisible(ceil < CRS_MAX)
    }
    if (this.levelTag) this.levelTag.setText(`${this.level + 1} / ${LEVELS.length}`)

    // leukemic burden meter
    const bT = Phaser.Math.Clamp(this.blastCount / BLAST_CAP, 0, 1)
    this.burdenFill.width = 180 * bT
    this.burdenFill.setFillStyle(bT >= 0.8 ? PAL.bad : bT >= 0.5 ? PAL.warn : PAL.good)

    if (this.info) {
      const active = this.bridges.length
      this.info.setText(
        `CD20+ lymphoma cells ${this.blastCount}/${BLAST_CAP}     ·     lysed ${this.killCount}     ·     best serial ×${this.bestCombo}\n` +
          `live synapses ${active}${active >= 3 ? ' - cytokines flooding, let some finish' : ''}`,
      )
    }

    // cytokine haze intensity tracks CRS
    this.haze.setFillStyle(this.crs >= CRS_WARN ? PAL.bad : PAL.warn, 1)
    this.haze.setAlpha(c * 0.26)

    // patient - fever with CRS; chips light by grade (fatigue standing in for neuro somnolence/confusion)
    if (this.patient) {
      const temp = 37 + c * 3.2
      this.patient.setDistress(c)
      this.patient.setVital('Temp', `${temp.toFixed(1)}°C`, temp >= 39.5 ? 'bad' : temp >= 38 ? 'warn' : 'good')
      this.patient.setEffect('fever', this.crs >= 35, this.crs >= 78 ? 'bad' : 'warn')
      this.patient.setEffect('fatigue', this.crs >= 55, this.crs >= 85 ? 'bad' : 'warn') // neuro: somnolence/confusion
      this.patient.setEffect('chills', this.crs >= 65, this.crs >= 90 ? 'bad' : 'warn')

      const grade = this.crs < 30 ? 0 : this.crs < 55 ? 1 : this.crs < 78 ? 2 : 3
      if (grade !== this.neuroGrade) {
        this.neuroGrade = grade
        const hint =
          grade >= 3
            ? 'Storm-level cytokines + neurotox risk. Stop opening synapses; let the infusion clear it.'
            : grade === 2
              ? 'Cytokines high → fever, and neurotoxicity (confusion/somnolence) can follow. Ease off.'
              : grade === 1
                ? 'IL-6 climbing with the synapse load. One-at-a-time serial killing keeps it low.'
                : 'Each synapse sheds cytokines. Low for now - Nadia is stable.'
        this.neuroHint.setText(hint).setColor(css(grade >= 3 ? PAL.bad : grade === 2 ? PAL.warn : PAL.muted))
      }
    }
  }

  // ============================================================= win / lose
  private win(): void {
    if (this.phase === 'done') return
    this.phase = 'done'
    this.outcome = 'win'
    Audio.sfx('win')
    this.clearSelection()

    // Act 2 of the two-act B-cell lymphoma case: the BiTE win completes the case (remission → bridge to consolidation).
    if (!isPractice(this.launch)) {
      const c = State.case(CASE2_ID)
      if (!c.roomsCleared.includes('bite')) c.roomsCleared.push('bite')
      c.survivors = this.blasts.filter((b) => b.alive && !b.cd19).length
      c.complete = true
      State.save()
    }

    const dimLeft = this.blasts.filter((b) => b.alive && !b.cd19).length

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 680, 372, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -166, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -138, 'Remission - bridge to consolidation', { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -104,
        `You cleared the CD20+ lymphoma cells from Nadia's nodes - ${this.killCount} lysed, best serial run ×${this.bestCombo} on a single T-cell - ` +
          `while keeping cytokines survivable. ${dimLeft > 0 ? `${dimLeft} CD20-low cell${dimLeft === 1 ? '' : 's'} the BiTE could not grab remain, so this is a window, not a cure - take it to consolidation.` : 'A clear nodes - take the window to consolidation.'}\n\n` +
          'Real-world grounding: glofitamab is a CD20×CD3 bispecific T-cell engager - it recruits the patient’s OWN ' +
          'T-cells (no engineering) and one T-cell serially kills many lymphoma cells. Given as a continuous IV infusion because ' +
          'the molecule is tiny and short-lived. Its signature toxicities are cytokine release syndrome and neurotoxicity, ' +
          'worst when too many synapses fire at once. CD20-negative escape is why deep responses are often consolidated ' +
          'with a CD19-directed CAR-T (or, in selected patients, transplant).',
        { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: 620 }, lineSpacing: 4 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 152,
      w: 240,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, `Case 2 - glofitamab cleared the marrow; remission bridged to consolidation.${dimLeft > 0 ? ` ${dimLeft} CD20-low escapee${dimLeft === 1 ? '' : 's'}.` : ''} ✓`),
    }).setDepth(62)
  }

  private lose(reason: 'overrun' | 'crs'): void {
    if (this.phase === 'done') return
    this.phase = 'done'
    this.outcome = reason
    Audio.sfx('lose')
    this.clearSelection()
    if (reason === 'crs') this.cameras.main.flash(200, 224, 103, 79)

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 620, 300, PAL.panel).setStrokeStyle(2, PAL.bad)
    const title = this.add
      .text(0, -116, reason === 'overrun' ? 'Marrow overrun - the leukemia outpaced you' : 'Dose-limiting CRS / neurotoxicity', { fontFamily: FONT, fontSize: '21px', color: css(PAL.bad) })
      .setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -78,
        reason === 'overrun'
          ? 'CD20+ lymphoma cells proliferated faster than you could bridge and lyse them, and the burden crossed the ceiling. ' +
              'Keep the count down: one T-cell serially kills many, so re-bridge a freed T-cell straight onto the next blast, ' +
              "and don't let dawdling let the field regrow - proliferation escalates the longer the infusion runs."
          : 'Too many synapses fired at once - cytokine release and neurotoxicity ran away and the infusion had to be held. ' +
              'The load scales with how many synapses are live SIMULTANEOUSLY, not how fast one T-cell serially kills. Pace it: ' +
              'let synapses finish before opening more, and lean on serial killing (one live synapse at a time) to stay cool.',
        { fontFamily: FONT, fontSize: '13.5px', color: css(PAL.cream), align: 'center', wordWrap: { width: 560 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, title, body])

    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 110, w: 210, h: 46, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(62)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 110,
      w: 210,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, reason === 'overrun' ? 'Case 2 - nodal overrun on glofitamab. Pace the engagements and try again.' : 'Case 2 - dose-limiting CRS on glofitamab. Fewer synapses at once next time.'),
    }).setDepth(62)
  }

  // ============================================================= helpers
  private banner(text: string, color: number): void {
    const t = this.add.text(GAME_W / 2, 116, text, { fontFamily: FONT, fontSize: '15px', color: css(color), align: 'center', wordWrap: { width: 620 } }).setOrigin(0.5).setDepth(45).setAlpha(0)
    this.tweens.add({ targets: t, alpha: 1, y: 106, duration: 200 })
    this.time.delayedCall(1900, () => this.tweens.add({ targets: t, alpha: 0, duration: 400, onComplete: () => t.destroy() }))
  }

  private flashText(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '12px', color: css(color) }).setOrigin(0.5).setDepth(45)
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 900, onComplete: () => t.destroy() })
  }

  // ============================================================= test hooks (headless verification)
  // Dismiss the intro and begin play.
  public beginForTest(): void {
    this.proceed?.()
  }

  // Form one bridge: nearest free T-cell to nearest un-engaged CD20+ lymphoma cell (ignores range for
  // determinism). Returns true if a synapse was formed.
  public bridgeOneForTest(): boolean {
    if (this.phase !== 'playing') return false
    const t = this.tcells.find((c) => !c.busy)
    if (!t) return false
    let best = Infinity
    let target: Blast | null = null
    for (const b of this.blasts) {
      if (!b.alive || !b.cd19 || b.engaged) continue
      const d = Phaser.Math.Distance.Between(t.x, t.y, b.x, b.y)
      if (d < best) {
        best = d
        target = b
      }
    }
    if (!target) return false
    this.formBridge(t, target)
    return true
  }

  // Open as many concurrent synapses as possible (drives the CRS lose path fast in a headless run).
  public spamBridgesForTest(): number {
    let n = 0
    while (this.bridgeOneForTest()) n++
    return n
  }

  // Push the CRS/neurotox meter directly (headless CRS-lose driver). Resolves the outcome
  // immediately so a test doesn't race the per-frame baseline decay.
  public pushCrsForTest(amt: number): void {
    this.crs = Phaser.Math.Clamp(this.crs + amt, 0, CRS_MAX)
    if (this.phase === 'playing') this.checkWinLose()
  }

  // Instantly lyse every CD20+ lymphoma cell → drives the win check.
  public clearBlastsForTest(): void {
    for (const b of [...this.blasts]) if (b.alive && b.cd19) this.lyseBlast(b)
    this.checkWinLose()
  }
}
