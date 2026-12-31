import Phaser from 'phaser'
import { PAL, FONT, GAME_W, GAME_H, css } from '../config'
import { Button, label } from '../ui/widgets'
import { Dialog, NO_PORTRAIT } from '../systems/dialog'
import { Audio } from '../systems/audio'
import { State } from '../state/GameState'
import { type LaunchData } from '../systems/practice'

// Melanoma Act-2 narrative BRIDGE: Checkpoint (Act 1, CheckpointRoom) -> MelanomaVaccineRoom ->
// Personalized mRNA Neoantigen Vaccine (Act 2, VaccineRoom).
//
// Clinical story (KEYNOTE-942 paradigm):
// Anti-PD-1 / anti-CTLA-4 cleared Sofia's inflamed ("hot") melanoma bulk, but follow-up ctDNA and
// nodal re-biopsy catch 3 surviving "quiet" subclones (α, β, γ) whose neoantigens her pre-existing
// T-cell repertoire barely recognized. Taking the brakes off isn't enough when the right T-cell clones
// aren't in the fight yet — so we sequence her biopsy against normal blood and encode her tumor-specific
// neoantigens into a personalized LNP-mRNA vaccine co-administered with anti-PD-1!

const FX = 120
const FY = 104
const FW = 720
const FH = 244

export default class MelanomaVaccineRoom extends Phaser.Scene {
  public decisionShown = false
  public trapShown = false
  public proceeding = false

  private launch: LaunchData = {}
  private timers: Phaser.Time.TimerEvent[] = []
  private fieldCaption!: Phaser.GameObjects.Text
  private hotCells: Phaser.GameObjects.Container[] = []

  constructor() {
    super('MelanomaVaccineRoom')
  }

  create(data?: LaunchData): void {
    this.launch = data ?? {}
    this.decisionShown = false
    this.trapShown = false
    this.proceeding = false
    this.timers = []
    this.hotCells = []

    this.cameras.main.fadeIn(200, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.25).setOrigin(0)

    label(this, GAME_W / 2, 28, 'Rising ctDNA & subclonal escape after checkpoint blockade', 18, PAL.antigen)
    label(this, GAME_W / 2, 50, 'Sofia L. · high-risk melanoma · tumor-vs-normal sequencing back from the lab', 12, PAL.muted)

    this.add.rectangle(FX, FY, FW, FH, PAL.panel, 0.52).setOrigin(0).setStrokeStyle(1, PAL.line)
    this.fieldCaption = label(this, FX, FY + FH + 8, 'Act 1: Checkpoint blockade unleashed pre-existing T-cells against the main melanoma bulk.', 13, PAL.muted, 0)

    // Spawn 5 "hot" bulk cells (cleared at t=1.5s) + 3 quiet color-coded subclones (α, β, γ) that survive and divide
    const hotPts = [
      [250, 180], [340, 260], [460, 175], [565, 250], [670, 190],
    ]
    for (const [x, y] of hotPts) {
      const c = this.add.container(x, y)
      c.add(this.add.circle(0, 0, 12, PAL.tumor, 0.85))
      this.hotCells.push(c)
    }

    const subSpecs: [number, number, number, string][] = [
      [305, 215, 0xd95f98, 'α'],
      [495, 268, 0x56b6e8, 'β'],
      [635, 228, 0xe6a64c, 'γ'],
    ]
    for (const [x, y, col, sym] of subSpecs) {
      this.spawnSubclone(x, y, col, sym, false)
    }

    this.timers.push(this.time.delayedCall(1500, () => this.clearHotBulk()))
    this.timers.push(this.time.delayedCall(3000, () => this.expandSubclones()))
    this.timers.push(this.time.delayedCall(4600, () => this.runDialogue()))
  }

  private spawnSubclone(x: number, y: number, color: number, sym: string, popIn: boolean): void {
    const c = this.add.container(x, y)
    const body = this.add.circle(0, 0, 12, color, 0.92).setStrokeStyle(1.5, 0xffffff, 0.7)
    const txt = this.add.text(0, 0, sym, { fontFamily: FONT, fontSize: '10px', color: '#0d1118', fontStyle: 'bold' }).setOrigin(0.5)
    c.add([body, txt])
    if (popIn) {
      c.setScale(0)
      this.tweens.add({ targets: c, scale: 1, duration: 360, ease: 'Back.out' })
    }
    this.tweens.add({
      targets: c,
      x: x + Phaser.Math.Between(-7, 7),
      y: y + Phaser.Math.Between(-7, 7),
      duration: 1700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.inOut',
    })
  }

