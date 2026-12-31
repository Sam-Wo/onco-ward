// A small RPG-style dialogue box with a typewriter reveal. Text is scribbled out character by
// character with a faint per-letter blip (Audio 'type'); a click / SPACE / E advances. The first
// input while a line is still typing snaps it fully visible (so no one is forced to wait). An
// optional character portrait sits at the left (per-line, or a default for the whole run). It draws
// on a high depth so it overlays whatever scene launched it, and cleans up all its own input hooks.
import Phaser from 'phaser'
import { PAL, WARM, css, FONT, GAME_W, GAME_H } from '../config'
import { Audio } from './audio'
import { isTouch } from '../ui/touch'
import { t } from '../i18n'

export interface DialogLine {
  /** Optional speaker label above the text; omit for plain narration. */
  name?: string
  text: string
  /** Optional portrait texture key; falls back to the run's default portrait.
   *  Use NO_PORTRAIT to force a bare, portrait-less line even when the run set a default face. */
  portrait?: string
}

/**
 * Per-line portrait override meaning "no portrait": forces the bare (portrait-less, full-width)
 * layout even when the run supplies a default face. Handy for the player/doctor's own lines and for
 * narration inside a patient-portrait cutscene, so they don't borrow the patient's face. It is an
 * empty string on purpose: `line.portrait ?? defaultPortrait` keeps it (nullish coalescing doesn't
 * treat '' as absent), and layoutPortrait() then renders it as no portrait.
 */
export const NO_PORTRAIT = ''

const DEPTH = 900
const SPEED = 26 // ms per character

// box geometry
const BOX_W = GAME_W - 80
const BOX_H = 138
const CX = GAME_W / 2
const TOP = GAME_H - BOX_H - 26
const BOX_L = CX - BOX_W / 2 // 40
const BOX_R = CX + BOX_W / 2 // 920
// portrait frame (left) + the two text layouts (with / without a portrait)
const PORT_CX = BOX_L + 12 + 43
const PORT_CY = TOP + BOX_H / 2
const TEXT_X_BARE = BOX_L + 28
const TEXT_X_PORT = BOX_L + 12 + 86 + 16
const WRAP_BARE = BOX_R - 20 - TEXT_X_BARE
const WRAP_PORT = BOX_R - 20 - TEXT_X_PORT

export class Dialog {
  private scene: Phaser.Scene
  private lines: DialogLine[] = []
  private idx = 0
  private full = ''
  private shown = 0
  private typing = false
  private timer?: Phaser.Time.TimerEvent
  private objs: Phaser.GameObjects.GameObject[] = []
  private nameObj!: Phaser.GameObjects.Text
  private textObj!: Phaser.GameObjects.Text
  private cont!: Phaser.GameObjects.Text
  private portraitFrame!: Phaser.GameObjects.Rectangle
  private portraitImg!: Phaser.GameObjects.Image
  private defaultPortrait?: string
  private onDone: () => void = () => {}
  private readonly advance = () => this.step()

  constructor(scene: Phaser.Scene) {
    this.scene = scene
  }

  /** Show the lines in sequence; call onDone once the last is dismissed. `portrait` = default face. */
  run(lines: DialogLine[], onDone: () => void, portrait?: string): this {
    if (lines.length === 0) {
      onDone()
      return this
    }
    this.lines = lines
    this.idx = 0
    this.onDone = onDone
    this.defaultPortrait = portrait
    this.build()
    this.showLine()

    this.scene.input.on('pointerdown', this.advance)
    const kb = this.scene.input.keyboard
    kb?.on('keydown-SPACE', this.advance)
    kb?.on('keydown-ENTER', this.advance)
    kb?.on('keydown-E', this.advance)
    return this
  }

