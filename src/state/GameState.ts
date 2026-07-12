// Global, JSON-serializable game state (design doc §2). One module-level singleton, persisted
// to localStorage. Tracks campaign progress, per-case tumor/clone state, unlocked codex cards,
// and the difficulty mode. Keep everything here plain data so a save is just JSON.stringify.

export type Difficulty = 'general' | 'attending'

// A resistance flag names *why* a surviving clone resisted — drives the diegetic tooltips and
// the branch decision. v1 only needs HER2 loss, but the vocabulary is shared across cases.
export type ResistanceFlag = 'her2_loss' | 'her2_low' | 'cd19_loss' | 'efflux' | 'sstr_down' | 'positive_margin' | 'hypoxia'

export interface CaseProgress {
  briefingDone: boolean
  roomsCleared: string[] // room ids cleared, e.g. ['mab']
  // clones that SURVIVED the last treatment round — carried into the resistance beat / next room.
  survivors: number
  resistance: ResistanceFlag[]
  complete: boolean
}

export interface SaveData {
  version: number
  difficulty: Difficulty
  cases: Record<string, CaseProgress>
  codex: string[] // unlocked Mechanism Card ids
}

const SAVE_KEY = 'tumor-board:save:v1'
const SAVE_VERSION = 1

function freshCase(): CaseProgress {
  return { briefingDone: false, roomsCleared: [], survivors: 0, resistance: [], complete: false }
}

function freshSave(): SaveData {
  return { version: SAVE_VERSION, difficulty: 'general', cases: {}, codex: [] }
}

class GameStateStore {
  data: SaveData

  constructor() {
    this.data = this.load()
  }

  private load(): SaveData {
    try {
      const raw = localStorage.getItem(SAVE_KEY)
      if (!raw) return freshSave()
      const parsed = JSON.parse(raw) as SaveData
      if (parsed.version !== SAVE_VERSION) return freshSave()
      return parsed
    } catch {
      return freshSave()
    }
  }

  save(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.data))
    } catch {
      /* private-mode / quota — game still works this session, just won't persist */
    }
  }

  reset(): void {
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
}

export const State = new GameStateStore()
