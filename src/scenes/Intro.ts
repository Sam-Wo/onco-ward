import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H, VERSION } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'
import { isTouch } from '../ui/touch'
import { Audio } from '../systems/audio'
import { Telemetry } from '../systems/telemetry'
import { t, cycleLocale, getLocale, LOCALE_NAMES } from '../i18n'

// Title / load screen (design: set the tone in a few words before the ward). An atmospheric card - 
// drifting cells behind a target motif - with the premise in one line and a way in. Shows Continue
// when a save has progress, otherwise a single Start.

export default class Intro extends Phaser.Scene {
  private resetArmed = false
  private newGameBtn?: Button

  constructor() {
    super('Intro')
  }

  create(): void {
    this.cameras.main.fadeIn(260, 0, 0, 0)
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)

    // ambient drifting cells - the biology, out of focus behind the title
    const tints = [PAL.tumor, PAL.tumorLo, PAL.antigen, PAL.scrub]
    for (let i = 0; i < 16; i++) {
      const c = this.add
        .image(Phaser.Math.Between(0, GAME_W), Phaser.Math.Between(0, GAME_H), 'blob')
        .setDisplaySize(Phaser.Math.Between(26, 64), Phaser.Math.Between(26, 64))
        .setTint(Phaser.Utils.Array.GetRandom(tints))
        .setAlpha(Phaser.Math.FloatBetween(0.05, 0.16))
        .setDepth(0)
      this.tweens.add({
        targets: c,
        y: c.y - Phaser.Math.Between(30, 80),
        x: c.x + Phaser.Math.Between(-30, 30),
        duration: Phaser.Math.Between(6000, 11000),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.inOut',
      })
    }

