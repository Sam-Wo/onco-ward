import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button, label } from '../ui/widgets'
import { Dialog, NO_PORTRAIT } from '../systems/dialog'
import { Audio } from '../systems/audio'
import { State } from '../state/GameState'
import { type LaunchData } from '../systems/practice'

// Sarcoma narrative BRIDGE: Surgery (Act 1, SurgeryRoom) -> SarcomaRecurrenceRoom -> Brachytherapy
// (Act 2, BrachyRoom with caseId='sarcoma_surgery'). A day after the resection, the deep high-grade
// thigh sarcoma recurs LOCALLY in the surgical bed - the commonest way soft-tissue sarcoma fails, and much
// more expected when the margin came back positive (R1). It sits deep against the nerve Mara asked us to
// spare, so a clean re-excision is unlikely; the salvage is interstitial brachytherapy (implant sources in
// the bed, sharp dose falloff spares skin/nerve). Structure mirrors RebiopsyRoom: (1) a recurrence
// animation in the surgical bed, (2) dialogue with Mara, (3) a switch decision (brachytherapy = correct;
// back-to-theatre = soft trap), then (4) launches BrachyRoom.
const FX = 120
const FY = 110
const FW = 720
const FH = 250
const FMARGIN = 46

export default class SarcomaRecurrenceRoom extends Phaser.Scene {
  public decisionShown = false
  public trapShown = false
  public proceeding = false

  private launch: LaunchData = {}
  private nodules: Phaser.GameObjects.Container[] = []
  private occupied: { x: number; y: number }[] = []
  private timers: Phaser.Time.TimerEvent[] = []
  private regrown = false
  private fieldCaption!: Phaser.GameObjects.Text
  private rtBtn?: Button
  private reopBtn?: Button

  constructor() {
    super('SarcomaRecurrenceRoom')
  }

  private get r1(): boolean {
    return State.case('sarcoma_surgery').resistance.includes('positive_margin')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    this.decisionShown = false
    this.trapShown = false
    this.proceeding = false
    this.nodules = []
    this.occupied = []
    this.timers = []
    this.regrown = false
    this.rtBtn = undefined
    this.reopBtn = undefined

    this.cameras.main.fadeIn(200, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 30, 'Local recurrence - the sarcoma is back', 18, PAL.tumor)
    label(this, GAME_W / 2, 52, 'Mara T. · deep soft-tissue sarcoma · the surgical bed', 12, PAL.muted)

    // surgical-bed field: a dashed resection cavity, with the caption line beneath
    this.add.rectangle(FX, FY, FW, FH, PAL.panel, 0.5).setOrigin(0).setStrokeStyle(1, PAL.line)
    const cavity = this.add.graphics().setPosition(FX + FW / 2, FY + FH / 2)
    cavity.lineStyle(2, PAL.line, 0.9)
    cavity.strokeEllipse(0, 0, 300, 150)
    this.fieldCaption = label(this, FX, FY + FH + 6, 'The tumor was resected - this is the surgical bed a day on.', 13, PAL.muted, 0)

    // a couple of faint residual cells hugging the margin (more, and brighter, when R1)
    const residual = this.r1 ? 3 : 1
    for (const p of this.scatter(residual, 70)) this.spawnNodule(p.x, p.y, false)

    this.timers.push(this.time.delayedCall(1800, () => this.regrow()))
    this.timers.push(this.time.delayedCall(4000, () => this.runDialogue()))
  }

  private spawnNodule(x: number, y: number, animateIn: boolean): void {
    const cont = this.add.container(x, y)
    const body = this.add.circle(0, 0, 11, PAL.tumor)
    const rim = this.add.circle(0, 0, 14, PAL.tumor, 0).setStrokeStyle(2, PAL.bad, 0.5)
    cont.add([rim, body])
    if (animateIn) {
      cont.setScale(0)
      this.tweens.add({ targets: cont, scale: 1, duration: 380, ease: 'Back.out' })
    }
    this.drift(cont)
    this.nodules.push(cont)
    this.occupied.push({ x, y })
  }

  private drift(cont: Phaser.GameObjects.Container): void {
    this.tweens.add({
      targets: cont,
      x: cont.x + Phaser.Math.FloatBetween(-6, 6),
      y: cont.y + Phaser.Math.FloatBetween(-6, 6),
      duration: Phaser.Math.Between(1400, 2200),
      delay: Phaser.Math.Between(0, 400),
      yoyo: true,
      repeat: -1,
      ease: 'Sine.inOut',
    })
  }

