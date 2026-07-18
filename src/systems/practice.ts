import Phaser from 'phaser'

// Replayability. A minigame scene runs in one of two modes, chosen by the data passed to its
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
}

export const isPractice = (data?: LaunchData): boolean => !!data?.practice

// The label an exit button should use, so practice reads as "Back" not "Return to ward".
export const exitLabel = (data?: LaunchData): string => (data?.practice ? '‹ Back' : 'Return to ward →')

// Fade out and return: practice → back to the launcher; campaign → back to the ward (optionally
// flashing a message, which is ignored in practice).
export function leaveRoom(scene: Phaser.Scene, data: LaunchData | undefined, campaignFlash?: string): void {
  scene.cameras.main.fadeOut(180, 0, 0, 0)
  scene.cameras.main.once('camerafadeoutcomplete', () => {
    if (data?.practice) scene.scene.start(data.returnScene ?? 'Hub', data.returnData)
    else {
      if (campaignFlash) scene.registry.set('hubFlash', campaignFlash)
      scene.scene.start('Hub')
    }
  })
}
