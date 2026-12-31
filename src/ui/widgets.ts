// Tiny UI kit shared by every scene - Phaser has no widgets of its own. All flat, palette-driven,
// keyboard- and pointer-friendly. Deliberately minimal; the game's character lives in the
// minigames, not in chrome.
import Phaser from 'phaser'
import { PAL, css, FONT } from '../config'
import { Audio } from '../systems/audio'

export interface ButtonOpts {
  x: number
  y: number
  w?: number
  h?: number
  label: string
  onClick: () => void
  color?: number
  hover?: number
  textColor?: number
  disabled?: boolean
  fontSize?: number // label size in px (default 18); smaller for dense grids like the dev menu
}

export class Button extends Phaser.GameObjects.Container {
  private bg: Phaser.GameObjects.Rectangle
  private txt: Phaser.GameObjects.Text
  private opts: Required<Omit<ButtonOpts, 'onClick'>> & { onClick: () => void }
  private _disabled: boolean
  private pulseTween?: Phaser.Tweens.Tween

  constructor(scene: Phaser.Scene, opts: ButtonOpts) {
    super(scene, opts.x, opts.y)
    const o = {
      w: 220,
      h: 48,
      color: PAL.panelHi,
      hover: PAL.line,
      textColor: PAL.cream,
      disabled: false,
      fontSize: 18,
      ...opts,
    }
    this.opts = o
    this._disabled = o.disabled

    this.bg = scene.add.rectangle(0, 0, o.w, o.h, o.color).setStrokeStyle(2, PAL.line)
    this.txt = scene.add
      .text(0, 0, o.label, { fontFamily: FONT, fontSize: `${o.fontSize}px`, color: css(o.textColor) })
      .setOrigin(0.5)
    this.fitText()
    this.add([this.bg, this.txt])
    scene.add.existing(this)

    this.bg.setInteractive({ useHandCursor: true })
    // A finger has no hover: on touch the "over" fires on touch-down and the "out" may never come, which
    // left buttons stuck lit (and blipped the hover sfx on every press). Touch skips hover entirely and
    // clears any highlight on lift.
    this.bg.on('pointerover', (p: Phaser.Input.Pointer) => {
      if (this._disabled || p.wasTouch) return
      this.bg.setFillStyle(o.hover)
      Audio.sfx('hover')
    })
    this.bg.on('pointerout', () => !this._disabled && this.bg.setFillStyle(o.color))
    this.bg.on('pointerup', (p: Phaser.Input.Pointer) => p.wasTouch && !this._disabled && this.bg.setFillStyle(o.color))
    this.bg.on('pointerdown', () => {
      if (this._disabled) return
      this.setPulse(false) // any attention pulse has done its job the moment the button is used
      Audio.unlock() // first gesture unlocks Web Audio
      Audio.sfx('click')
      scene.tweens.add({ targets: this, scale: 0.96, duration: 60, yoyo: true })
      o.onClick()
    })
    this.setDisabled(o.disabled)
  }

  setDisabled(v: boolean): this {
    this._disabled = v
    if (v) this.setPulse(false) // a disabled button never pulses
    this.setAlpha(v ? 0.55 : 1)
    this.bg.setFillStyle(v ? PAL.panel : this.opts.color)
    // Keep the label legible when disabled: a dark textColor vanishes on the dark panel fill.
    this.txt.setColor(css(v ? PAL.muted : this.opts.textColor))
    return this
  }

  // A gentle looping scale pulse to flag an idle button that's waiting on the player (e.g. a "start the
  // wave" control a non-gamer overlooked). Off resets scale; a disabled button or a click stops it.
  setPulse(on: boolean): this {
    if (on && !this._disabled) {
      if (!this.pulseTween) {
        this.pulseTween = this.scene.tweens.add({
          targets: this,
          scaleX: 1.05,
          scaleY: 1.05,
          duration: 640,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.inOut',
        })
      }
    } else if (this.pulseTween) {
      this.pulseTween.remove()
      this.pulseTween = undefined
      this.setScale(1)
    }
    return this
  }

  setLabel(s: string): this {
    this.txt.setText(s)
    this.fitText()
    return this
  }

  // Auto-fit localized labels (e.g. FR "Musique : activée", DE "‹ Verlassen") inside fixed button widths.
  private fitText(): void {
    this.txt.setScale(1)
    const maxW = Math.max(24, this.opts.w - 14)
    let sz = this.opts.fontSize
    this.txt.setFontSize(sz)
    while (this.txt.width > maxW && sz > 9.5) {
      sz -= 0.5
      this.txt.setFontSize(sz)
    }
    if (this.txt.width > maxW) {
      this.txt.setScale(maxW / this.txt.width)
    }
  }
}

// A framed panel with a soft drop of ink behind it - used for dialogue and card modals.
export function panel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: number = PAL.panel,
): Phaser.GameObjects.Rectangle {
  return scene.add.rectangle(x, y, w, h, fill).setStrokeStyle(2, PAL.line).setOrigin(0.5)
}

// Full-screen dim to focus a modal.
export function scrim(scene: Phaser.Scene, alpha = 0.55): Phaser.GameObjects.Rectangle {
  const r = scene.add
    .rectangle(0, 0, scene.scale.width, scene.scale.height, PAL.bg, alpha)
    .setOrigin(0)
  r.setInteractive() // swallow clicks behind the modal
  return r
}

export function label(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  size = 16,
  color: number = PAL.cream,
  origin = 0.5,
): Phaser.GameObjects.Text {
  return scene.add
    .text(x, y, text, { fontFamily: FONT, fontSize: `${size}px`, color: css(color) })
    .setOrigin(origin)
}

// A word-wrapped body of text.
export function paragraph(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  wrapWidth: number,
  size = 16,
  color: number = PAL.cream,
): Phaser.GameObjects.Text {
  return scene.add.text(x, y, text, {
    fontFamily: FONT,
    fontSize: `${size}px`,
    color: css(color),
    wordWrap: { width: wrapWidth },
    lineSpacing: 6,
  })
}
