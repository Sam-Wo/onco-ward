// Radiology reading room - RECIST 1.1 response assessment (diagnostic prototype). Every other lab room
// reads ONE analyte; this one asks the question that drives every treatment decision: "is it working?"
// The mechanic is MEASUREMENT - the caliper skill of oncology imaging - and the reasoning is the call:
//
//   MEASURE. Two CT time-points side by side (baseline vs follow-up). Click each TARGET lesion to lay a
//            caliper across its LONGEST diameter; the worksheet records the millimetres. A sub-centimetre
//            nodule is not measurable (the 10mm rule) - a distractor that teaches target selection.
//   CALL.    The worksheet sums the diameters at each time-point and derives the % change. You make the
//            RECIST call: CR (gone) / PR (>=30% smaller) / SD (in between) / PD (>=20% bigger).
//
// Teaching line: response is the sum of the longest diameters over time, and the % change - not any single
// lesion - is what names the response. Here the tumour burden falls 70 -> 44 mm (-37%): a partial response.
//
// PROTOTYPE: writes NOTHING to State in practice / standalone mode. Scene key 'RecistRoom'. Registration
// handled separately (main.ts + DevMenu). Wired into a campaign case it would record a 'recist' token.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { Audio } from '../systems/audio'
import { type LaunchData, isPractice, leaveRoom, exitLabel } from '../systems/practice'
import { addExitHatch } from '../ui/exitHatch'
import { State } from '../state/GameState'

const CASE_ID = 'recist_response'
const SCALE = 2.4 // px per mm (a 30 mm lesion draws ~72 px across its long axis)

type Scan = 'base' | 'fup'
type Resp = 'CR' | 'PR' | 'SD' | 'PD'

interface Lesion {
  id: string
  organ: string
  fx: number // centre as a fraction of the scan panel
  fy: number
  angle: number // long-axis orientation (deg)
  base: number // longest diameter (mm) at baseline
  fup: number // longest diameter (mm) at follow-up
  shortFrac: number // short axis as a fraction of long (drawing only)
  target: boolean // a measurable target lesion vs a sub-cm non-target distractor
}

// three target lesions (2 liver, 1 lung - within the max-2-per-organ rule) + one sub-cm non-target.
const LESIONS: Lesion[] = [
  { id: 'A', organ: 'liver', fx: 0.34, fy: 0.62, angle: 18, base: 30, fup: 18, shortFrac: 0.66, target: true },
  { id: 'B', organ: 'liver', fx: 0.55, fy: 0.5, angle: -14, base: 22, fup: 14, shortFrac: 0.72, target: true },
  { id: 'C', organ: 'lung', fx: 0.66, fy: 0.3, angle: 40, base: 18, fup: 12, shortFrac: 0.66, target: true },
  { id: 'N', organ: 'lung', fx: 0.4, fy: 0.26, angle: 0, base: 7, fup: 6, shortFrac: 0.8, target: false },
]
const TARGETS = LESIONS.filter((l) => l.target)

const BASE_PN = { x: 26, y: 92, w: 300, h: 300 }
const FUP_PN = { x: 336, y: 92, w: 300, h: 300 }
const PN = { x: 656, y: 92, w: 288, h: 400 }
const PX = PN.x + 16

function respOf(baseSoD: number, fupSoD: number): Resp {
  if (fupSoD <= 0) return 'CR'
  const pct = ((fupSoD - baseSoD) / baseSoD) * 100
  if (pct <= -30) return 'PR'
  if (pct >= 20) return 'PD'
  return 'SD'
}

const RESP_NAME: Record<Resp, string> = { CR: 'Complete response', PR: 'Partial response', SD: 'Stable disease', PD: 'Progressive disease' }

export default class RecistRoom extends Phaser.Scene {
  private launch: LaunchData = {}
  private phase: 'measure' | 'call' | 'done' = 'measure'
  private done = false

