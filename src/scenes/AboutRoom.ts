import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H, VERSION } from '../config'
import { Button, label, panel } from '../ui/widgets'
import { CONTACT, MAKER, THANKS, CHARITIES, DONATE_MESSAGE, DONATE_NOTE, type Charity } from '../data/about'

// About / Credits / Feedback / Support - one quiet screen, reachable from the title (and, in fiction,
// the natural place the campaign-complete screen sends you). Two views: "About" (who made it + how to
// give feedback) and "Support cancer research" (the donation links). No backend - buttons open links or
// a mail client. All swappable specifics live in src/data/about.ts.

interface AboutData {
  returnScene?: string
  returnData?: Record<string, unknown>
  view?: 'about' | 'donate'
}

export default class AboutRoom extends Phaser.Scene {
  private launch: AboutData = {}
  private content: Phaser.GameObjects.GameObject[] = []

  constructor() {
    super('AboutRoom')
  }

  create(data: AboutData): void {
    this.launch = data ?? {}
    this.content = []
    this.cameras.main.fadeIn(200, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0).setDepth(-10)

    // Faint ambient motif so it doesn't read as a blank form.
    for (let i = 0; i < 10; i++) {
      this.add
        .image(Phaser.Math.Between(0, GAME_W), Phaser.Math.Between(0, GAME_H), 'blob')
        .setDisplaySize(Phaser.Math.Between(30, 70), Phaser.Math.Between(30, 70))
        .setTint(Phaser.Utils.Array.GetRandom([PAL.tumor, PAL.antigen, PAL.scrub]))
        .setAlpha(0.06)
        .setDepth(-9)
    }

    new Button(this, { x: 118, y: 508, w: 186, h: 40, label: '‹ Back to game', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.leave() }).setDepth(20)
    this.input.keyboard?.on('keydown-ESC', () => (this.content.length && this.launch.view !== 'donate' ? this.leave() : this.leave()))

    if (this.launch.view === 'donate') this.showDonate()
    else this.showAbout()
  }

  private clear(): void {
    this.content.forEach((o) => o.destroy())
    this.content = []
  }

  // ---- About / Credits / Feedback ----
  private showAbout(): void {
    this.clear()
    this.launch.view = 'about'
    const cx = GAME_W / 2

    this.content.push(label(this, cx, 66, 'About Onco-Ward', 30, PAL.cream).setDepth(2))
    this.content.push(this.add.rectangle(cx, 92, 300, 3, PAL.antigen, 0.8).setDepth(2))

    this.content.push(label(this, cx, 138, MAKER.role, 19, PAL.cream).setDepth(2))
    if (MAKER.by) this.content.push(label(this, cx, 164, ` - ${MAKER.by}`, 15, PAL.antigen).setDepth(2))
    this.content.push(
      this.add
        .text(cx, 192, MAKER.note, { fontFamily: FONT, fontSize: '14px', color: css(PAL.muted), align: 'center', wordWrap: { width: 640 }, lineSpacing: 5 })
        .setOrigin(0.5, 0)
        .setDepth(2),
    )

    if (THANKS.length) {
      this.content.push(label(this, cx, 272, 'With thanks to - ', 12, PAL.muted).setDepth(2))
      this.content.push(label(this, cx, 292, THANKS.join('  ·  '), 15, PAL.cream).setDepth(2))
    }

    // Feedback + support actions.
    this.content.push(
      new Button(this, { x: cx - 150, y: 366, w: 264, h: 50, label: '✉  Send feedback', color: PAL.scrub, textColor: PAL.ink, onClick: () => this.sendFeedback() }).setDepth(2),
    )
    this.content.push(
      new Button(this, { x: cx + 150, y: 366, w: 264, h: 50, label: '♥  Support cancer research', color: PAL.good, textColor: PAL.ink, onClick: () => this.showDonate() }).setDepth(2),
    )

    // Direct contact line (mailto).
    const contact = this.add
      .text(cx, 414, `Questions or ideas?  ${CONTACT.email}`, { fontFamily: FONT, fontSize: '13px', color: css(PAL.antigen) })
      .setOrigin(0.5)
      .setDepth(2)
      .setInteractive({ useHandCursor: true })
    contact.on('pointerover', () => contact.setColor(css(PAL.cream)))
    contact.on('pointerout', () => contact.setColor(css(PAL.antigen)))
    contact.on('pointerdown', () => this.emailMaker())
    this.content.push(contact)

    this.content.push(label(this, cx, 452, VERSION, 12, PAL.muted).setDepth(2).setAlpha(0.8))
  }

  // ---- Support cancer research (donation links) ----
  private showDonate(): void {
    this.clear()
    this.launch.view = 'donate'
    const cx = GAME_W / 2

    this.content.push(label(this, cx, 60, 'Support cancer research', 28, PAL.cream).setDepth(2))
    this.content.push(this.add.rectangle(cx, 84, 340, 3, PAL.good, 0.85).setDepth(2))
    this.content.push(
      this.add
        .text(cx, 104, DONATE_MESSAGE, { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream), align: 'center', wordWrap: { width: 680 }, lineSpacing: 5 })
        .setOrigin(0.5, 0)
        .setDepth(2),
    )

    const cardW = 660
    const cardH = 78
    const x = cx - cardW / 2
    let y = 172
    CHARITIES.forEach((c) => {
      this.charityCard(c, x, y, cardW, cardH)
      y += cardH + 12
    })

    this.content.push(label(this, cx, y + 8, DONATE_NOTE, 12, PAL.muted).setDepth(2))
    this.content.push(new Button(this, { x: cx, y: 508, w: 150, h: 40, label: '‹ About', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.showAbout() }).setDepth(20))
  }

  private charityCard(c: Charity, x: number, y: number, w: number, h: number): void {
    const card = panel(this, x + w / 2, y + h / 2, w, h).setDepth(2) as Phaser.GameObjects.Rectangle
    card.setStrokeStyle(2, PAL.line)
    this.content.push(card)
    this.content.push(this.add.rectangle(x, y, 4, h, PAL.good).setOrigin(0).setDepth(3))
    this.content.push(this.add.text(x + 20, y + 14, c.name, { fontFamily: FONT, fontSize: '16px', color: css(PAL.cream) }).setOrigin(0, 0).setDepth(3))
    this.content.push(
      this.add.text(x + 20, y + 40, c.blurb, { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted), wordWrap: { width: w - 190 } }).setOrigin(0, 0).setDepth(3),
    )
    this.content.push(
      new Button(this, { x: x + w - 82, y: y + h / 2, w: 132, h: 42, label: 'Donate ↗', color: PAL.good, textColor: PAL.ink, onClick: () => this.openUrl(c.url) }).setDepth(3),
    )
  }

  // ---- link helpers ----
  private openUrl(url: string): void {
    if (url) window.open(url, '_blank', 'noopener,noreferrer')
  }

  private emailMaker(): void {
    window.location.href = `mailto:${CONTACT.email}?subject=${encodeURIComponent('Onco-Ward feedback')}`
  }

  private sendFeedback(): void {
    if (CONTACT.feedbackUrl) this.openUrl(CONTACT.feedbackUrl)
    else this.emailMaker()
  }

  private leave(): void {
    this.cameras.main.fadeOut(200, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(this.launch.returnScene ?? 'Intro', this.launch.returnData))
  }
}
