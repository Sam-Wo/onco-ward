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

export interface CustomHowToSpec {
  kicker?: string
  title: string
  rows: Array<[string, string]>
  accent?: number
  beginLabel?: string
}

export function howToCard(scene: Phaser.Scene, id: string, onBegin: () => void, accent: number = PAL.scrub): void {
  // the opening card: Begin runs the room's start logic, then drops the persistent Help button
  showCard(scene, id, accent, t('howto.begin'), OPEN_DEPTH, () => {
    onBegin()
    addHelpButton(scene, id, accent)
  })
}

// Same card + persistent '? Help' button for rooms with self-contained (non-howto.<id>) copy.
export function howToCustom(scene: Phaser.Scene, spec: CustomHowToSpec, onBegin: () => void): void {
  const accent = spec.accent ?? PAL.scrub
  showCustomCard(scene, spec, spec.beginLabel ?? t('howto.begin'), OPEN_DEPTH, () => {
    onBegin()
    addCustomHelpButton(scene, spec)
  })
}

// A persistent top-left "? Help" button (beside the Leave hatch) that re-opens the card READ-ONLY, so a
// stuck player who dismissed it and forgot what to press can always re-read the instructions.
export function addHelpButton(scene: Phaser.Scene, id: string, accent: number = PAL.scrub): void {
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

export function addCustomHelpButton(scene: Phaser.Scene, spec: CustomHowToSpec): void {
  const g = isTouch() ? { x: 186, y: 26, w: 96, h: 44 } : { x: 140, y: 20, w: 66, h: 28 }
  const help = new Button(scene, {
    ...g,
    label: t('howto.help'),
    color: PAL.panel,
    textColor: PAL.muted,
    onClick: () => showCustomCard(scene, spec, t('howto.gotit'), REVIEW_DEPTH, undefined),
  })
  help.setDepth(HELP_DEPTH)
}

export interface CoachOpts {
  text: string
  x?: number
  y?: number
  ringX?: number
  ringY?: number
  ringR?: number
  accent?: number
  depth?: number
}

// Live on-board first-move coaching banner + optional pulsing target ring. Gives non-gamers an immediate
// visual cue on the real playfield (while pressure stays paused until their first action). Returns dismiss().
export function coachCallout(scene: Phaser.Scene, opts: CoachOpts): () => void {
  const accent = opts.accent ?? 0xf3c778
  const depth = opts.depth ?? 46
  const x = opts.x ?? GAME_W / 2
  const y = opts.y ?? 108
  const objs: Phaser.GameObjects.GameObject[] = []
  let closed = false

  const txt = scene.add
    .text(x, y, `★  ${opts.text}`, {
      fontFamily: FONT,
      fontSize: '13px',
      color: '#f8f0df',
      fontStyle: 'bold',
      align: 'center',
      wordWrap: { width: 520 },
    })
    .setOrigin(0.5)
    .setDepth(depth + 1)
  const bw = txt.width + 28
  const cx = Phaser.Math.Clamp(x, bw / 2 + 12, GAME_W - bw / 2 - 12)
  txt.setX(cx)
  const bg = scene.add
    .rectangle(cx, y, bw, txt.height + 14, 0x261c16, 0.94)
    .setStrokeStyle(1.5, accent)
    .setDepth(depth)
  objs.push(bg, txt)
  scene.tweens.add({ targets: [bg, txt], y: y - 4, duration: 750, yoyo: true, repeat: -1, ease: 'Sine.inOut' })

  if (opts.ringX !== undefined && opts.ringY !== undefined) {
    const r = opts.ringR ?? 24
    const ring = scene.add.circle(opts.ringX, opts.ringY, r).setStrokeStyle(2.5, accent, 0.95).setDepth(depth)
    const arrow = scene.add
      .text(opts.ringX, opts.ringY - r - 14, '▾', { fontFamily: FONT, fontSize: '18px', color: css(accent), fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(depth + 1)
    scene.tweens.add({ targets: ring, scale: { from: 0.92, to: 1.24 }, alpha: { from: 1, to: 0.45 }, duration: 680, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    scene.tweens.add({ targets: arrow, y: opts.ringY - r - 20, duration: 540, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    objs.push(ring, arrow)
  }

  return () => {
    if (closed) return
    closed = true
    for (const o of objs) {
      scene.tweens.killTweensOf(o)
      o.destroy()
    }
  }
}

// Build the card overlay at `depth`. `onDismiss` (if given) runs after the card is torn down - used for the
// opening card's start logic; the read-only re-open passes undefined so closing just resumes play.
function showCard(scene: Phaser.Scene, id: string, accent: number, buttonLabel: string, depth: number, onDismiss?: () => void): void {
  const k = (suffix: string) => `howto.${id}.${suffix}` as I18nKey
  const touchKey = `${k('action')}Touch` as I18nKey
  const touchAction = isTouch() && t(touchKey) !== touchKey ? touchKey : undefined
  showCustomCard(
    scene,
    {
      kicker: t('howto.header').toUpperCase(),
      title: t(k('title')),
      accent,
      rows: [
        [t('howto.labelWhy'), t(k('why'))],
        [t('howto.labelDo'), t(touchAction ?? k('action'))],
        [t('howto.labelGoal'), t(k('goal'))],
      ],
    },
    buttonLabel,
    depth,
    onDismiss,
  )
}

function showCustomCard(scene: Phaser.Scene, spec: CustomHowToSpec, buttonLabel: string, depth: number, onDismiss?: () => void): void {
  const accent = spec.accent ?? PAL.scrub
  const objs: Phaser.GameObjects.GameObject[] = []
  const keep = <T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Depth>(o: T): T => {
    o.setDepth(depth + 1)
    objs.push(o)
    return o
  }

  // dim + block the field behind
  objs.push(scene.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.82).setOrigin(0).setDepth(depth).setInteractive())

  const cw = 648
  const ch = 364
  const cx = GAME_W / 2
  const cy = GAME_H / 2
  const left = cx - cw / 2
  const top = cy - ch / 2
  const pad = 30
  const x0 = left + pad
  const textX = x0 + 66
  const wrap = cw - pad * 2 - 66

  keep(scene.add.rectangle(cx, cy, cw, ch, PAL.panel).setStrokeStyle(2, PAL.line))
  keep(scene.add.text(x0, top + pad, (spec.kicker ?? t('howto.header')).toUpperCase(), { fontFamily: FONT, fontSize: '12px', color: css(PAL.muted) })).setLetterSpacing?.(2)

  keep(
    scene.add.text(x0, top + pad + 20, spec.title, {
      fontFamily: FONT,
      fontSize: '22px',
      color: css(accent),
      fontStyle: 'bold',
      wordWrap: { width: cw - pad * 2 },
    }),
  )
  keep(scene.add.rectangle(x0, top + pad + 58, 120, 2, accent).setOrigin(0))

  let ry = top + pad + 80
  for (const [lab, bodyStr] of spec.rows) {
    keep(scene.add.text(x0, ry, lab, { fontFamily: FONT, fontSize: '13px', color: css(accent), fontStyle: 'bold' }))
    const body = keep(
      scene.add.text(textX, ry - 1, bodyStr, {
        fontFamily: FONT,
        fontSize: '14.5px',
        color: css(PAL.cream),
        wordWrap: { width: wrap },
        lineSpacing: 4,
      }),
    )
    ry += Math.max(body.height, 18) + 14
  }

  const dismiss = (): void => {
    objs.forEach((o) => o.destroy())
    onDismiss?.()
  }
  const btn = new Button(scene, {
    x: cx + cw / 2 - 98,
    y: cy + ch / 2 - 34,
    w: 160,
    h: 40,
    label: buttonLabel,
    color: accent,
    textColor: PAL.ink,
    onClick: dismiss,
  })
  btn.setDepth(depth + 2)
  if (onDismiss) btn.setPulse(true)
  objs.push(btn)
}
