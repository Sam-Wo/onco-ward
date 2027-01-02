import Phaser from 'phaser'
import { GAME_W, PAL } from '../config'
import { State } from '../state/GameState'
import { Button } from '../ui/widgets'
import { Telemetry } from './telemetry'

// Replayability + Non-gamer safety nets. A minigame scene runs in one of two modes, chosen by the data passed to its
// create():
//   • CAMPAIGN (default) - advances progress (writes to the save) and returns to the ward Hub.
//   • PRACTICE - launched from the Library "simulator" or a completed ward bed; it must NOT touch
//     the save, and on exit returns to whatever launched it.
// Each scene stores its LaunchData, guards every State mutation with `!practice`, and calls
// leaveRoom() from its exit buttons instead of hard-coding a return to the Hub.

export interface LaunchData {
  practice?: boolean
  returnScene?: string // where to go back to in practice mode (default 'Hub')
  returnData?: Record<string, unknown> // data for that scene (e.g. { mode: 'wardA' })
  fromBridge?: boolean // entered via a narrated resistance bridge (RebiopsyRoom) → skip the room's own intro
  caseId?: string // override which campaign case a reused minigame writes to (e.g. RadiationRoom for the sarcoma recurrence)
  calm?: number // non-gamer mercy tier (incremented when clicking "Retry (calmer pace)")
}

const roomFails: Record<string, number> = {}

export const isPractice = (data?: LaunchData): boolean => !!data?.practice

// Hazard/pressure multiplier: Attending Mode runs at full clinical pressure (1.0); General Audience
// runs ~24% gentler out of the box (0.76), and each "Retry (calmer pace)" eases it further so
// non-gamers can experience the mechanism without getting out-clicked by timers.
export function paceScale(data?: LaunchData): number {
  const base = State.difficulty === 'attending' ? 1.0 : 0.76
  const calm = Math.min(2, data?.calm ?? 0)
  return base * Math.pow(0.75, calm)
}

// The label an exit button should use, so practice reads as "Back" not "Return to ward".
export const exitLabel = (data?: LaunchData): string => (data?.practice ? '‹ Back' : 'Return to ward →')

// Fade out and return: practice → back to the launcher; campaign → back to the ward (optionally
// flashing a message, which is ignored in practice).
export function leaveRoom(scene: Phaser.Scene, data: LaunchData | undefined, campaignFlash?: string): void {
  if (data?.practice && campaignFlash && (campaignFlash.includes('✓') || /approved|confirmed|detected|remission|spared|cleared/i.test(campaignFlash))) {
    Telemetry.track('room_clear', { room: scene.scene.key, detail: 'quickplay' })
  }
  scene.cameras.main.fadeOut(180, 0, 0, 0)
  scene.cameras.main.once('camerafadeoutcomplete', () => {
    if (data?.practice) scene.scene.start(data.returnScene ?? 'Hub', data.returnData)
    else {
      if (campaignFlash) scene.registry.set('hubFlash', campaignFlash)
      scene.scene.start('Hub')
    }
  })
}

export interface LoseActionOpts {
  y: number
  depth?: number
  retryLabel?: string
  onAssist: () => void
  onLeave: () => void
}

// Universal non-gamer lifeline on any minigame lose screen:
//   1. Retry (Calmer Pace) - restarts with gentler timers/toxicity so a second attempt feels noticeably fairer.
//   2. Dr. Okafor Assists - available in General Audience mode (or after 2 fails in Attending) so a player
//      never hits a hard progress wall and misses the rest of the story.
//   3. Return to ward / Back.
export function renderLoseActions(scene: Phaser.Scene, launch: LaunchData, opts: LoseActionOpts): void {
  const key = scene.scene.key
  roomFails[key] = (roomFails[key] ?? 0) + 1
  Telemetry.track('room_lose', { room: key, detail: launch.practice ? 'quickplay' : 'campaign' })
  const depth = opts.depth ?? 62
  const showAssist = State.difficulty === 'general' || roomFails[key] >= 2
  const nextLaunch: LaunchData = { ...launch, calm: (launch.calm ?? 0) + 1 }

  if (showAssist) {
    new Button(scene, {
      x: GAME_W / 2 - 196,
      y: opts.y,
      w: 186,
      h: 44,
      fontSize: 14,
      label: '↻ Retry (calmer)',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => {
        Telemetry.track('retry_calmer', { room: key })
        scene.scene.restart(nextLaunch)
      },
    }).setDepth(depth)

    new Button(scene, {
      x: GAME_W / 2,
      y: opts.y,
      w: 188,
      h: 44,
      fontSize: 14,
      label: '★ Okafor assists',
      color: PAL.warn,
      textColor: PAL.ink,
      onClick: () => {
        roomFails[key] = 0
        Telemetry.track('assist_used', { room: key })
        opts.onAssist()
      },
    }).setDepth(depth)

    new Button(scene, {
      x: GAME_W / 2 + 196,
      y: opts.y,
      w: 184,
      h: 44,
      fontSize: 14,
      label: exitLabel(launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: opts.onLeave,
    }).setDepth(depth)
  } else {
    new Button(scene, {
      x: GAME_W / 2 - 130,
      y: opts.y,
      w: 210,
      h: 46,
      label: opts.retryLabel ?? '↻ Retry',
      color: PAL.good,
      textColor: PAL.ink,
      onClick: () => scene.scene.restart(nextLaunch),
    }).setDepth(depth)

    new Button(scene, {
      x: GAME_W / 2 + 130,
      y: opts.y,
      w: 210,
      h: 46,
      label: exitLabel(launch),
      color: PAL.scrub,
      textColor: PAL.ink,
      onClick: opts.onLeave,
    }).setDepth(depth)
  }
}
