import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { CASE1_ID, MECHANISM_CARDS, patient } from '../data/case1'
import { Button, label } from '../ui/widgets'
import { AsteroidsPilot } from '../systems/AsteroidsPilot'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { Audio } from '../systems/audio'
import { Dialog, DialogLine } from '../systems/dialog'

// Dana's two-act arc (the antibody, then the HER2-low relapse) resolves here with a human beat before
// the clinical notes. Honest register - a durable response she stays watchful over, not a flat cure -
// with the callback to her two kids from her arrival. TODO i18n - hardcoded, like the other new beats.
const DANA_CLOSE: DialogLine[] = [
  { name: 'Dana R.', text: '“You switched the drug the moment the first one stopped holding it back. Nobody explained it to me half so plainly.”', portrait: 'portrait_dana' },
  {
    name: 'Dana R.',
    text: '“Best scan yet, you said. I’ll still be here for every check - I’m not taking chances, not with two at home. But tonight I get to tell them their mum’s doing alright.”',
    portrait: 'portrait_dana',
  },
]

// Treatment Room 2 - the ADC minigame (design doc §6 Beats 3–5). Opens on the RESISTANCE beat:
// the antibody knocked back the bulk, but HER2-low clones survived and regrew, so the tumor is
// now a heterogeneous mix. Mechanism = mechanic:
//   • The ADC still binds HER2 - so it only latches onto HER2-HIGH cells (low cells have too little).
//   • "Release payload": bound cells internalise → lysosomal cleavage → a cytotoxic payload bursts
//     with a BYSTANDER splash radius that also kills adjacent HER2-LOW cells the antibody couldn't
//     touch. That splash is the whole reason an ADC beats a bare antibody against a mixed tumor.

type PipType = 'her2' | 'decoyA' | 'decoyB'

interface Pip {
  type: PipType
  x: number
  y: number
  sprite: Phaser.GameObjects.Image
  bound: boolean
  cell: Cell
  adcIcon?: Phaser.GameObjects.Image // bound conjugate + payload, cleaned up when the cell dies
  payloadDot?: Phaser.GameObjects.Arc
}

interface Cell {
  i: number
  x: number
  y: number
  her2: 'high' | 'low'
  blob: Phaser.GameObjects.Image
  ring: Phaser.GameObjects.Arc
  pips: Pip[]
  bound: boolean
  alive: boolean
  internalized: boolean
}

const PIP_COLOR: Record<PipType, number> = { her2: PAL.antigen, decoyA: PAL.decoyA, decoyB: PAL.decoyB }
const BYSTANDER_R = 155

export default class AdcRoom extends Phaser.Scene {
  private cells: Cell[] = []
  private pips: Pip[] = []
  private total = 12
  private target = 11 // near-complete response - the ADC resolves the heterogeneity
  private killed = 0
  private boundCount = 0
  private playing = false // gated until the player deploys the ADC (after the resistance intro)
  private done = false
  private meterFill!: Phaser.GameObjects.Rectangle
  private counter!: Phaser.GameObjects.Text
  private releaseBtn!: Button

  // Asteroids-style keyboard pilot: fly + fire the ADC. Mouse drag still works.
  private pilot!: AsteroidsPilot
  private keyRelease!: Phaser.Input.Keyboard.Key
  private tokenHome: { x: number; y: number }[] = []
  private launch: LaunchData = {}

  constructor() {
    super('AdcRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    addExitHatch(this, this.launch)
    this.cells = []
    this.pips = []
    this.killed = 0
    this.boundCount = 0
    this.playing = false
    this.done = false

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 26, 'PATIENT ROOM 1 - ANTIBODY-DRUG CONJUGATE', 18, PAL.scrub)
    label(this, GAME_W / 2, 48, 'T-DXd: bind HER2-high cells, then release the payload - the splash hits HER2-low neighbors.', 12, PAL.muted)

    this.buildMeter()
    this.buildCluster()
    this.buildTray()
    this.setupDragging()
    this.setupKeyboard()
    // Campaign entry now comes through the narrated RebiopsyRoom bridge (which already told the HER2-low
    // resistance story and unlocked the card), so skip the room's own intro and start playing. Standalone
    // launches (Library simulator / #hash practice) still show the self-contained intro.
    if (this.launch.fromBridge) this.playing = true
    else this.showResistanceIntro()
  }

