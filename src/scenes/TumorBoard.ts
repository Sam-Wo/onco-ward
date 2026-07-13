import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { CASE1_ID, patient, briefing, MECHANISM_CARDS, drugName, type Beat } from '../data/case1'
import { CAMPAIGN, caseById, type CaseDef } from '../data/campaign'
import { Button, panel, paragraph, label } from '../ui/widgets'
import { SlideViewer } from '../systems/SlideViewer'
import { GeneScape } from '../systems/GeneScape'
import { BindingFit } from '../systems/BindingFit'
import { LabsPanel } from '../systems/LabsPanel'
import { ImagingViewer } from '../systems/ImagingViewer'
import { caseDx } from '../data/casesDx'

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
  private labs!: LabsPanel
  private imaging!: ImagingViewer
  private briefingDef?: CaseDef
  private titleTxt!: Phaser.GameObjects.Text
  private bodyTxt!: Phaser.GameObjects.Text
  private explainTxt!: Phaser.GameObjects.Text
  private nextBtn!: Button
  private prevBtn!: Button
  private dots: Phaser.GameObjects.Arc[] = []
  private choiceGroup: Phaser.GameObjects.GameObject[] = []
  private entryObjs: Phaser.GameObjects.GameObject[] = []
  private reviewStarted = false

  constructor() {
    super('TumorBoard')
  }

  create(): void {
    this.step = 0
    this.dots = []
    this.choiceGroup = []
    this.entryObjs = []
    this.reviewStarted = false
    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0).setDepth(-20)
    // Show the painted board room BRIGHT first; the briefing panels only overlay once you engage.
    if (this.textures.exists('bg_tumorboard')) this.add.image(0, 0, 'bg_tumorboard').setOrigin(0).setDisplaySize(GAME_W, GAME_H).setDepth(-10)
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

    this.showEntry()
  }

  // Entry state: the room is visible; a card invites you to open the briefing (the "windows" overlay
  // only on engaging the trigger, so you actually see the room).
  private showEntry(): void {
    const active = CAMPAIGN.find((cd) => !State.case(cd.id).complete)
    if (!active) {
      this.beginReview() // campaign done → straight to the summary
      return
    }
    const cx = GAME_W / 2
    const cy = GAME_H / 2 + 10
    const card = panel(this, cx, cy, 470, 156)
    const t1 = label(this, cx, cy - 46, `Case ${active.n} — ${active.patient}`, 20, PAL.cream)
    const t2 = label(this, cx, cy - 18, active.title, 14, PAL.muted)
    const prog = State.case(active.id)
    const btn = new Button(this, {
      x: cx,
      y: cy + 42,
      w: 320,
      h: 50,
      label: prog.briefingDone ? '▶  Resume the review  (E)' : '▶  Open the case file  (E)',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.beginReview(),
    })
    this.entryObjs.push(card, t1, t2, btn)
    this.input.keyboard!.once('keydown-E', () => this.beginReview())
    this.input.keyboard!.once('keydown-ENTER', () => this.beginReview())
  }

  private beginReview(): void {
    if (this.reviewStarted) return
    this.reviewStarted = true
    this.entryObjs.forEach((o) => o.destroy())
    this.entryObjs = []
    // dim the room so the briefing panels stay legible, behind all UI
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.68).setOrigin(0).setDepth(-9)

    const active = CAMPAIGN.find((cd) => !State.case(cd.id).complete)
    if (!active) {
      this.buildCampaignComplete()
      return
    }
    const prog = State.case(active.id)
    if (!prog.briefingDone) {
      if (active.id === CASE1_ID) this.buildCase1Briefing()
      else if (caseDx[active.id]) this.buildCaseBriefing(active)
      else this.buildCaseCard(active)
    } else {
      this.buildResumeCard(active)
    }
  }

  // All five viewers occupy the same rect; renderStep shows exactly one per beat.
  private setupViewers(): void {
    this.slide = new SlideViewer(this, VX, VY, VW, VH)
    this.genes = new GeneScape(this, VX, VY, VW, VH)
    this.binding = new BindingFit(this, VX, VY, VW, VH)
    this.labs = new LabsPanel(this, VX, VY, VW, VH)
    this.imaging = new ImagingViewer(this, VX, VY, VW, VH)
  }

  // Case 1 — the full beat-driven briefing (histology → genetics → binding → choose the mAb).
  private buildCase1Briefing(): void {
    label(this, GAME_W / 2, 54, 'Case 1 — reading the slides before we choose a weapon', 13, PAL.muted)
    this.briefingDef = caseById(CASE1_ID)
    this.beats = briefing(State.difficulty)
    this.setupViewers()
    this.buildPatientCard()
    this.buildNarration()
    this.renderStep()
  }

  // Cases 2–5 — a navigable diagnostic workup (labs / flow / genetics / imaging → admit).
  private buildCaseBriefing(def: CaseDef): void {
    label(this, GAME_W / 2, 54, `Case ${def.n} — ${def.title}: the diagnostic workup`, 13, PAL.muted)
    this.briefingDef = def
    this.beats = caseDx[def.id](State.difficulty)
    this.setupViewers()
    this.buildGenericPatientCard(def)
    this.buildNarration()
    this.renderStep()
  }

  private buildGenericPatientCard(def: CaseDef): void {
    panel(this, RX + RW / 2, VY + 46, RW, 92)
    label(this, RX + 16, VY + 14, def.patient, 19, PAL.cream, 0)
    label(this, RX + 16, VY + 38, def.title, 13, PAL.muted, 0)
    paragraph(this, RX + 150, VY + 12, def.blurb, RW - 168, 12, PAL.muted)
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
      label: `▶ Admit to Room ${def.n} →`,
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.startCase(def),
    })
  }

  private startCase(def: CaseDef): void {
    State.case(def.id).briefingDone = true
    State.save()
    this.registry.set('hubFlash', `Room ${def.n} unlocked — walk over to treat ${def.patient}.`)
    this.leaveToWard()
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
      label: `▶ Back to the ward — Room ${def.n}`,
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => {
        this.registry.set('hubFlash', `Continue Case ${def.n} — treat ${def.patient} in Room ${def.n}.`)
        this.leaveToWard()
      },
    })
  }

  private buildCampaignComplete(): void {
    label(this, GAME_W / 2, 52, 'Every case on the board is closed', 13, PAL.muted)
    const w = 640
    const h = 344
    const cx = GAME_W / 2
    const cy = 274
    panel(this, cx, cy, w, h)
    label(this, cx, cy - 150, '★  Congratulations, Doctor', 24, PAL.good)
    label(this, cx, cy - 120, 'You’ve treated every patient on the ward — seven cancers, seven treatment modalities.', 13, PAL.cream)
    label(this, cx - w / 2 + 30, cy - 92, 'Experience gained across every major arm of modern oncology:', 12, PAL.muted, 0)

    const items = [
      'Monoclonal antibodies & ADCC',
      'Antibody-drug conjugates',
      'CAR-T cell therapy',
      'Checkpoint immunotherapy',
      'Cytotoxic chemotherapy',
      'Radioligand therapy',
      'Surgical resection',
      'Radiotherapy',
    ]
    const colX = [cx - w / 2 + 40, cx + 20]
    items.forEach((it, i) => {
      const x = colX[i < 4 ? 0 : 1]
      const y = cy - 66 + (i % 4) * 22
      label(this, x, y, `✓  ${it}`, 13, PAL.good, 0)
    })

    paragraph(
      this,
      cx - w / 2 + 30,
      cy + 34,
      'The through-line: every tumour evolved, so no single therapy held forever — you matched the mechanism to the biology and stayed ahead of the resistance. Revisit any mechanism in the Library, replay any game from there, or hit New Game on the ward to run the whole board again.',
      w - 60,
      13,
      PAL.muted,
    )
  }

  private mechanismNote(id: string): string {
    switch (id) {
      case 'bcell_all':
        return 'Engineer a CD19 CAR-T — pick the costimulatory domain (4-1BB vs CD28), deploy on the pads and defend the marrow. Mind cytokine release and CD19-negative escape.'
      case 'melanoma_checkpoint':
        return 'Cut the PD-1 / CTLA-4 “brakes” to free T-cells, then drop chemokines to steer the swarm onto tumours. Pace the immune-related adverse-event risk — MHC-I-loss clones stay hidden.'
      case 'crc_hcc':
        return 'Pulse the drug when tumour cells glow in S-phase — you hit everything dividing, so time it to spare marrow, gut and hair. Efflux pumps blunt the drug as you go.'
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
    // Back sits top-right of the panel (clear of the bottom choice buttons) so you can page back
    // and forth through the diagnostics at any beat, including the final choice.
    this.prevBtn = new Button(this, {
      x: RX + RW - 60,
      y: ny + 18,
      w: 94,
      h: 30,
      label: '‹ Back',
      color: PAL.panel,
      textColor: PAL.cream,
      onClick: () => this.back(),
    })
    for (let i = 0; i < this.beats.length; i++) {
      this.dots.push(this.add.circle(RX + 24 + i * 18, ny + nh - 22, 5, PAL.line))
    }
    // arrow keys page the diagnostics too
    this.input.keyboard!.on('keydown-LEFT', () => this.back())
    this.input.keyboard!.on('keydown-RIGHT', () => this.advance())
  }

  private renderStep(): void {
    // tear down any choice UI from a previous render so paging back/forth never duplicates it
    this.choiceGroup.forEach((o) => o.destroy())
    this.choiceGroup = []
    const beat = this.beats[this.step]
    const last = this.step === this.beats.length - 1
    this.titleTxt.setText(`${this.step + 1}. ${beat.title}`)
    this.bodyTxt.setText(beat.body)
    this.dots.forEach((d, i) => {
      d.setFillStyle(i <= this.step ? PAL.antigen : PAL.line)
      d.setVisible(!last)
    })

    // drive the viewport — hide all, show exactly one
    this.slide.hide()
    this.genes.hide()
    this.binding.hide()
    this.labs.hide()
    this.imaging.hide()
    switch (beat.visual.kind) {
      case 'slide':
        this.slide.show(beat.visual)
        break
      case 'genes':
        this.genes.render(beat.visual.alteration)
        break
      case 'binding':
        this.binding.render()
        break
      case 'labs':
        this.labs.show(beat.visual.spec)
        break
      case 'imaging':
        this.imaging.show(beat.visual.spec)
        break
    }

    // plain-language explainer under the body (hidden on the choice beat, where the buttons sit)
    if (beat.explain && !last) {
      this.explainTxt.setText(beat.explain).setVisible(true)
      this.explainTxt.setPosition(RX + 22, this.bodyTxt.y + this.bodyTxt.height + 12)
    } else {
      this.explainTxt.setVisible(false)
    }

    this.prevBtn.setVisible(this.step > 0)
    this.nextBtn.setVisible(!last)
    if (last) {
      if (this.briefingDef && this.briefingDef.id !== CASE1_ID) this.showAdmit(this.briefingDef)
      else this.showChoice()
    }
  }

  // Cases 2–5 — the diagnostic briefing ends by admitting the patient. The full diagnostic body stays;
  // the admit button takes the bottom-right "Next" slot so nothing overlaps.
  private showAdmit(def: CaseDef): void {
    this.dots.forEach((d) => d.setVisible(false))
    const go = new Button(this, {
      x: RX + RW - 108,
      y: 180 + 276 - 30,
      w: 200,
      h: 42,
      label: `Admit — Room ${def.n} ▶`,
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.startCase(def),
    })
    this.choiceGroup.push(go)
  }

  private advance(): void {
    if (this.beats && this.step < this.beats.length - 1) {
      this.step++
      this.renderStep()
    }
  }

  private back(): void {
    if (this.beats && this.step > 0) {
      this.step--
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
    const fresh = State.unlockCodex('mab_adcc')
    this.registry.set('hubFlash', 'Patient Room 1 (P) unlocked — walk over and treat Dana.')
    if (fresh) this.showCardThenLeave(MECHANISM_CARDS.mab_adcc)
    else this.leaveToWard()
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
      onClick: () => this.leaveToWard(),
    }).setDepth(52)
  }

  private leaveToWard(): void {
    this.cameras.main.fadeOut(180, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Hub'))
  }
}
