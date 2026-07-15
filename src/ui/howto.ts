// Shared "How to play" card shown before every minigame. Playtesters asked not to be dropped cold
// into the mechanics, so each room states — in the player's language — why the therapy works
// (mechanism), what you actually do (action), and the win (goal), then a Begin button.
//
// It's an in-scene overlay (high depth, click-blocking scrim) that each room's intro delegates to,
// so the field is already built underneath and the room's own start logic runs from onBegin. Content
// comes from i18n keys howto.<id>.{title,why,action,goal}.
//
// Usage — replace a room's bespoke intro with:
//   private showIntro(): void { howToCard(this, 'chemo', () => { this.playing = true }) }
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button } from './widgets'
import { t, type I18nKey } from '../i18n'

const DEPTH = 500 // above all room content

export function howToCard(
  scene: Phaser.Scene,
  id: string,
  onBegin: () => void,
  accent: number = PAL.scrub,
): void {
  const k = (suffix: string) => `howto.${id}.${suffix}` as I18nKey
  const objs: Phaser.GameObjects.GameObject[] = []
  const keep = <T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Depth>(o: T): T => {
    o.setDepth(DEPTH + 1)
    objs.push(o)
    return o
  }

  // dim + block the field behind
  objs.push(scene.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(DEPTH).setInteractive())

  const cw = 640
  const ch = 356
  const cx = GAME_W / 2
  const cy = GAME_H / 2
  const left = cx - cw / 2
  const top = cy - ch / 2
  const pad = 30
  const x0 = left + pad
  const textX = x0 + 60
  const wrap = cw - pad * 2 - 60

  keep(scene.add.rectangle(cx, cy, cw, ch, PAL.panel).setStrokeStyle(2, PAL.line))

  keep(scene.add.text(x0, top + pad, t('howto.header').toUpperCase(), { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) })).setLetterSpacing?.(2)

  keep(
    scene.add.text(x0, top + pad + 20, t(k('title')), {
      fontFamily: FONT,
      fontSize: '22px',
      color: css(accent),
      fontStyle: 'bold',
      wordWrap: { width: cw - pad * 2 },
    }),
  )
  keep(scene.add.rectangle(x0, top + pad + 58, 120, 2, accent).setOrigin(0))

  // Why / Do / Goal — accent label column + wrapped body, stacked by measured height
  const rows: Array<[I18nKey, I18nKey]> = [
    ['howto.labelWhy', k('why')],
    ['howto.labelDo', k('action')],
    ['howto.labelGoal', k('goal')],
  ]
  let ry = top + pad + 80
  for (const [labKey, bodyKey] of rows) {
    keep(scene.add.text(x0, ry, t(labKey), { fontFamily: FONT, fontSize: '13px', color: css(accent), fontStyle: 'bold' }))
    const body = keep(
      scene.add.text(textX, ry - 1, t(bodyKey), {
        fontFamily: FONT,
        fontSize: '15px',
        color: css(PAL.cream),
        wordWrap: { width: wrap },
        lineSpacing: 4,
      }),
    )
    ry += Math.max(body.height, 18) + 16
  }

  const begin = (): void => {
    objs.forEach((o) => o.destroy())
    onBegin()
  }
  const btn = new Button(scene, {
    x: cx + cw / 2 - 96,
    y: cy + ch / 2 - 34,
    w: 152,
    h: 40,
    label: t('howto.begin'),
    color: accent,
    textColor: PAL.ink,
    onClick: begin,
  })
  btn.setDepth(DEPTH + 2)
  objs.push(btn)
}