  // ---- HUD ----
  private buildMeter(): void {
    const x = 40
    const y = 70
    const w = GAME_W - 80
    this.add.rectangle(x, y, w, 14, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.add.rectangle(x + w * (this.target / this.total), y - 3, 2, 20, PAL.cream).setOrigin(0)
    this.meterFill = this.add.rectangle(x, y, 0, 14, PAL.good).setOrigin(0)
    this.counter = this.add.text(x, y + 20, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) }).setOrigin(0, 0)
    this.add
      .text(GAME_W / 2, y + 40, 'Bright cells = HER2-high (bindable) · dim cells = HER2-low (only the payload splash reaches them)', {
        fontFamily: FONT,
        fontSize: '12px',
        color: css(PAL.muted),
      })
      .setOrigin(0.5, 0)
    this.updateHud()
  }

  private updateHud(): void {
    const w = GAME_W - 80
    this.meterFill.width = w * (this.killed / this.total)
    this.counter.setText(`Cleared ${this.killed}/${this.total}   ·   ADC bound & armed: ${this.boundCount}   ·   response at ${this.target}`)
  }

  // ---- Heterogeneous cluster: checkerboard of HER2-high / HER2-low so every low sits next to a high ----
  private buildCluster(): void {
    const ox = [-210, -70, 70, 210]
    const oy = [-105, 0, 105]
    let i = 0
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        const high = (r + c) % 2 === 0
        const x = GAME_W / 2 + ox[c] + Phaser.Math.Between(-8, 8)
        const y = 292 + oy[r] + Phaser.Math.Between(-8, 8)
        this.makeCell(i++, x, y, high ? 'high' : 'low')
      }
    }
  }

  private makeCell(i: number, x: number, y: number, her2: 'high' | 'low'): void {
    const ring = this.add.circle(x, y, her2 === 'high' ? 30 : 26).setStrokeStyle(3, PAL.antigen, 0).setDepth(2)
    const blob = this.add
      .image(x, y, 'blob')
      .setDisplaySize(her2 === 'high' ? 52 : 42, her2 === 'high' ? 52 : 42)
      .setTint(her2 === 'high' ? PAL.tumor : PAL.tumorLo)
      .setAlpha(her2 === 'high' ? 1 : 0.9)
      .setDepth(3)
    this.tweens.add({ targets: blob, scale: blob.scale * 1.04, duration: 1400 + i * 50, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    const cell: Cell = { i, x, y, her2, blob, ring, pips: [], bound: false, alive: true, internalized: false }

    if (her2 === 'high') {
      const types: PipType[] = Phaser.Utils.Array.Shuffle(['her2', 'decoyA', 'decoyB'])
      const a0 = Phaser.Math.Between(0, 360)
      types.forEach((type, k) => {
        const ang = Phaser.Math.DegToRad(a0 + k * 120)
        const px = x + Math.cos(ang) * 30
        const py = y + Math.sin(ang) * 30
        const sprite = this.add.image(px, py, 'pip').setDisplaySize(15, 15).setTint(PIP_COLOR[type]).setDepth(4)
        if (type === 'her2') this.tweens.add({ targets: sprite, alpha: 0.5, duration: 700, yoyo: true, repeat: -1 })
        const pip: Pip = { type, x: px, y: py, sprite, bound: false, cell }
        cell.pips.push(pip)
        this.pips.push(pip)
      })
    } else {
      // a single faint HER2 pip - visibly there, but too little to bind (teaches the escape)
      const ang = Phaser.Math.DegToRad(Phaser.Math.Between(0, 360))
      const px = x + Math.cos(ang) * 26
      const py = y + Math.sin(ang) * 26
      const sprite = this.add.image(px, py, 'pip').setDisplaySize(9, 9).setTint(PAL.antigen).setAlpha(0.45).setDepth(4)
      const pip: Pip = { type: 'her2', x: px, y: py, sprite, bound: false, cell }
      cell.pips.push(pip)
      this.pips.push(pip)
    }
    this.cells.push(cell)
  }

  // ---- ADC tray ----
  private buildTray(): void {
    const y = GAME_H - 44
    label(this, 84, y - 34, 'T-DXd', 13, PAL.antibody)
    label(this, 84, y - 18, 'drag →', 12, PAL.muted)
    for (let k = 0; k < 4; k++) {
      const x = 140 + k * 46
      this.tokenHome.push({ x, y })
      this.makeToken(x, y)
    }
  }

  private makeToken(x: number, y: number): void {
    const t = this.add.image(x, y, 'antibody').setDisplaySize(34, 34).setTint(PAL.antibody).setDepth(20)
    // payload warhead on the conjugate
    const dot = this.add.circle(x + 9, y + 9, 3.5, PAL.bad).setDepth(21)
    const cont = this.add.container(0, 0, [t, dot]).setDepth(20)
    void cont
    t.setInteractive({ draggable: true, useHandCursor: true })
    t.setData('home', { x, y })
    t.setData('payload', dot)
  }

  private setupDragging(): void {
    this.input.on('dragstart', (_p: Phaser.Input.Pointer, o: Phaser.GameObjects.Image) => o.setDepth(40).setScale(o.scale * 1.15))
    this.input.on('drag', (_p: Phaser.Input.Pointer, o: Phaser.GameObjects.Image, dx: number, dy: number) => {
      o.setPosition(dx, dy)
      const dot = o.getData('payload') as Phaser.GameObjects.Arc
      if (dot) dot.setPosition(dx + 9, dy + 9)
    })
    this.input.on('dragend', (_p: Phaser.Input.Pointer, o: Phaser.GameObjects.Image) => this.resolveDrop(o))

    this.releaseBtn = new Button(this, {
      x: GAME_W - 150,
      y: GAME_H - 44,
      w: 260,
      h: 52,
      label: 'Release payload',
      color: PAL.bad,
      textColor: PAL.cream,
      disabled: true,
      onClick: () => this.releasePayload(),
    })
    this.releaseBtn.setDepth(20)
  }

  private setupKeyboard(): void {
    const bounds = { x: 20, y: 92, w: GAME_W - 40, h: GAME_H - 92 - 66 }
    this.pilot = new AsteroidsPilot(
      this,
      bounds,
      {
        getTargets: () => this.pips.filter((p) => p.cell.alive).map((p) => ({ x: p.x, y: p.y, pip: p })),
        onHit: (pip) => this.applyToPip(pip as Pip),
      },
      undefined,
      'dock',
    )
    this.keyRelease = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER)
    label(this, GAME_W / 2, GAME_H - 12, 'Mouse: drag ADC   ·   Keyboard: ◄ ► rotate · ▲ thrust · dock onto a HER2-high cell · Enter release payload', 12, PAL.muted)
  }

  update(_t: number, delta: number): void {
    if (!this.pilot) return
    this.pilot.enabled = this.playing && !this.done
    this.pilot.update(delta / 1000)
    if (Phaser.Input.Keyboard.JustDown(this.keyRelease) && this.boundCount > 0) this.releasePayload()
  }

  private resolveDrop(token: Phaser.GameObjects.Image): void {
    const home = token.getData('home') as { x: number; y: number }
    const dot = token.getData('payload') as Phaser.GameObjects.Arc
    let near: Pip | null = null
    let best = 30
    for (const p of this.pips) {
      if (!p.cell.alive) continue
      const d = Phaser.Math.Distance.Between(token.x, token.y, p.x, p.y)
      if (d < best) {
        best = d
        near = p
      }
    }
    if (near) this.applyToPip(near)
    this.tweens.add({ targets: token, x: home.x, y: home.y, duration: 200, ease: 'Back.out' })
    token.setDisplaySize(34, 34).setDepth(20)
    if (dot) this.tweens.add({ targets: dot, x: home.x + 9, y: home.y + 9, duration: 200, ease: 'Back.out' })
  }

  private applyToPip(pip: Pip): boolean {
    if (!this.playing || this.done) return false
    const cell = pip.cell
    if (pip.type === 'her2' && cell.her2 === 'high' && !pip.bound) {
      this.bind(pip)
      this.flashText(pip.x, pip.y - 24, 'ADC bound ✓', PAL.good)
      return true
    }
    if (pip.type === 'her2' && cell.her2 === 'low') {
      this.flashText(cell.x, cell.y - 30, 'too little HER2 to bind', PAL.warn)
      this.tweens.add({ targets: pip.sprite, x: pip.x + 3, duration: 40, yoyo: true, repeat: 3 })
      return false
    }
    if (pip.bound) {
      this.flashText(pip.x, pip.y - 24, 'already bound', PAL.muted)
      return false
    }
    this.flashText(pip.x, pip.y - 24, '✗ not HER2', PAL.warn)
    this.tweens.add({ targets: pip.sprite, x: pip.x + 4, duration: 40, yoyo: true, repeat: 3 })
    return false
  }

  private bind(pip: Pip): void {
    pip.bound = true
    Audio.sfx('bind')
    this.tweens.killTweensOf(pip.sprite)
    pip.sprite.setAlpha(1).setDisplaySize(17, 17)
    const ab = this.add.image(pip.x, pip.y, 'antibody').setDisplaySize(20, 20).setTint(PAL.antibody).setDepth(5)
    pip.adcIcon = ab
    pip.payloadDot = this.add.circle(pip.x + 6, pip.y + 6, 3, PAL.bad).setDepth(6) // payload rides along
    this.tweens.add({ targets: ab, scale: ab.scale * 1.2, duration: 120, yoyo: true })
    const cell = pip.cell
    if (!cell.bound) {
      cell.bound = true
      this.boundCount++
      cell.ring.setStrokeStyle(3, PAL.bad, 0.9)
      this.tweens.add({ targets: cell.ring, scale: { from: 1.15, to: 1 }, duration: 220, ease: 'Back.out' })
    }
    this.releaseBtn.setDisabled(this.boundCount === 0)
    this.updateHud()
  }

  // ---- Stage 2: internalise → cleave → payload burst (+ bystander splash) ----
  private releasePayload(): void {
    const armed = this.cells.filter((c) => c.alive && c.bound && !c.internalized)
    if (armed.length === 0) return
    this.releaseBtn.setDisabled(true)
    // Paced slowly and one cell at a time so a non-specialist can follow the whole ADC mechanism:
    // conjugate is internalised → (beat) → the cytotoxic payload bursts and its splash reaches the
    // HER2-low neighbors the antibody could never bind. A 300ms blur hid exactly the payoff step.
    armed.forEach((cell, k) => {
      cell.internalized = true
      this.boundCount = Math.max(0, this.boundCount - 1)
      // internalisation: the conjugate is drawn into the cell, a clear beat, then the payload bursts
      this.tweens.add({ targets: cell.blob, scale: cell.blob.scale * 0.82, duration: 480, delay: k * 480, yoyo: true })
      this.time.delayedCall(k * 480 + 820, () => this.burst(cell))
    })
    this.updateHud()
  }

  private burst(cell: Cell): void {
    if (!cell.alive) return
    this.flashText(cell.x, cell.y - 30, 'payload released', PAL.bad)
    // expanding cytotoxic splash - slow enough to see it sweep out over the neighbors
    const ring = this.add.circle(cell.x, cell.y, 4).setStrokeStyle(3, PAL.bad, 0.9).setDepth(6)
    this.tweens.add({ targets: ring, radius: BYSTANDER_R, alpha: 0, duration: 950, ease: 'Cubic.out', onComplete: () => ring.destroy() })
    const burst = this.add.particles(cell.x, cell.y, 'spark', {
      speed: { min: 50, max: 190 },
      lifespan: 480,
      scale: { start: 1, end: 0 },
      quantity: 16,
      tint: PAL.bad,
      blendMode: 'ADD',
      emitting: false,
    })
    burst.explode(16)
    this.time.delayedCall(560, () => burst.destroy())

    this.killCell(cell, 'payload')

    // bystander: HER2-low cells within the splash die too - the payoff the antibody couldn't deliver
    for (const other of this.cells) {
      if (!other.alive || other.her2 !== 'low') continue
      if (Phaser.Math.Distance.Between(cell.x, cell.y, other.x, other.y) <= BYSTANDER_R) {
        // wait for the splash to visibly reach the neighbor before it dies (sequenced, not simultaneous)
        this.time.delayedCall(700, () => {
          if (other.alive) {
            this.flashText(other.x, other.y - 26, 'bystander ✓', PAL.bad)
            this.killCell(other, 'bystander')
          }
        })
      }
    }
  }

  private killCell(cell: Cell, _reason: 'payload' | 'bystander'): void {
    if (!cell.alive) return
    cell.alive = false
    Audio.sfx('lyse')
    this.tweens.add({
      targets: [cell.blob, cell.ring],
      scale: 0,
      alpha: 0,
      duration: 460,
      ease: 'Back.in',
      onComplete: () =>
        cell.pips.forEach((p) => {
          p.sprite.destroy()
          p.adcIcon?.destroy()
          p.payloadDot?.destroy()
        }),
    })
    this.killed++
    this.updateHud()
    if (this.killed >= this.target && !this.done) this.time.delayedCall(450, () => this.win())
  }

  // ---- Resistance intro (design doc §6 Beat 3) ----
  private showResistanceIntro(): void {
    const scrim = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(50).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, 620, 320, PAL.panel).setStrokeStyle(2, PAL.warn)
    const tag = this.add.text(0, -140, 'RESISTANCE', { fontFamily: FONT, fontSize: '13px', color: css(PAL.warn) }).setOrigin(0.5)
    const title = this.add.text(0, -112, 'HER2 heterogeneity & target loss', { fontFamily: FONT, fontSize: '22px', color: css(PAL.cream) }).setOrigin(0.5)
    const fresh = State.unlockCodex('antigen_heterogeneity')
    const body = this.add
      .text(
        0,
        -78,
        `Trastuzumab cleared the HER2-high bulk - but ${patient.name}'s tumor regrew from clones that make ` +
          `little HER2. It's now a MIX: some cells still HER2-high, many HER2-low. A bare antibody can't ` +
          `see the low ones.\n\nSwitch weapon - same HER2 target, different delivery: an antibody-drug ` +
          `conjugate (T-DXd). It binds the HER2-high cells, then releases a payload whose splash also ` +
          `kills the HER2-low neighbors.${fresh ? '\n\n★ Mechanism Card unlocked: ' + MECHANISM_CARDS.antigen_heterogeneity.title : ''}`,
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 560 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    let deployBtn: Button
    deployBtn = new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 128,
      w: 260,
      h: 46,
      label: '▶ Deploy T-DXd (ADC)',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => {
        scrim.destroy()
        cont.destroy()
        deployBtn.destroy() // the button lives outside `cont`, so remove it explicitly
        this.playing = true
      },
    })
    deployBtn.setDepth(52)
  }

  // ---- Win / epilogue (design doc §6 Beat 5: Tumor Board Notes) ----
  private win(): void {
    if (this.done) return
    this.done = true
    Audio.sfx('win')
    if (!isPractice(this.launch)) {
      const c = State.case(CASE1_ID)
      if (!c.roomsCleared.includes('adc')) c.roomsCleared.push('adc')
      c.complete = true
      c.survivors = this.cells.filter((x) => x.alive).length
      State.save()
      // Dana's two-act arc gets its human resolution before the clinical notes (campaign run only).
      new Dialog(this).run(DANA_CLOSE, () => this.showNotes(), 'portrait_dana')
      return
    }
    this.showNotes()
  }

  private showNotes(): void {
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.75).setOrigin(0).setDepth(60).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(61)
    const bg = this.add.rectangle(0, 0, 640, 330, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -142, 'TUMOR BOARD NOTES', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -114, 'Case 1 complete - durable response', { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -80,
        'Trastuzumab reduced the tumor burden but antigen-low clones persisted and regrew. ' +
          "The ADC's bystander payload reached those HER2-low cells the antibody alone could not - clearing the heterogeneous population.\n\n" +
          'Real-world grounding: HER2+ breast-cancer patients who progress on trastuzumab-based regimens are often moved to ' +
          'T-DXd (trastuzumab deruxtecan) - partly for exactly this bystander effect against heterogeneous, HER2-low disease.',
        { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), align: 'center', wordWrap: { width: 580 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + 132,
      w: 240,
      h: 46,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'Case 1 complete - T-DXd cleared the heterogeneous tumor. ✓'),
    }).setDepth(62)
  }

  private flashText(x: number, y: number, text: string, color: number): void {
    const t = this.add.text(x, y, text, { fontFamily: FONT, fontSize: '14px', color: css(color) }).setOrigin(0.5).setDepth(45)
    this.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 750, onComplete: () => t.destroy() })
  }
}
