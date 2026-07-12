import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { CASE1_ID, patient, briefing, MECHANISM_CARDS, drugName } from '../data/case1'
import { Button, panel, paragraph, label } from '../ui/widgets'

// Tumor Board briefing (design doc §6 Beat 1). Reveals Dana's diagnosis + a simplified IHC
// HER2 stain, steps through the reasoning, then guides the player to pick the mAb first-line.
// Confirming unlocks Patient Room 1 and the mAb Mechanism Card.

export default class TumorBoard extends Phaser.Scene {
  private step = 0
  private beats!: { title: string; body: string }[]
  private titleTxt!: Phaser.GameObjects.Text
  private bodyTxt!: Phaser.GameObjects.Text
  private nextBtn!: Button
  private choiceGroup: Phaser.GameObjects.GameObject[] = []

  constructor() {
    super('TumorBoard')
  }

  create(): void {
    this.step = 0
    this.beats = briefing(State.difficulty)
    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)

    label(this, GAME_W / 2, 34, 'TUMOR BOARD', 22, PAL.scrub)
    label(this, GAME_W / 2, 60, 'Case 1 — reviewing the panel before we choose a weapon', 14, PAL.muted)

    this.buildPatientCard()
    this.buildIhcPanel()
    this.buildBriefingPanel()

    // Back-out (in case the player wants to leave without deciding)
    new Button(this, {
      x: 90,
      y: GAME_H - 34,
      w: 140,
      h: 40,
      label: '‹ Back to ward',
      color: PAL.panel,
      onClick: () => this.leave(false),
    })

