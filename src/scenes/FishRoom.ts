// FISH lab - HER2 "count the signals" (diagnostic prototype). The confirmatory gene test that resolves an
// equivocal HER2 IHC (2+): fluorescence in-situ hybridization counts the actual gene copies. Under the
// scope, each blue tumour nucleus carries RED signals (the HER2 gene) and GREEN signals (CEP17, the
// chromosome-17 centromere = the "how many chromosome 17s" reference). You count them, compute the
// HER2:CEP17 ratio, and make the call: ratio >= 2.0 is AMPLIFIED = HER2-positive.
//
//   BEAT 1  COUNT. Click every red (HER2) and green (CEP17) signal across the field. Amplified nuclei
//           show tight RED CLUSTERS - you can literally see the extra gene copies. The worksheet tallies
//           HER2 vs CEP17 live and derives the ratio.
//   BEAT 2  CALL. With the ratio in hand, decide amplified vs not (threshold 2.0). The number IS the
//           argument: extra HER2 copies relative to chromosome 17 = the tumour is addicted to the receptor.
//
// Teaching line: IHC asks "how much protein is on the membrane"; FISH asks "how many copies of the gene",
// and the ratio (not the raw count) is what calls amplification - which opens HER2-directed therapy.
//
// PROTOTYPE: self-contained, writes NOTHING to State (never launched in campaign mode yet, so it can't
// corrupt a save). Scene key 'FishRoom'. Registration: main.ts + DevMenu. To wire into the campaign later
// this would sit after an EQUIVOCAL (2+) HER2 IHC - i.e. Dana's IHC read would move from 3+ to 2+.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { Audio } from '../systems/audio'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { State } from '../state/GameState'

const CASE_ID = 'her2_breast' // Dana (reflex FISH after an equivocal IHC)

// fluorescence palette (dark-field, glowing probes)
const FISH = {
  field: 0x0a0e18, // dark microscopy field
  nucleus: 0x3a49a6, // DAPI-blue nucleus
  nucleusHi: 0x5566c8,
  her2: 0xf05563, // red = HER2 gene
  cep17: 0x54c878, // green = CEP17 (chr-17 centromere)
  counted: 0xffffff,
} as const

const CX = 250
const CY = 296
const R = 152
const THRESHOLD = 2.0 // HER2:CEP17 ratio >= 2.0 = amplified

// Ground truth of the field: five amplified nuclei (red clusters) + one normal. red 27 / green 12 = 2.25.
const NUCLEI: { dx: number; dy: number; red: number; green: number }[] = [
  { dx: -84, dy: -72, red: 5, green: 2 },
  { dx: 6, dy: -90, red: 5, green: 2 },
  { dx: 86, dy: -62, red: 2, green: 2 }, // normal (non-amplified)
  { dx: -86, dy: 56, red: 5, green: 2 },
  { dx: 4, dy: 84, red: 5, green: 2 },
  { dx: 84, dy: 54, red: 5, green: 2 },
]

const PN = { x: 548, y: 92, w: 396, h: 372 }
const PX = PN.x + 18

type Phase = 'intro' | 'count' | 'call' | 'done'
interface Signal {
  obj: Phaser.GameObjects.Arc
  kind: 'her2' | 'cep17'
  counted: boolean
}

export default class FishRoom extends Phaser.Scene {
  private launch: LaunchData = {}
  private phase: Phase = 'count'
  private done = false
  private signals: Signal[] = []
  private her2 = 0
  private cep17 = 0
  private total = 0
  private wsHer2!: Phaser.GameObjects.Text
  private wsCep17!: Phaser.GameObjects.Text
  private wsRatio!: Phaser.GameObjects.Text
  private wsProgress!: Phaser.GameObjects.Text
  private feedback!: Phaser.GameObjects.Text
  private callUi: Phaser.GameObjects.GameObject[] = []

  constructor() {
    super('FishRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    this.phase = 'intro'
    this.done = false
    this.signals = []
    this.her2 = 0
    this.cep17 = 0
    this.callUi = []

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 22, 'FISH - HER2 GENE AMPLIFICATION', 18, PAL.scrub)
    label(this, GAME_W / 2, 44, 'Count the red (HER2) and green (CEP17) signals, then read the ratio.', 12, PAL.muted)

    addExitHatch(this, this.launch)
    this.buildSpecimenCard()
    this.buildField()
    this.buildWorksheet()

    this.feedback = this.add
      .text(CX, CY + R + 20, '', { fontFamily: FONT, fontSize: '12.5px', color: css(PAL.warn), align: 'center', wordWrap: { width: 440 }, lineSpacing: 3 })
      .setOrigin(0.5, 0)
      .setDepth(30)
    this.setFeedback('', PAL.muted)

    this.showIntro()
  }

