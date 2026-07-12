import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { CASE1_ID, patient, briefing, MECHANISM_CARDS, drugName, type Beat } from '../data/case1'
import { CAMPAIGN, caseById, type CaseDef } from '../data/campaign'
import { Button, panel, paragraph, label } from '../ui/widgets'
import { SlideViewer } from '../systems/SlideViewer'
import { GeneScape } from '../systems/GeneScape'
import { BindingFit } from '../systems/BindingFit'

// Tumor Board — the campaign spine (design doc §6). Entering always presents the current case
// (the first one not yet complete) and routes the player into its treatment room; finishing a
// case brings them back here for the next. Case 1 gets the full histology → genetics → binding
// briefing (SlideViewer / GeneScape / BindingFit); Cases 2–5 get a case-file card that hands off
// to the room, which carries its own mechanism briefing. Reviewing a case marks it briefed, which
// is what unlocks its ward door.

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
    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    label(this, GAME_W / 2, 30, 'TUMOR BOARD', 22, PAL.scrub)

    new Button(this, {
      x: 108,
      y: GAME_H - 30,
      w: 150,
      h: 40,
      label: '‹ Back to ward',
      color: PAL.panel,
      onClick: () => this.leaveToWard(),
    })

    // The active case is the first one not yet complete; present it (or a "done" screen).
    const active = CAMPAIGN.find((cd) => !State.case(cd.id).complete)
    if (!active) {
      this.buildCampaignComplete()
      return
    }
    const prog = State.case(active.id)
    if (!prog.briefingDone) {
      if (active.id === CASE1_ID) this.buildCase1Briefing()
      else this.buildCaseCard(active)
    } else {
      this.buildResumeCard(active)
    }
  }

  // Case 1 — the full beat-driven briefing (histology → genetics → binding → choose the mAb).
  private buildCase1Briefing(): void {
    label(this, GAME_W / 2, 54, 'Case 1 — reading the slides before we choose a weapon', 13, PAL.muted)
    this.beats = briefing(State.difficulty)
    // viewport (all occupy the same rect; only one shows content per beat)
    this.slide = new SlideViewer(this, VX, VY, VW, VH)
    this.genes = new GeneScape(this, VX, VY, VW, VH)
    this.binding = new BindingFit(this, VX, VY, VW, VH)
    this.buildPatientCard()
    this.buildNarration()
    this.renderStep()
  }

  // Cases 2–5 — a case-file card that hands off to the treatment room (which briefs the mechanism).
  private buildCaseCard(def: CaseDef): void {
    label(this, GAME_W / 2, 54, `Case ${def.n} — ${def.title}`, 13, PAL.muted)
    const w = 640
    const h = 300
    const cx = GAME_W / 2
    const cy = 226
    panel(this, cx, cy, w, h)
    const lx = cx - w / 2 + 26
    const top = cy - h / 2
    label(this, lx, top + 26, def.patient, 20, PAL.cream, 0)
    label(this, lx, top + 52, `${def.title}  ·  ${def.modality}`, 13, PAL.muted, 0)
    paragraph(this, lx, top + 84, def.blurb, w - 52, 15, PAL.cream)
    label(this, lx, top + 156, 'IN THE ROOM', 11, PAL.antigen, 0)
    paragraph(this, lx, top + 176, this.mechanismNote(def.id), w - 52, 13, PAL.muted)
    new Button(this, {
      x: cx,
      y: cy + h / 2 - 38,
      w: w - 64,
      h: 48,
      label: `▶ Go to treatment — Room ${def.n}`,
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.startCase(def),
    })
  }

  private startCase(def: CaseDef): void {
    State.case(def.id).briefingDone = true
    State.save()
    this.goToTreatment(this.treatmentScene(def))
  }

  // Re-entering a case that's been briefed but isn't finished yet.
  private buildResumeCard(def: CaseDef): void {
    label(this, GAME_W / 2, 54, `Case ${def.n} — ${def.title}`, 13, PAL.muted)
    const w = 560
    const h = 210
    const cx = GAME_W / 2
    const cy = 220
    panel(this, cx, cy, w, h)
    label(this, cx, cy - 58, `${def.patient} — treatment underway`, 18, PAL.cream)
    const note =
      def.id === CASE1_ID && State.case(CASE1_ID).roomsCleared.includes('mab')
        ? 'HER2-low clones escaped the antibody. Continue in Patient Room 1 and switch to the ADC.'
        : 'You’ve reviewed this case. Head back in and continue the treatment.'
    paragraph(this, cx - w / 2 + 26, cy - 28, note, w - 52, 14, PAL.muted)
    new Button(this, {
      x: cx,
      y: cy + h / 2 - 36,
      w: w - 60,
      h: 46,
      label: `▶ Continue — Room ${def.n}`,
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => this.goToTreatment(this.treatmentScene(def)),
    })
  }

  private buildCampaignComplete(): void {
    label(this, GAME_W / 2, 54, 'Every case on the board is closed', 13, PAL.muted)
    const w = 580
    const h = 210
    const cx = GAME_W / 2
    const cy = 220
    panel(this, cx, cy, w, h)
    label(this, cx, cy - 44, 'All cases cleared ✓', 22, PAL.good)
    paragraph(
      this,
      cx - w / 2 + 26,
      cy - 4,
      'Five modalities, five resistance stories. Use New Game on the ward to run it again, or dip back into any room.',
      w - 52,
      14,
      PAL.muted,
    )
  }

  // Which scene actually treats a case. Case 1 has two steps (mAb → ADC); the rest are one scene.
  private treatmentScene(def: CaseDef): string {
    if (def.id === CASE1_ID) return State.case(CASE1_ID).roomsCleared.includes('mab') ? 'AdcRoom' : 'MabRoom'
    return def.entryScene
  }

  private mechanismNote(id: string): string {
    switch (id) {
      case 'bcell_all':
        return 'Engineer a CD19 CAR-T — pick the costimulatory domain (4-1BB vs CD28), deploy on the pads and defend the marrow. Mind cytokine release and CD19-negative escape.'
      case 'melanoma_checkpoint':
        return 'Cut the PD-1 / CTLA-4 “brakes” to free the T-cells; they swarm on their own. Pace the immune-related adverse-event risk — MHC-I-loss clones stay hidden.'
      case 'crc_hcc':
        return 'Set the chemo dose against marrow, gut and hair toxicity, and catch S-phase for a timing bonus. Efflux pumps blunt the same dose over cycles.'
      case 'nen_sstr':
        return 'Time Lu-177-DOTATATE to the isotope decay window to dose SSTR+ cells while sparing the kidneys. SSTR downregulates cycle over cycle.'
      default:
        return caseById(id)?.blurb ?? ''
    }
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
    State.case(CASE1_ID).briefingDone = true
    State.save()
    const target = this.treatmentScene(caseById(CASE1_ID)!)
    const fresh = State.unlockCodex('mab_adcc')
    if (fresh) this.showCardThenTreat(MECHANISM_CARDS.mab_adcc, target)
    else this.goToTreatment(target)
  }

  private showCardThenTreat(card: { title: string; body: string }, scene: string): void {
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
      onClick: () => this.goToTreatment(scene),
    }).setDepth(52)
  }

  private goToTreatment(scene: string): void {
    this.cameras.main.fadeOut(180, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(scene))
  }

  private leaveToWard(): void {
    this.cameras.main.fadeOut(180, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Hub'))
  }
}
