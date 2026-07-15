import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { Dialog, NO_PORTRAIT } from '../systems/dialog'
import { Audio } from '../systems/audio'
import { State } from '../state/GameState'
import { type LaunchData } from '../systems/practice'
import { t } from '../i18n'

// Case 1 narrative BRIDGE: mAb (Act 1, MabRoom) → RebiopsyRoom → ADC (Act 2, AdcRoom). Days after
// trastuzumab cleared the HER2-high bulk, Dana's tumour regrew from HER2-LOW clones - heterogeneity
// and target loss, not total escape. The target's still there, just too sparse for a bare antibody;
// the answer is the SAME HER2 homing with a payload that splashes onto the low-HER2 neighbours (an
// ADC, T-DXd). Structure mirrors RelapseRoom: (1) a clonal-evolution animation in the tumour field,
// (2) rebiopsy dialogue with Dana, (3) a switch decision (ADC = correct; keep-antibody = soft trap),
// then (4) launches AdcRoom with fromBridge so it skips its own resistance intro.

// ---- Tumour-field geometry (the animation panel) ----
const FX = 120
const FY = 110
const FW = 720
const FH = 250
const FMARGIN = 46

export default class RebiopsyRoom extends Phaser.Scene {
  // ---- public test hooks read these ----
  public decisionShown = false
  public trapShown = false
  public proceeding = false

  private launch: LaunchData = {}

  private highCells: Phaser.GameObjects.Container[] = []
  private lowCells: Phaser.GameObjects.Container[] = []
  private occupied: { x: number; y: number }[] = []
  private timers: Phaser.Time.TimerEvent[] = []

  private cleared = false
  private regrown = false

  private fieldCaption!: Phaser.GameObjects.Text
  private adcBtn?: Button
  private keepBtn?: Button