  private setFeedback(msg: string, color: number = PAL.warn): void {
    this.feedback.setText(msg).setColor(css(color))
  }

  // ---- how-to intro (bespoke card, no i18n; same shape as IHCRoom / FlowRoom) ----
  private showIntro(): void {
    const objs: Phaser.GameObjects.GameObject[] = []
    const cw = 640
    const ch = 356
    const cx = GAME_W / 2
    const cy = GAME_H / 2
    const left = cx - cw / 2
    const top = cy - ch / 2
    const pad = 30
    const x0 = left + pad

    objs.push(this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.85).setOrigin(0).setDepth(500).setInteractive())
    objs.push(this.add.rectangle(cx, cy, cw, ch, PAL.panel).setStrokeStyle(2, PAL.scrub).setDepth(501))
    objs.push(this.add.text(x0, top + pad, 'MOLECULAR PATHOLOGY', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(502))
    objs.push(
      this.add
        .text(x0, top + pad + 20, 'FISH - HER2 Amplification', { fontFamily: FONT, fontSize: '22px', color: css(PAL.scrub), fontStyle: 'bold', wordWrap: { width: cw - pad * 2 } })
        .setDepth(502),
    )
    objs.push(this.add.rectangle(x0, top + pad + 58, 120, 2, PAL.scrub).setOrigin(0).setDepth(502))

    const rows: [string, string][] = [
      ['WHY', "Dana's HER2 IHC was equivocal (2+). FISH settles it by counting the gene itself: red signals are HER2 copies, green are CEP17 (a chromosome-17 reference)."],
      ['DO', 'Click every red and every green signal in the field. The worksheet tallies them and computes the HER2:CEP17 ratio.'],
      ['GOAL', 'Make the call. A ratio of 2.0 or more is amplified = HER2-positive. Watch for the tight red clusters - that is the amplification.'],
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
      w: 176,
      h: 40,
      label: 'Run the stain ▸',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => {
        objs.forEach((o) => o.destroy())
        begin.destroy()
        this.playHybridizationIntro()
      },
    })
    begin.setDepth(503)
  }

  // ---- staining / hybridisation animation: denature -> probes bind and light up ----
  private playHybridizationIntro(): void {
    // 1. Denature - a soft heat pulse sweeps the nuclei (DNA unwinding)
    this.setFeedback('1 - DENATURE   The DNA inside each tumour-cell nucleus is heated so the two strands unwind.', PAL.antigen)
    const glow = this.add.circle(CX, CY, R, FISH.her2, 0).setDepth(3)
    this.tweens.add({ targets: glow, fillAlpha: { from: 0, to: 0.14 }, yoyo: true, duration: 700, repeat: 1, onComplete: () => glow.destroy() })

    // 2. Hybridise - the fluorescent probes drift in and light up their target genes
    this.time.delayedCall(1750, () => {
      this.setFeedback('2 - HYBRIDISE   Fluorescent probes bind their targets and light up:  red = HER2 gene,  green = CEP17 (chromosome-17).', PAL.antigen)
      Audio.sfx('bind')
      this.signals.forEach((s, i) => {
        s.obj.setScale(0.1)
        this.tweens.add({ targets: s.obj, alpha: 1, scale: 1, delay: (i * 55) % 950, duration: 340, ease: 'Back.out' })
      })
    })

    // 3. Read - explain what a nucleus is and hand over to counting
    this.time.delayedCall(3500, () => {
      this.setFeedback('Each blue blob is ONE tumour-cell nucleus. In every nucleus, count its red HER2 signals and its green CEP17 signals.', PAL.cream)
      const go = new Button(this, {
        x: PN.x + PN.w / 2,
        y: PN.y + PN.h - 40,
        w: PN.w - 60,
        h: 40,
        label: 'Start counting ▸',
        color: PAL.good,
        textColor: PAL.ink,
        onClick: () => {
          go.destroy()
          this.phase = 'count'
          this.setFeedback('Click every red (HER2) and green (CEP17) signal in the field.', PAL.muted)
        },
      })
      go.setDepth(41)
    })
  }

  private buildSpecimenCard(): void {
    const x = 96
    const y = 64
    const w = 300
    const h = 74
    this.add.rectangle(x, y, w, h, PAL.panel, 0.9).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(2)
    if (this.textures.exists('portrait_dana')) {
      const img = this.add.image(x + 34, y + h / 2, 'portrait_dana').setDepth(3)
      img.setScale(Math.min(52 / img.width, 62 / img.height))
      this.add.rectangle(x + 34, y + h / 2, 56, 66, PAL.ink, 0.28).setStrokeStyle(1, PAL.line).setDepth(2)
    }
    this.add.text(x + 68, y + 12, 'SPECIMEN', { fontFamily: FONT, fontSize: '9px', color: css(PAL.antigen) }).setDepth(3)
    this.add.text(x + 68, y + 26, 'Dana R., 42', { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream) }).setDepth(3)
    this.add.text(x + 68, y + 46, 'Breast core - HER2 IHC 2+ (reflex FISH)', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setDepth(3)
  }

  // dark field + blue nuclei + interactive red/green signals
  private buildField(): void {
    this.add.circle(CX, CY, R + 8, PAL.ink, 1).setStrokeStyle(2, PAL.line).setDepth(2)
    this.add.circle(CX, CY, R, FISH.field, 1).setDepth(3)

    const g = this.add.graphics().setDepth(4)
    for (const n of NUCLEI) {
      const nx = CX + n.dx
      const ny = CY + n.dy
      g.fillStyle(FISH.nucleus, 0.85).fillEllipse(nx, ny, 58, 48)
      g.lineStyle(1.5, FISH.nucleusHi, 0.6).strokeEllipse(nx, ny, 58, 48)
      // slots: 3x3 grid inside the nucleus; greens at opposite corners, reds cluster from the centre out
      const slot = (i: number): { x: number; y: number } => {
        const col = i % 3
        const row = Math.floor(i / 3)
        const jx = ((nx * 0.3 + i * 7) % 5) - 2
        const jy = ((ny * 0.3 + i * 11) % 5) - 2
        return { x: nx + (col - 1) * 16 + jx, y: ny + (row - 1) * 14 + jy }
      }
      const greenSlots = [0, 8]
      const redOrder = [4, 3, 5, 1, 7, 2, 6]
      for (let k = 0; k < n.green; k++) this.addSignal(slot(greenSlots[k]), 'cep17')
      for (let k = 0; k < n.red; k++) this.addSignal(slot(redOrder[k]), 'her2')
    }
    this.total = this.signals.length
  }

  private addSignal(p: { x: number; y: number }, kind: 'her2' | 'cep17'): void {
    const color = kind === 'her2' ? FISH.her2 : FISH.cep17
    // start dark - the signals "light up" during the hybridisation intro
    const dot = this.add.circle(p.x, p.y, 5.5, color, 1).setDepth(6).setAlpha(0).setInteractive({ useHandCursor: true })
    dot.setStrokeStyle(1, 0xffffff, 0.25)
    const sig: Signal = { obj: dot, kind, counted: false }
    dot.on('pointerover', () => this.phase === 'count' && !sig.counted && dot.setScale(1.25))
    dot.on('pointerout', () => this.phase === 'count' && !sig.counted && dot.setScale(1))
    dot.on('pointerdown', () => this.countSignal(sig))
    this.signals.push(sig)
  }

  private countSignal(sig: Signal): void {
    if (this.phase !== 'count' || sig.counted) return
    sig.counted = true
    if (sig.kind === 'her2') this.her2++
    else this.cep17++
    Audio.sfx('click')
    sig.obj.setStrokeStyle(2.5, FISH.counted, 1).setScale(1)
    this.tweens.add({ targets: sig.obj, scale: { from: 1.4, to: 1 }, duration: 180, ease: 'Back.out' })
    this.updateWorksheet()
    if (this.her2 + this.cep17 === this.total) this.enterCall()
  }

  private buildWorksheet(): void {
    this.add.rectangle(PN.x, PN.y, PN.w, PN.h, PAL.panel, 0.35).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(1)
    this.add.text(PX, PN.y + 14, 'SIGNAL WORKSHEET', { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) }).setDepth(2)

    const row = (y: number, dot: number, name: string): Phaser.GameObjects.Text => {
      this.add.circle(PX + 8, y + 8, 6, dot, 1).setDepth(3).setStrokeStyle(1, 0xffffff, 0.3)
      this.add.text(PX + 24, y, name, { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream) }).setDepth(3)
      return this.add.text(PN.x + PN.w - 20, y, '0', { fontFamily: FONT, fontSize: '18px', color: css(PAL.cream) }).setOrigin(1, 0).setDepth(3)
    }
    this.wsHer2 = row(PN.y + 52, FISH.her2, 'HER2 (red)')
    this.wsCep17 = row(PN.y + 88, FISH.cep17, 'CEP17 (green)')

    this.add.rectangle(PX, PN.y + 126, PN.w - 36, 1, PAL.line).setOrigin(0).setDepth(2)
    this.add.text(PX, PN.y + 138, 'HER2 : CEP17 ratio', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setDepth(3)
    this.wsRatio = this.add.text(PN.x + PN.w - 20, PN.y + 132, '-', { fontFamily: FONT, fontSize: '26px', color: css(PAL.scrub) }).setOrigin(1, 0).setDepth(3)
    this.add.text(PX, PN.y + 168, 'Ratio = red HER2 total / green CEP17 total.  Amplified at 2.0 or more.', { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted), wordWrap: { width: PN.w - 36 } }).setDepth(3)

    this.wsProgress = this.add.text(PX, PN.y + PN.h - 30, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(3)
    this.updateWorksheet()
  }

  private ratio(): number {
    return this.cep17 > 0 ? this.her2 / this.cep17 : 0
  }

  private updateWorksheet(): void {
    this.wsHer2.setText(String(this.her2))
    this.wsCep17.setText(String(this.cep17))
    this.wsRatio.setText(this.cep17 > 0 ? this.ratio().toFixed(2) : '-')
    const found = this.her2 + this.cep17
    this.wsProgress.setText(found < this.total ? `Signals counted: ${found} / ${this.total}` : 'All signals counted - make the call.')
  }

  // ---- BEAT 2 - the call ----
  private enterCall(): void {
    if (this.phase !== 'count') return
    this.phase = 'call'
    Audio.sfx('confirm')
    this.setFeedback(`Ratio ${this.ratio().toFixed(2)}. Amplified, or not? (threshold 2.0)`, PAL.antigen)
    const mk = (dx: number, lab: string, amplified: boolean, color: number): void => {
      const b = new Button(this, {
        x: PN.x + PN.w / 2 + dx,
        y: PN.y + PN.h - 66,
        w: 176,
        h: 44,
        label: lab,
        color,
        textColor: PAL.ink,
        onClick: () => this.makeCall(amplified),
      })
      b.setDepth(20)
      this.callUi.push(b)
    }
    mk(-94, 'Amplified', true, PAL.good)
    mk(94, 'Not amplified', false, PAL.warn)
  }

  private makeCall(amplified: boolean): void {
    if (this.phase !== 'call' || this.done) return
    const isAmp = this.ratio() >= THRESHOLD
    if (amplified === isAmp) {
      this.win()
      return
    }
    Audio.sfx('lose')
    this.cameras.main.shake(120, 0.003)
    if (isAmp) this.setFeedback(`The ratio is ${this.ratio().toFixed(2)} - that is 2.0 or more, so it IS amplified. Look at the red clusters: extra HER2 copies per chromosome 17.`, PAL.bad)
    else this.setFeedback(`The ratio is ${this.ratio().toFixed(2)}, under 2.0 - not amplified.`, PAL.bad)
  }

  private win(): void {
    if (this.done) return
    this.done = true
    this.phase = 'done'
    this.callUi.forEach((o) => o.destroy())
    Audio.sfx('win')
    if (!isPractice(this.launch)) {
      const c = State.case(CASE_ID)
      if (!c.roomsCleared.includes('fish')) c.roomsCleared.push('fish')
      State.save()
    }

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.8).setOrigin(0).setDepth(600).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(601)
    const bg = this.add.rectangle(0, 0, 700, 336, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -144, 'MOLECULAR PATHOLOGY RESULT', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -118, `HER2 FISH amplified - ratio ${this.ratio().toFixed(2)}`, { fontFamily: FONT, fontSize: '21px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -86,
        `${this.her2} HER2 signals to ${this.cep17} CEP17 - a ratio of ${this.ratio().toFixed(2)}, at or above 2.0, is amplified. The equivocal 2+ IHC is now resolved: Dana's tumour is HER2-positive.\n\n` +
          'It is the RATIO that matters, not the raw red count - CEP17 corrects for cells that simply carry extra copies of the whole chromosome 17. True amplification is extra HER2 relative to that reference, which you saw as the tight red clusters.\n\n' +
          'Real-world grounding: HER2 amplification opens HER2-directed therapy - trastuzumab and antibody-drug conjugates such as T-DXd - because the tumour is driven by the receptor it over-produces.',
        { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: 636 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 140, w: 210, h: 44, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(602)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 140,
      w: 210,
      h: 44,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, `FISH: HER2 amplified (ratio ${this.ratio().toFixed(2)}). Dana R. is HER2-positive. ✓`),
    }).setDepth(602)
  }

  // headless test hook: count every signal, then make the amplified call
  public autoWinForTest(): void {
    this.done = false
    for (const s of this.signals) if (!s.counted) this.countSignal(s)
    if (this.phase === 'call') this.makeCall(true)
  }
}