  // measured[scan][lesionId] = mm
  private measured: Record<Scan, Record<string, number>> = { base: {}, fup: {} }
  private rowVals: Record<string, { base: Phaser.GameObjects.Text; fup: Phaser.GameObjects.Text }> = {}
  private sumBaseTxt!: Phaser.GameObjects.Text
  private sumFupTxt!: Phaser.GameObjects.Text
  private changeTxt!: Phaser.GameObjects.Text
  private respButtons: Button[] = []
  private feedback!: Phaser.GameObjects.Text

  constructor() {
    super('RecistRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    this.phase = 'measure'
    this.done = false
    this.measured = { base: {}, fup: {} }
    this.rowVals = {}
    this.respButtons = []

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 22, 'RADIOLOGY - RECIST 1.1 RESPONSE ASSESSMENT', 18, PAL.scrub)
    label(this, GAME_W / 2, 44, 'Measure each target lesion on both scans, then call the response.', 12, PAL.muted)

    addExitHatch(this, this.launch)

    this.buildScan('base', BASE_PN, 'BASELINE')
    this.buildScan('fup', FUP_PN, 'FOLLOW-UP  ·  week 12')
    this.buildWorksheet()

    this.feedback = this.add
      .text(333, 404, '', { fontFamily: FONT, fontSize: '12.5px', color: css(PAL.warn), align: 'center', wordWrap: { width: 600 }, lineSpacing: 3 })
      .setOrigin(0.5, 0)
      .setDepth(30)
    this.setFeedback('Click a target lesion to lay a caliper across its longest diameter. Measure all three on both scans.', PAL.muted)

    this.showIntro()
  }

  private setFeedback(msg: string, color: number = PAL.warn): void {
    this.feedback.setText(msg).setColor(css(color))
  }

  // ---- a stylised axial CT slice with its lesions ----
  private buildScan(scan: Scan, pn: { x: number; y: number; w: number; h: number }, title: string): void {
    label(this, pn.x + pn.w / 2, pn.y - 14, title, 12, PAL.antigen)
    // body cross-section
    this.add.rectangle(pn.x, pn.y, pn.w, pn.h, 0x14171f, 1).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(1)
    const g = this.add.graphics().setDepth(2)
    g.fillStyle(0x2b2f3a, 1).fillEllipse(pn.x + pn.w / 2, pn.y + pn.h / 2, pn.w * 0.86, pn.h * 0.78)
    g.fillStyle(0x363b47, 1).fillEllipse(pn.x + pn.w / 2, pn.y + pn.h / 2, pn.w * 0.74, pn.h * 0.66)
    // spine + a couple of faint organ hints so it reads as a slice
    g.fillStyle(0x4a5060, 0.9).fillCircle(pn.x + pn.w / 2, pn.y + pn.h * 0.82, 10)
    g.lineStyle(1, 0x4a5060, 0.5).strokeEllipse(pn.x + pn.w * 0.4, pn.y + pn.h * 0.5, pn.w * 0.4, pn.h * 0.42)
    label(this, pn.x + pn.w - 8, pn.y + pn.h - 6, 'CT', 10, PAL.muted, 1).setDepth(3)

    for (const les of LESIONS) this.addLesion(scan, pn, les)
  }

  private addLesion(scan: Scan, pn: { x: number; y: number; w: number; h: number }, les: Lesion): void {
    const cx = pn.x + les.fx * pn.w
    const cy = pn.y + les.fy * pn.h
    const d = scan === 'base' ? les.base : les.fup
    const rx = (d * SCALE) / 2
    const ry = rx * les.shortFrac
    // the nodule: a lighter soft blob
    const blob = this.add.ellipse(cx, cy, rx * 2, ry * 2, 0x9fb0c8, 0.92).setStrokeStyle(1.5, 0xd7e0ef, 0.7).setDepth(4)
    blob.setAngle(les.angle)
    blob.setInteractive({ useHandCursor: true })
    blob.on('pointerover', () => this.phase === 'measure' && !this.measured[scan][les.id] && blob.setStrokeStyle(2.5, PAL.scrub, 1))
    blob.on('pointerout', () => !this.measured[scan][les.id] && blob.setStrokeStyle(1.5, 0xd7e0ef, 0.7))
    blob.on('pointerdown', () => this.measure(scan, les, cx, cy, rx))
  }

