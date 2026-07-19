// The day turning over on the ward (ward-round sequencing model, design doc §5). When the day's work
// is done, the ward dims into the end-of-day STAFF BREAK ROOM - a painted, lamp-lit backdrop - a
// "Progress saved" cue confirms the save, the charge nurse says goodnight over a mug of tea, then the
// room gives way to a gold dawn and the next day's card. The all-clear epilogue is handled elsewhere
// now (the bike ride home, see Hub.maybeAdvanceDay); the 'epilogue' kind here stays as a safe fallback.
// Presentation-only: the caller freezes the player and advances the day/save in onDone. Depths stay
// below the Dialog box (900) so Bea's lines overlay everything.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { t, type I18nKey } from '../i18n'
import { Dialog, DialogLine } from './dialog'

// Presentation literals (not PAL): deep navy night, warm window-glow, gold dawn.
const NIGHT = 0x0f1830
const GLOW = 0xffb968
const DAWN = 0xe0b070

export interface DayTransitionOpts {
  kind: 'rollover' | 'epilogue'
  toDay?: number // the day we wake into (rollover only)
  last?: boolean // waking into the final day → a "last morning" line
  plain?: boolean // skip the break-room backdrop → a plain nightfall (the break room is a mid-shift beat now)
  duskLines?: DialogLine[] // override the charge nurse's goodnight (e.g. her reflection after the sepsis night)
  onDone: () => void
}

// Layer depths: painted room + veils below the Dialog scrim (900), cards above, chip above the cards.
const D_ROOM = 848
const D_VEIL = 850
const D_GLOW = 851
const D_DAWN = 852
const D_CARD = 862
const D_CHIP = 864

export function runDayTransition(scene: Phaser.Scene, opts: DayTransitionOpts): void {
  const { kind, toDay, last, onDone } = opts
  const cx = GAME_W / 2
  const cy = GAME_H / 2

  // Full-screen washes (object alpha, fill at full - unambiguous vs. a 0 fillAlpha).
  const night = scene.add.rectangle(0, 0, GAME_W, GAME_H, NIGHT).setOrigin(0).setAlpha(0).setDepth(D_VEIL).setInteractive()
  const glow = scene.add.rectangle(0, GAME_H * 0.58, GAME_W, GAME_H * 0.42, GLOW).setOrigin(0).setAlpha(0).setDepth(D_GLOW).setBlendMode(Phaser.BlendModes.ADD)
  const dawn = scene.add.rectangle(0, 0, GAME_W, GAME_H, DAWN).setOrigin(0).setAlpha(0).setDepth(D_DAWN)

  // The painted break room backdrop (cover-fit). Falls back to the plain night veil if the art is absent,
  // or when `plain` is set (the break room is now a mid-shift beat, so day-end is a plain nightfall).
  let room: Phaser.GameObjects.Image | undefined
  if (!opts.plain && scene.textures.exists('bg_breakroom')) {
    room = scene.add.image(cx, cy, 'bg_breakroom').setDepth(D_ROOM).setAlpha(0)
    room.setScale(Math.max(GAME_W / room.width, GAME_H / room.height))
  }

  // Cards get a soft shadow so cream text stays legible over the lamp-lit room as well as the dark veils.
  const eyebrow = scene.add.text(cx, cy - 30, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub) }).setOrigin(0.5).setDepth(D_CARD).setAlpha(0)
  const title = scene.add.text(cx, cy + 8, '', { fontFamily: FONT, fontSize: '30px', color: css(PAL.cream), fontStyle: 'bold' }).setOrigin(0.5).setDepth(D_CARD).setAlpha(0)
  eyebrow.setShadow(0, 2, '#000000', 6, false, true)
  title.setShadow(0, 3, '#000000', 8, false, true)

  // Sits ABOVE where the charge nurse's goodnight Dialog box (depth 900) appears, so it isn't hidden
  // behind it - the old y (GAME_H - 96) was covered by the dialog and went unnoticed.
  const chip = scene.add.container(cx, 322).setDepth(D_CHIP).setAlpha(0)
  const chipBg = scene.add.rectangle(0, 0, 196, 32, PAL.ink, 0.92).setStrokeStyle(1, PAL.good)
  const chipTxt = scene.add.text(0, 0, `✓  ${t('story.saved')}`, { fontFamily: FONT, fontSize: '13px', color: css(PAL.good) }).setOrigin(0.5)
  chip.add([chipBg, chipTxt])

  const nurse = t('story.nurse')
  const cleanup = (): void => [night, glow, dawn, room, eyebrow, title, chip].forEach((o) => o?.destroy())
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

  // Rollover: the ward (already emptied by the walk to the break room) gives way to the painted room →
  // save cue → Bea's goodnight over tea → dawn rises over the room → the next day's card → lift. The
  // spoken morning line is NOT here: the new day begins in the lobby, where the charge nurse greets you,
  // so a dawn line would just double it. If the painted room is missing, a night veil stands in.
  // `last` is kept in the signature for callers but no longer drives a line here.
  void last
  const backdrop = room ?? night
  scene.tweens.add({ targets: backdrop, alpha: room ? 1 : 0.85, duration: 1000, ease: 'Sine.inOut' })
  if (!room) scene.tweens.add({ targets: glow, alpha: 0.34, duration: 1250 })
  scene.time.delayedCall(1050, () => {
    scene.tweens.add({ targets: chip, alpha: 1, duration: 320 })
    // Bea's goodnight: an explicit override where the caller supplies one (her post-sepsis reflection),
    // else a day-specific pair (d2/d3/d4) so the beat isn't identical each night, else the generic pair.
    const hasVariant = toDay === 2 || toDay === 3 || toDay === 4
    const l1 = hasVariant ? t(`story.dusk.d${toDay}.l1` as I18nKey) : t('story.dusk.l1')
    const l2 = hasVariant ? t(`story.dusk.d${toDay}.l2` as I18nKey) : t('story.dusk.l2')
    const duskLines = opts.duskLines ?? [l1, l2].map((text) => ({ name: nurse, text }))
    showCard('END OF DAY', t('story.dusk.title'), 620, () =>
      hideCard(() =>
        say(duskLines, () => {
          scene.tweens.add({ targets: chip, alpha: 0, duration: 300 })
          scene.tweens.add({ targets: dawn, alpha: 0.5, duration: 950, ease: 'Sine.inOut' })
          scene.tweens.add({ targets: room ?? glow, alpha: room ? 0 : 0.12, duration: 950 })
          scene.time.delayedCall(1000, () =>
            showCard('MORNING', t('story.dawn.title', { n: String(toDay ?? '') }), 1100, () =>
              hideCard(() => scene.tweens.add({ targets: [night, dawn, glow], alpha: 0, duration: 600, onComplete: () => { cleanup(); onDone() } })),
            ),
          )
        }),
      ),
    )
  })
}