    // target motif - a crosshair crown above the title (the mechanism, the aim)
    const tx = GAME_W / 2
    const ringY = 118
    for (const r of [58, 40, 22]) {
      const ring = this.add.circle(tx, ringY, r).setStrokeStyle(2, PAL.antigen, 0.2).setDepth(1)
      this.tweens.add({ targets: ring, scale: 1.08, alpha: 0.55, duration: 2600, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    }
    this.add.circle(tx, ringY, 6, PAL.tumor, 0.95).setDepth(1)

    // title
    const ty = 200
    const title = this.add
      .text(tx, ty, t('intro.title'), { fontFamily: FONT, fontSize: '60px', color: css(PAL.cream), fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(2)
    title.setLetterSpacing?.(8)
    this.add.rectangle(tx, ty + 44, 320, 3, PAL.antigen, 0.8).setDepth(2)

    label(this, tx, ty + 74, t('intro.tagline'), 18, PAL.cream).setDepth(2)
    this.add
      .text(tx, ty + 106, t('intro.blurb'), {
        fontFamily: FONT,
        fontSize: '14px',
        color: css(PAL.muted),
        align: 'center',
        lineSpacing: 5,
      })
      .setOrigin(0.5)
      .setDepth(2)

    // entry buttons: Story Campaign vs. instant Quick Play (all therapies & diagnostics unlocked for practice)
    const hasProgress = Object.values(State.data.cases).some((c) => c.briefingDone || c.complete) || State.data.codex.length > 0
    const by = 412
    if (hasProgress) {
      new Button(this, {
        x: tx - 198,
        y: by,
        w: 184,
        h: 50,
        label: t('intro.continue'),
        color: PAL.good,
        textColor: PAL.ink,
        onClick: () => {
          Telemetry.track('click_continue')
          this.enter()
        },
      })
      new Button(this, {
        x: tx,
        y: by,
        w: 184,
        h: 50,
        label: t('intro.quickPlay'),
        color: PAL.panelHi,
        textColor: PAL.antigen,
        onClick: () => this.openQuickPlay(),
      })
      this.newGameBtn = new Button(this, {
        x: tx + 198,
        y: by,
        w: 184,
        h: 50,
        label: t('intro.newGame'),
        color: PAL.panel,
        textColor: PAL.cream,
        onClick: () => this.onNewGame(),
      })
    } else {
      new Button(this, {
        x: tx - 134,
        y: by,
        w: 248,
        h: 52,
        label: t('intro.startStory'),
        color: PAL.good,
        textColor: PAL.ink,
        onClick: () => {
          Telemetry.track('click_campaign')
          this.enter()
        },
      })
      new Button(this, {
        x: tx + 134,
        y: by,
        w: 248,
        h: 52,
        label: t('intro.quickPlay'),
        color: PAL.panelHi,
        textColor: PAL.antigen,
        onClick: () => this.openQuickPlay(),
      })
    }

    label(this, tx, 458, t('intro.quickPlayHint'), 11.5, PAL.antigen).setDepth(2).setAlpha(0.88)
    label(this, tx, GAME_H - 36, t(isTouch() ? 'touch.introControls' : 'intro.controls'), 11.5, PAL.muted).setDepth(2)
    this.add
      .text(GAME_W - 12, GAME_H - 14, t('intro.credit', { version: VERSION }), { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) })
      .setOrigin(1, 1)
      .setDepth(2)
      .setAlpha(0.7)

    this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER).on('down', () => this.enter())
    this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE).on('down', () => this.enter())

    // Web Audio needs a user gesture; the first pointer/key starts the ambient music.
    this.input.once('pointerdown', () => Audio.music('calm'))
    this.input.keyboard!.once('keydown', () => Audio.music('calm'))

    const music = new Button(this, {
      x: 78,
      y: 34,
      w: 100,
      h: 30,
      label: Audio.musicMuted ? t('common.musicOff') : t('common.musicOn'),
      color: PAL.panel,
      textColor: PAL.cream,
      onClick: () => music.setLabel(Audio.toggleMusic() ? t('common.musicOff') : t('common.musicOn')),
    })
    const sfx = new Button(this, {
      x: 186,
      y: 34,
      w: 90,
      h: 30,
      label: Audio.sfxMuted ? t('common.sfxOff') : t('common.sfxOn'),
      color: PAL.panel,
      textColor: PAL.cream,
      onClick: () => sfx.setLabel(Audio.toggleSfx() ? t('common.sfxOff') : t('common.sfxOn')),
    })

    // Language switch - cycles EN → DE → FR and restarts the scene so every string re-reads t().
    new Button(this, {
      x: 87,
      y: 70,
      w: 118,
      h: 30,
      label: LOCALE_NAMES[getLocale()],
      color: PAL.panel,
      textColor: PAL.cream,
      onClick: () => {
        cycleLocale()
        this.scene.restart()
      },
    })

    // About / credits / feedback / support - quiet corner entry, always reachable from the title.
    new Button(this, {
      x: GAME_W - 108,
      y: 34,
      w: 184,
      h: 30,
      fontSize: 14,
      label: 'Feedback · About ♥',
      color: PAL.panel,
      textColor: PAL.cream,
      onClick: () => {
        this.cameras.main.fadeOut(180, 0, 0, 0)
        this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('AboutRoom', { returnScene: 'Intro' }))
      },
    })
  }

  private onNewGame(): void {
    if (!this.resetArmed) {
      this.resetArmed = true
      this.newGameBtn?.setLabel(t('intro.confirmWipe'))
      this.time.delayedCall(3000, () => {
        this.resetArmed = false
        this.newGameBtn?.setLabel(t('intro.newGame'))
      })
      return
    }
    State.reset()
    this.enter()
  }

  private openQuickPlay(): void {
    Telemetry.track('click_quickplay')
    this.cameras.main.fadeOut(180, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.scene.start('LibraryRoom', { quickPlay: true })
    })
  }

  private enter(): void {
    this.cameras.main.fadeOut(220, 0, 0, 0)
    // First playthrough → the Day-1 cold-open (bike ride in), which hands off to the lobby. Once seen
    // (day1_open marked), skip straight to the lobby so the oncologist just walks into the hospital.
    const coldOpen = !State.hasBeat('day1_open')
    this.registry.set('hubMode', 'lobby')
    this.cameras.main.once('camerafadeoutcomplete', () => {
      if (coldOpen) this.scene.start('Commute')
      else this.scene.start('Hub', { mode: 'lobby' })
    })
  }
}
