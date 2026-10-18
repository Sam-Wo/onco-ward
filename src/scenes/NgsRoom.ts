// Next-generation sequencing (NGS) lab (diagnostic prototype). The other lab rooms read ONE analyte (count
// HER2 signals, score a membrane, estimate a proportion). NGS reads the tumour's DNA itself, so this room
// walks the whole pipeline from light to treatment in three beats, each a different feel:
//
//   1 SEQUENCE. Sequencing by synthesis on a magnified flow-cell tile. Every cycle one fluorescent base
//              adds to every cluster and the camera images its colour; the player CALLS their cluster's
//              colour (A/C/G/T) before the timer runs out. Late cycles blur (phasing) and base quality
//              falls. Miscalls are kept - they reappear later as stray mismatches in the player's own read.
//   2 ALIGN & CALL. The genome-browser pileup. Slide a few reads along the reference until they fit
//              (matches go grey, only disagreements stay coloured, as in IGV), then let the aligner place
//              the rest. Three columns disagree with the reference; the player triages each against the
//              matched normal: germline SNP (half the reads, tumour AND blood), sequencing error (one
//              low-quality read), or the true somatic variant - BRAF c.1799T>A, codon 600 GTG->GAG, V600E.
//   3 ACTION.  A short molecular-tumour-board match: the V600E just called plus two KRAS reports, matched to
//              their therapy - the G12C vs G12D trap (same gene, only G12C has the covalent cysteine).
//
// Teaching line: a variant is not "a letter that differs" - it is a difference seen again and again, at
// good quality, in the tumour and not in the blood. Only then does it name a drug.
//
// PROTOTYPE: writes NOTHING to State in practice / standalone mode. Scene key 'NgsRoom'. Wired into a
// campaign case it would record an 'ngs' token.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { Audio } from '../systems/audio'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { State } from '../state/GameState'

const CASE_ID = 'ngs_panel'

// Base colours - the same key as the NGS method animation in the Library (systems/viz/NgsSequencing).
const BASE: Record<string, number> = {
  A: 0x54c878, // green
  C: 0x4aa9c2, // blue
  G: 0xe0a23c, // amber
  T: 0xf05563, // red
}
const BASE_NAME: Record<string, string> = { A: 'green', C: 'blue', G: 'amber', T: 'red' }

// ---- the genome window: 24 bases of BRAF exon 15 around codon 600 (coding strand) ----
const REF = 'GGTCTAGCTACAGTGAAATCTCGA'.split('')
const COLS = REF.length
const RL = 10 // read length
const VAR_COL = 13 // c.1799T>A - the middle base of codon 600 (GTG -> GAG)
const VAR_ALT = 'A'
const GERM_COL = 5 // an inherited heterozygous SNP - synonymous (L597 CTA -> CTG, still leucine)
const GERM_ALT = 'G'
const ERR_COL = 19 // a one-read sequencing artefact
const ERR_ALT = 'G'
const MINE_OFF = 8 // the player's own cluster reads REF[8..17]
const TRUTH = REF.slice(MINE_OFF, MINE_OFF + RL)
TRUTH[VAR_COL - MINE_OFF] = VAR_ALT

// Read start positions: the first four are aligned by hand (the player's own read first), the rest by
// the aligner. Coverers of the variant column carry the alt by VAR_PICKS (7 of 16, ~44% VAF).
const OFFSETS = [8, 2, 10, 12, 0, 1, 3, 4, 5, 6, 7, 9, 11, 13, 14, 0, 3, 5, 6, 8, 9, 11, 13, 14]
const MANUAL = 4
const VAR_PICKS = [0, 2, 4, 7, 9, 12, 14]
const ERR_READ = 3

// Phred base quality per cycle - falls off as the strands dephase.
const QUAL = [38, 38, 37, 37, 36, 35, 33, 30, 27, 24]

// ---- geometry ----
const CELL = 34
const PX0 = (GAME_W - COLS * CELL) / 2
const REF_Y = 110
const PILE_Y = 134
const TRAY_Y = 372

interface Read {
  off: number
  seq: string[]
  mine?: boolean
  lowQ?: number // index of a low-quality base (drawn faded)
  row: number
}

type FlagKind = 'somatic' | 'germline' | 'error'
interface Flag {
  col: number
  alt: string
  kind: FlagKind
  normal: [number, number] // matched-normal alt reads / depth
  quality: string
}
// Triage order: the two impostors first, the real driver last (it carries the reveal).
const FLAGS: Flag[] = [
  { col: GERM_COL, alt: GERM_ALT, kind: 'germline', normal: [9, 18], quality: 'high, on both strands' },
  { col: ERR_COL, alt: ERR_ALT, kind: 'error', normal: [0, 17], quality: 'low (Q11), one strand only' },
  { col: VAR_COL, alt: VAR_ALT, kind: 'somatic', normal: [0, 18], quality: 'high, on both strands' },
]
const KIND_LABEL: Record<FlagKind, string> = { somatic: 'SOMATIC', germline: 'germline', error: 'artefact' }

// ---- beat 3: the tumour-board match ----
interface Variant {
  id: string
  gene: string
  change: string
  tumour: string
  vaf: string
  drug: string // the correct drug id (or 'none')
  why: string // shown when the correct match locks
}
interface Drug {
  id: string
  name: string
  sub: string
}
const DRUGS: Drug[] = [
  { id: 'braftram', name: 'Dabrafenib + Trametinib', sub: 'BRAF + MEK inhibitor' },
  { id: 'soto', name: 'Sotorasib', sub: 'KRAS G12C inhibitor' },
  { id: 'osi', name: 'Osimertinib', sub: '3rd-gen EGFR TKI' },
  { id: 'none', name: 'No targeted match', sub: 'Cytotoxic chemotherapy' },
]
const LX = 26
const CW = 344
const RX = 590
const DW = 344
const CARD_H = 70