  private regrow(): void {
    if (this.regrown) return
    this.regrown = true
    this.fieldCaption.setText(this.r1 ? 'A positive margin left disease at the edge - it has regrown in the bed.' : 'Even with clean margins, a high-grade sarcoma can seed the bed and recur.')
    this.scatter(7, 60).forEach((p, i) => this.timers.push(this.time.delayedCall(i * 120, () => this.spawnNodule(p.x, p.y, true))))
  }

  private runDialogue(): void {
    new Dialog(this).run(
      [
        { text: 'Weeks later. A firm new lump at the old scar; the MRI shows it deep in the thigh, right against the nerve.', portrait: NO_PORTRAIT },
        { name: 'Mara T.', text: "It's back, isn't it. I could feel it before the scan even said so." },
        { name: 'Mara T.', text: "Can you just cut it out again?" },
        { name: 'You', text: 'It has come back deep in the bed, wrapped against the nerve we fought to spare - another operation risks the leg and is unlikely to get a clean margin.', portrait: NO_PORTRAIT },
        { name: 'You', text: 'The better move is radiotherapy - brachytherapy here: implant tiny sources right in the tumour bed, where the dose falls off so sharply that the skin and the nerve alongside stay under tolerance.', portrait: NO_PORTRAIT },
        { name: 'Mara T.', text: 'Then let\'s put it exactly where it needs to be.' },
      ],
      () => this.showDecision(),
      'portrait_mara',
    )
  }

  private showDecision(): void {
    if (this.decisionShown) return
    this.decisionShown = true
    label(this, GAME_W / 2, 392, 'A deep local recurrence against the nerve - what now?', 16, PAL.cream)
    this.rtBtn = new Button(this, { x: GAME_W / 2 - 170, y: 432, w: 300, h: 48, label: 'Salvage brachytherapy', color: PAL.good, textColor: PAL.ink, onClick: () => this.chooseRt() })
    this.reopBtn = new Button(this, { x: GAME_W / 2 + 175, y: 432, w: 240, h: 48, label: 'Back to theatre', color: PAL.panel, textColor: PAL.cream, onClick: () => this.chooseReop() })
  }

  // Soft-correct trap: re-excision of a deep recurrence abutting organs rarely achieves a clean margin.
  private chooseReop(): void {
    if (this.trapShown || this.proceeding) return
    this.trapShown = true
    Audio.sfx('back')
    this.add
      .text(GAME_W / 2, 466, 'So close to the nerve, a re-excision risks the leg and could still leave disease behind. Brachytherapy is the salvage that covers the bed while sparing the nerve and skin.', {
        fontFamily: FONT,
        fontSize: '13px',
        color: css(PAL.warn),
        align: 'center',
        wordWrap: { width: 660 },
        lineSpacing: 4,
      })
      .setOrigin(0.5, 0)
    this.reopBtn?.setDisabled(true)
  }

  private chooseRt(): void {
    if (this.proceeding) return
    this.proceeding = true
    Audio.sfx('confirm')
    label(this, GAME_W / 2, 466, 'Planning the brachytherapy implant to the surgical bed.', 14, PAL.good).setOrigin(0.5, 0)
    this.rtBtn?.setDisabled(true)
    this.reopBtn?.setDisabled(true)
    this.cameras.main.fadeOut(240, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('BrachyRoom', { ...this.launch, caseId: 'sarcoma_surgery', fromBridge: true }))
  }

  private scatter(n: number, minSep: number): { x: number; y: number }[] {
    const placed = this.occupied.slice()
    const out: { x: number; y: number }[] = []
    for (let i = 0; i < n; i++) {
      let best = { x: FX + FW / 2, y: FY + FH / 2 }
      let bestD = -1
      for (let tries = 0; tries < 24; tries++) {
        const p = { x: Phaser.Math.Between(FX + FMARGIN, FX + FW - FMARGIN), y: Phaser.Math.Between(FY + FMARGIN, FY + FH - FMARGIN) }
        const d = placed.length ? Math.min(...placed.map((q) => Phaser.Math.Distance.Between(p.x, p.y, q.x, q.y))) : 999
        if (d >= minSep) { best = p; bestD = d; break }
        if (d > bestD) { bestD = d; best = p }
      }
      out.push(best)
      placed.push(best)
    }
    return out
  }

  // ---- test hooks ----
  public skipToDecisionForTest(): void {
    for (const tm of this.timers) tm.remove(false)
    this.timers = []
    this.regrow()
    if (!this.decisionShown) this.showDecision()
  }

  public chooseRtForTest(): void {
    this.chooseRt()
  }
}
