import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { CASE1_ID, patient, briefing, MECHANISM_CARDS, drugName, type Beat } from '../data/case1'
import { Button, panel, paragraph, label } from '../ui/widgets'
import { SlideViewer } from '../systems/SlideViewer'
import { GeneScape } from '../systems/GeneScape'
import { BindingFit } from '../systems/BindingFit'

// Tumor Board briefing (design doc §6 Beat 1), now driven by a viewport + narration. Each beat
// swaps the left viewport between real annotated histology (SlideViewer) and the genetics
// schematic (GeneScape): tissue → protein → gene → treatment. Confirming the mAb unlocks Patient
// Room 1 and the mAb Mechanism Card.

const VX = 36
const VY = 76
const VW = 456
const VH = 380
const RX = 512
const RW = 412

export default class TumorBoard extends Phaser.Scene {
  private step = 0
  private beats!: Beat[]
  private slide!: SlideViewer
  private genes!: GeneScape
  private binding!: BindingFit
  private titleTxt!: Phaser.GameObjects.Text
  private bodyTxt!: Phaser.GameObjects.Text
  private explainTxt!: Phaser.GameObjects.Text
  private nextBtn!: Button
  private dots: Phaser.GameObjects.Arc[] = []
  private choiceGroup: Phaser.GameObjects.GameObject[] = []

  constructor() {
    super('TumorBoard')
  }

  create(): void {
    this.step = 0
    this.dots = []
    this.choiceGroup = []
    this.beats = briefing(State.difficulty)
    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)

    label(this, GAME_W / 2, 30, 'TUMOR BOARD', 22, PAL.scrub)
    label(this, GAME_W / 2, 54, 'Case 1 — reading the slides before we choose a weapon', 13, PAL.muted)

    // viewport (all occupy the same rect; only one shows content per beat)
    this.slide = new SlideViewer(this, VX, VY, VW, VH)
    this.genes = new GeneScape(this, VX, VY, VW, VH)
    this.binding = new BindingFit(this, VX, VY, VW, VH)

    this.buildPatientCard()
    this.buildNarration()

    new Button(this, {
      x: 108,
      y: GAME_H - 30,
      w: 150,
      h: 40,
      label: '‹ Back to ward',
      color: PAL.panel,
      onClick: () => this.leave(false),
    })

