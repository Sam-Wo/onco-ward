// Shared "How to play" card shown before every minigame. Playtesters asked not to be dropped cold
// into the mechanics, so each room states - in the player's language - why the therapy works
// (mechanism), what you actually do (action), and the win (goal), then a Begin button.
//
// It's an in-scene overlay (high depth, click-blocking scrim) that each room's intro delegates to,
// so the field is already built underneath and the room's own start logic runs from onBegin. Content
// comes from i18n keys howto.<id>.{title,why,action,goal}.
//
// A persistent "? Help" button is also dropped in the top-left (beside the Leave hatch) so a stuck
// player - a non-gamer who dismissed the card and forgot what to press - can re-read the same
// instructions any time. Re-opening is READ-ONLY (a "Got it" button that just closes); it never re-runs
// the room's start logic.
//
// Usage - replace a room's bespoke intro with:
//   private showIntro(): void { howToCard(this, 'chemo', () => { this.playing = true }) }
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button } from './widgets'
import { isTouch } from './touch'
import { t, type I18nKey } from '../i18n'

// Depths: the OPENING card stays at 500 so the Leave hatch (600) remains reachable over it, as before.
// The persistent Help button sits at 600 (beside Leave) and is only added once the opening card is gone.
// The re-opened REVIEW card sits at 700 - above Help/Leave - so it fully covers them (which also blocks a
// second Help click while it's open).
const OPEN_DEPTH = 500
const HELP_DEPTH = 600
const REVIEW_DEPTH = 700

export function howToCard(scene: Phaser.Scene, id: string, onBegin: () => void, accent: number = PAL.scrub): void {
  // the opening card: Begin runs the room's start logic, then drops the persistent Help button
  showCard(scene, id, accent, t('howto.begin'), OPEN_DEPTH, () => {
    onBegin()
    addHelpButton(scene, id, accent)
  })
}

// A persistent top-left "? Help" button (beside the Leave hatch) that re-opens the card READ-ONLY, so a
// stuck player who dismissed it and forgot what to press can always re-read the instructions.
function addHelpButton(scene: Phaser.Scene, id: string, accent: number): void {
  // On touch it grows to a thumb target and steps right to clear the larger touch Leave hatch (8..128).
  const g = isTouch() ? { x: 186, y: 26, w: 96, h: 44 } : { x: 140, y: 20, w: 66, h: 28 }
  const help = new Button(scene, {
    ...g,
    label: t('howto.help'),
    color: PAL.panel,
    textColor: PAL.muted,
    onClick: () => showCard(scene, id, accent, t('howto.gotit'), REVIEW_DEPTH, undefined),
  })
  help.setDepth(HELP_DEPTH)
}

// Build the card overlay at `depth`. `onDismiss` (if given) runs after the card is torn down - used for the
// opening card's start logic; the read-only re-open passes undefined so closing just resumes play.
function showCard(scene: Phaser.Scene, id: string, accent: number, buttonLabel: string, depth: number, onDismiss?: () => void): void {
  const k = (suffix: string) => `howto.${id}.${suffix}` as I18nKey
  const objs: Phaser.GameObjects.GameObject[] = []
  const keep = <T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Depth>(o: T): T => {
    o.setDepth(depth + 1)
    objs.push(o)
    return o
  }

  // dim + block the field behind
  objs.push(scene.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(depth).setInteractive())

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

  // Why / Do / Goal - accent label column + wrapped body, stacked by measured height
  // A touch-specific 'Do' line where the desktop one names keys or the mouse (howto.<id>.actionTouch).
  const touchKey = `${k('action')}Touch` as I18nKey
  const touchAction = isTouch() && t(touchKey) !== touchKey ? touchKey : undefined
  const rows: Array<[I18nKey, I18nKey]> = [
    ['howto.labelWhy', k('why')],
    ['howto.labelDo', touchAction ?? k('action')],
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

  const dismiss = (): void => {
    objs.forEach((o) => o.destroy())
    onDismiss?.()
  }
  const btn = new Button(scene, {
    x: cx + cw / 2 - 96,
    y: cy + ch / 2 - 34,
    w: 152,
    h: 40,
    label: buttonLabel,
    color: accent,
    textColor: PAL.ink,
    onClick: dismiss,
  })
  btn.setDepth(depth + 2)
  objs.push(btn)
}