  private clearHotBulk(): void {
    this.fieldCaption.setText('The hot bulk cleared — but three "quiet" subclones (α, β, γ) went unrecognized by existing T-cells.')
    for (const c of this.hotCells) {
      this.tweens.add({ targets: c, alpha: 0, scale: 0.4, duration: 850, onComplete: () => c.destroy() })
    }
  }

  private expandSubclones(): void {
    this.fieldCaption.setText('Without T-cell clones trained on their specific mutant peptides, α, β, and γ begin expanding.')
    const extra: [number, number, number, string][] = [
      [272, 252, 0xd95f98, 'α'],
      [345, 196, 0xd95f98, 'α'],
      [458, 240, 0x56b6e8, 'β'],
      [536, 294, 0x56b6e8, 'β'],
      [602, 192, 0xe6a64c, 'γ'],
      [678, 262, 0xe6a64c, 'γ'],
    ]
    extra.forEach(([x, y, col, sym], i) => {
      this.timers.push(this.time.delayedCall(i * 120, () => this.spawnSubclone(x, y, col, sym, true)))
    })
  }

  private runDialogue(): void {
    const drug = State.difficulty === 'attending' ? 'personalized mRNA neoantigen therapy (mRNA-4157) alongside pembrolizumab' : 'a personalized mRNA cancer vaccine paired with her checkpoint inhibitor'
    new Dialog(this).run(
      [
        { text: 'Follow-up bloods show rising circulating tumor DNA (ctDNA), and a nodal biopsy reveals three surviving melanoma subclones.', portrait: NO_PORTRAIT },
        { name: 'Sofia L.', text: 'You took the brakes off my immune system last time — why didn’t my T-cells finish the rest?' },
        { name: 'You', text: 'Taking the brakes off only helps T-cells that already recognize the tumor. These three surviving clones carry different mutations your existing T-cells haven’t learned to spot yet.', portrait: NO_PORTRAIT },
        { name: 'You', text: `We sequenced your biopsy against your normal blood to find those exact tumor-only mutations — now we encode them into ${drug} so your dendritic cells train a fresh squad of T-cells for every clone.`, portrait: NO_PORTRAIT },
        { name: 'Sofia L.', text: 'A vaccine built from my own tumor’s fingerprint. Let’s design it right.' },
      ],
      () => this.showDecision(),
      'portrait_sofia',
    )
  }

  private showDecision(): void {
    if (this.decisionShown) return
    this.decisionShown = true
    const vaxLabel = State.difficulty === 'attending' ? 'mRNA-4157 vaccine + pembrolizumab' : 'Personalized mRNA vaccine + anti-PD-1'
    label(this, GAME_W / 2, 392, 'Three unrecognized subclones expanding — how do we train new T-cells?', 15.5, PAL.cream)
    new Button(this, {
      x: GAME_W / 2 - 155,
      y: 436,
      w: 320,
      h: 48,
      label: vaxLabel,
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.chooseVaccine(),
    }).setPulse(true)
    new Button(this, {
      x: GAME_W / 2 + 190,
      y: 436,
      w: 248,
      h: 48,
      label: 'Double checkpoint dose alone',
      color: PAL.panel,
      textColor: PAL.cream,
      onClick: () => this.chooseDoubleCheckpoint(),
    })
  }

  private chooseDoubleCheckpoint(): void {
    if (this.trapShown || this.proceeding) return
    this.trapShown = true
    Audio.sfx('back')
    new Dialog(this).run(
      [
        {
          name: 'Dr. Okafor',
          text: '“Pushing more checkpoint blockade alone piles on autoimmune toxicity without creating the missing T-cell clones. Pair anti-PD-1 with the personalized mRNA neoantigen vaccine so dendritic cells prime new T-cells against α, β, and γ.”',
          portrait: 'portrait_okafor',
        },
      ],
      () => {
        this.trapShown = false
      },
    )
  }

  private chooseVaccine(): void {
    if (this.proceeding) return
    this.proceeding = true
    Audio.sfx('confirm')
    this.timers.forEach((t) => t.remove(false))
    this.cameras.main.fadeOut(200, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.scene.start('VaccineRoom', this.launch)
    })
  }
}