  private measure(scan: Scan, les: Lesion, cx: number, cy: number, rx: number): void {
    if (this.phase !== 'measure' || this.measured[scan][les.id]) return
    if (!les.target) {
      Audio.sfx('back')
      this.setFeedback(`That nodule is ${scan === 'base' ? les.base : les.fup} mm - under the 10 mm threshold to be a measurable target lesion. Leave it as non-target.`, PAL.warn)
      return
    }
    Audio.sfx('click')
    const d = scan === 'base' ? les.base : les.fup
    // caliper across the long axis
    const a = Phaser.Math.DegToRad(les.angle)
    const ex = Math.cos(a) * rx
    const ey = Math.sin(a) * rx
    const g = this.add.graphics().setDepth(6)
    const draw = (t: number): void => {
      g.clear()
      g.lineStyle(2, PAL.good, 1)
      g.lineBetween(cx - ex * t, cy - ey * t, cx + ex * t, cy + ey * t)
      // end ticks (perpendicular)
      const px = -Math.sin(a) * 5
      const py = Math.cos(a) * 5
      g.lineBetween(cx - ex - px, cy - ey - py, cx - ex + px, cy - ey + py)
      g.lineBetween(cx + ex - px, cy + ey - py, cx + ex + px, cy + ey + py)
    }
    this.tweens.addCounter({ from: 0, to: 1, duration: 260, ease: 'Cubic.out', onUpdate: (tw) => draw(tw.getValue() ?? 1) })
    const lbl = this.add.text(cx, cy - rx - 8, `${d} mm`, { fontFamily: FONT, fontSize: '11px', color: css(PAL.good) }).setOrigin(0.5, 1).setDepth(7)
    lbl.setAngle(0)

    this.measured[scan][les.id] = d
    this.updateWorksheet()
    if (this.allMeasured()) this.enterCall()
  }

  private allMeasured(): boolean {
    return TARGETS.every((l) => this.measured.base[l.id] && this.measured.fup[l.id])
  }

  private sod(scan: Scan): number {
    return TARGETS.reduce((s, l) => s + (this.measured[scan][l.id] ?? 0), 0)
  }

