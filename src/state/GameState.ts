// Global, JSON-serializable game state (design doc §2). One module-level singleton, persisted
// to localStorage. Tracks campaign progress, per-case tumor/clone state, unlocked codex cards,
// and the difficulty mode. Keep everything here plain data so a save is just JSON.stringify.

import { CAMPAIGN } from '../data/campaign'
import { Telemetry } from '../systems/telemetry'

export type Difficulty = 'general' | 'attending'

// A resistance flag names *why* a surviving clone resisted - drives the diegetic tooltips and
// the branch decision. v1 only needs HER2 loss, but the vocabulary is shared across cases.
export type ResistanceFlag = 'her2_loss' | 'her2_low' | 'cd19_loss' | 'efflux' | 'sstr_down' | 'positive_margin' | 'hypoxia'

export interface CaseProgress {
  briefingDone: boolean
  roomsCleared: string[] // room ids cleared, e.g. ['mab']
  // clones that SURVIVED the last treatment round - carried into the resistance beat / next room.
  survivors: number
  resistance: ResistanceFlag[]
  complete: boolean
}

export interface SaveData {
  version: number
  difficulty: Difficulty
  cases: Record<string, CaseProgress>
  codex: string[] // unlocked Mechanism Card ids
  codexSeen?: string[] // codex ids already viewed in the Library (drives the "new material" badge)
  researched?: string[] // mechanism-card ids read as a PRE-treatment "research" preview (forward loop)
  storyBeats: string[] // narration interludes already played (fire-once day framing / epilogue)
  day: number // current ward day (1-based); drives which cases are admittable / matured (ward-round model)
}

const SAVE_KEY = 'tumor-board:save:v1'
const SAVE_VERSION = 1

function freshCase(): CaseProgress {
  return { briefingDone: false, roomsCleared: [], survivors: 0, resistance: [], complete: false }
}

function freshSave(): SaveData {
  return { version: SAVE_VERSION, difficulty: 'general', cases: {}, codex: [], storyBeats: [], day: 1 }
}

class GameStateStore {
  data: SaveData
  private reportedStart = new Set<string>()
  private reportedComplete = new Set<string>()
  private reportedRooms = new Set<string>()

  constructor() {
    this.data = this.load()
    for (const [id, c] of Object.entries(this.data.cases)) {
      if (c.briefingDone) this.reportedStart.add(id)
      if (c.complete) this.reportedComplete.add(id)
      for (const r of c.roomsCleared ?? []) this.reportedRooms.add(`${id}:${r}`)
    }
  }

  private load(): SaveData {
    try {
      const raw = localStorage.getItem(SAVE_KEY)
      if (!raw) return freshSave()
      const parsed = JSON.parse(raw) as SaveData
      if (parsed.version !== SAVE_VERSION) return freshSave()
      // Backfill fields added after v1 shipped (no version bump - absence is harmless, defaults empty).
      if (!parsed.storyBeats) parsed.storyBeats = []
      // `day` (ward-round model) landed after the count-based flow. Backfill it to cover the progress an
      // existing save already holds, so no admitted/matured bed suddenly reads as 'locked' on first load.
      if (typeof parsed.day !== 'number') {
        let d = 1
        for (const cd of CAMPAIGN) {
          const c = parsed.cases?.[cd.id]
          if (!c) continue
          if (c.complete || c.briefingDone) d = Math.max(d, cd.admitDay)
          if (cd.resistanceDay && cd.act1Key && c.roomsCleared?.includes(cd.act1Key)) d = Math.max(d, cd.resistanceDay)
        }
        parsed.day = d
      }
      return parsed
    } catch {
      return freshSave()
    }
  }

  save(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.data))
    } catch {
      /* private-mode / quota - game still works this session, just won't persist */
    }
    for (const [id, c] of Object.entries(this.data.cases)) {
      if (c.briefingDone && !this.reportedStart.has(id)) {
        this.reportedStart.add(id)
        Telemetry.track('case_start', { case_id: id })
      }
      for (const r of c.roomsCleared ?? []) {
        const rk = `${id}:${r}`
        if (!this.reportedRooms.has(rk)) {
          this.reportedRooms.add(rk)
          Telemetry.track('room_clear', { case_id: id, room: r, detail: 'campaign' })
        }
      }
      if (c.complete && !this.reportedComplete.has(id)) {
        this.reportedComplete.add(id)
        Telemetry.track('case_complete', { case_id: id })
      }
    }
  }

  reset(): void {
    this.reportedStart.clear()
    this.reportedComplete.clear()
    this.reportedRooms.clear()
    this.data = freshSave()
    this.save()
  }

  get difficulty(): Difficulty {
    return this.data.difficulty
  }
  set difficulty(d: Difficulty) {
    this.data.difficulty = d
    this.save()
  }

  case(id: string): CaseProgress {
    if (!this.data.cases[id]) this.data.cases[id] = freshCase()
    return this.data.cases[id]
  }

  unlockCodex(id: string): boolean {
    if (this.data.codex.includes(id)) return false
    this.data.codex.push(id)
    this.save()
    return true
  }

  hasCodex(id: string): boolean {
    return this.data.codex.includes(id)
  }

  // "New material" tracking for the Library: a card is NEW until the player has next visited the Library.
  libraryHasNew(): boolean {
    const seen = this.data.codexSeen ?? []
    return this.data.codex.some((id) => !seen.includes(id))
  }

  markLibrarySeen(): void {
    this.data.codexSeen = [...this.data.codex]
    this.save()
  }

  // "Research" tracking: a mechanism card read as a pre-treatment primer (before its case is complete).
  // Drives the "research available" nudge on the Library door - it clears a card once you've read up.
  hasResearched(id: string): boolean {
    return (this.data.researched ?? []).includes(id)
  }

  markResearched(id: string): boolean {
    if (!this.data.researched) this.data.researched = []
    if (this.data.researched.includes(id)) return false
    this.data.researched.push(id)
    this.save()
    return true
  }

  // --- Story arc: fire-once narration beats (day framing, coffee, epilogue) ---

  hasBeat(id: string): boolean {
    return this.data.storyBeats.includes(id)
  }

  markBeat(id: string): boolean {
    if (this.data.storyBeats.includes(id)) return false
    this.data.storyBeats.push(id)
    this.save()
    return true
  }

  // How many campaign cases the player has fully completed - the clock the story arc runs on.
  completedCount(): number {
    return Object.values(this.data.cases).filter((c) => c.complete).length
  }

  // --- Ward day (ward-round sequencing model) ---

  get day(): number {
    return this.data.day
  }

  // Advance to the next ward day; new first-acts appear and matured resistances surface. Persists.
  advanceDay(): number {
    this.data.day += 1
    this.save()
    return this.data.day
  }
}

export const State = new GameStateStore()
