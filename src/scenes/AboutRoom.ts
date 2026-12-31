import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H, VERSION } from '../config'
import { Button, label, panel } from '../ui/widgets'
import { CONTACT, MAKER, THANKS, CHARITIES, DONATE_MESSAGE, DONATE_NOTE, buildTallyUrl, type Charity, type FeedbackMeta } from '../data/about'
import { State } from '../state/GameState'
import { CAMPAIGN } from '../data/campaign'
import { getLocale } from '../i18n'
import { Audio } from '../systems/audio'
import { Telemetry } from '../systems/telemetry'

// About / Credits / Feedback / Support - one quiet screen, reachable from the title (and, in fiction,
// the natural place the campaign-complete screen sends you). Three views: "About", "Feedback" (a 30-second
// 3-click impact & UX poll that feeds Tally hidden fields or 1-click email/clipboard fallback), and
// "Support cancer research" (direct-to-charity donation links).

interface AboutData {
  returnScene?: string
  returnData?: Record<string, unknown>
  view?: 'about' | 'donate' | 'feedback'
}

const ROLES = ['General player', 'Student', 'Researcher / Clinician', 'Patient / Family'] as const
const CLICKED = ['Yes — much clearer!', 'Somewhat', 'Not yet'] as const
const UX_FEEL = ['Smooth & clear', 'Got stuck briefly', 'Too fast / tricky'] as const

export default class AboutRoom extends Phaser.Scene {
  private launch: AboutData = {}
  private content: Phaser.GameObjects.GameObject[] = []
  private fbRole: string = ROLES[0]
  private fbClicked: string = CLICKED[0]
  private fbUx: string = UX_FEEL[0]
  private fbNote = ''
  private fbSent = false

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
    this.input.keyboard?.on('keydown-ESC', () => this.leave())

    if (this.launch.view === 'donate') this.showDonate()
    else if (this.launch.view === 'feedback') this.showFeedback()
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
      new Button(this, { x: cx - 150, y: 366, w: 264, h: 50, label: '✉  30-sec feedback', color: PAL.scrub, textColor: PAL.ink, onClick: () => this.showFeedback() }).setDepth(2),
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

  // ---- 30-second Quick Feedback (feeds Tally hidden fields when CONTACT.feedbackUrl is set, or 1-click email/copy) ----
  private showFeedback(): void {
    this.clear()
    this.launch.view = 'feedback'
    const cx = GAME_W / 2

    this.content.push(label(this, cx, 50, '30-Second Player Feedback', 26, PAL.cream).setDepth(2))
    this.content.push(this.add.rectangle(cx, 74, 320, 3, PAL.scrub, 0.85).setDepth(2))
    this.content.push(
      label(
        this,
        cx,
        96,
        'Anonymous impact check — helps us improve Onco-Ward for patients, students, and non-gamers.',
        13,
        PAL.muted,
      ).setDepth(2),
    )

    this.renderPillRow('1. Who are you?', ROLES, this.fbRole, 138, (v) => {
      this.fbRole = v
      this.showFeedback()
    })
    this.renderPillRow('2. Did a cancer therapy mechanism click for you?', CLICKED, this.fbClicked, 224, (v) => {
      this.fbClicked = v
      this.showFeedback()
    })
    this.renderPillRow('3. How did the controls & guidance feel?', UX_FEEL, this.fbUx, 304, (v) => {
      this.fbUx = v
      this.showFeedback()
    })

    // Optional 1-line note / quote + 1-click direct submission to homelab collector (and optional Tally link)
    const notePreview = this.fbNote
      ? `Note: “${this.fbNote.length > 56 ? this.fbNote.slice(0, 56) + '…' : this.fbNote}”  [click to edit]`
      : '+ Add optional short comment or quote'
    const noteBtn = new Button(this, {
      x: cx,
      y: 382,
      w: 520,
      h: 32,
      fontSize: 12.5,
      label: notePreview,
      color: PAL.ink,
      hover: PAL.panelHi,
      textColor: this.fbNote ? PAL.cream : PAL.antigen,
      onClick: () => {
        const next = window.prompt('Optional short comment, suggestion, or quote:', this.fbNote)
        if (next !== null) {
          this.fbNote = next.trim().slice(0, 500)
          this.fbSent = false
          this.showFeedback()
        }
      },
    }).setDepth(3)
    this.content.push(noteBtn)

    const statusTxt = this.add
      .text(
        cx,
        466,
        this.fbSent ? '✓ Thank you — your feedback was recorded!' : `Anonymous · no cookies · or email ${CONTACT.email}`,
        { fontFamily: FONT, fontSize: '12px', color: css(this.fbSent ? PAL.good : PAL.muted) },
      )
      .setOrigin(0.5)
      .setDepth(3)

    const hasTally = CONTACT.feedbackUrl.trim().length > 0
    const submitBtn = new Button(this, {
      x: hasTally ? cx - 154 : cx,
      y: 428,
      w: hasTally ? 280 : 310,
      h: 44,
      fontSize: 15,
      label: this.fbSent ? '✓ Feedback Sent' : '✓ Submit 30-sec Feedback',
      color: PAL.good,
      textColor: PAL.ink,
      disabled: this.fbSent,
      onClick: async () => {
        const meta = this.collectMeta()
        const ok = await Telemetry.submitFeedback({ ...meta, comment: this.fbNote })
        if (ok) {
          this.fbSent = true
          Audio.sfx('confirm')
          this.showFeedback()
        } else {
          // Offline / local dev fallback -> open email client with structured text
          this.emailStructuredFeedback()
        }
      },
    }).setDepth(3)
    if (!this.fbSent) submitBtn.setPulse(true)
    this.content.push(submitBtn, statusTxt)

    if (hasTally) {
      this.content.push(
        new Button(this, {
          x: cx + 162,
          y: 428,
          w: 288,
          h: 44,
          fontSize: 14,
          label: 'Open Tally Survey ↗',
          color: PAL.scrub,
          textColor: PAL.ink,
          onClick: () => this.openUrl(buildTallyUrl(CONTACT.feedbackUrl.trim(), this.collectMeta())),
        }).setDepth(3),
      )
    }

    this.content.push(
      new Button(this, { x: cx, y: 508, w: 150, h: 40, label: '‹ About', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.showAbout() }).setDepth(20),
    )
  }

