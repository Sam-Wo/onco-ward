import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { Dialog, NO_PORTRAIT } from '../systems/dialog'
import { Audio } from '../systems/audio'
import { type LaunchData } from '../systems/practice'
import { t } from '../i18n'

// Case 2 narrative BRIDGE: CAR-T (Act 1, CarTRoom) → RelapseRoom → BiTE (Act 2, BiteRoom).
// Milo's B-ALL relapsed after CAR-T, but the blasts still carry CD19 - this is LOSS OF CAR-T
// PERSISTENCE, not antigen escape. So a CD19 engager (blinatumomab) is still the right move.
// The scene: (1) a short clonal-evolution animation in the marrow, (2) relapse dialogue,
// (3) a switch decision (blina = correct; CD22 = soft-correct trap), then (4) launches BiteRoom.

// ---- Marrow-field geometry (the animation panel) ----
const FX = 120
const FY = 110
const FW = 720
const FH = 250
const FMARGIN = 46 // keeps cells clear of the panel edge

export default class RelapseRoom extends Phaser.Scene {
  // ---- public test hooks read these ----
  public decisionShown = false
  public trapShown = false
  public proceeding = false

  private launch: LaunchData = {}

  private carTs: Phaser.GameObjects.Container[] = []
  private blasts: Phaser.GameObjects.Container[] = []
  private occupied: { x: number; y: number }[] = []
  private timers: Phaser.Time.TimerEvent[] = []

  private carTFaded = false
  private regrown = false

  private fieldCaption!: Phaser.GameObjects.Text
  private blinaBtn?: Button
  private cd22Btn?: Button

