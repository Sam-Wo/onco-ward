// Pharmacy (Case-agnostic side room) - no game loop, no win/lose. Two jobs:
//   1) AUDIENCE MODE toggle - the game's one accessibility/difficulty knob. It flips every drug
//      label in the game between its drug CLASS (general audience) and the actual MOLECULE
//      (attending mode). Persists through State.difficulty (localStorage-backed).
//   2) SUPPORTIVE-CARE SHELF - read-only info cards for the agents that manage treatment
//      toxicity (anti-emetics, G-CSF, anti-cytokine, anti-motility, renal protection). They teach
//      the second half of oncology: treating the CANCER also means managing the TOXICITY.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'

type Mode = 'general' | 'attending'

// the two audience modes, side by side as big selectable cards
const MODES: { mode: Mode; title: string; tagline: string; example: string }[] = [
  {
    mode: 'general',
    title: 'General Audience',
    tagline: 'Drugs named by their CLASS',
    example: 'e.g. “HER2 antibody”, “checkpoint inhibitor”',
  },
  {
    mode: 'attending',
    title: 'Attending Mode',
    tagline: 'Drugs named by the MOLECULE',
    example: 'e.g. “trastuzumab”, “pembrolizumab”',
  },
]

// supportive-care agents - flavor + light education, no effect on gameplay. One accurate line each.
const SHELF: { name: string; tag: string; body: string; tint: number }[] = [
  {
    name: 'Ondansetron',
    tag: 'chemo nausea',
    body: 'A 5-HT3 receptor antagonist given with chemotherapy to block its nausea and vomiting.',
    tint: PAL.antigen,
  },
  {
    name: 'Filgrastim · G-CSF',
    tag: 'neutropenia',
    body: 'Granulocyte colony-stimulating factor that regrows neutrophils after chemo suppresses the marrow.',
    tint: PAL.nk,
  },
  {
    name: 'Tocilizumab',
    tag: 'CAR-T CRS',
    body: 'An anti–IL-6 receptor antibody that calms the cytokine release syndrome after CAR-T therapy.',
    tint: PAL.scrub,
  },
  {
    name: 'Loperamide',
    tag: 'diarrhoea',
    body: 'An anti-motility agent that slows the gut to control chemo- and EGFR-inhibitor diarrhoea.',
    tint: PAL.decoyA,
  },
  {
    name: 'Amino-acid infusion',
    tag: 'renal protection',
    body: 'Lysine and arginine co-infused with radioligand therapy to shield the kidneys from dose.',
    tint: PAL.decoyB,
  },
]

interface ModeCard {
  mode: Mode
  rect: Phaser.GameObjects.Rectangle
  status: Phaser.GameObjects.Text
}

export default class PharmacyRoom extends Phaser.Scene {
  private cards: ModeCard[] = []
  private indicator!: Phaser.GameObjects.Text

  constructor() {
    super('PharmacyRoom')
  }

  create(): void {
    this.cards = []

    this.cameras.main.fadeIn(180, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    if (this.textures.exists('bg_pharmacy')) this.add.image(0, 0, 'bg_pharmacy').setOrigin(0).setDisplaySize(GAME_W, GAME_H)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink, 0.58).setOrigin(0) // dim the painted room so the shelf UI stays legible

    this.add.rectangle(GAME_W / 2, 36, 560, 52, PAL.ink, 0.88).setStrokeStyle(1, PAL.line)
    label(this, GAME_W / 2, 24, 'PHARMACY', 20, PAL.antigen)
    label(this, GAME_W / 2, 47, 'Set how the game names its drugs - and browse the supportive-care shelf.', 11.5, PAL.cream)

    this.buildAudienceMode()
    this.buildShelf()
    this.buildBack()

    this.refresh()
  }

  // ---- 1) audience-mode toggle ---------------------------------------------
  private buildAudienceMode(): void {
    this.add
      .text(24, 74, 'AUDIENCE MODE', { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream), fontStyle: 'bold', backgroundColor: css(PAL.ink) })
      .setOrigin(0, 0.5)
      .setPadding(6, 2, 6, 2)
    this.add
      .text(GAME_W - 24, 74, 'Switch any time - every drug label in the game updates instantly.', {
        fontFamily: FONT,
        fontSize: '10.5px',
        color: css(PAL.cream),
        backgroundColor: css(PAL.ink),
      })
      .setOrigin(1, 0.5)
      .setPadding(7, 2, 7, 2)

    const top = 90
    const h = 92
    const margin = 24
    const gap = 16
    const cardW = (GAME_W - margin * 2 - gap) / 2

