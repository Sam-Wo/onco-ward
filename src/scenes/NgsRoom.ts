// Next-generation sequencing (NGS) lab - "Molecular Tumour Board" (diagnostic prototype). The other lab
// rooms read ONE analyte (count HER2 signals, score a membrane, estimate a proportion). NGS is different:
// a panel sequences the tumour's DNA and hands you a LIST of variants, and the skill is turning each one
// into a decision - the precision-oncology core loop. So the mechanic is MATCHING (connect the pairs),
// which no other room uses:
//
//   DRIVER -> DRUG. A column of tumour variants on the left, a shelf of targeted therapies on the right.
//   Click a variant, then click the drug that fits its pathway, and a connection locks in. The teaching is
//   the canonical map every trainee has to know (EGFR->osimertinib, BRAF V600E->BRAF+MEK, ALK fusion->
//   alectinib, KRAS G12C->sotorasib) AND its humility: KRAS G12D looks almost identical to G12C but has no
//   approved targeted drug - the exact substitution decides. That contrast is the point of the board.
//
// Teaching line: a sequencing report is only useful if you can match each driver to what actually targets
// it - and know when nothing does.
//
// PROTOTYPE: writes NOTHING to State in practice / standalone mode. Scene key 'NgsRoom'. Registration is
// handled separately (main.ts + DevMenu). Wired into a campaign case it would record an 'ngs' token.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { Audio } from '../systems/audio'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { State } from '../state/GameState'

const CASE_ID = 'ngs_panel'

interface Variant {
  id: string
  gene: string
  change: string
  tumour: string
  vaf: string // reported variant allele frequency (or '-' for fusions)
  tier: string // AMP/ASCO/CAP tier (I = strong clinical significance)
  drug: string // the correct drug id (or 'none')
  co?: string // a co-occurring passenger, for flavour + the "not everything drives therapy" point
  why: string // shown when the correct match locks
}

interface Drug {
  id: string
  name: string
  sub: string
}

// Five variants, five therapy tiles - a bijective match. The two KRAS rows are the crux: same gene, one
// druggable, one not.
const VARIANTS: Variant[] = [
  { id: 'egfr', gene: 'EGFR', change: 'exon 19 del', tumour: 'Lung adenocarcinoma', vaf: '38%', tier: 'I', drug: 'osi', co: 'TP53 R175H (passenger)', why: 'EGFR exon 19 deletion is a classic sensitising driver - osimertinib is the first-line EGFR TKI.' },
  { id: 'braf', gene: 'BRAF', change: 'V600E', tumour: 'Melanoma', vaf: '44%', tier: 'I', drug: 'braftram', why: 'BRAF V600E locks the MAPK cascade on - a BRAF inhibitor is paired with a MEK inhibitor to stop paradoxical reactivation.' },
  { id: 'alk', gene: 'ALK', change: 'EML4-ALK fusion', tumour: 'Lung adenocarcinoma', vaf: '-', tier: 'I', drug: 'alec', why: 'An ALK fusion builds a constitutively active kinase - alectinib inhibits it and penetrates the CNS.' },
  { id: 'g12c', gene: 'KRAS', change: 'G12C', tumour: 'Lung adenocarcinoma', vaf: '31%', tier: 'I', drug: 'soto', why: 'KRAS G12C creates a covalent cysteine pocket - sotorasib traps the protein in its OFF state.' },
  { id: 'g12d', gene: 'KRAS', change: 'G12D', tumour: 'Pancreatic adenocarcinoma', vaf: '40%', tier: '-', drug: 'none', why: 'KRAS G12D has NO approved targeted drug - the cysteine sotorasib needs is not there. Same gene as G12C, different substitution, different answer: standard chemotherapy.' },
]

const DRUGS: Drug[] = [
  { id: 'osi', name: 'Osimertinib', sub: '3rd-gen EGFR TKI' },
  { id: 'braftram', name: 'Dabrafenib + Trametinib', sub: 'BRAF + MEK inhibitor' },
  { id: 'alec', name: 'Alectinib', sub: 'ALK inhibitor' },
  { id: 'soto', name: 'Sotorasib', sub: 'KRAS G12C inhibitor' },
  { id: 'none', name: 'No targeted match', sub: 'Cytotoxic chemotherapy' },
]

// column geometry
const LX = 26
const CW = 344
const RX = 590
const DW = 344
const TOP = 82
const CARD_H = 70
const STEP = 81

