// The story arc: fire-once narration that frames the eight-case campaign as three days on the ward,
// handed off by the charge nurse (Nurse Bea). Beats trigger on completed-case COUNT — not on which
// cases — so the copy is order-independent and never names a specific patient/day. See
// Hub.maybeStoryBeat() for the trigger, and Hub.playInterlude() for the mood-tinted presentation.
// All display text lives in i18n (story.* keys, en.ts is source-of-truth); this module is pure data.
import type { I18nKey } from '../i18n/en'

// Drives the interlude's mood tint + eyebrow label (mapping lives in the Hub, presentation-side).
export type BeatKind = 'coffee' | 'night' | 'dawn'

export interface StoryBeat {
  id: string // persisted in State.storyBeats so each plays exactly once
  threshold: number // fires on the first ward visit where completedCount() >= this
  kind: BeatKind
  titleKey: I18nKey
  lineKeys: I18nKey[] // charge-nurse dialogue, in order
}

// Ordered by threshold ascending — the Hub fires the earliest unplayed beat whose threshold is met.
// Cadence over 8 cases: coffee at 2, day-end at 3, coffee at 5, day-end at 6, epilogue at 8.
export const STORY_BEATS: StoryBeat[] = [
  { id: 'coffee1', threshold: 2, kind: 'coffee', titleKey: 'story.coffee1.title', lineKeys: ['story.coffee1.l1', 'story.coffee1.l2'] },
  { id: 'day2', threshold: 3, kind: 'night', titleKey: 'story.day2.title', lineKeys: ['story.day2.l1', 'story.day2.l2', 'story.day2.l3'] },
  { id: 'coffee2', threshold: 5, kind: 'coffee', titleKey: 'story.coffee2.title', lineKeys: ['story.coffee2.l1', 'story.coffee2.l2'] },
  { id: 'day3', threshold: 6, kind: 'night', titleKey: 'story.day3.title', lineKeys: ['story.day3.l1', 'story.day3.l2', 'story.day3.l3'] },
  { id: 'epilogue', threshold: 8, kind: 'dawn', titleKey: 'story.epilogue.title', lineKeys: ['story.epilogue.l1', 'story.epilogue.l2', 'story.epilogue.l3'] },
]
