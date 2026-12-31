// Ward-round sequencing (design doc §5). The campaign runs on DAYS, not a forced 1→8 order: several
// first-acts are admittable per day (freer order at the Tumor Board), and a case's SECOND act
// (Dana's HER2→ADC resistance, Milo's CD19-negative relapse) only MATURES on a later day - so
// resistance reads as time passing, not an instant return to the bedside.
//
// This module is the single source of truth for "what state is this case in RIGHT NOW", derived
// purely from State.day + the case's schedule (campaign.ts) + its saved progress. Keeping the
// derivation here (not in GameState) keeps the save a plain data bag.

import { State } from '../state/GameState'
import { CAMPAIGN, caseById } from './campaign'

// A case's lifecycle across the ward round:
//   locked - day < admitDay; the patient hasn't been referred yet (bed not present)
//   admittable - appears at the Tumor Board to be admitted (day ≥ admitDay, not yet briefed)
//   act1 - admitted; first act not yet cleared → play it at the bedside
//   pending - first act cleared, but resistance hasn't matured yet (day < resistanceDay) → "recovering"
//   act2 - resistance matured (day ≥ resistanceDay) → the narrated relapse/rebiopsy beat is due
//   complete - fully treated
export type CaseState = 'locked' | 'admittable' | 'act1' | 'pending' | 'act2' | 'complete'

export function caseState(id: string): CaseState {
  const def = caseById(id)
  if (!def) return 'locked'
  const p = State.case(id)
  const day = State.day
  if (p.complete) return 'complete'
  if (day < def.admitDay) return 'locked'
  if (!p.briefingDone) return 'admittable'
  if (def.resistanceDay == null) return 'act1' // single-act case, admitted, not done → play it
  const act1Done = def.act1Key ? p.roomsCleared.includes(def.act1Key) : false
  if (!act1Done) return 'act1'
  if (day < def.resistanceDay) return 'pending'
  // The relapse waits not only for the day, but for that day's fresh cases (their Act 1 or completion)
  // to be cleared first, so it re-presents amid the new work rather than the moment the day turns over.
  if (
    def.resistanceAfter &&
    !def.resistanceAfter.every((depId) => {
      const dep = caseById(depId)
      const dp = State.case(depId)
      return dp.complete || Boolean(dep?.act1Key && dp.roomsCleared.includes(dep.act1Key))
    })
  )
    return 'pending'
  return 'act2'
}

// Cases the player can admit at the board right now (this day's referrals not yet admitted).
export const admittableCases = () => CAMPAIGN.filter((cd) => caseState(cd.id) === 'admittable')

// Is there anything the player can ACT on today? pending/locked don't count - they wait for a new day.
// When this is false and the campaign isn't finished, the day is ready to roll over (night → dawn).
export const dayWorkRemaining = () =>
  CAMPAIGN.some((cd) => {
    const st = caseState(cd.id)
    return st === 'admittable' || st === 'act1' || st === 'act2'
  })

export const allCasesComplete = () => CAMPAIGN.every((cd) => State.case(cd.id).complete)