  constructor() {
    super('RelapseRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}

    // reset (scenes are reused across restarts)
    this.decisionShown = false
    this.trapShown = false
    this.proceeding = false
    this.carTs = []
    this.blasts = []
    this.occupied = []
    this.timers = []
    this.carTFaded = false
    this.regrown = false
    this.blinaBtn = undefined
    this.cd22Btn = undefined

    this.cameras.main.fadeIn(200, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    // header
    label(this, GAME_W / 2, 30, t('relapse.title'), 18, PAL.tumor)
    label(this, GAME_W / 2, 52, t('relapse.subtitle'), 12, PAL.muted)

    // marrow-field panel + its caption line
    this.add.rectangle(FX, FY, FW, FH, PAL.panel, 0.5).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.fieldCaption = label(this, FX, FY + FH + 6, t('relapse.cap1'), 13, PAL.muted, 0)

    // ---- t=0: remission - a few CAR-T patrol an almost-empty marrow, 2 residual CD19+ blasts ----
    const carTPts = this.scatter(4, 96)
    for (const p of carTPts) this.spawnCarT(p.x, p.y)
    const residualPts = this.scatter(2, 84)
    for (const p of residualPts) this.spawnBlast(p.x, p.y, false)

    // ---- scripted timeline (all timers owned + cancellable) ----
    this.timers.push(this.time.delayedCall(1800, () => this.fadeCarT(true)))
    this.timers.push(this.time.delayedCall(3400, () => this.regrow(true)))
    this.timers.push(this.time.delayedCall(5200, () => this.runDialogue()))
  }

  // ============================================================= cells
  private spawnCarT(x: number, y: number): void {
    const cont = this.add.container(x, y)
    const body = this.add.circle(0, 0, 12, PAL.nk)
    // two CAR receptor prongs on the rim - cyan tips (targeting CD19)
    const stalkL = this.add.rectangle(-4, -13, 2, 7, PAL.cream).setOrigin(0.5)
    const tipL = this.add.circle(-4, -16, 2.5, PAL.antigen)
    const stalkR = this.add.rectangle(4, -13, 2, 7, PAL.cream).setOrigin(0.5)
    const tipR = this.add.circle(4, -16, 2.5, PAL.antigen)
    cont.add([body, stalkL, tipL, stalkR, tipR])
    this.drift(cont)
    this.carTs.push(cont)
    this.occupied.push({ x, y })
  }

  private spawnBlast(x: number, y: number, animateIn: boolean): void {
    const cont = this.add.container(x, y)
    const body = this.add.circle(0, 0, 11, PAL.tumor)
    // CD19 pip on the upper-right rim (angle ≈ -45°) - the retained antigen, kept clearly visible
    const pip = this.add.circle(7.8, -7.8, 4, PAL.antigen)
    cont.add([body, pip])
    if (animateIn) {
      cont.setScale(0)
      this.tweens.add({ targets: cont, scale: 1, duration: 360, ease: 'Back.out' })
    }
    this.drift(cont)
    this.blasts.push(cont)
    this.occupied.push({ x, y })
  }

  // a gentle, endless yoyo wobble so the field feels alive
  private drift(cont: Phaser.GameObjects.Container): void {
    this.tweens.add({
      targets: cont,
      x: cont.x + Phaser.Math.FloatBetween(-7, 7),
      y: cont.y + Phaser.Math.FloatBetween(-7, 7),
      duration: Phaser.Math.Between(1400, 2200),
      delay: Phaser.Math.Between(0, 400),
      yoyo: true,
      repeat: -1,
      ease: 'Sine.inOut',
    })
  }

  // ============================================================= timeline beats
  // Persistence loss - the CAR-T cells fade away.
  private fadeCarT(animated: boolean): void {
    if (this.carTFaded) return
    this.carTFaded = true
    this.fieldCaption.setText(t('relapse.cap2'))
    for (const cont of this.carTs) {
      if (animated) {
        this.tweens.add({
          targets: cont,
          alpha: 0,
          scale: 0.5,
          duration: 1000,
          ease: 'Sine.in',
          onComplete: () => {
            this.tweens.killTweensOf(cont)
            cont.destroy()
          },
        })
      } else {
        this.tweens.killTweensOf(cont)
        cont.destroy()
      }
    }
    this.carTs = []
  }

  // Regrowth - the disease comes back, and the new blasts STILL carry CD19 (antigen retained).
  private regrow(animated: boolean): void {
    if (this.regrown) return
    this.regrown = true
    this.fieldCaption.setText(t('relapse.cap3'))
    const pts = this.scatter(8, 66)
    pts.forEach((p, i) => {
      if (animated) {
        this.timers.push(this.time.delayedCall(i * 120, () => this.spawnBlast(p.x, p.y, true)))
      } else {
        this.spawnBlast(p.x, p.y, false)
      }
    })
  }

  private runDialogue(): void {
    Audio.theme({ loop: true }) // the relapse lands - the leitmotif under Milo's news
    new Dialog(this).run(
      [
        { text: t('relapse.overnight'), portrait: NO_PORTRAIT }, // narration time-skip, no face
        { name: 'Milo T.', text: t('relapse.milo1') },
        { name: 'Milo T.', text: t('relapse.milo1b') },
        { name: t('story.you'), text: t('relapse.clin1'), portrait: NO_PORTRAIT }, // your own voice, faceless
        { name: t('story.you'), text: t('relapse.clin1b'), portrait: NO_PORTRAIT },
        { name: 'Milo T.', text: t('relapse.milo2') },
        { name: 'Milo T.', text: t('relapse.milo2b') },
        { name: t('story.you'), text: t('relapse.clin2'), portrait: NO_PORTRAIT },
      ],
      () => this.showDecision(),
      'portrait_milo', // default face for the patient's lines only
    )
  }

  // ============================================================= decision
  private showDecision(): void {
    if (this.decisionShown) return
    this.decisionShown = true

    label(this, GAME_W / 2, 392, t('relapse.prompt'), 16, PAL.cream)

    this.blinaBtn = new Button(this, {
      x: GAME_W / 2 - 170,
      y: 432,
      w: 280,
      h: 48,
      label: t('relapse.blina'),
      color: PAL.antigen,
      textColor: PAL.ink,
      onClick: () => this.chooseBlina(),
    })
    this.cd22Btn = new Button(this, {
      x: GAME_W / 2 + 170,
      y: 432,
      w: 230,
      h: 48,
      label: t('relapse.cd22'),
      color: PAL.panel,
      textColor: PAL.cream,
      onClick: () => this.chooseCd22(),
    })
  }

  // Soft-correct trap: CD22 is for CD19-NEGATIVE relapse. Fire once; leave blina active.
  private chooseCd22(): void {
    if (this.trapShown || this.proceeding) return
    this.trapShown = true
    Audio.sfx('back')
    this.add
      .text(GAME_W / 2, 466, t('relapse.trap'), {
        fontFamily: FONT,
        fontSize: '13px',
        color: css(PAL.warn),
        align: 'center',
        wordWrap: { width: 640 },
        lineSpacing: 4,
      })
      .setOrigin(0.5, 0)
    this.cd22Btn?.setDisabled(true)
  }

  // Correct move: commit to blinatumomab and bridge into BiteRoom (same campaign context).
  private chooseBlina(): void {
    if (this.proceeding) return
    this.proceeding = true
    Audio.stopTheme() // release the leitmotif before the BiTE minigame takes over
    Audio.sfx('confirm')
    label(this, GAME_W / 2, 466, t('relapse.confirm'), 14, PAL.good).setOrigin(0.5, 0)
    this.blinaBtn?.setDisabled(true)
    this.cd22Btn?.setDisabled(true)
    this.cameras.main.fadeOut(240, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('BiteRoom', this.launch))
  }

  // ============================================================= helpers
  // Best-effort spaced scatter across the marrow field, avoiding what's already placed.
  private scatter(n: number, minSep: number): { x: number; y: number }[] {
    const placed = this.occupied.slice()
    const out: { x: number; y: number }[] = []
    for (let i = 0; i < n; i++) {
      let best = { x: FX + FW / 2, y: FY + FH / 2 }
      let bestD = -1
      for (let tries = 0; tries < 24; tries++) {
        const p = {
          x: Phaser.Math.Between(FX + FMARGIN, FX + FW - FMARGIN),
          y: Phaser.Math.Between(FY + FMARGIN, FY + FH - FMARGIN),
        }
        const d = placed.length
          ? Math.min(...placed.map((q) => Phaser.Math.Distance.Between(p.x, p.y, q.x, q.y)))
          : 999
        if (d >= minSep) {
          best = p
          bestD = d
          break
        }
        if (d > bestD) {
          bestD = d
          best = p
        }
      }
      out.push(best)
      placed.push(best)
    }
    return out
  }

  // ============================================================= test hooks (headless verification)
  // Cancel pending scripted timers, settle the field into its regrown state, and show the decision.
  public skipToDecisionForTest(): void {
    for (const tm of this.timers) tm.remove(false)
    this.timers = []
    this.fadeCarT(false)
    this.regrow(false)
    if (!this.decisionShown) this.showDecision()
  }

  public chooseCd22ForTest(): void {
    this.chooseCd22()
  }

  public chooseBlinaForTest(): void {
    this.chooseBlina()
  }
}
