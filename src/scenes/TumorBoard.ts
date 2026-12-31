import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { CASE1_ID, patient, briefing, MECHANISM_CARDS, drugName, type Beat } from '../data/case1'
import { CAMPAIGN, caseById, type CaseDef } from '../data/campaign'
import { admittableCases, allCasesComplete, caseState } from '../data/schedule'
import { patientTalk } from '../data/patients'
import { Button, panel, paragraph, label } from '../ui/widgets'
import { Dialog, DialogLine } from '../systems/dialog'
import { Audio } from '../systems/audio'
import { t } from '../i18n'

// A relapsed (act2) case is re-presented at the board, then routed into its narrated resistance bridge
// scene, which launches the Act-2 game. The bed key lets us drop the player back at that bedside after.
// The bridge scenes (RebiopsyRoom / SarcomaRecurrenceRoom) that play the relapse workup → act-2 game are
// now launched from the WARD BED (Hub), not here - re-presenting a relapse just re-admits it to its bed.
const RELAPSE_BED: Record<string, string> = { her2_breast: 'P', melanoma_checkpoint: '3', sarcoma_surgery: '6' }
const RELAPSE_HOOK: Record<string, string> = {
  her2_breast: 'Six weeks on, a new nodule - the rebiopsy now reads HER2-low. Re-present to switch to the ADC.',
  melanoma_checkpoint: 'Rising ctDNA after anti-PD-1 - three unrecognized subclones survived. Re-present to encode a personalized mRNA neoantigen vaccine.',
  sarcoma_surgery: 'Weeks on, a firm lump at the scar - the sarcoma has recurred in the surgical bed. Re-present for salvage radiotherapy.',
}

// The attending introduces himself the first time the doctor walks into the board, framing what this
// room is for (biology -> agreed line of treatment -> bedside) so the campaign spine is voiced, not
// implied. Fires once, ever. TODO i18n - hardcoded English for now, like the other new Okafor beats.
const OKAFOR_INTRO: DialogLine[] = [
  { name: 'Dr. Okafor', text: '“Ah - our new doctor. I’m Okafor; I chair this board. Glad to have you.”', portrait: 'portrait_okafor' },
  {
    name: 'Dr. Okafor',
    text: '“This is where the thinking happens. We lay out the biology, agree the line of treatment, and only then do you take it to the bedside. No one here treats a patient they haven’t first understood.”',
    portrait: 'portrait_okafor',
  },
  { name: 'Dr. Okafor', text: '“Bea hands you the new names each morning; admit them here and the wing is yours. Right - let’s see who came up.”', portrait: 'portrait_okafor' },
]
import { SlideViewer } from '../systems/SlideViewer'
import { GeneScape } from '../systems/GeneScape'
import { BindingFit } from '../systems/BindingFit'
import { LabsPanel } from '../systems/LabsPanel'
import { ImagingViewer } from '../systems/ImagingViewer'
import { caseDx } from '../data/casesDx'

