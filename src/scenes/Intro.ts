import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { Button, label } from '../ui/widgets'
import { Audio } from '../systems/audio'

// Title / load screen (design: set the tone in a few words before the ward). An atmospheric card —
// drifting cells behind a target motif — with the premise in one line and a way in. Shows Continue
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

    // ambient drifting cells — the biology, out of focus behind the title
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

    // target motif — a crosshair crown above the title (the mechanism, the aim)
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
      .text(tx, ty, 'ONCO-WARD', { fontFamily: FONT, fontSize: '60px', color: css(PAL.cream), fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(2)
    title.setLetterSpacing?.(8)
    this.add.rectangle(tx, ty + 44, 320, 3, PAL.antigen, 0.8).setDepth(2)

    label(this, tx, ty + 74, 'Treat cancer with the mechanisms that actually work.', 18, PAL.cream).setDepth(2)
    this.add
      .text(tx, ty + 106, 'Walk the ward, read each case, and match the therapy to the biology —\nthen stay ahead of the resistance as the tumour evolves.', {
        fontFamily: FONT,
        fontSize: '14px',
        color: css(PAL.muted),
        align: 'center',
        lineSpacing: 5,
      })
      .setOrigin(0.5)
      .setDepth(2)

    // entry buttons
    const hasProgress = Object.values(State.data.cases).some((c) => c.briefingDone || c.complete) || State.data.codex.length > 0
    const by = 420
    if (hasProgress) {
      new Button(this, { x: tx - 132, y: by, w: 244, h: 52, label: '▶ Continue', color: PAL.good, textColor: PAL.ink, onClick: () => this.enter() })
      this.newGameBtn = new Button(this, { x: tx + 132, y: by, w: 244, h: 52, label: 'New Game', color: PAL.panel, textColor: PAL.cream, onClick: () => this.onNewGame() })
    } else {
      new Button(this, { x: tx, y: by, w: 260, h: 54, label: '▶ Start', color: PAL.good, textColor: PAL.ink, onClick: () => this.enter() })
    }

    label(this, tx, GAME_H - 40, 'WASD / arrows to move  ·  E to interact  ·  a single-player oncology ward', 12, PAL.muted).setDepth(2)

    this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER).on('down', () => this.enter())
    this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE).on('down', () => this.enter())

    // Web Audio needs a user gesture; the first pointer/key starts the ambient music.
    this.input.once('pointerdown', () => Audio.music('calm'))
    this.input.keyboard!.once('keydown', () => Audio.music('calm'))

    const mute = new Button(this, {
      x: 78,
      y: 34,
      w: 100,
      h: 30,
      label: Audio.muted ? 'Sound: off' : 'Sound: on',
      color: PAL.panel,
      textColor: PAL.cream,
      onClick: () => mute.setLabel(Audio.toggleMute() ? 'Sound: off' : 'Sound: on'),
    })
  }

  private onNewGame(): void {
    if (!this.resetArmed) {
      this.resetArmed = true
      this.newGameBtn?.setLabel('Confirm — wipe save?')
      this.time.delayedCall(3000, () => {
        this.resetArmed = false
        this.newGameBtn?.setLabel('New Game')
      })
      return
    }
    State.reset()
    this.enter()
  }

  private enter(): void {
    this.cameras.main.fadeOut(220, 0, 0, 0)
    // Start in the lobby so the oncologist walks into the hospital.
    this.registry.set('hubMode', 'lobby')
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Hub', { mode: 'lobby' }))
  }
}