type Phase = 'match' | 'done'

interface VCard {
  def: Variant
  rect: Phaser.GameObjects.Rectangle
  y: number
}
interface DTile {
  def: Drug
  rect: Phaser.GameObjects.Rectangle
  y: number
}

export default class NgsRoom extends Phaser.Scene {
  private launch: LaunchData = {}
  private phase: Phase = 'match'
  private done = false

  private vcards: VCard[] = []
  private dtiles: DTile[] = []
  private sel: VCard | null = null
  private links: { v: VCard; d: DTile }[] = []
  private lineGfx!: Phaser.GameObjects.Graphics
  private pointer = { x: 0, y: 0 }

  private feedback!: Phaser.GameObjects.Text
  private progress!: Phaser.GameObjects.Text

  constructor() {
    super('NgsRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    this.phase = 'match'
    this.done = false
    this.vcards = []
    this.dtiles = []
    this.sel = null
    this.links = []

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 22, 'NEXT-GENERATION SEQUENCING - MOLECULAR TUMOUR BOARD', 18, PAL.scrub)
    label(this, GAME_W / 2, 44, 'Match every driver to the therapy that targets it. Some have a precise drug; some have none.', 12, PAL.muted)

    addExitHatch(this, this.launch)

    this.add.text(LX + 4, 62, 'SEQUENCING PANEL', { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) }).setDepth(2)
    this.add.text(RX + DW - 4, 62, 'TARGETED THERAPIES', { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) }).setOrigin(1, 0).setDepth(2)
    this.progress = this.add.text(GAME_W / 2, 62, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setOrigin(0.5, 0).setDepth(2)

    this.lineGfx = this.add.graphics().setDepth(1)
    this.buildVariants()
    this.buildDrugs()

    this.feedback = this.add
      .text(GAME_W / 2, 498, '', { fontFamily: FONT, fontSize: '12.5px', color: css(PAL.warn), align: 'center', wordWrap: { width: 900 }, lineSpacing: 3 })
      .setOrigin(0.5, 0)
      .setDepth(5)

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      this.pointer.x = p.worldX
      this.pointer.y = p.worldY
      if (this.sel) this.drawLines()
    })

    this.updateProgress()
    this.setFeedback('Click a variant on the left, then the therapy on the right that targets its pathway.', PAL.muted)
    this.showIntro()
  }

  private setFeedback(msg: string, color: number = PAL.warn): void {
    this.feedback.setText(msg).setColor(css(color))
  }

  private updateProgress(): void {
    this.progress.setText(`Matched ${this.links.length} / ${VARIANTS.length}`)
  }

  // ---- left column: the variant panel ----
  private buildVariants(): void {
    VARIANTS.forEach((v, i) => {
      const y = TOP + i * STEP
      const rect = this.add.rectangle(LX, y, CW, CARD_H, PAL.panel).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(3).setInteractive({ useHandCursor: true })
      this.add.rectangle(LX, y, 4, CARD_H, PAL.antigen).setOrigin(0).setDepth(4)
      this.add.text(LX + 16, y + 9, `${v.gene}  ${v.change}`, { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) }).setDepth(4)
      this.add.text(LX + 16, y + 31, v.tumour, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setDepth(4)
      const detail = v.co ? `VAF ${v.vaf}   ·   co: ${v.co}` : `VAF ${v.vaf}`
      this.add.text(LX + 16, y + 49, detail, { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setDepth(4)
      // tier badge, top-right
      const tierCol = v.tier === 'I' ? PAL.good : PAL.line
      this.add.rectangle(LX + CW - 46, y + 12, 38, 18, PAL.ink).setOrigin(0).setStrokeStyle(1, tierCol).setDepth(4)
      this.add.text(LX + CW - 27, y + 21, `Tier ${v.tier}`, { fontFamily: FONT, fontSize: '9px', color: css(tierCol) }).setOrigin(0.5).setDepth(5)

      const card: VCard = { def: v, rect, y }
      rect.on('pointerover', () => !this.isLinkedV(card) && this.sel !== card && rect.setStrokeStyle(2, PAL.antigen))
      rect.on('pointerout', () => !this.isLinkedV(card) && this.sel !== card && rect.setStrokeStyle(2, PAL.line))
      rect.on('pointerdown', () => this.pickVariant(card))
      this.vcards.push(card)
    })
  }

  // ---- right column: the therapy shelf (shuffled so lines cross - you read, not position-match) ----
  private buildDrugs(): void {
    const order = DRUGS.slice()
    Phaser.Utils.Array.Shuffle(order)
    order.forEach((d, i) => {
      const y = TOP + i * STEP
      const rect = this.add.rectangle(RX, y, DW, CARD_H, PAL.panelHi).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(3).setInteractive({ useHandCursor: true })
      this.add.rectangle(RX, y, 4, CARD_H, PAL.scrub).setOrigin(0).setDepth(4)
      this.add.text(RX + 18, y + 18, d.name, { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) }).setDepth(4)
      this.add.text(RX + 18, y + 42, d.sub, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setDepth(4)
      const tile: DTile = { def: d, rect, y }
      rect.on('pointerover', () => !this.isLinkedD(tile) && rect.setStrokeStyle(2, PAL.scrub))
      rect.on('pointerout', () => !this.isLinkedD(tile) && rect.setStrokeStyle(2, PAL.line))
      rect.on('pointerdown', () => this.pickDrug(tile))
      this.dtiles.push(tile)
    })
  }

  private isLinkedV(c: VCard): boolean {
    return this.links.some((l) => l.v === c)
  }
  private isLinkedD(t: DTile): boolean {
    return this.links.some((l) => l.d === t)
  }

  private pickVariant(card: VCard): void {
    if (this.phase !== 'match' || this.isLinkedV(card)) return
    Audio.sfx('click')
    if (this.sel) this.sel.rect.setStrokeStyle(2, PAL.line)
    this.sel = card
    card.rect.setStrokeStyle(2.5, PAL.antigen)
    this.setFeedback(`${card.def.gene} ${card.def.change} selected. Now click the therapy that targets it.`, PAL.muted)
    this.drawLines()
  }

  private pickDrug(tile: DTile): void {
    if (this.phase !== 'match' || this.isLinkedD(tile)) return
    if (!this.sel) {
      this.setFeedback('Pick a variant first, then its therapy.', PAL.warn)
      return
    }
    const v = this.sel
    if (v.def.drug === tile.def.id) {
      // correct pairing
      Audio.sfx('confirm')
      this.links.push({ v, d: tile })
      v.rect.setStrokeStyle(2.5, PAL.good)
      tile.rect.setStrokeStyle(2.5, PAL.good)
      this.sel = null
      this.updateProgress()
      this.setFeedback(v.def.why, PAL.good)
      this.drawLines()
      if (this.links.length === VARIANTS.length) this.time.delayedCall(650, () => this.win())
    } else {
      // wrong pairing - coach, and make the KRAS G12C/G12D trap explicit
      Audio.sfx('back')
      this.cameras.main.shake(110, 0.003)
      tile.rect.setStrokeStyle(2.5, PAL.bad)
      this.time.delayedCall(320, () => !this.isLinkedD(tile) && tile.rect.setStrokeStyle(2, PAL.line))
      this.setFeedback(this.wrongHint(v.def, tile.def), PAL.bad)
    }
  }

  private wrongHint(v: Variant, d: Drug): string {
    if (v.drug === 'none') {
      if (d.id === 'soto') return 'Sotorasib binds a cysteine that only KRAS G12C has - G12D lacks it. This driver has no approved targeted match.'
      return `${d.name} does not fit KRAS G12D. In fact G12D has no approved targeted drug - that is the lesson.`
    }
    if (d.id === 'none') return `There IS a targeted therapy for ${v.gene} ${v.change} - look again at the shelf.`
    return `${d.name} targets a different pathway. Match ${v.gene} ${v.change} to its own inhibitor.`
  }

  private anchorV(c: VCard): { x: number; y: number } {
    return { x: LX + CW, y: c.y + CARD_H / 2 }
  }
  private anchorD(t: DTile): { x: number; y: number } {
    return { x: RX, y: t.y + CARD_H / 2 }
  }

  private drawLines(): void {
    const g = this.lineGfx
    g.clear()
    for (const l of this.links) {
      const a = this.anchorV(l.v)
      const b = this.anchorD(l.d)
      g.lineStyle(3, PAL.good, 0.9).lineBetween(a.x, a.y, b.x, b.y)
      g.fillStyle(PAL.good, 1).fillCircle(a.x, a.y, 4).fillCircle(b.x, b.y, 4)
    }
    if (this.sel) {
      const a = this.anchorV(this.sel)
      g.lineStyle(2, PAL.antigen, 0.6).lineBetween(a.x, a.y, this.pointer.x, this.pointer.y)
      g.fillStyle(PAL.antigen, 1).fillCircle(a.x, a.y, 4)
    }
  }

  // ---- how-to intro (bespoke, no i18n) ----
  private showIntro(): void {
    const objs: Phaser.GameObjects.GameObject[] = []
    const cw = 648
    const ch = 356
    const cx = GAME_W / 2
    const cy = GAME_H / 2
    const top = cy - ch / 2
    const pad = 30
    const x0 = cx - cw / 2 + pad

    objs.push(this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.85).setOrigin(0).setDepth(500).setInteractive())
    objs.push(this.add.rectangle(cx, cy, cw, ch, PAL.panel).setStrokeStyle(2, PAL.scrub).setDepth(501))
    objs.push(this.add.text(x0, top + pad, 'MOLECULAR PATHOLOGY', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(502))
    objs.push(
      this.add
        .text(x0, top + pad + 20, 'NGS - Driver to Drug', { fontFamily: FONT, fontSize: '22px', color: css(PAL.scrub), fontStyle: 'bold', wordWrap: { width: cw - pad * 2 } })
        .setDepth(502),
    )
    objs.push(this.add.rectangle(x0, top + pad + 58, 120, 2, PAL.scrub).setOrigin(0).setDepth(502))

    const rows: [string, string][] = [
      ['WHY', 'The tumour panel sequenced these genes. A report is only useful if you can turn each variant into a treatment decision.'],
      ['DO', 'Click a variant on the left, then click the targeted therapy on the right that fits its pathway. A correct pair locks in green.'],
      ['GOAL', 'Match all five. Watch the two KRAS rows: the exact substitution decides whether a drug fits - or whether nothing does.'],
    ]
    let ry = top + pad + 80
    for (const [lab, body] of rows) {
      objs.push(this.add.text(x0, ry, lab, { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub), fontStyle: 'bold' }).setDepth(502))
      const b = this.add.text(x0 + 56, ry - 1, body, { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream), wordWrap: { width: cw - pad * 2 - 56 }, lineSpacing: 4 }).setDepth(502)
      objs.push(b)
      ry += Math.max(b.height, 18) + 14
    }

    const begin = new Button(this, {
      x: cx + cw / 2 - 96,
      y: cy + ch / 2 - 34,
      w: 152,
      h: 40,
      label: 'Begin ▸',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => {
        objs.forEach((o) => o.destroy())
        begin.destroy()
      },
    })
    begin.setDepth(503)
  }

  // ---- win ----
  private win(): void {
    if (this.done) return
    this.done = true
    this.phase = 'done'
    Audio.sfx('win')

    if (!isPractice(this.launch)) {
      const c = State.case(CASE_ID)
      if (!c.roomsCleared.includes('ngs')) c.roomsCleared.push('ngs')
      State.save()
    }

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(600).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(601)
    const bg = this.add.rectangle(0, 0, 720, 356, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -152, 'MOLECULAR TUMOUR BOARD', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -126, 'Panel matched - every driver actioned', { fontFamily: FONT, fontSize: '21px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -94,
        'You turned five variants into five decisions: EGFR exon 19 del -> osimertinib, BRAF V600E -> BRAF + MEK, ' +
          'ALK fusion -> alectinib, KRAS G12C -> sotorasib, and KRAS G12D -> no targeted match (chemotherapy).\n\n' +
          'The crux is the two KRAS rows. G12C and G12D differ by a single amino acid, but only G12C offers the ' +
          'covalent cysteine sotorasib needs - so one is targetable and one, for now, is not. "KRAS-mutant" is not a ' +
          'treatment; the exact variant is.\n\n' +
          'Real-world grounding: this is the molecular tumour board loop - sequence the tumour, tier each variant, and ' +
          'match the actionable drivers to therapy while being honest about the ones nothing yet targets.',
        { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: 656 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 150, w: 210, h: 44, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(602)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 150,
      w: 210,
      h: 44,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'NGS panel matched: every driver actioned, including the KRAS G12D with no targeted option. ✓'),
    }).setDepth(602)
  }

  // ---- headless test hook ----
  public autoWinForTest(): void {
    this.done = false
    for (const card of this.vcards) {
      if (this.isLinkedV(card)) continue
      const tile = this.dtiles.find((t) => t.def.id === card.def.drug)
      if (!tile) continue
      this.sel = card
      this.pickDrug(tile)
    }
  }
}