  private renderPillRow(question: string, options: readonly string[], current: string, topY: number, onPick: (val: string) => void): void {
    const cx = GAME_W / 2
    this.content.push(label(this, cx, topY, question, 14, PAL.cream).setDepth(3))
    const gap = 10
    const pillW = options.length >= 4 ? 196 : 230
    const totalW = options.length * pillW + (options.length - 1) * gap
    const startX = cx - totalW / 2 + pillW / 2
    options.forEach((opt, i) => {
      const active = opt === current
      const btn = new Button(this, {
        x: startX + i * (pillW + gap),
        y: topY + 36,
        w: pillW,
        h: 36,
        fontSize: 13,
        label: active ? `✓  ${opt}` : opt,
        color: active ? PAL.antigen : PAL.panel,
        hover: active ? PAL.antigen : PAL.panelHi,
        textColor: active ? PAL.ink : PAL.cream,
        onClick: () => onPick(opt),
      }).setDepth(3)
      this.content.push(btn)
    })
  }

  private collectMeta(): FeedbackMeta {
    const cleared = CAMPAIGN.filter((c) => State.case(c.id).complete).length
    return {
      version: VERSION,
      cases: `${cleared}/${CAMPAIGN.length}`,
      mode: State.difficulty,
      lang: getLocale(),
      role: this.fbRole,
      clicked: this.fbClicked,
      ux: this.fbUx,
    }
  }

  private formatFeedbackText(): string {
    const m = this.collectMeta()
    return [
      `Onco-Ward Feedback (${m.version})`,
      `- Background: ${m.role}`,
      `- Did a mechanism click?: ${m.clicked}`,
      `- Controls & guidance: ${m.ux}`,
      `- Cases completed: ${m.cases} (${m.mode}, ${m.lang})`,
      '',
      'Optional thoughts / quote:',
      '',
    ].join('\n')
  }

  private emailStructuredFeedback(): void {
    const subject = encodeURIComponent(`Onco-Ward feedback (${VERSION})`)
    const body = encodeURIComponent(this.formatFeedbackText())
    window.location.href = `mailto:${CONTACT.email}?subject=${subject}&body=${body}`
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
    this.content.push(
      new Button(this, { x: cx - 102, y: 508, w: 190, h: 40, fontSize: 15, label: '✉  30-sec feedback', color: PAL.scrub, textColor: PAL.ink, onClick: () => this.showFeedback() }).setDepth(20),
    )
    this.content.push(
      new Button(this, { x: cx + 92, y: 508, w: 150, h: 40, fontSize: 15, label: '‹ About', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.showAbout() }).setDepth(20),
    )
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

  private leave(): void {
    this.cameras.main.fadeOut(200, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(this.launch.returnScene ?? 'Intro', this.launch.returnData))
  }
}