  private build(): void {
    const s = this.scene
    const scrim = s.add.rectangle(0, 0, GAME_W, GAME_H, WARM.ink, 0.42).setOrigin(0).setDepth(DEPTH).setInteractive()
    const box = s.add
      .rectangle(CX, TOP + BOX_H / 2, BOX_W, BOX_H, WARM.panel, 0.98)
      .setStrokeStyle(2, WARM.brass)
      .setDepth(DEPTH + 1)
    const rail = s.add.rectangle(CX, TOP + 3, BOX_W - 4, 3, WARM.gold, 0.85).setDepth(DEPTH + 2)

    // portrait (hidden until a line supplies one) - a framed bust on the left
    this.portraitFrame = s.add
      .rectangle(PORT_CX, PORT_CY, 86, 96, WARM.ink, 0.72)
      .setStrokeStyle(2, WARM.brass, 0.85)
      .setDepth(DEPTH + 2)
      .setVisible(false)
    this.portraitImg = s.add.image(PORT_CX, PORT_CY, '__DEFAULT').setDepth(DEPTH + 3).setVisible(false)

    this.nameObj = s.add
      .text(TEXT_X_BARE, TOP + 16, '', { fontFamily: FONT, fontSize: '14px', color: css(WARM.gold), fontStyle: 'bold' })
      .setDepth(DEPTH + 2)
    this.textObj = s.add
      .text(TEXT_X_BARE, TOP + 42, '', {
        fontFamily: FONT,
        fontSize: '17px',
        color: css(WARM.cream),
        wordWrap: { width: WRAP_BARE },
        lineSpacing: 6,
      })
      .setDepth(DEPTH + 2)
    this.cont = s.add
      .text(BOX_R - 30, TOP + BOX_H - 18, '▸', { fontFamily: FONT, fontSize: '18px', color: css(WARM.gold) })
      .setOrigin(1, 0.5)
      .setDepth(DEPTH + 2)
      .setVisible(false)
    s.tweens.add({ targets: this.cont, alpha: { from: 1, to: 0.25 }, duration: 620, yoyo: true, repeat: -1 })
    const hint = s.add
      .text(BOX_R - 30, TOP + 15, isTouch() ? t('touch.dialogHint') : 'space · click', { fontFamily: FONT, fontSize: '10px', color: css(WARM.muted) })
      .setOrigin(1, 0)
      .setDepth(DEPTH + 2)

    this.objs = [scrim, box, rail, this.portraitFrame, this.portraitImg, this.nameObj, this.textObj, this.cont, hint]
  }

  private showLine(): void {
    const line = this.lines[this.idx]
    this.layoutPortrait(line.portrait ?? this.defaultPortrait)
    this.nameObj.setText(line.name ?? '')
    this.full = line.text
    this.shown = 0
    this.typing = true
    this.cont.setVisible(false)
    this.textObj.setText('')
    this.timer?.remove()
    this.timer = this.scene.time.addEvent({
      delay: SPEED,
      loop: true,
      callback: () => {
        this.shown++
        this.textObj.setText(this.full.slice(0, this.shown))
        const ch = this.full[this.shown - 1]
        // blip on visible glyphs only, and only every other one, so it's a soft patter not a buzz
        if (ch && ch !== ' ' && this.shown % 2 === 0) Audio.sfx('type')
        if (this.shown >= this.full.length) this.finishLine()
      },
    })
  }

  // Show the portrait (if its texture exists) and shift the text over; otherwise use full width.
  private layoutPortrait(key?: string): void {
    const has = !!key && this.scene.textures.exists(key)
    if (has) {
      this.portraitImg.setTexture(key!)
      const src = this.portraitImg.texture.getSourceImage() as { width: number; height: number }
      const scale = Math.min(80 / src.width, 84 / src.height)
      this.portraitImg.setScale(scale).setVisible(true)
      this.portraitFrame.setVisible(true)
      this.scene.tweens.add({ targets: this.portraitImg, scale: { from: scale * 0.9, to: scale }, duration: 180, ease: 'Back.out' })
      this.nameObj.setX(TEXT_X_PORT)
      this.textObj.setX(TEXT_X_PORT).setWordWrapWidth(WRAP_PORT, true)
    } else {
      this.portraitImg.setVisible(false)
      this.portraitFrame.setVisible(false)
      this.nameObj.setX(TEXT_X_BARE)
      this.textObj.setX(TEXT_X_BARE).setWordWrapWidth(WRAP_BARE, true)
    }
  }

  private finishLine(): void {
    this.typing = false
    this.timer?.remove()
    this.textObj.setText(this.full)
    this.cont.setVisible(true)
  }

  private step(): void {
    if (this.typing) {
      this.finishLine() // snap the current line fully visible
      return
    }
    this.idx++
    if (this.idx >= this.lines.length) {
      this.close()
      return
    }
    this.showLine()
  }

  private close(): void {
    this.scene.input.off('pointerdown', this.advance)
    const kb = this.scene.input.keyboard
    kb?.off('keydown-SPACE', this.advance)
    kb?.off('keydown-ENTER', this.advance)
    kb?.off('keydown-E', this.advance)
    this.timer?.remove()
    this.objs.forEach((o) => o.destroy())
    this.onDone()
  }
}