    this.renderStep()
  }

  private buildPatientCard(): void {
    const x = 40
    const y = 92
    const w = 300
    panel(this, x + w / 2, y + 70, w, 140)
    label(this, x + 16, y + 18, `${patient.name}`, 20, PAL.cream, 0)
    label(this, x + 16, y + 44, `Age ${patient.age}`, 14, PAL.muted, 0)
    paragraph(this, x + 16, y + 66, patient.blurb, w - 32, 13, PAL.muted)
  }

  private buildIhcPanel(): void {
    const x = 40
    const y = 250
    const w = 300
    const h = 250
    panel(this, x + w / 2, y + h / 2, w, h)
    label(this, x + w / 2, y + 20, 'IHC STAIN — HER2', 15, PAL.antigen)

    // Two tissue swatches: HER2 3+ (dense brown membrane) vs normal (sparse).
    this.drawStain(x + 30, y + 44, true) // HER2 3+
    this.drawStain(x + 165, y + 44, false) // normal
    label(this, x + 30 + 55, y + 44 + 118, 'HER2 3+ (Dana)', 12, PAL.cream)
    label(this, x + 165 + 55, y + 44 + 118, 'Normal tissue', 12, PAL.muted)
    label(this, x + w / 2, y + h - 16, 'Dense brown = massive HER2 over-expression', 12, PAL.warn)
  }

  // Simplified IHC: a grid of cells; membrane staining intensity encodes HER2 level.
  private drawStain(px: number, py: number, strong: boolean): void {
    const g = this.add.graphics()
    const size = 110
    g.fillStyle(strong ? 0x6b4a2a : 0xece2d4, 1).fillRoundedRect(px, py, size, size, 6) // background tissue
    const cells = 4
    const cs = size / cells
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const cx = px + c * cs + cs / 2
        const cy = py + r * cs + cs / 2
        // membrane ring — thick + dark brown when strongly stained
        if (strong) {
          g.lineStyle(4, 0x4a2f16, 1).strokeCircle(cx, cy, cs * 0.36)
          g.fillStyle(0x7a5330, 0.5).fillCircle(cx, cy, cs * 0.3)
        } else {
          g.lineStyle(1.5, 0xb9a58c, 0.7).strokeCircle(cx, cy, cs * 0.34)
        }
        g.fillStyle(0x4a3b6b, 0.9).fillCircle(cx, cy, cs * 0.1) // haematoxylin nucleus
      }
    }
    g.setDepth(1)
  }

  private buildBriefingPanel(): void {
    const x = 372
    const w = GAME_W - x - 40
    const y = 92
    const h = 300
    panel(this, x + w / 2, y + h / 2, w, h)
    this.titleTxt = this.add.text(x + 24, y + 22, '', {
      fontFamily: FONT,
      fontSize: '20px',
      color: css(PAL.antigen),
    })
    this.bodyTxt = this.add.text(x + 24, y + 62, '', {
      fontFamily: FONT,
      fontSize: '17px',
      color: css(PAL.cream),
      wordWrap: { width: w - 48 },
      lineSpacing: 8,
    })
    this.nextBtn = new Button(this, {
      x: x + w - 110,
      y: y + h - 34,
      w: 180,
      h: 44,
      label: 'Next ›',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => this.advance(),
    })

    // step dots
    for (let i = 0; i < briefing(State.difficulty).length; i++) {
      this.add.circle(x + 24 + i * 18, y + h - 24, 5, PAL.line).setData('dot', i)
    }
  }

  private renderStep(): void {
    const beat = this.beats[this.step]
    this.titleTxt.setText(`${this.step + 1}. ${beat.title}`)
    this.bodyTxt.setText(beat.body)
    // update dots
    this.children.list.forEach((o) => {
      const idx = o.getData?.('dot')
      if (typeof idx === 'number') (o as Phaser.GameObjects.Arc).setFillStyle(idx <= this.step ? PAL.antigen : PAL.line)
    })
    const last = this.step === this.beats.length - 1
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
    const x = 372
    const w = GAME_W - x - 40
    const cx = x + w / 2
    const y = 424
    const heading = label(this, cx, y, 'Choose first-line therapy:', 16, PAL.muted)
    const mab = drugName(State.difficulty, 'HER2 antibody (mAb)', 'Trastuzumab (mAb)')

    // The guided (correct) choice, highlighted.
    const go = new Button(this, {
      x: cx - 130,
      y: y + 46,
      w: 250,
      h: 52,
      label: `▶ Start ${mab}`,
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => this.choose(),
    })
    // A teaching foil — visibly not first-line here.
    const foil = new Button(this, {
      x: cx + 140,
      y: y + 46,
      w: 230,
      h: 52,
      label: 'Broad chemo — why not?',
      color: PAL.panel,
      onClick: () =>
        this.hint(
          'Chemo hits every dividing cell, healthy ones included. HER2 3+ hands us a precise target — lead with the antibody.',
        ),
    })
    this.choiceGroup.push(heading, go, foil)
  }

  private hint(text: string): void {
    const t = this.add.container(GAME_W / 2, GAME_H - 96).setDepth(40)
    const bg = this.add.rectangle(0, 0, 640, 54, PAL.ink, 0.97).setStrokeStyle(1, PAL.warn)
    const txt = paragraph(this, -300, -20, text, 600, 14, PAL.cream)
    t.add([bg, txt])
    this.time.delayedCall(4200, () => t.destroy())
  }

  private choose(): void {
    const c = State.case(CASE1_ID)
    c.briefingDone = true
    State.save()
    const fresh = State.unlockCodex('mab_adcc')
    const card = MECHANISM_CARDS.mab_adcc
    this.registry.set('hubFlash', 'Patient Room 1 unlocked — treat Dana with the antibody.')
    if (fresh) this.showCardThenLeave(card)
    else this.leave(true)
  }

  // Mechanism Card modal (design doc §3.3) on first unlock, then out to the ward.
  private showCardThenLeave(card: { title: string; body: string }): void {
    const s = this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.7).setOrigin(0).setDepth(50).setInteractive()
    const cw = 560
    const ch = 320
    const cont = this.add.container(GAME_W / 2, GAME_H / 2).setDepth(51)
    const bg = this.add.rectangle(0, 0, cw, ch, PAL.panel).setStrokeStyle(2, PAL.antigen)
    const tag = this.add
      .text(0, -ch / 2 + 24, 'MECHANISM CARD UNLOCKED', { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) })
      .setOrigin(0.5)
    const title = this.add
      .text(0, -ch / 2 + 56, card.title, { fontFamily: FONT, fontSize: '22px', color: css(PAL.cream) })
      .setOrigin(0.5)
    const body = this.add
      .text(0, -ch / 2 + 92, card.body, {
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
    void s
  }

  private leave(done: boolean): void {
    this.cameras.main.fadeOut(180, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => {
      if (!done) this.registry.remove('hubFlash')
      this.scene.start('Hub')
    })
  }
}