  // ---- right-hand worksheet ----
  private buildWorksheet(): void {
    this.add.rectangle(PN.x, PN.y, PN.w, PN.h, PAL.panel, 0.35).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(1)
    this.add.text(PX, PN.y + 12, 'TARGET LESIONS', { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) }).setDepth(2)
    this.add.text(PN.x + PN.w - 74, PN.y + 12, 'base', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setOrigin(0.5, 0).setDepth(2)
    this.add.text(PN.x + PN.w - 30, PN.y + 12, 'f-up', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setOrigin(0.5, 0).setDepth(2)

    let y = PN.y + 36
    for (const l of TARGETS) {
      this.add.text(PX, y, `${l.id} · ${l.organ}`, { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setDepth(2)
      const b = this.add.text(PN.x + PN.w - 74, y, '-', { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) }).setOrigin(0.5, 0).setDepth(2)
      const f = this.add.text(PN.x + PN.w - 30, y, '-', { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) }).setOrigin(0.5, 0).setDepth(2)
      this.rowVals[l.id] = { base: b, fup: f }
      y += 26
    }

    this.add.rectangle(PX, y + 6, PN.w - 32, 1, PAL.line).setOrigin(0).setDepth(2)
    y += 16
    this.add.text(PX, y, 'Sum of diameters', { fontFamily: FONT, fontSize: '12px', color: css(PAL.antigen) }).setDepth(2)
    this.sumBaseTxt = this.add.text(PN.x + PN.w - 74, y, '-', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0.5, 0).setDepth(2)
    this.sumFupTxt = this.add.text(PN.x + PN.w - 30, y, '-', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0.5, 0).setDepth(2)
    y += 26
    this.add.text(PX, y, 'Change from baseline', { fontFamily: FONT, fontSize: '12px', color: css(PAL.antigen) }).setDepth(2)
    this.changeTxt = this.add.text(PN.x + PN.w - 16, y - 2, '-', { fontFamily: FONT, fontSize: '20px', color: css(PAL.scrub) }).setOrigin(1, 0).setDepth(2)

    // response buttons (revealed/enabled at the call phase)
    y += 40
    this.add.text(PX, y, 'RESPONSE', { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setDepth(2)
    const resp: Resp[] = ['CR', 'PR', 'SD', 'PD']
    const bw = (PN.w - 32 - 3 * 8) / 4
    resp.forEach((r, i) => {
      const btn = new Button(this, {
        x: PX + bw / 2 + i * (bw + 8),
        y: y + 40,
        w: bw,
        h: 36,
        label: r,
        fontSize: 15,
        color: PAL.panelHi,
        textColor: PAL.cream,
        onClick: () => this.callResponse(r),
      })
      btn.setDepth(3).setDisabled(true)
      this.respButtons.push(btn)
    })
    this.add.text(PX, y + 70, 'PR ≥30% smaller · PD ≥20% bigger · else SD', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted), wordWrap: { width: PN.w - 32 } }).setDepth(2)
  }

  private updateWorksheet(): void {
    for (const l of TARGETS) {
      const rv = this.rowVals[l.id]
      const b = this.measured.base[l.id]
      const f = this.measured.fup[l.id]
      rv.base.setText(b ? `${b}` : '-').setColor(css(b ? PAL.cream : PAL.muted))
      rv.fup.setText(f ? `${f}` : '-').setColor(css(f ? PAL.cream : PAL.muted))
    }
    const anyBase = Object.keys(this.measured.base).length
    const anyFup = Object.keys(this.measured.fup).length
    this.sumBaseTxt.setText(anyBase ? `${this.sod('base')}` : '-')
    this.sumFupTxt.setText(anyFup ? `${this.sod('fup')}` : '-')
    if (this.allMeasured()) {
      const base = this.sod('base')
      const fup = this.sod('fup')
      const pct = Math.round(((fup - base) / base) * 100)
      this.changeTxt.setText(`${pct > 0 ? '+' : ''}${pct}%`).setColor(css(pct <= -30 ? PAL.good : pct >= 20 ? PAL.bad : PAL.warn))
    }
  }

  private enterCall(): void {
    this.phase = 'call'
    for (const b of this.respButtons) b.setDisabled(false)
    this.setFeedback('All lesions measured. The tumour burden went from ' + this.sod('base') + ' to ' + this.sod('fup') + ' mm - now make the RECIST call.', PAL.muted)
  }

  private callResponse(r: Resp): void {
    if (this.phase !== 'call' || this.done) return
    const truth = respOf(this.sod('base'), this.sod('fup'))
    if (r === truth) {
      this.win(truth)
      return
    }
    Audio.sfx('lose')
    this.cameras.main.shake(120, 0.003)
    const pct = Math.round(((this.sod('fup') - this.sod('base')) / this.sod('base')) * 100)
    if (r === 'PD') this.setFeedback(`Not progression - the burden FELL ${Math.abs(pct)}%. PD needs a ≥20% increase (from the nadir).`, PAL.bad)
    else if (r === 'CR') this.setFeedback('Not complete - target lesions are smaller but still measurable. CR needs them all gone.', PAL.bad)
    else if (r === 'SD') this.setFeedback(`${pct}% is past the -30% mark, so this clears the bar for a Partial Response - not stable disease.`, PAL.warn)
    else this.setFeedback(`A ${pct}% change - re-check it against the thresholds.`, PAL.bad)
  }

  private win(truth: Resp): void {
    if (this.done) return
    this.done = true
    this.phase = 'done'
    Audio.sfx('win')

    if (!isPractice(this.launch)) {
      const c = State.case(CASE_ID)
      if (!c.roomsCleared.includes('recist')) c.roomsCleared.push('recist')
      State.save()
    }

    const base = this.sod('base')
    const fup = this.sod('fup')
    const pct = Math.round(((fup - base) / base) * 100)

    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(600).setInteractive()
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(601)
    const bg = this.add.rectangle(0, 0, 700, 340, PAL.panel).setStrokeStyle(2, PAL.good)
    const tag = this.add.text(0, -144, 'RADIOLOGY RESPONSE', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) }).setOrigin(0.5)
    const title = this.add.text(0, -118, `${truth} - ${RESP_NAME[truth]}`, { fontFamily: FONT, fontSize: '22px', color: css(PAL.good) }).setOrigin(0.5)
    const body = this.add
      .text(
        0,
        -84,
        `Summing the longest diameters of the three target lesions: ${base} mm at baseline, ${fup} mm at follow-up - a ${pct}% change. ` +
          'A decrease of 30% or more is a PARTIAL RESPONSE.\n\n' +
          'The response is the SUM over time and the % change - never a single lesion, and never "it looks a bit smaller". ' +
          'That is why you measure the same target lesions the same way each visit, longest diameter (short axis for nodes), ' +
          'and watch the total.\n\n' +
          'Real-world grounding: CR / PR / SD / PD by RECIST 1.1 is the language every trial and every treatment decision speaks - it is how "is it working?" gets a defensible answer.',
        { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream), align: 'center', wordWrap: { width: 636 }, lineSpacing: 5 },
      )
      .setOrigin(0.5, 0)
    cont.add([bg, tag, title, body])

    new Button(this, { x: GAME_W / 2 - 130, y: GAME_H / 2 + 146, w: 210, h: 44, label: '↻ Retry', color: PAL.good, textColor: PAL.ink, onClick: () => this.scene.restart(this.launch) }).setDepth(602)
    new Button(this, {
      x: GAME_W / 2 + 130,
      y: GAME_H / 2 + 146,
      w: 210,
      h: 44,
      label: exitLabel(this.launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => leaveRoom(this, this.launch, `RECIST: ${truth} (${pct}%). The tumour burden fell ${Math.abs(pct)}% - the treatment is working. ✓`),
    }).setDepth(602)
  }

  // ---- how-to intro ----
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
    objs.push(this.add.text(x0, top + pad, 'RADIOLOGY', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) }).setDepth(502))
    objs.push(
      this.add
        .text(x0, top + pad + 20, 'RECIST 1.1 - Is it working?', { fontFamily: FONT, fontSize: '22px', color: css(PAL.scrub), fontStyle: 'bold', wordWrap: { width: cw - pad * 2 } })
        .setDepth(502),
    )
    objs.push(this.add.rectangle(x0, top + pad + 58, 120, 2, PAL.scrub).setOrigin(0).setDepth(502))

    const rows: [string, string][] = [
      ['WHY', 'A tumour is not "a bit smaller" - response is measured. RECIST turns two scans into a defensible call.'],
      ['DO', 'Click each target lesion on BOTH scans to caliper its longest diameter. The worksheet sums them and gives the % change.'],
      ['GOAL', 'Make the call: CR (all gone) / PR (>=30% smaller) / SD (in between) / PD (>=20% bigger). Watch the sub-cm nodule - it is not a target.'],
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

  // ---- headless test hook ----
  public autoWinForTest(): void {
    this.done = false
    for (const l of TARGETS) {
      this.measured.base[l.id] = l.base
      this.measured.fup[l.id] = l.fup
    }
    this.updateWorksheet()
    this.enterCall()
    this.callResponse(respOf(this.sod('base'), this.sod('fup')))
  }
}