    this.renderStep()
  }

  private buildPatientCard(): void {
    panel(this, RX + RW / 2, VY + 46, RW, 92)
    label(this, RX + 16, VY + 14, patient.name, 19, PAL.cream, 0)
    label(this, RX + 16, VY + 38, `Age ${patient.age}`, 13, PAL.muted, 0)
    paragraph(this, RX + 130, VY + 12, patient.blurb, RW - 148, 12, PAL.muted)
  }

  private buildNarration(): void {
    const ny = 180
    const nh = 276
    panel(this, RX + RW / 2, ny + nh / 2, RW, nh)
    this.titleTxt = this.add.text(RX + 22, ny + 20, '', { fontFamily: FONT, fontSize: '20px', color: css(PAL.antigen) })
    this.bodyTxt = this.add.text(RX + 22, ny + 58, '', {
      fontFamily: FONT,
      fontSize: '16px',
      color: css(PAL.cream),
      wordWrap: { width: RW - 44 },
      lineSpacing: 7,
    })
    this.explainTxt = this.add.text(RX + 22, ny + 160, '', {
      fontFamily: FONT,
      fontSize: '13px',
      color: css(PAL.muted),
      fontStyle: 'italic',
      wordWrap: { width: RW - 44 },
      lineSpacing: 4,
    })
    this.nextBtn = new Button(this, {
      x: RX + RW - 96,
      y: ny + nh - 30,
      w: 150,
      h: 42,
      label: 'Next ›',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => this.advance(),
    })
    for (let i = 0; i < this.beats.length; i++) {
      this.dots.push(this.add.circle(RX + 24 + i * 18, ny + nh - 22, 5, PAL.line))
    }
  }

  private renderStep(): void {
    const beat = this.beats[this.step]
    this.titleTxt.setText(`${this.step + 1}. ${beat.title}`)
    this.bodyTxt.setText(beat.body)
    this.dots.forEach((d, i) => d.setFillStyle(i <= this.step ? PAL.antigen : PAL.line))

    // drive the viewport
    if (beat.visual.kind === 'slide') {
      this.genes.hide()
      this.binding.hide()
      this.slide.show(beat.visual)
    } else if (beat.visual.kind === 'genes') {
      this.slide.hide()
      this.binding.hide()
      this.genes.render(beat.visual.alteration)
    } else {
      this.slide.hide()
      this.genes.hide()
      this.binding.render()
    }

    const last = this.step === this.beats.length - 1
    // plain-language explainer under the body (hidden on the choice beat, where the buttons sit)
    if (beat.explain && !last) {
      this.explainTxt.setText(beat.explain).setVisible(true)
      this.explainTxt.setPosition(RX + 22, this.bodyTxt.y + this.bodyTxt.height + 12)
    } else {
      this.explainTxt.setVisible(false)
    }

    this.nextBtn.setVisible(!last)
    if (last) this.showChoice()
  }

  private advance(): void {
    if (this.step < this.beats.length - 1) {
      this.step++
      this.renderStep()
    }
  }

  private showChoice(): void {
    this.dots.forEach((d) => d.setVisible(false)) // reclaim the bottom of the panel for the choice
    const cx = RX + RW / 2
    const heading = label(this, cx, 352, 'Choose first-line therapy:', 15, PAL.muted)
    const mab = drugName(State.difficulty, 'HER2 antibody (mAb)', 'Trastuzumab (mAb)')
    const go = new Button(this, {
      x: cx,
      y: 392,
      w: RW - 40,
      h: 46,
      label: `▶ Start ${mab}`,
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.choose(),
    })
    const foil = new Button(this, {
      x: cx,
      y: 436,
      w: RW - 40,
      h: 32,
      label: 'Broad chemo — why not here?',
      color: PAL.panel,
      onClick: () =>
        this.hint(
          'Chemo hits every dividing cell, healthy ones included. HER2 3+ gives us a precise target — lead with the antibody.',
        ),
    })
    this.choiceGroup.push(heading, go, foil)
  }

  private hint(text: string): void {
    const t = this.add.container(GAME_W / 2, GAME_H - 70).setDepth(40)
    const bg = this.add.rectangle(0, 0, 660, 50, PAL.ink, 0.97).setStrokeStyle(1, PAL.warn)
    const txt = paragraph(this, -312, -18, text, 620, 13, PAL.cream)
    t.add([bg, txt])
    this.time.delayedCall(4600, () => t.destroy())
  }

  private choose(): void {
    const c = State.case(CASE1_ID)
    c.briefingDone = true
    State.save()
    const fresh = State.unlockCodex('mab_adcc')
    this.registry.set('hubFlash', 'Patient Room 1 unlocked — treat Dana with the antibody.')
    if (fresh) this.showCardThenLeave(MECHANISM_CARDS.mab_adcc)
    else this.leave(true)
  }

  private showCardThenLeave(card: { title: string; body: string }): void {
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.72).setOrigin(0).setDepth(50).setInteractive()
    const cw = 560
    const ch = 320
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, cw, ch, PAL.panel).setStrokeStyle(2, PAL.antigen)
    const tag = this.add.text(0, -ch / 2 + 24, 'MECHANISM CARD UNLOCKED', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -ch / 2 + 54, card.title, { fontFamily: FONT, fontSize: '22px', color: css(PAL.cream) }).setOrigin(0.5)
    const body = this.add
      .text(0, -ch / 2 + 90, card.body, {
        fontFamily: FONT,
        fontSize: '15px',
        color: css(PAL.cream),
        wordWrap: { width: cw - 56 },
        lineSpacing: 6,
      })
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + ch / 2 - 12,
      w: 200,
      h: 44,
      label: 'Got it →',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => this.leave(true),
    }).setDepth(52)
  }

  private leave(done: boolean): void {
    this.cameras.main.fadeOut(180, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => {
      if (!done) this.registry.remove('hubFlash')
      this.scene.start('Hub')
    })
  }
}
