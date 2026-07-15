// The day turning over on the ward (ward-round sequencing model, design doc §5). When the day's work
// is done, night falls over the painted ward, a "Progress saved" cue confirms the save, the charge
// nurse says goodnight, then dawn rises on the next day's card. On the final all-clear it plays a
// single gold-lit epilogue instead. Presentation-only: the caller freezes the player and advances
// the day/save in onDone. Depths stay below the Dialog box (900) so Bea's lines overlay the wash.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { t } from '../i18n'
import { Dialog, DialogLine } from './dialog'

// Presentation literals (not PAL): deep navy night, warm window-glow, gold dawn.
const NIGHT = 0x0f1830
const GLOW = 0xffb968
const DAWN = 0xe0b070

export interface DayTransitionOpts {
  kind: 'rollover' | 'epilogue'
  toDay?: number // the day we wake into (rollover only)
  last?: boolean // waking into the final day → a "last morning" line
  onDone: () => void
}

// Layer depths: veils below the Dialog scrim (900), cards above the veils, chip above the cards.
const D_VEIL = 850
const D_GLOW = 851
const D_DAWN = 852
const D_CARD = 862
const D_CHIP = 864

export function runDayTransition(scene: Phaser.Scene, opts: DayTransitionOpts): void {
  const { kind, toDay, last, onDone } = opts
  const cx = GAME_W / 2
  const cy = GAME_H / 2

  // Full-screen washes (object alpha, fill at full — unambiguous vs. a 0 fillAlpha).
  const night = scene.add.rectangle(0, 0, GAME_W, GAME_H, NIGHT).setOrigin(0).setAlpha(0).setDepth(D_VEIL).setInteractive()
  const glow = scene.add.rectangle(0, GAME_H * 0.58, GAME_W, GAME_H * 0.42, GLOW).setOrigin(0).setAlpha(0).setDepth(D_GLOW).setBlendMode(Phaser.BlendModes.ADD)
  const dawn = scene.add.rectangle(0, 0, GAME_W, GAME_H, DAWN).setOrigin(0).setAlpha(0).setDepth(D_DAWN)

  const eyebrow = scene.add.text(cx, cy - 30, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub) }).setOrigin(0.5).setDepth(D_CARD).setAlpha(0)
  const title = scene.add.text(cx, cy + 8, '', { fontFamily: FONT, fontSize: '30px', color: css(PAL.cream), fontStyle: 'bold' }).setOrigin(0.5).setDepth(D_CARD).setAlpha(0)

  const chip = scene.add.container(cx, GAME_H - 96).setDepth(D_CHIP).setAlpha(0)
  const chipBg = scene.add.rectangle(0, 0, 196, 32, PAL.ink, 0.92).setStrokeStyle(1, PAL.good)
  const chipTxt = scene.add.text(0, 0, `✓  ${t('story.saved')}`, { fontFamily: FONT, fontSize: '13px', color: css(PAL.good) }).setOrigin(0.5)
  chip.add([chipBg, chipTxt])

  const nurse = t('story.nurse')
  const cleanup = (): void => [night, glow, dawn, eyebrow, title, chip].forEach((o) => o.destroy())
  const say = (lines: DialogLine[], cb: () => void): void => void new Dialog(scene).run(lines, cb, 'portrait_bea')

  // Fade a title card in, hold, then run cb. (eyebrow kicker + big title, rising a touch.)
  const showCard = (eb: string, ti: string, hold: number, cb: () => void): void => {
    eyebrow.setText(eb).setAlpha(0)
    title.setText(ti).setAlpha(0).setY(cy + 8)
    scene.tweens.add({ targets: eyebrow, alpha: 1, duration: 400, delay: 100 })
    scene.tweens.add({ targets: title, alpha: 1, y: cy, duration: 480, delay: 100, ease: 'Sine.out', onComplete: () => scene.time.delayedCall(hold, cb) })
  }
  const hideCard = (cb: () => void): void => void scene.tweens.add({ targets: [eyebrow, title], alpha: 0, duration: 300, onComplete: cb })

  if (kind === 'epilogue') {
    scene.tweens.add({ targets: dawn, alpha: 0.5, duration: 1000, ease: 'Sine.inOut' })
    scene.tweens.add({ targets: glow, alpha: 0.22, duration: 1100 })
    scene.time.delayedCall(720, () =>
      showCard('EPILOGUE', t('story.epilogue.title'), 850, () =>
        hideCard(() =>
          say(
            [t('story.epilogue.l1'), t('story.epilogue.l2'), t('story.epilogue.l3')].map((text) => ({ name: nurse, text })),
            () => scene.tweens.add({ targets: [dawn, glow], alpha: 0, duration: 550, onComplete: () => { cleanup(); onDone() } }),
          ),
        ),
      ),
    )
    return
  }

  // Rollover: night falls → save cue → dusk words → dawn rises → morning card → morning word → lift.
  scene.tweens.add({ targets: night, alpha: 0.85, duration: 1000, ease: 'Sine.inOut' })
  scene.tweens.add({ targets: glow, alpha: 0.34, duration: 1250 })
  scene.time.delayedCall(1050, () => {
    scene.tweens.add({ targets: chip, alpha: 1, duration: 320 })
    showCard('END OF DAY', t('story.dusk.title'), 620, () =>
      hideCard(() =>
        say([t('story.dusk.l1'), t('story.dusk.l2')].map((text) => ({ name: nurse, text })), () => {
          scene.tweens.add({ targets: chip, alpha: 0, duration: 300 })
          scene.tweens.add({ targets: dawn, alpha: 0.5, duration: 950, ease: 'Sine.inOut' })
          scene.tweens.add({ targets: glow, alpha: 0.12, duration: 950 })
          scene.time.delayedCall(1000, () =>
            showCard('MORNING', t('story.dawn.title', { n: String(toDay ?? '') }), 720, () =>
              hideCard(() =>
                say([{ name: nurse, text: t(last ? 'story.dawn.last' : 'story.dawn.l1') }], () =>
                  scene.tweens.add({ targets: [night, dawn, glow], alpha: 0, duration: 600, onComplete: () => { cleanup(); onDone() } }),
                ),
              ),
            ),
          )
        }),
      ),
    )
  })
}