// Tumor Board - the campaign spine (design doc §6, ward-round model). Entering presents the DAY's
// admittable patients as a selectable list (freer order - admit several in one visit); picking one
// opens its briefing and admits them (marks briefed → unlocks their bed). A case's second act
// (Dana's ADC, Milo's relapse) is NOT reviewed here - it matures overnight and is met at the bedside.
// Case 1 gets the full histology → genetics → binding briefing; the diagnostic cases get a workup;
// the rest a case-file card that hands off to the room (which carries its own mechanism briefing).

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
    // Show the painted board room BRIGHT first, with a high-contrast header plate so top text never washes out against the sunlit wall/windows.
    if (this.textures.exists('bg_tumorboard')) this.add.image(0, 0, 'bg_tumorboard').setOrigin(0).setDisplaySize(GAME_W, GAME_H).setDepth(-10)
    this.add.rectangle(GAME_W / 2, 34, 590, 56, PAL.ink, 0.88).setStrokeStyle(1.5, PAL.line).setDepth(-4)
    label(this, GAME_W / 2, 22, 'TUMOR BOARD', 21, PAL.antigen).setDepth(1)

    new Button(this, {
      x: 108,
      y: GAME_H - 30,
      w: 154,
      h: 40,
      label: '‹ Back to ward',
      color: PAL.ink,
      hover: PAL.panelHi,
      onClick: () => this.leaveToWard(),
    }).setDepth(5)

    // First visit ever: Dr. Okafor introduces himself and what the board is for, then the day's list.
    if (!State.hasBeat('okafor:intro')) {
      State.markBeat('okafor:intro')
      new Dialog(this).run(OKAFOR_INTRO, () => this.showAdmitList(), 'portrait_okafor')
    } else {
      this.showAdmitList()
    }
  }

  // Entry state: the room is visible; the day's cases are listed as selectable rows (a ward-round of
  // faces). RELAPSED patients (readmitted overnight) list first as red "re-present" rows; new admits
  // follow. Picking a relapse plays a re-presentation beat → the bridge; picking an admit opens its
  // briefing. Empty list = nothing to see today; all cases complete = the campaign summary.
  private showAdmitList(): void {
    if (allCasesComplete()) {
      this.dimRoom()
      this.buildCampaignComplete()
      return
    }
    // A one-shot "✓ X admitted" confirmation when we just came back from admitting someone.
    const justAdmitted = this.registry.get('boardJustAdmitted') as string | undefined
    if (justAdmitted) {
      this.registry.remove('boardJustAdmitted')
      this.entryObjs.push(
        this.add.rectangle(GAME_W / 2, 76, 280, 24, PAL.ink, 0.88).setStrokeStyle(1, PAL.good, 0.6).setDepth(1),
        label(this, GAME_W / 2, 76, `✓  ${justAdmitted} admitted`, 13, PAL.good).setDepth(2),
      )
    }

    const relapses = CAMPAIGN.filter((cd) => caseState(cd.id) === 'act2')
    const admits = admittableCases()
    const items = [...relapses.map((def) => ({ def, relapse: true })), ...admits.map((def) => ({ def, relapse: false }))]

    if (items.length === 0) {
      const cx = GAME_W / 2
      const cy = GAME_H / 2
      const card = panel(this, cx, cy, 560, 178)
      const t1 = label(this, cx, cy - 56, `Day ${State.day} - everyone's seen`, 20, PAL.cream)
      const t2 = paragraph(
        this,
        cx - 248,
        cy - 24,
        "You've seen every patient the board sent up today. Treat your admitted patients at the bedside in the Patient Wing - then rest, and we'll see who the morning brings.",
        496,
        14,
        PAL.muted,
      )
      const btn = new Button(this, { ...this.backToWardBtnOpts(cx, cy + 58), label: '▶  Back to the ward' })
      this.entryObjs.push(card, t1, t2, btn)
      return
    }

    const sub = relapses.length ? 'Some are back on the board - re-present the relapses first' : items.length > 1 ? 'New admissions - choose who to see first' : 'A new admission - read the case, then admit'
    this.entryObjs.push(label(this, GAME_W / 2, 46, `Day ${State.day} · ${sub}`, 12.5, PAL.cream).setDepth(1))

    // Vertically center the rows in the band between the header and the "Back to ward" button.
    const n = items.length
    const rowH = 104
    const gap = 18
    const totalH = n * rowH + (n - 1) * gap
    const cy0 = 306 - totalH / 2 + rowH / 2
    items.forEach((it, i) => this.admitRow(it.def, cy0 + i * (rowH + gap), it.relapse))

    // With a single row, E / Enter opens it (keeps the keyboard affordance from the old flow).
    if (n === 1) {
      const open = () => this.openItem(items[0].def, items[0].relapse)
      this.input.keyboard!.once('keydown-E', open)
      this.input.keyboard!.once('keydown-ENTER', open)
    }
  }

  // One selectable row: portrait bust + name + diagnosis + a one-line hook. Relapse rows are red and
  // route to the re-presentation beat; new-admit rows route to the briefing. Whole row is clickable.
  private admitRow(def: CaseDef, cy: number, relapse: boolean): void {
    const w = 660
    const h = 104
    const cx = GAME_W / 2
    const left = cx - w / 2
    const accent = relapse ? PAL.bad : def.color
    const bg = this.add.rectangle(cx, cy, w, h, PAL.panel).setStrokeStyle(2, relapse ? PAL.bad : PAL.line).setDepth(2)
    bg.setInteractive({ useHandCursor: true })
    bg.on('pointerover', () => {
      bg.setFillStyle(PAL.panelHi).setStrokeStyle(2, accent)
      Audio.sfx('hover')
    })
    bg.on('pointerout', () => bg.setFillStyle(PAL.panel).setStrokeStyle(2, relapse ? PAL.bad : PAL.line))
    bg.on('pointerdown', () => {
      Audio.unlock()
      Audio.sfx('click')
      this.openItem(def, relapse)
    })
    this.entryObjs.push(bg)
    this.entryObjs.push(this.add.rectangle(left + 5, cy, 6, h - 22, accent).setDepth(3))

    // Portrait bust (guarded - falls back to text-only if a patient's portrait texture isn't loaded).
    let textX = left + 24
    const talk = patientTalk(def.id)
    if (talk && this.textures.exists(talk.portrait)) {
      const src = this.textures.get(talk.portrait).getSourceImage() as HTMLImageElement
      const scale = Math.min(96 / src.width, 90 / src.height)
      const img = this.add.image(left + 56, cy, talk.portrait).setScale(scale).setDepth(3)
      this.entryObjs.push(img)
      textX = left + 108
    }

    // Text sits above the panel rect (depth 2) and portrait (depth 3); reserve right 152px for CTA label so 2-line blurbs never collide with it.
    const blurbWrap = cx + w / 2 - textX - 152
    this.entryObjs.push(label(this, textX, cy - 32, def.patient, 18, PAL.cream, 0).setDepth(4))
    if (relapse) {
      this.entryObjs.push(label(this, textX, cy - 10, `${def.title}  ·  RELAPSE`, 12, PAL.bad, 0).setDepth(4))
      this.entryObjs.push(
        this.add
          .text(textX, cy + 8, RELAPSE_HOOK[def.id] ?? 'Readmitted overnight - re-present the case.', {
            fontFamily: FONT,
            fontSize: '11px',
            color: '#c8d3e0',
            wordWrap: { width: blurbWrap },
            lineSpacing: 3,
          })
          .setDepth(4),
      )
      this.entryObjs.push(label(this, cx + w / 2 - 16, cy + h / 2 - 16, '⚠ Re-present  ▶', 12, PAL.bad, 1).setDepth(4))
    } else {
      this.entryObjs.push(label(this, textX, cy - 10, `${def.title}  ·  ${def.modality}`, 12, PAL.antigen, 0).setDepth(4))
      this.entryObjs.push(
        this.add
          .text(textX, cy + 8, def.blurb, {
            fontFamily: FONT,
            fontSize: '11px',
            color: '#c8d3e0',
            wordWrap: { width: blurbWrap },
            lineSpacing: 3,
          })
          .setDepth(4),
      )
      this.entryObjs.push(label(this, cx + w / 2 - 16, cy + h / 2 - 16, 'Review & admit  ▶', 12, def.color, 1).setDepth(4))
    }
  }

  private openItem(def: CaseDef, relapse: boolean): void {
    if (relapse) this.openRelapse(def)
    else this.openBriefing(def)
  }

  // Open a patient's briefing (tears down the admit list, dims the room). Case 1 → full beat briefing;
  // diagnostic cases → the workup; the rest → a case-file card. Guarded so a double-click can't re-enter.
  private openBriefing(def: CaseDef): void {
    if (this.reviewStarted) return
    this.reviewStarted = true
    this.entryObjs.forEach((o) => o.destroy())
    this.entryObjs = []
    this.dimRoom()
    // First encounter: a short arrival vignette (Bea presents the new admit, then their first words)
    // before the clinical workup, so each case opens on a person rather than a chart. Fires once.
    const arrival = patientTalk(def.id)?.arrival
    if (arrival?.length && !State.hasBeat('arrival:' + def.id)) {
      State.markBeat('arrival:' + def.id)
      new Dialog(this).run(arrival, () => this.showBriefingBody(def), undefined)
      return
    }
    this.showBriefingBody(def)
  }

  private showBriefingBody(def: CaseDef): void {
    this.briefingDef = def
    if (def.id === CASE1_ID) this.buildCase1Briefing()
    else if (caseDx[def.id]) this.buildCaseBriefing(def)
    else this.buildCaseCard(def)
  }

  // Re-present a relapsed patient at the board: a short readmission beat (board framing + the patient's
  // worry, with their portrait) → the narrated resistance bridge scene, which launches the Act-2 game.
  private openRelapse(def: CaseDef): void {
    if (this.reviewStarted) return
    this.reviewStarted = true
    this.entryObjs.forEach((o) => o.destroy())
    this.entryObjs = []
    this.dimRoom()
    const portrait = patientTalk(def.id)?.portrait
    const lines: DialogLine[] =
      def.id === CASE1_ID
        ? [{ text: t('board.relapse.her2.l1') }, { name: 'Dana R.', text: t('board.relapse.her2.l2'), portrait }]
        : def.id === 'melanoma_checkpoint'
          ? [
              { text: 'Follow-up ctDNA ticked upward after checkpoint blockade — tumor-vs-normal sequencing revealed three surviving subclones.' },
              { name: 'Sofia L.', text: 'You took the brakes off my T-cells last time. How do we teach them to hunt down what’s left?', portrait },
            ]
          : [{ text: 'Back on the board weeks later - a firm new mass at the old surgical scar.' }, { name: 'Mara T.', text: 'It came back. Tell me straight - what do we do now?', portrait }]
    new Dialog(this).run(lines, () => this.launchBridge(def), undefined)
  }

  // Re-presenting a relapse ADMITS it and sends the doctor back to the WARD - the relapse treatment is
  // started by WALKING to the bedside (the bed handler launches the re-biopsy/recurrence bridge → the act-2
  // game), so a relapse plays out like a real re-admission rather than launching straight off the board.
  private launchBridge(def: CaseDef): void {
    const bed = RELAPSE_BED[def.id]
    if (bed) {
      this.registry.set('hubReturnDoor', bed) // spawn back at that bedside
      this.registry.set('hubMode', ['P', '2', '3', '4'].includes(bed) ? 'wardA' : 'wardB')
    }
    State.markBeat('represented:' + def.id) // the bed now shows the relapse; walking in treats it
    State.save()
    this.registry.set('hubFlash', `${def.patient} is back in the Patient Wing - go to the bedside to start the relapse treatment.`)
    this.cameras.main.fadeOut(200, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Hub'))
  }

  // Dim the painted room so the briefing panels stay legible, behind all UI.
  private dimRoom(): void {
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.68).setOrigin(0).setDepth(-9)
  }

  private backToWardBtnOpts(x: number, y: number): { x: number; y: number; w: number; h: number; color: number; textColor: number; onClick: () => void } {
    return { x, y, w: 260, h: 46, color: PAL.scrub, textColor: PAL.ink, onClick: () => this.leaveToWard() }
  }

  // All five viewers occupy the same rect; renderStep shows exactly one per beat.
  private setupViewers(): void {
    this.slide = new SlideViewer(this, VX, VY, VW, VH)
    this.genes = new GeneScape(this, VX, VY, VW, VH)
    this.binding = new BindingFit(this, VX, VY, VW, VH)
    this.labs = new LabsPanel(this, VX, VY, VW, VH)
    this.imaging = new ImagingViewer(this, VX, VY, VW, VH)
  }

  // Case 1 - the full beat-driven briefing (histology → genetics → binding → choose the mAb).
  private buildCase1Briefing(): void {
    label(this, GAME_W / 2, 46, 'Case 1 - reading the slides before we choose a weapon', 12.5, PAL.cream).setDepth(1)
    this.briefingDef = caseById(CASE1_ID)
    this.beats = briefing(State.difficulty)
    this.setupViewers()
    this.buildPatientCard()
    this.buildNarration()
    this.renderStep()
  }

  // Cases 2–5 - a navigable diagnostic workup (labs / flow / genetics / imaging → admit).
  private buildCaseBriefing(def: CaseDef): void {
    label(this, GAME_W / 2, 46, `Case ${def.n} - ${def.title}: the diagnostic workup`, 12.5, PAL.cream).setDepth(1)
    this.briefingDef = def
    this.beats = caseDx[def.id](State.difficulty)
    this.setupViewers()
    this.buildGenericPatientCard(def)
    this.buildNarration()
    this.renderStep()
  }

  private buildGenericPatientCard(def: CaseDef): void {
    panel(this, RX + RW / 2, VY + 46, RW, 92)
    label(this, RX + 16, VY + 12, def.patient, 18, PAL.cream, 0)
    this.add.text(RX + 16, VY + 36, def.title, {
      fontFamily: FONT,
      fontSize: '12px',
      color: css(PAL.antigen),
      wordWrap: { width: 124 },
      lineSpacing: 2,
    })
    this.add.text(RX + 148, VY + 12, def.blurb, {
      fontFamily: FONT,
      fontSize: '11.5px',
      color: '#c8d3e0',
      wordWrap: { width: RW - 164 },
      lineSpacing: 3,
    })
  }

  // Cases 2–5 - a case-file card that hands off to the treatment room (which briefs the mechanism).
  private buildCaseCard(def: CaseDef): void {
    label(this, GAME_W / 2, 46, `Case ${def.n} - ${def.title}`, 12.5, PAL.cream).setDepth(1)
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

  // Admit the patient (marks briefed → unlocks their bed) and return to the admit list, so several
  // can be admitted in one board visit. The bedside is where the treatment actually happens.
  private startCase(def: CaseDef): void {
    State.case(def.id).briefingDone = true
    State.save()
    this.registry.set('boardJustAdmitted', def.patient)
    this.scene.restart()
  }

  private buildCampaignComplete(): void {
    label(this, GAME_W / 2, 52, 'Every case on the board is closed', 13, PAL.muted)
    const w = 640
    const h = 344
    const cx = GAME_W / 2
    const cy = 274
    panel(this, cx, cy, w, h)
    label(this, cx, cy - 150, '★  Congratulations, Doctor', 24, PAL.good)
    label(this, cx, cy - 120, 'You’ve treated every patient on the ward - nine cancers, eleven treatment modalities.', 13, PAL.cream)
    label(this, cx - w / 2 + 30, cy - 92, 'Experience gained across every major arm of modern oncology:', 12, PAL.muted, 0)

    const items = [
      'Monoclonal antibodies & ADCC',
      'Antibody-drug conjugates',
      'CAR-T cell therapy',
      'Bispecific engagers (BiTE)',
      'Checkpoint immunotherapy',
      'Personalized mRNA cancer vaccines',
      'Cytotoxic chemotherapy',
      'Radioligand therapy',
      'Surgical resection',
      'Radiotherapy',
      'Targeted therapy (TKI)',
    ]
    const colX = [cx - w / 2 + 40, cx + 20]
    const perCol = Math.ceil(items.length / 2)
    items.forEach((it, i) => {
      const x = colX[i < perCol ? 0 : 1]
      const y = cy - 66 + (i % perCol) * 22
      label(this, x, y, `✓  ${it}`, 13, PAL.good, 0)
    })

    paragraph(
      this,
      cx - w / 2 + 30,
      cy + 54,
      'The through-line: every tumor evolved, so no single therapy held forever - you matched the mechanism to the biology and stayed ahead of the resistance. Revisit any mechanism in the Library, replay any game from there, or hit New Game on the ward to run the whole board again.',
      w - 60,
      13,
      PAL.muted,
    )

    // First time through the finale (epilogue not yet marked), this continues to the ride home, which
    // lands on the Support screen. On any later revisit of the summary it's the direct Support button.
    const finale = !State.hasBeat('epilogue')
    new Button(this, {
      x: cx,
      y: cy + h / 2 + 26,
      w: 320,
      h: 44,
      label: finale ? '▶  Head home' : '♥  Support cancer research',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => {
        this.cameras.main.fadeOut(180, 0, 0, 0)
        this.cameras.main.once('camerafadeoutcomplete', () =>
          finale ? this.scene.start('Commute', { mode: 'home' }) : this.scene.start('AboutRoom', { returnScene: 'TumorBoard', view: 'donate' }),
        )
      },
    })
  }

  private mechanismNote(id: string): string {
    switch (id) {
      case 'bcell_all':
        return 'Engineer a CD19 CAR-T - pick the costimulatory domain (4-1BB vs CD28), deploy on the pads and defend the marrow. Mind cytokine release and CD19-negative escape.'
      case 'melanoma_checkpoint':
        return 'Cut the PD-1 / CTLA-4 “brakes” to free T-cells, then drop chemokines to steer the swarm onto tumors. Pace the immune-related adverse-event risk - MHC-I-loss clones stay hidden.'
      case 'crc_hcc':
        return 'Pulse the drug when tumor cells glow in S-phase - you hit everything dividing, so time it to spare marrow, gut and hair. Efflux pumps blunt the drug as you go.'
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
    this.titleTxt = this.add.text(RX + 22, ny + 18, '', {
      fontFamily: FONT,
      fontSize: '18px',
      color: css(PAL.antigen),
      wordWrap: { width: RW - 126 },
      lineSpacing: 2,
    })
    this.bodyTxt = this.add.text(RX + 22, ny + 54, '', {
      fontFamily: FONT,
      fontSize: '14.5px',
      color: css(PAL.cream),
      wordWrap: { width: RW - 44 },
      lineSpacing: 5,
    })
    this.explainTxt = this.add.text(RX + 22, ny + 156, '', {
      fontFamily: FONT,
      fontSize: '12.5px',
      color: '#bac6d6',
      fontStyle: 'italic',
      wordWrap: { width: RW - 44 },
      lineSpacing: 3,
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
    this.bodyTxt.setFontSize(last ? 13.5 : 14.5)
    this.bodyTxt.setY(180 + 18 + this.titleTxt.height + 8)
    this.bodyTxt.setText(beat.body)
    this.dots.forEach((d, i) => {
      d.setFillStyle(i <= this.step ? PAL.antigen : PAL.line)
      d.setVisible(!last)
    })

    // drive the viewport - hide all, show exactly one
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

  // Cases 2–5 - the diagnostic briefing ends by admitting the patient. The full diagnostic body stays;
  // the admit button takes the bottom-right "Next" slot so nothing overlaps.
  private showAdmit(def: CaseDef): void {
    this.dots.forEach((d) => d.setVisible(false))
    const go = new Button(this, {
      x: RX + RW - 108,
      y: 180 + 276 - 30,
      w: 200,
      h: 42,
      label: `Admit - Room ${def.n} ▶`,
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
      label: 'Broad chemo - why not here?',
      color: PAL.panel,
      onClick: () =>
        this.hint(
          'Chemo hits every dividing cell, healthy ones included. HER2 3+ gives us a precise target - lead with the antibody.',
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
    this.registry.set('boardJustAdmitted', patient.name)
    if (fresh) this.showCardThenReturn(MECHANISM_CARDS.mab_adcc)
    else this.scene.restart()
  }

  private showCardThenReturn(card: { title: string; body: string }): void {
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.78).setOrigin(0).setDepth(50).setInteractive()
    const cw = 580
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const body = this.add
      .text(0, 0, card.body, {
        fontFamily: FONT,
        fontSize: '14.5px',
        color: css(PAL.cream),
        wordWrap: { width: cw - 56 },
        lineSpacing: 5,
      })
      .setOrigin(0.5, 0)
    const ch = Math.max(330, 96 + body.height + 76)
    const bg = this.add.rectangle(0, 0, cw, ch, PAL.panel).setStrokeStyle(2, PAL.antigen)
    const tag = this.add.text(0, -ch / 2 + 24, 'MECHANISM CARD UNLOCKED', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -ch / 2 + 52, card.title, { fontFamily: FONT, fontSize: '21px', color: css(PAL.cream) }).setOrigin(0.5)
    body.setY(-ch / 2 + 88)
    cont.add([bg, tag, title, body])
    cont.sendToBack(bg)
    new Button(this, {
      x: GAME_W / 2,
      y: GAME_H / 2 + ch / 2 - 34,
      w: 200,
      h: 42,
      label: 'Got it →',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => this.scene.restart(),
    }).setDepth(52)
  }

  private leaveToWard(): void {
    // Steer accurately: check if admitted Act-1 patients need a Diagnostics Lab run or Library primer
    // BEFORE sending the player to the Patient Wing (prevents non-gamers walking to the wrong side of the hospital).
    const act1 = CAMPAIGN.filter((cd) => caseState(cd.id) === 'act1')
    if (act1.length > 0) {
      const labNeed: Record<string, { token: string; label: string }> = {
        her2_breast: { token: 'ihc', label: "Dana's HER2 slide" },
        bcell_all: { token: 'flow', label: "Milo's flow cytometry" },
        cml_tki: { token: 'pcr', label: "Ravi's BCR-ABL PCR" },
      }
      const needsLab = act1.filter((cd) => labNeed[cd.id] && !State.case(cd.id).roomsCleared.includes(labNeed[cd.id].token))
      const needsLib = act1.some((cd) => cd.id === 'melanoma_checkpoint' && !State.hasResearched('checkpoint'))
      const readyBed = act1.filter((cd) => !needsLab.includes(cd) && !(cd.id === 'melanoma_checkpoint' && needsLib))
      if (needsLab.length > 0 && readyBed.length === 0) {
        this.registry.set('hubFlash', `Head left to the Diagnostics Lab first to run ${labNeed[needsLab[0].id].label}.`)
      } else if (needsLib && readyBed.length === 0) {
        this.registry.set('hubFlash', 'Read the Checkpoint primer in the Library first, then treat Sofia in the Wing.')
      } else if (needsLab.length > 0) {
        this.registry.set('hubFlash', `Admitted - run ${labNeed[needsLab[0].id].label} in the Diagnostics Lab (← left), or treat ${readyBed[0].patient} in the Wing (→).`)
      } else {
        this.registry.set('hubFlash', 'Patients admitted - head to the Patient Wing to treat them.')
      }
    }
    this.cameras.main.fadeOut(180, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Hub'))
  }
}