type Phase = 'intro' | 'seq' | 'align' | 'triage' | 'match' | 'done'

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
  private phase: Phase = 'intro'
  private done = false

  // chrome
  private title!: Phaser.GameObjects.Text
  private sub!: Phaser.GameObjects.Text
  private steps: Phaser.GameObjects.Text[] = []
  private feedback!: Phaser.GameObjects.Text
  private beat: Phaser.GameObjects.GameObject[] = [] // everything owned by the current beat
  private introObjs: Phaser.GameObjects.GameObject[] = []

  // beat 1 - sequencer
  private cycle = 0
  private calls: string[] = []
  private awaiting = false
  private clusters: Phaser.GameObjects.Arc[] = []
  private mine!: Phaser.GameObjects.Arc
  private mineBlur!: Phaser.GameObjects.Arc
  private slots: { rect: Phaser.GameObjects.Rectangle; txt: Phaser.GameObjects.Text }[] = []
  private qGfx!: Phaser.GameObjects.Graphics
  private stageTxt: Phaser.GameObjects.Text[] = []
  private cycleTxt!: Phaser.GameObjects.Text
  private timerBar!: Phaser.GameObjects.Rectangle
  private timerTween?: Phaser.Tweens.Tween
  private baseBtns: Button[] = []

  // beat 2 - pileup
  private reads: Read[] = []
  private rowH = 13
  private pileBottom = 0
  private aligned = 0
  private alignedTxt!: Phaser.GameObjects.Text
  private manualIdx = 0
  private tray: Read | null = null
  private trayOff = 0
  private trayObjs: Phaser.GameObjects.GameObject[] = []
  private trayCells: { rect: Phaser.GameObjects.Rectangle; txt: Phaser.GameObjects.Text }[] = []
  private trayGuide!: Phaser.GameObjects.Rectangle
  private trayHit!: Phaser.GameObjects.Rectangle
  private trayMatchTxt!: Phaser.GameObjects.Text
  private dragging = false
  private grabDx = 0
  private flagIdx = 0
  private flagObjs: Phaser.GameObjects.GameObject[] = []
  private flagHl: { hl: Phaser.GameObjects.Rectangle; chip: Phaser.GameObjects.Text }[] = []
  private vafPct = 0

  // beat 3 - match
  private vcards: VCard[] = []
  private dtiles: DTile[] = []
  private sel: VCard | null = null
  private links: { v: VCard; d: DTile }[] = []
  private lineGfx!: Phaser.GameObjects.Graphics
  private pointer = { x: 0, y: 0 }
  private variants: Variant[] = []

  constructor() {
    super('NgsRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    this.phase = 'intro'
    this.done = false
    this.beat = []
    this.steps = []
    this.calls = []
    this.reads = []
    this.vcards = []
    this.dtiles = []
    this.sel = null
    this.links = []
    this.tray = null
    this.dragging = false

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    this.title = label(this, GAME_W / 2, 22, '', 18, PAL.scrub)
    this.sub = label(this, GAME_W / 2, 44, '', 12, PAL.muted)
    this.buildSteps()
    addExitHatch(this, this.launch)

    this.feedback = this.add
      .text(GAME_W / 2, 500, '', { fontFamily: FONT, fontSize: '12.5px', color: css(PAL.warn), align: 'center', wordWrap: { width: 900 }, lineSpacing: 3 })
      .setOrigin(0.5, 0)
      .setDepth(5)

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      this.pointer.x = p.worldX
      this.pointer.y = p.worldY
      if (this.phase === 'match' && this.sel) this.drawLines()
      if (this.phase === 'align' && this.dragging) this.dragTo(p.worldX)
    })
    this.input.on('pointerup', () => {
      if (!this.dragging) return
      this.dragging = false
      this.attemptPlace()
    })
    const onKey = (e: KeyboardEvent): void => {
      const k = e.key.toUpperCase()
      if (this.phase === 'seq' && k.length === 1 && 'ACGT'.includes(k)) this.call(k)
      else if (this.phase === 'align' && this.tray) {
        if (e.key === 'ArrowLeft') this.nudge(-1)
        else if (e.key === 'ArrowRight') this.nudge(1)
        else if (e.key === 'Enter' || e.key === ' ') this.attemptPlace()
      }
    }
    this.input.keyboard?.on('keydown', onKey)
    this.events.once('shutdown', () => this.input.keyboard?.off('keydown', onKey))

    this.showIntro()
  }

  // ---- shared chrome ----
  private buildSteps(): void {
    const names = ['1  Sequence', '2  Align & call', '3  Treat']
    names.forEach((n, i) => {
      const t = this.add
        .text(GAME_W / 2 + (i - 1) * 150, 66, n, { fontFamily: FONT, fontSize: '11px', color: css(PAL.line) })
        .setOrigin(0.5)
        .setDepth(2)
      this.steps.push(t)
    })
  }

  private setStep(i: number): void {
    this.steps.forEach((t, j) => t.setColor(css(j === i ? PAL.scrub : j < i ? PAL.good : PAL.line)))
  }

  private setHeader(title: string, sub: string): void {
    this.title.setText(title)
    this.sub.setText(sub)
  }

  private setFeedback(msg: string, color: number = PAL.warn, y = 500): void {
    this.feedback.setY(y).setText(msg).setColor(css(color))
  }

  private clearBeat(): void {
    this.timerTween?.stop()
    this.timerTween = undefined
    this.time.removeAllEvents()
    this.beat.forEach((o) => o.destroy())
    this.beat = []
    this.clearTray()
    this.clearFlagObjs()
    this.setFeedback('')
  }

  private keep<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.beat.push(o)
    return o
  }

  // =====================================================================================================
  // BEAT 1 - sequencing by synthesis
  // =====================================================================================================
  private startSeq(): void {
    this.clearBeat()
    this.phase = 'seq'
    this.setStep(0)
    this.setHeader('NGS  ·  SEQUENCING BY SYNTHESIS', 'Each cycle adds ONE fluorescent base to every cluster. Call the colour of your cluster (tap, or press A / C / G / T).')
    this.cycle = 0
    this.calls = []
    this.clusters = []
    this.slots = []
    this.stageTxt = []
    this.baseBtns = []

    // flow-cell tile
    this.keep(this.add.rectangle(40, 90, 430, 308, PAL.ink).setOrigin(0).setStrokeStyle(2, PAL.line))
    this.keep(this.add.text(52, 98, 'FLOW CELL  ·  one tile, magnified', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }))
    const rnd = new Phaser.Math.RandomDataGenerator(['ngs-tile'])
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 10; c++) {
        if (r === 2 && c === 4) continue // the player's cluster sits here
        const x = 74 + c * 40 + rnd.between(-6, 6)
        const y = 138 + r * 40 + rnd.between(-6, 6)
        this.clusters.push(this.keep(this.add.circle(x, y, rnd.between(7, 10), 0x24303d).setDepth(2)))
      }
    }
    const mx = 74 + 4 * 40
    const my = 138 + 2 * 40
    this.mine = this.keep(this.add.circle(mx, my, 14, 0x24303d).setStrokeStyle(2, PAL.cream).setDepth(3))
    this.mineBlur = this.keep(this.add.circle(mx + 4, my + 3, 7, 0x24303d, 0).setDepth(4))
    this.keep(this.add.text(mx, my - 26, 'your cluster', { fontFamily: FONT, fontSize: '10px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(4))

    // timer + stage strip under the tile
    this.keep(this.add.rectangle(52, 380, 406, 6, PAL.panel).setOrigin(0, 0.5))
    this.timerBar = this.keep(this.add.rectangle(52, 380, 406, 6, PAL.antigen).setOrigin(0, 0.5).setVisible(false))
    this.cycleTxt = this.keep(this.add.text(52, 410, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream) }).setOrigin(0, 0.5))
    ;['incorporate', 'image', 'cleave'].forEach((s, i) => {
      this.stageTxt.push(this.keep(this.add.text(200 + i * 92, 410, s, { fontFamily: FONT, fontSize: '11px', color: css(PAL.line) }).setOrigin(0, 0.5)))
    })

    // the read being built
    this.keep(this.add.text(500, 98, 'YOUR READ', { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) }))
    for (let i = 0; i < RL; i++) {
      const x = 500 + i * 42
      const rect = this.keep(this.add.rectangle(x, 118, 36, 44, PAL.panel).setOrigin(0).setStrokeStyle(2, PAL.line))
      const txt = this.keep(this.add.text(x + 18, 140, '', { fontFamily: FONT, fontSize: '20px', color: css(PAL.cream) }).setOrigin(0.5))
      this.slots.push({ rect, txt })
    }
    this.keep(this.add.text(500, 176, 'BASE QUALITY  (Phred Q, higher = more certain)', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }))
    this.qGfx = this.keep(this.add.graphics())
    this.keep(
      this.add.text(
        500,
        268,
        'How it works: the camera images every cluster at once. Each cluster is millions of copies of one DNA ' +
          'fragment, so it glows in the colour of the base just added. Then the dye is cleaved off and the next ' +
          'cycle begins. The run of colours IS the read.',
        { fontFamily: FONT, fontSize: '11.5px', color: css(PAL.muted), wordWrap: { width: 420 }, lineSpacing: 4 },
      ),
    )

    // A C G T call buttons (big, thumb-sized)
    ;['A', 'C', 'G', 'T'].forEach((b, i) => {
      const btn = new Button(this, { x: GAME_W / 2 + (i - 1.5) * 124, y: 462, w: 110, h: 52, label: b, color: BASE[b], hover: BASE[b], textColor: PAL.ink, fontSize: 24, onClick: () => this.call(b) })
      this.baseBtns.push(this.keep(btn))
    })

    this.nextCycle()
  }

  private nextCycle(): void {
    if (this.cycle >= RL) return this.finishSeq()
    const c = this.cycle
    this.cycleTxt.setText(`Cycle ${c + 1} / ${RL}`)
    this.setStage(0)
    // incorporate: everything goes dark, the polymerase adds one labelled base
    for (const cl of this.clusters) cl.setFillStyle(0x24303d, 1)
    this.mine.setFillStyle(0x24303d, 1)
    this.mineBlur.setFillStyle(0x24303d, 0)
    this.tweens.add({ targets: this.mine, scale: { from: 1, to: 1.12 }, duration: 160, yoyo: true })
    this.time.delayedCall(380, () => this.imageCycle())
  }

  private imageCycle(): void {
    const c = this.cycle
    this.setStage(1)
    const bases = ['A', 'C', 'G', 'T']
    for (const cl of this.clusters) cl.setFillStyle(BASE[Phaser.Utils.Array.GetRandom(bases)], Phaser.Math.FloatBetween(0.6, 0.95))
    const truth = TRUTH[c]
    this.mine.setFillStyle(BASE[truth], 1)
    // Phasing: from cycle 7 a share of the strands lags/leads, mixing a second colour into the cluster.
    if (c >= 6) {
      const next = TRUTH[c + 1]
      const prev = TRUTH[c - 1]
      const other = next && next !== truth ? next : prev !== truth ? prev : 'C'
      this.mineBlur.setFillStyle(BASE[other], [0.35, 0.45, 0.52, 0.58][c - 6])
      this.mine.setFillStyle(BASE[truth], 0.85)
    }
    this.awaiting = true

    if (c === 0) this.setFeedback(`Your cluster glows ${BASE_NAME[truth]}. Call that base.`, PAL.cream)
    else if (c === 1) this.setFeedback('Next cycle, next base. Call it again.', PAL.cream)
    else if (c === 2) this.setFeedback('Now the sequencer keeps its pace: call before the bar runs out.', PAL.cream)
    else if (c === 6) this.setFeedback('Late cycles blur: a few strands fall out of step (phasing) and mix in a neighbour colour. Go with the dominant one.', PAL.warn)

    // the first two cycles are untimed so the colour key can sink in
    this.timerBar.setVisible(c >= 2)
    if (c >= 2) {
      const ms = c < 6 ? 2300 : 1900
      this.timerBar.setScale(1, 1)
      this.timerTween = this.tweens.add({ targets: this.timerBar, scaleX: 0, duration: ms, onComplete: () => this.call('N') })
    }
  }

  private setStage(i: number): void {
    this.stageTxt.forEach((t, j) => t.setColor(css(j === i ? PAL.antigen : PAL.line)))
  }

  private call(b: string): void {
    if (this.phase !== 'seq' || !this.awaiting) return
    this.awaiting = false
    this.timerTween?.stop()
    this.timerTween = undefined
    const c = this.cycle
    const truth = TRUTH[c]
    this.calls.push(b)
    const slot = this.slots[c]
    slot.txt.setText(b).setColor(css(BASE[b] ?? PAL.muted))
    if (b === truth) {
      Audio.sfx('bind')
      slot.rect.setStrokeStyle(2, PAL.good)
      if (c > 2 && c !== 6) this.setFeedback('')
    } else {
      Audio.sfx('back')
      slot.rect.setStrokeStyle(2, PAL.bad)
      if (b === 'N') this.setFeedback(`Too slow - no call, so the base is recorded as N (unknown). It was ${BASE_NAME[truth]} (${truth}).`, PAL.bad)
      else this.setFeedback(`Miscall - it glowed ${BASE_NAME[truth]} (${truth}). Errors like this turn up later as stray mismatches.`, PAL.bad)
    }
    this.drawQuality()

    // cleave: the dye and the terminator come off, ready for the next base
    this.setStage(2)
    this.tweens.add({ targets: [...this.clusters, this.mine, this.mineBlur], alpha: 0.25, duration: 200, yoyo: true })
    this.time.delayedCall(420, () => {
      this.cycle++
      this.nextCycle()
    })
  }

  private drawQuality(): void {
    const g = this.qGfx
    g.clear()
    this.calls.forEach((b, i) => {
      const q = b === 'N' ? 2 : QUAL[i]
      const h = q * 1.6
      g.fillStyle(q >= 30 ? PAL.good : q >= 20 ? PAL.warn : PAL.bad, 0.85).fillRect(500 + i * 42 + 8, 254 - h, 20, h)
    })
  }

  private finishSeq(): void {
    this.awaiting = false
    this.timerBar.setVisible(false)
    this.setStage(-1)
    this.cycleTxt.setText('Run complete')
    this.baseBtns.forEach((b) => b.setVisible(false))
    const right = this.calls.filter((b, i) => b === TRUTH[i]).length
    Audio.sfx('confirm')
    this.setFeedback(
      `Read complete: ${this.calls.join('')}  (${right}/${RL} called right). That is ONE cluster. A real run images millions at once - ` +
        'millions of short reads like this, and on its own no single read can be trusted.',
      PAL.cream,
      424,
    )
    const go = new Button(this, { x: GAME_W / 2, y: 496, w: 240, h: 44, label: 'Align the reads ▸', color: PAL.scrub, textColor: PAL.ink, onClick: () => this.startAlign() })
    go.setPulse(true)
    this.keep(go)
  }

  // =====================================================================================================
  // BEAT 2 - align the reads, then call the variants
  // =====================================================================================================
  private buildReads(): void {
    this.reads = OFFSETS.map((off, i) => ({ off, seq: REF.slice(off, off + RL), row: 0, mine: i === 0 }))
    let k = 0
    let g = 0
    this.reads.forEach((r, i) => {
      if (r.off <= VAR_COL && VAR_COL < r.off + RL) {
        if (VAR_PICKS.includes(k)) r.seq[VAR_COL - r.off] = VAR_ALT
        k++
      }
      if (r.off <= GERM_COL && GERM_COL < r.off + RL) {
        if (g % 2 === 0) r.seq[GERM_COL - r.off] = GERM_ALT
        g++
      }
      if (i === ERR_READ) {
        r.seq[ERR_COL - r.off] = ERR_ALT
        r.lowQ = ERR_COL - r.off
      }
    })
    // the player's own read is exactly what they called, miscalls and all
    const calls = this.calls.length === RL ? this.calls : TRUTH
    this.reads[0].seq = calls.slice()

    // greedy row packing, genome-browser style
    const ends: number[] = []
    for (const r of this.reads) {
      let row = ends.findIndex((e) => e <= r.off)
      if (row < 0) {
        row = ends.length
        ends.push(0)
      }
      ends[row] = r.off + RL
      r.row = row
    }
    this.rowH = Math.min(13, Math.floor(170 / ends.length))
    this.pileBottom = PILE_Y + ends.length * this.rowH

    const s = this.colStats(VAR_COL, VAR_ALT)
    this.vafPct = Math.round((100 * s.alt) / Math.max(1, s.depth))
  }

  private colStats(col: number, alt: string): { alt: number; depth: number } {
    let a = 0
    let d = 0
    for (const r of this.reads) {
      if (col < r.off || col >= r.off + RL) continue
      d++
      if (r.seq[col - r.off] === alt) a++
    }
    return { alt: a, depth: d }
  }

  private startAlign(): void {
    this.clearBeat()
    this.phase = 'align'
    this.setStep(1)
    this.setHeader('NGS  ·  ALIGN THE READS', 'Drag each read along the reference (or use ◀ ▶) until it lines up, then place it.')
    this.buildReads()
    this.aligned = 0
    this.manualIdx = 0

    // reference track
    this.keep(this.add.text(PX0, 86, 'REFERENCE  ·  BRAF exon 15', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setOrigin(0, 0.5))
    REF.forEach((b, col) => {
      const x = PX0 + col * CELL
      this.keep(this.add.rectangle(x + 1, REF_Y - 14, CELL - 2, 28, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line))
      this.keep(this.add.text(x + CELL / 2, REF_Y, b, { fontFamily: FONT, fontSize: '15px', color: css(BASE[b]) }).setOrigin(0.5))
    })
    this.alignedTxt = this.keep(
      this.add.text(PX0 + COLS * CELL, 86, '', { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) }).setOrigin(1, 0.5),
    )
    this.updateAligned()
    this.showTrayRead()
  }

  private updateAligned(): void {
    this.alignedTxt.setText(`Reads aligned  ${this.aligned} / ${this.reads.length}`)
  }

  private clearTray(): void {
    this.trayObjs.forEach((o) => o.destroy())
    this.trayObjs = []
    this.trayCells = []
    this.tray = null
  }

  private showTrayRead(): void {
    this.clearTray()
    const r = this.reads[this.manualIdx]
    this.tray = r
    const span = COLS - RL + 1
    this.trayOff = (r.off + 7) % span
    if (this.trayOff === r.off) this.trayOff = (r.off + 3) % span

    const head = this.manualIdx === 0 ? 'YOUR READ (from the flow cell)' : `READ ${this.manualIdx + 1} OF ${MANUAL}`
    this.trayObjs.push(this.add.text(PX0, TRAY_Y - 26, head, { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) }).setOrigin(0, 0.5))
    this.trayMatchTxt = this.add.text(PX0 + COLS * CELL, TRAY_Y - 26, '', { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setOrigin(1, 0.5)
    this.trayObjs.push(this.trayMatchTxt)
    // a faint column guide from the read up to the reference, so the eye compares the right stretch
    this.trayGuide = this.add.rectangle(0, REF_Y - 15, RL * CELL, TRAY_Y + 30 - (REF_Y - 15), PAL.antigen, 0.05).setOrigin(0).setDepth(1)
    this.trayObjs.push(this.trayGuide)
    r.seq.forEach((b) => {
      const rect = this.add.rectangle(0, TRAY_Y, CELL - 2, 30, PAL.panelHi).setOrigin(0).setDepth(6)
      const txt = this.add.text(0, TRAY_Y + 15, b, { fontFamily: FONT, fontSize: '16px', color: css(BASE[b] ?? PAL.muted) }).setOrigin(0.5).setDepth(7)
      this.trayCells.push({ rect, txt })
      this.trayObjs.push(rect, txt)
    })
    const hit = this.add.rectangle(0, TRAY_Y - 6, RL * CELL, 42, 0xffffff, 0.001).setOrigin(0).setDepth(8).setInteractive({ useHandCursor: true })
    this.trayHit = hit
    hit.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!this.tray) return
      this.dragging = true
      this.grabDx = p.worldX - (PX0 + this.trayOff * CELL)
    })
    this.trayObjs.push(hit)

    const left = new Button(this, { x: GAME_W / 2 - 150, y: 452, w: 70, h: 40, label: '◀', onClick: () => this.nudge(-1) })
    const place = new Button(this, { x: GAME_W / 2, y: 452, w: 170, h: 40, label: 'Place read ▾', color: PAL.scrub, textColor: PAL.ink, fontSize: 16, onClick: () => this.attemptPlace() })
    const right = new Button(this, { x: GAME_W / 2 + 150, y: 452, w: 70, h: 40, label: '▶', onClick: () => this.nudge(1) })
    this.trayObjs.push(left, place, right)
    this.renderTray()
    if (this.manualIdx === 0) this.setFeedback('Find where your read belongs: slide it until (almost) every base matches the reference above it.', PAL.muted, 482)
  }

  private renderTray(): void {
    const r = this.tray
    if (!r) return
    const x0 = PX0 + this.trayOff * CELL
    let m = 0
    this.trayCells.forEach((c, i) => {
      const x = x0 + i * CELL
      const ok = r.seq[i] === REF[this.trayOff + i]
      if (ok) m++
      c.rect.setPosition(x + 1, TRAY_Y).setStrokeStyle(2, ok ? PAL.good : PAL.bad)
      c.txt.setPosition(x + CELL / 2, TRAY_Y + 15)
    })
    this.trayHit.setX(x0)
    this.trayGuide.setX(x0)
    this.trayMatchTxt.setText(`${m} / ${RL} bases match here`).setColor(css(m >= RL - 2 ? PAL.good : PAL.muted))
  }

  private dragTo(px: number): void {
    const off = Phaser.Math.Clamp(Math.round((px - this.grabDx - PX0) / CELL), 0, COLS - RL)
    if (off === this.trayOff) return
    this.trayOff = off
    Audio.sfx('hover')
    this.renderTray()
  }

  private nudge(d: number): void {
    if (!this.tray) return
    this.trayOff = Phaser.Math.Clamp(this.trayOff + d, 0, COLS - RL)
    this.renderTray()
  }

  private attemptPlace(): void {
    const r = this.tray
    if (this.phase !== 'align' || !r) return
    if (this.trayOff !== r.off) {
      const m = r.seq.filter((b, i) => b === REF[this.trayOff + i]).length
      Audio.sfx('back')
      this.cameras.main.shake(100, 0.003)
      this.setFeedback(`Only ${m} of ${RL} bases agree with the reference here. Slide until the read lines up with its own stretch.`, PAL.bad, 482)
      return
    }
    Audio.sfx('confirm')
    const mism = r.seq.filter((b, i) => b !== REF[r.off + i]).length
    this.clearTray()
    this.drawPileRead(r, TRAY_Y)
    this.aligned++
    this.updateAligned()
    const notes = [
      `Your read locks in. Matching bases fade to grey - only the disagreements stay coloured, exactly like a genome browser.${mism > 0 ? ` It still shows ${mism} mismatch${mism > 1 ? 'es' : ''}.` : ''}`,
      'Placed. One base still disagrees - that is fine. Alignment is the BEST fit, not a perfect one: a read can carry a real variant, or an error.',
      'Placed. Watch the columns where coloured letters start stacking up.',
      'Placed. That is enough by hand.',
    ]
    this.setFeedback(notes[this.manualIdx], PAL.good, 482)
    this.manualIdx++
    if (this.manualIdx < MANUAL) this.time.delayedCall(450, () => this.showTrayRead())
    else this.offerAligner()
  }

  private drawPileRead(r: Read, fromY?: number): void {
    const objs: Phaser.GameObjects.GameObject[] = []
    const h = this.rowH - 3
    const y = PILE_Y + r.row * this.rowH
    const x = PX0 + r.off * CELL
    const bar = this.add.rectangle(x + 2, y, RL * CELL - 4, h, r.mine ? 0x4b6a80 : 0x46525f).setOrigin(0)
    if (r.mine) bar.setStrokeStyle(1, PAL.antigen)
    objs.push(bar)
    r.seq.forEach((b, i) => {
      const col = r.off + i
      if (b === REF[col]) return
      const faded = r.lowQ === i || b === 'N'
      objs.push(this.add.rectangle(PX0 + col * CELL + 2, y, CELL - 4, h, BASE[b] ?? PAL.muted, faded ? 0.4 : 1).setOrigin(0))
      objs.push(this.add.text(PX0 + col * CELL + CELL / 2, y + h / 2, b, { fontFamily: FONT, fontSize: '9px', color: css(PAL.ink) }).setOrigin(0.5))
    })
    const cont = this.keep(this.add.container(0, 0, objs).setDepth(3))
    if (fromY !== undefined) {
      cont.y = fromY - y
      this.tweens.add({ targets: cont, y: 0, duration: 320, ease: 'Cubic.easeOut' })
    } else {
      cont.setAlpha(0)
      this.tweens.add({ targets: cont, alpha: 1, duration: 200 })
    }
  }

  private offerAligner(): void {
    const btn = new Button(this, {
      x: GAME_W / 2,
      y: 452,
      w: 300,
      h: 44,
      label: `Run the aligner ▸  (${this.reads.length - MANUAL} more reads)`,
      color: PAL.scrub,
      textColor: PAL.ink,
      fontSize: 15,
      onClick: () => {
        btn.destroy()
        this.runAligner()
      },
    })
    btn.setPulse(true)
    this.trayObjs.push(btn)
  }

  private runAligner(instant = false): void {
    this.clearTray()
    this.setFeedback('Software does this for millions of reads in minutes - each one placed where it fits best.', PAL.muted, 482)
    const rest = this.reads.slice(MANUAL)
    rest.forEach((r, j) => {
      const place = (): void => {
        this.drawPileRead(r)
        this.aligned++
        this.updateAligned()
        if (!instant && j % 3 === 0) Audio.sfx('hover')
      }
      if (instant) place()
      else this.time.delayedCall(j * 75, place)
    })
    if (instant) this.startTriage()
    else this.time.delayedCall(rest.length * 75 + 700, () => this.startTriage())
  }

  private clearFlagObjs(): void {
    this.flagObjs.forEach((o) => o.destroy())
    this.flagObjs = []
  }

  private startTriage(): void {
    this.phase = 'triage'
    this.setHeader('NGS  ·  CALL THE VARIANTS', 'Sample: metastatic melanoma, ~90% tumour cells, sequenced with a matched blood (normal) sample.')
    this.flagIdx = 0
    this.flagHl = []
    // every flagged column gets a highlight + a chip under the pileup; chips fill in as they're decided
    FLAGS.forEach((f) => {
      const x = PX0 + f.col * CELL
      const hl = this.keep(this.add.rectangle(x, REF_Y - 15, CELL, this.pileBottom - (REF_Y - 15) + 2, PAL.warn, 0.08).setOrigin(0).setStrokeStyle(1.5, PAL.warn, 0.5).setDepth(4))
      const chip = this.keep(this.add.text(x + CELL / 2, this.pileBottom + 10, '?', { fontFamily: FONT, fontSize: '11px', color: css(PAL.warn) }).setOrigin(0.5).setDepth(4))
      this.flagHl.push({ hl, chip })
    })
    this.showFlag()
  }

  private showFlag(): void {
    this.clearFlagObjs()
    const f = FLAGS[this.flagIdx]
    this.flagHl.forEach((h, i) => {
      if (i === this.flagIdx) h.hl.setFillStyle(PAL.warn, 0.2).setStrokeStyle(2, PAL.warn, 1)
      else if (i > this.flagIdx) h.hl.setFillStyle(PAL.warn, 0.06).setStrokeStyle(1.5, PAL.warn, 0.35)
    })
    const s = this.colStats(f.col, f.alt)
    const pct = Math.round((100 * s.alt) / Math.max(1, s.depth))
    const npct = Math.round((100 * f.normal[0]) / f.normal[1])
    const top = this.pileBottom + 24
    const objs = this.flagObjs
    objs.push(this.add.rectangle(PX0, top, COLS * CELL, 112, PAL.panel).setOrigin(0).setStrokeStyle(2, PAL.warn).setDepth(5))
    objs.push(
      this.add
        .text(PX0 + 16, top + 12, `Column ${this.flagIdx + 1} of ${FLAGS.length}:  reference ${REF[f.col]}, some reads say ${f.alt}`, { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream) })
        .setDepth(6),
    )
    const lines = [
      `Tumour reads:  ${s.alt} of ${s.depth} carry ${f.alt}  (${pct}%)`,
      `Matched normal (blood):  ${f.normal[0]} of ${f.normal[1]}  (${npct}%)`,
      `Base quality:  ${f.quality}`,
    ]
    lines.forEach((l, i) => objs.push(this.add.text(PX0 + 16, top + 38 + i * 19, l, { fontFamily: FONT, fontSize: '12.5px', color: css(PAL.muted) }).setDepth(6)))
    this.setFeedback('')

    const choices: [FlagKind, string][] = [
      ['somatic', 'Somatic (tumour only)'],
      ['germline', 'Germline (inherited)'],
      ['error', 'Sequencing error'],
    ]
    choices.forEach(([k, lab], i) => {
      objs.push(new Button(this, { x: PX0 + COLS * CELL - 126, y: top + 24 + i * 32, w: 220, h: 30, label: lab, fontSize: 14, onClick: () => this.answer(k) }).setDepth(7))
    })
  }

  private answer(k: FlagKind): void {
    if (this.phase !== 'triage') return
    const f = FLAGS[this.flagIdx]
    const s = this.colStats(f.col, f.alt)
    const top = this.pileBottom + 24
    if (k !== f.kind) {
      Audio.sfx('back')
      this.cameras.main.shake(100, 0.003)
      this.setFeedback(this.triageHint(f, k, s), PAL.bad, top + 120)
      return
    }
    Audio.sfx('confirm')
    const h = this.flagHl[this.flagIdx]
    const col = f.kind === 'somatic' ? PAL.bad : f.kind === 'germline' ? PAL.antigen : PAL.muted
    h.chip.setText(KIND_LABEL[f.kind]).setColor(css(col))
    h.hl.setFillStyle(col, f.kind === 'somatic' ? 0.18 : 0.05).setStrokeStyle(1.5, col, 0.6)
    this.clearFlagObjs()

    const pct = Math.round((100 * s.alt) / Math.max(1, s.depth))
    const why: Record<FlagKind, string> = {
      germline:
        'Right - a germline SNP. About half the reads in tumour AND blood alike: heterozygous, inherited, in every cell of the body. ' +
        'It is also silent: codon 597 CTA -> CTG still codes leucine. Comparing with the matched normal filters it out - not a tumour target.',
      error:
        'Right - a sequencing artefact. One low-quality read, on one strand, seen nowhere else. Depth protects you: one read can lie, twenty rarely do.',
      somatic:
        `Right - a true somatic variant: ${pct}% of tumour reads, absent from the blood, good quality on both strands. ` +
        `Codon 600 GTG -> GAG swaps valine for glutamate: BRAF V600E. With ~90% tumour cells, a VAF near 45% means one copy in ` +
        'essentially every tumour cell - a clonal driver.',
    }
    this.flagObjs.push(this.add.rectangle(PX0, top, COLS * CELL, 112, PAL.panel).setOrigin(0).setStrokeStyle(2, PAL.good).setDepth(5))
    this.flagObjs.push(
      this.add
        .text(PX0 + 16, top + 12, why[f.kind], { fontFamily: FONT, fontSize: '12.5px', color: css(PAL.good), wordWrap: { width: COLS * CELL - 32 }, lineSpacing: 4 })
        .setDepth(6),
    )
    this.setFeedback('')
    if (f.kind === 'somatic') this.revealCodon()

    const last = this.flagIdx === FLAGS.length - 1
    const next = new Button(this, {
      x: GAME_W / 2,
      y: Math.min(GAME_H - 26, top + 136),
      w: 260,
      h: 40,
      label: last ? 'To the tumour board ▸' : 'Next column ▸',
      color: PAL.scrub,
      textColor: PAL.ink,
      fontSize: 16,
      onClick: () => {
        if (last) this.startMatch()
        else {
          this.flagIdx++
          this.showFlag()
        }
      },
    })
    this.flagObjs.push(next)
  }

  private triageHint(f: Flag, k: FlagKind, s: { alt: number; depth: number }): string {
    if (f.kind === 'germline') {
      return k === 'somatic'
        ? 'Look at the blood: the same base is in half the NORMAL reads too. Something the patient was born with is not a tumour mutation.'
        : 'An error would show in one or two reads. This is in about half of ALL reads, tumour and blood - far too consistent to be noise.'
    }
    if (f.kind === 'error') {
      return k === 'somatic'
        ? `Only ${s.alt} read out of ${s.depth}, low quality, on one strand. At this depth a real variant would show up again and again.`
        : 'If it were inherited it would sit in about half the blood reads. It is in none - and in only one tumour read.'
    }
    return k === 'germline'
      ? 'Check the blood: no normal read carries it. Inherited variants are in every cell, so they would show in the normal too.'
      : `Too many independent reads (${s.alt} of ${s.depth}) at good quality on both strands. Errors do not pile up at one spot like this.`
  }

  private revealCodon(): void {
    const x0 = PX0 + 12 * CELL
    const g = this.keep(this.add.graphics().setDepth(4))
    g.lineStyle(2, PAL.bad, 1)
    g.lineBetween(x0 + 3, 94, x0 + 3 * CELL - 3, 94)
    g.lineBetween(x0 + 3, 94, x0 + 3, 98)
    g.lineBetween(x0 + 3 * CELL - 3, 94, x0 + 3 * CELL - 3, 98)
    const t = this.keep(
      this.add.text(x0 + 1.5 * CELL, 85, 'codon 600:  GTG -> GAG  =  Val -> Glu  ·  BRAF V600E', { fontFamily: FONT, fontSize: '11px', color: css(PAL.bad) }).setOrigin(0.5).setDepth(5),
    )
    t.setAlpha(0)
    this.tweens.add({ targets: t, alpha: 1, duration: 400 })
  }

  // =====================================================================================================
  // BEAT 3 - molecular tumour board: driver -> drug
  // =====================================================================================================
  private startMatch(): void {
    this.clearBeat()
    this.flagHl = []
    this.phase = 'match'
    this.setStep(2)
    this.setHeader('NGS  ·  MOLECULAR TUMOUR BOARD', "Your BRAF call joins two other patients' reports. Match each driver to the therapy that targets it - or to none.")
    if (!this.reads.length) this.buildReads()
    this.vcards = []
    this.dtiles = []
    this.links = []
    this.sel = null
    this.variants = [
      { id: 'braf', gene: 'BRAF', change: 'V600E', tumour: 'Melanoma  ·  the read you just called', vaf: `${this.vafPct}%`, drug: 'braftram', why: 'BRAF V600E locks the MAPK cascade on - a BRAF inhibitor is paired with a MEK inhibitor to stop paradoxical reactivation.' },
      { id: 'g12c', gene: 'KRAS', change: 'G12C', tumour: 'Lung adenocarcinoma', vaf: '31%', drug: 'soto', why: 'KRAS G12C creates a covalent cysteine pocket - sotorasib traps the protein in its OFF state.' },
      { id: 'g12d', gene: 'KRAS', change: 'G12D', tumour: 'Pancreatic adenocarcinoma', vaf: '40%', drug: 'none', why: 'KRAS G12D has NO approved targeted drug - the cysteine sotorasib needs is not there. Same gene as G12C, different substitution, different answer: chemotherapy.' },
    ]

    this.keep(this.add.text(LX + 4, 86, 'SEQUENCING REPORTS', { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) }))
    this.keep(this.add.text(RX + DW - 4, 86, 'THERAPIES', { fontFamily: FONT, fontSize: '11px', color: css(PAL.antigen) }).setOrigin(1, 0))
    this.lineGfx = this.keep(this.add.graphics().setDepth(1))

    this.variants.forEach((v, i) => {
      const y = 112 + i * 104
      const rect = this.keep(this.add.rectangle(LX, y, CW, CARD_H + 10, PAL.panel).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(3).setInteractive({ useHandCursor: true }))
      this.keep(this.add.rectangle(LX, y, 4, CARD_H + 10, i === 0 ? PAL.bad : PAL.antigen).setOrigin(0).setDepth(4))
      this.keep(this.add.text(LX + 16, y + 10, `${v.gene}  ${v.change}`, { fontFamily: FONT, fontSize: '16px', color: css(PAL.cream) }).setDepth(4))
      this.keep(this.add.text(LX + 16, y + 34, v.tumour, { fontFamily: FONT, fontSize: '11px', color: css(i === 0 ? PAL.warn : PAL.muted) }).setDepth(4))
      this.keep(this.add.text(LX + 16, y + 54, `VAF ${v.vaf}`, { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setDepth(4))
      const card: VCard = { def: v, rect, y }
      rect.on('pointerover', () => !this.isLinkedV(card) && this.sel !== card && rect.setStrokeStyle(2, PAL.antigen))
      rect.on('pointerout', () => !this.isLinkedV(card) && this.sel !== card && rect.setStrokeStyle(2, PAL.line))
      rect.on('pointerdown', () => this.pickVariant(card))
      this.vcards.push(card)
    })

    const order = DRUGS.slice()
    Phaser.Utils.Array.Shuffle(order)
    order.forEach((d, i) => {
      const y = 106 + i * 84
      const rect = this.keep(this.add.rectangle(RX, y, DW, CARD_H, PAL.panelHi).setOrigin(0).setStrokeStyle(2, PAL.line).setDepth(3).setInteractive({ useHandCursor: true }))
      this.keep(this.add.rectangle(RX, y, 4, CARD_H, PAL.scrub).setOrigin(0).setDepth(4))
      this.keep(this.add.text(RX + 18, y + 18, d.name, { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) }).setDepth(4))
      this.keep(this.add.text(RX + 18, y + 42, d.sub, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setDepth(4))
      const tile: DTile = { def: d, rect, y }
      rect.on('pointerover', () => !this.isLinkedD(tile) && rect.setStrokeStyle(2, PAL.scrub))
      rect.on('pointerout', () => !this.isLinkedD(tile) && rect.setStrokeStyle(2, PAL.line))
      rect.on('pointerdown', () => this.pickDrug(tile))
      this.dtiles.push(tile)
    })

    this.setFeedback('Tap a report on the left, then the therapy on the right. One therapy fits none of them.', PAL.muted, 456)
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
    this.setFeedback(`${card.def.gene} ${card.def.change} selected. Now pick the therapy that targets it.`, PAL.muted, 456)
    this.drawLines()
  }

  private pickDrug(tile: DTile): void {
    if (this.phase !== 'match' || this.isLinkedD(tile)) return
    if (!this.sel) {
      this.setFeedback('Pick a report first, then its therapy.', PAL.warn, 456)
      return
    }
    const v = this.sel
    if (v.def.drug === tile.def.id) {
      Audio.sfx('confirm')
      this.links.push({ v, d: tile })
      v.rect.setStrokeStyle(2.5, PAL.good)
      tile.rect.setStrokeStyle(2.5, PAL.good)
      this.sel = null
      this.setFeedback(v.def.why, PAL.good, 456)
      this.drawLines()
      if (this.links.length === this.variants.length) this.time.delayedCall(900, () => this.win())
    } else {
      Audio.sfx('back')
      this.cameras.main.shake(110, 0.003)
      tile.rect.setStrokeStyle(2.5, PAL.bad)
      this.time.delayedCall(320, () => !this.isLinkedD(tile) && tile.rect.setStrokeStyle(2, PAL.line))
      this.setFeedback(this.wrongHint(v.def, tile.def), PAL.bad, 456)
    }
  }

  private wrongHint(v: Variant, d: Drug): string {
    if (d.id === 'osi') return 'Osimertinib is an EGFR inhibitor - none of these three reports is an EGFR variant.'
    if (v.drug === 'none') {
      if (d.id === 'soto') return 'Sotorasib binds a cysteine that only KRAS G12C has - G12D lacks it. This driver has no approved targeted match.'
      return `${d.name} does not fit KRAS G12D. In fact G12D has no approved targeted drug - that is the lesson.`
    }
    if (d.id === 'none') return `There IS a targeted therapy for ${v.gene} ${v.change} - look again at the shelf.`
    return `${d.name} targets something else. Match ${v.gene} ${v.change} to its own inhibitor.`
  }

  private drawLines(): void {
    const g = this.lineGfx
    g.clear()
    const aV = (c: VCard): { x: number; y: number } => ({ x: LX + CW, y: c.y + (CARD_H + 10) / 2 })
    const aD = (t: DTile): { x: number; y: number } => ({ x: RX, y: t.y + CARD_H / 2 })
    for (const l of this.links) {
      const a = aV(l.v)
      const b = aD(l.d)
      g.lineStyle(3, PAL.good, 0.9).lineBetween(a.x, a.y, b.x, b.y)
      g.fillStyle(PAL.good, 1).fillCircle(a.x, a.y, 4).fillCircle(b.x, b.y, 4)
    }
    if (this.sel) {
      const a = aV(this.sel)
      g.lineStyle(2, PAL.antigen, 0.6).lineBetween(a.x, a.y, this.pointer.x, this.pointer.y)
      g.fillStyle(PAL.antigen, 1).fillCircle(a.x, a.y, 4)
    }
  }

  // ---- how-to intro (bespoke, no i18n) ----
  private showIntro(): void {
    this.setHeader('NEXT-GENERATION SEQUENCING', 'From light on a flow cell to a treatment decision.')
    const objs = this.introObjs
    const cw = 680
    const ch = 380
    const cx = GAME_W / 2
    const cy = GAME_H / 2
    const top = cy - ch / 2
    const pad = 30
    const x0 = cx - cw / 2 + pad

    objs.push(this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.85).setOrigin(0).setDepth(500).setInteractive())
    objs.push(this.add.rectangle(cx, cy, cw, ch, PAL.panel).setStrokeStyle(2, PAL.scrub).setDepth(501))
    objs.push(this.add.text(x0, top + pad, 'MOLECULAR PATHOLOGY', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(502))
    objs.push(this.add.text(x0, top + pad + 20, 'NGS - Read the Tumour', { fontFamily: FONT, fontSize: '22px', color: css(PAL.scrub), fontStyle: 'bold' }).setDepth(502))
    objs.push(this.add.rectangle(x0, top + pad + 58, 120, 2, PAL.scrub).setOrigin(0).setDepth(502))

    const rows: [string, string][] = [
      ['WHY', "A melanoma biopsy is being sequenced. The machine reads millions of short DNA fragments in parallel - turning that light into a treatment is the job."],
      ['DO', '1  Call the bases as your cluster lights up.\n2  Line the reads up on the reference and judge each column that disagrees.\n3  Match the driver you found to its drug.'],
      ['GOAL', 'Find the real tumour mutation among the noise - and know what it calls for.'],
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
      onClick: () => this.closeIntro(),
    })
    begin.setDepth(503)
    begin.setPulse(true)
    objs.push(begin)
  }

  private closeIntro(): void {
    this.introObjs.forEach((o) => o.destroy())
    this.introObjs = []
    this.startSeq()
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
    const bg = this.add.rectangle(0, 0, 720, 376, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -162, 'MOLECULAR TUMOUR BOARD', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -136, 'From light to a treatment', { fontFamily: FONT, fontSize: '21px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -104,
        'You read a cluster base by base, aligned the reads, and separated the real tumour mutation from the noise: ' +
          'an inherited SNP (in the blood too), a one-read artefact, and BRAF V600E - in ' +
          `${this.vafPct}% of tumour reads and none of the normal ones. That call is what earns dabrafenib + trametinib.\n\n` +
          'The KRAS pair is the other half of the lesson: G12C and G12D differ by one amino acid, but only G12C offers ' +
          'the cysteine sotorasib needs. "KRAS-mutant" is not a treatment; the exact variant is.\n\n' +
          'Real-world grounding: depth, base quality and the matched normal are how a molecular lab tells a driver from ' +
          'an error or an inherited variant - before anyone matches a drug.',
        { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: 656 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 158, w: 210, h: 44, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(602)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 158,
      w: 210,
      h: 44,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, 'NGS: reads aligned, BRAF V600E called over the noise, and every driver actioned. ✓'),
    }).setDepth(602)
  }

  // ---- headless test hook: skip straight through to a completed board ----
  public autoWinForTest(): void {
    this.introObjs.forEach((o) => o.destroy())
    this.introObjs = []
    this.done = false
    this.calls = TRUTH.slice()
    this.buildReads()
    this.startMatch()
    for (const card of this.vcards) {
      const tile = this.dtiles.find((t) => t.def.id === card.def.drug)
      if (!tile) continue
      this.sel = card
      this.pickDrug(tile)
    }
  }
}