    MODES.forEach((m, i) => {
      const x = margin + i * (cardW + gap)
      const rect = this.add
        .rectangle(x, top, cardW, h, PAL.panel)
        .setOrigin(0)
        .setStrokeStyle(1.5, PAL.line)
        .setInteractive({ useHandCursor: true })

      label(this, x + 18, top + 16, m.title, 17, PAL.cream, 0)
      label(this, x + 18, top + 44, m.tagline, 11, PAL.muted, 0)
      label(this, x + 18, top + 64, m.example, 11, m.mode === 'attending' ? PAL.antigen : PAL.scrub, 0)

      const status = this.add
        .text(x + cardW - 16, top + 16, '', { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) })
        .setOrigin(1, 0)

      rect.on('pointerover', () => {
        if (State.difficulty !== m.mode) rect.setStrokeStyle(1.5, PAL.scrub)
      })
      rect.on('pointerout', () => this.refresh())
      rect.on('pointerdown', () => this.select(m.mode))

      this.cards.push({ mode: m.mode, rect, status })
    })

    // live "which mode is active" indicator, updated on every selection
    this.indicator = this.add
      .text(GAME_W / 2, top + h + 14, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.good) })
      .setOrigin(0.5)
  }

  private select(mode: Mode): void {
    if (State.difficulty === mode) return
    State.difficulty = mode // persists automatically
    this.refresh()
    // brief confirmation pulse on the newly active card
    const card = this.cards.find((c) => c.mode === mode)
    if (card) this.tweens.add({ targets: card.rect, alpha: 0.6, duration: 90, yoyo: true })
  }

  // re-highlight the active card + refresh the indicator to match State.difficulty
  private refresh(): void {
    const active = State.difficulty
    for (const c of this.cards) {
      const isActive = c.mode === active
      c.rect.setFillStyle(isActive ? PAL.panelHi : PAL.panel)
      c.rect.setStrokeStyle(isActive ? 3 : 1.5, isActive ? PAL.good : PAL.line)
      c.status.setText(isActive ? '✓ ACTIVE' : 'select')
      c.status.setColor(css(isActive ? PAL.good : PAL.muted))
    }
    this.indicator.setText(
      active === 'attending'
        ? 'Active: Attending Mode - drugs shown by molecule.'
        : 'Active: General Audience - drugs shown by class.',
    )
  }

  // ---- 2) supportive-care shelf --------------------------------------------
  private buildShelf(): void {
    this.add
      .text(24, 222, 'SUPPORTIVE-CARE SHELF', { fontFamily: FONT, fontSize: '12px', color: css(PAL.cream), fontStyle: 'bold', backgroundColor: css(PAL.ink) })
      .setOrigin(0, 0.5)
      .setPadding(6, 2, 6, 2)
    this.add
      .text(GAME_W - 24, 222, 'Read-only - these don’t change the game.', {
        fontFamily: FONT,
        fontSize: '10.5px',
        color: css(PAL.cream),
        backgroundColor: css(PAL.ink),
      })
      .setOrigin(1, 0.5)
      .setPadding(7, 2, 7, 2)

    // backing plank behind the cards
    this.add.rectangle(16, 242, GAME_W - 32, 200, PAL.ink, 0.4).setOrigin(0).setStrokeStyle(1, PAL.line)

    const n = SHELF.length
    const margin = 24
    const gap = 10
    const top = 254
    const cardH = 178
    const cardW = (GAME_W - margin * 2 - gap * (n - 1)) / n
    const inner = cardW - 22

    SHELF.forEach((s, i) => {
      const x = margin + i * (cardW + gap)
      this.add.rectangle(x, top, cardW, cardH, PAL.panel).setOrigin(0).setStrokeStyle(1, PAL.line)
      // a slim color tab so each agent reads as its own vial
      this.add.rectangle(x, top, cardW, 4, s.tint).setOrigin(0)

      label(this, x + 11, top + 16, s.name, 12, s.tint, 0)
      label(this, x + 11, top + 34, `for ${s.tag}`, 9, PAL.muted, 0)
      this.add.rectangle(x + 11, top + 50, inner, 1, PAL.line, 0.6).setOrigin(0)
      this.add.text(x + 11, top + 58, s.body, {
        fontFamily: FONT,
        fontSize: '11px',
        color: css(PAL.cream),
        wordWrap: { width: inner },
        lineSpacing: 3,
      })
    })

    // the teaching beat this shelf exists to make
    this.add
      .text(GAME_W / 2, 458, 'Treating the cancer also means managing its toxicity.', {
        fontFamily: FONT,
        fontSize: '12px',
        color: css(PAL.antigen),
        backgroundColor: css(PAL.ink),
      })
      .setOrigin(0.5)
      .setPadding(10, 3, 10, 3)
  }

  // ---- back to ward ---------------------------------------------------------
  private buildBack(): void {
    new Button(this, {
      x: GAME_W / 2,
      y: 500,
      w: 220,
      h: 42,
      label: '‹ Back to ward',
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: () => {
        this.cameras.main.fadeOut(180, 0, 0, 0)
        this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Hub'))
      },
    }).setDepth(20)
  }
}