  constructor() {
    super('RebiopsyRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}

    // reset (scenes are reused across restarts)
    this.decisionShown = false
    this.trapShown = false
    this.proceeding = false
    this.highCells = []
    this.lowCells = []
    this.occupied = []
    this.timers = []
    this.cleared = false
    this.regrown = false
    this.adcBtn = undefined
    this.keepBtn = undefined

    this.cameras.main.fadeIn(200, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    // header
    label(this, GAME_W / 2, 30, t('rebiopsy.title'), 18, PAL.tumor)
    label(this, GAME_W / 2, 52, t('rebiopsy.subtitle'), 12, PAL.muted)

    // tumour-field panel + its caption line
    this.add.rectangle(FX, FY, FW, FH, PAL.panel, 0.5).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.fieldCaption = label(this, FX, FY + FH + 6, t('rebiopsy.cap1'), 13, PAL.muted, 0)

    // ---- t=0: post-antibody - mostly HER2-high bulk (bright), a couple of HER2-low clones (dim) ----
    for (const p of this.scatter(6, 84)) this.spawnCell(p.x, p.y, 'high', false)
    for (const p of this.scatter(2, 80)) this.spawnCell(p.x, p.y, 'low', false)

    // ---- scripted timeline (all timers owned + cancellable) ----
    this.timers.push(this.time.delayedCall(1800, () => this.clearHigh(true)))
    this.timers.push(this.time.delayedCall(3400, () => this.regrow(true)))
    this.timers.push(this.time.delayedCall(5200, () => this.runDialogue()))
  }

  // ============================================================= cells
  // A tumour cell whose BRIGHTNESS = HER2 level. 'high' = bright magenta body + a dense ring of cyan
  // HER2 receptors; 'low' = dim body + a single faint receptor (little target for a bare antibody).
  private spawnCell(x: number, y: number, level: 'high' | 'low', animateIn: boolean): void {
    const cont = this.add.container(x, y)
    const body = this.add.circle(0, 0, 11, level === 'high' ? PAL.tumor : PAL.tumorLo)
    cont.add(body)
    if (level === 'high') {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2
        cont.add(this.add.circle(Math.cos(a) * 11, Math.sin(a) * 11, 2.6, PAL.antigen))
      }
    } else {
      cont.add(this.add.circle(7.8, -7.8, 2.6, PAL.antigen).setAlpha(0.4))
    }
    if (animateIn) {
      cont.setScale(0)
      this.tweens.add({ targets: cont, scale: 1, duration: 360, ease: 'Back.out' })
    }
    this.drift(cont)
    ;(level === 'high' ? this.highCells : this.lowCells).push(cont)
    this.occupied.push({ x, y })
  }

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
  // Trastuzumab clears the HER2-high bulk (the cells it can grip) - they fade away.
  private clearHigh(animated: boolean): void {
    if (this.cleared) return
    this.cleared = true
    this.fieldCaption.setText(t('rebiopsy.cap2'))
    for (const cont of this.highCells) {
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
    this.highCells = []
  }

  // Regrowth - the tumour comes back from the HER2-LOW clones (dim). Same tumour, far less target.
  private regrow(animated: boolean): void {
    if (this.regrown) return
    this.regrown = true
    this.fieldCaption.setText(t('rebiopsy.cap3'))
    const pts = this.scatter(7, 66)
    pts.forEach((p, i) => {
      if (animated) {
        this.timers.push(this.time.delayedCall(i * 120, () => this.spawnCell(p.x, p.y, 'low', true)))
      } else {
        this.spawnCell(p.x, p.y, 'low', false)
      }
    })
  }

  private runDialogue(): void {
    new Dialog(this).run(
      [
        { text: t('rebiopsy.dayslater'), portrait: NO_PORTRAIT }, // narration time-skip, no face
        { name: 'Dana R.', text: t('rebiopsy.dana1') },
        { name: 'Dana R.', text: t('rebiopsy.dana1b') },
        { name: t('story.you'), text: t('rebiopsy.clin1'), portrait: NO_PORTRAIT }, // your own voice, faceless
        { name: t('story.you'), text: t('rebiopsy.clin1b'), portrait: NO_PORTRAIT },
        { name: 'Dana R.', text: t('rebiopsy.dana2') },
        { name: t('story.you'), text: t('rebiopsy.clin2'), portrait: NO_PORTRAIT },
        { name: 'Dana R.', text: t('rebiopsy.dana2b') },
      ],
      () => this.showDecision(),
      'portrait_dana', // default face for the patient's lines only
    )
  }

  // ============================================================= decision
  private showDecision(): void {
    if (this.decisionShown) return
    this.decisionShown = true

    label(this, GAME_W / 2, 392, t('rebiopsy.prompt'), 16, PAL.cream)

    this.adcBtn = new Button(this, {
      x: GAME_W / 2 - 170,
      y: 432,
      w: 280,
      h: 48,
      label: t('rebiopsy.adc'),
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.chooseAdc(),
    })
    this.keepBtn = new Button(this, {
      x: GAME_W / 2 + 170,
      y: 432,
      w: 250,
      h: 48,
      label: t('rebiopsy.keep'),
      color: PAL.panel,
      textColor: PAL.cream,
      onClick: () => this.chooseKeep(),
    })
  }

  // Soft-correct trap: a bare antibody can't grip HER2-low cells. Fire once; leave the ADC active.
  private chooseKeep(): void {
    if (this.trapShown || this.proceeding) return
    this.trapShown = true
    Audio.sfx('back')
    this.add
      .text(GAME_W / 2, 466, t('rebiopsy.trap'), {
        fontFamily: FONT,
        fontSize: '13px',
        color: css(PAL.warn),
        align: 'center',
        wordWrap: { width: 660 },
        lineSpacing: 4,
      })
      .setOrigin(0.5, 0)
    this.keepBtn?.setDisabled(true)
  }

  // Correct move: switch to the ADC and bridge into AdcRoom (skipping its own intro). Unlock the
  // heterogeneity card here - the narration that earned it lives in this scene now.
  private chooseAdc(): void {
    if (this.proceeding) return
    this.proceeding = true
    Audio.sfx('confirm')
    if (!this.launch.practice) State.unlockCodex('antigen_heterogeneity')
    label(this, GAME_W / 2, 466, t('rebiopsy.confirm'), 14, PAL.good).setOrigin(0.5, 0)
    this.adcBtn?.setDisabled(true)
    this.keepBtn?.setDisabled(true)
    this.cameras.main.fadeOut(240, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('AdcRoom', { ...this.launch, fromBridge: true }))
  }

  // ============================================================= helpers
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
        const d = placed.length ? Math.min(...placed.map((q) => Phaser.Math.Distance.Between(p.x, p.y, q.x, q.y))) : 999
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
  public skipToDecisionForTest(): void {
    for (const tm of this.timers) tm.remove(false)
    this.timers = []
    this.clearHigh(false)
    this.regrow(false)
    if (!this.decisionShown) this.showDecision()
  }

  public chooseKeepForTest(): void {
    this.chooseKeep()
  }

  public chooseAdcForTest(): void {
    this.chooseAdc()
  }
}
