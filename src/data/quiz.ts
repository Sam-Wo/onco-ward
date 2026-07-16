// Diagnostic Quiz - the questions that test the diagnostic reasoning the eight campaign cases teach.
// This module is pure STRUCTURE: which i18n keys, which options, which option is correct. Every
// human-readable string lives in i18n (quiz.* keys in en.ts) and is looked up with t() in
// LibraryRoom's quiz station. Typing the fields as I18nKey means a mistyped or missing key is a
// compile error here, not a silent fallback at runtime.
//
// Content is drafted from the real teaching points in casesDx.ts / campaign.ts - an oncologist should
// recognize every call. Questions are ordered roughly by case, easy → hard, ending on the trickiest
// (the T315I gatekeeper). Each question carries the correct answer at index 0 for readability; the
// station shuffles the options at render time, so the on-screen position is never predictable.
import type { I18nKey } from '../i18n'

export interface QuizQuestion {
  id: string
  stem: I18nKey // a short clinical stem
  clue: I18nKey // the single key diagnostic clue
  options: I18nKey[] // 3-4 answer options
  correct: number // index into `options` of the right answer
  explain: I18nKey // one-line teaching explanation, revealed after answering
}

export const QUIZ: QuizQuestion[] = [
  {
    id: 'her2_3plus',
    stem: 'quiz.q1.stem',
    clue: 'quiz.q1.clue',
    options: ['quiz.q1.o1', 'quiz.q1.o2', 'quiz.q1.o3', 'quiz.q1.o4'],
    correct: 0,
    explain: 'quiz.q1.explain',
  },
  {
    id: 'her2_low_adc',
    stem: 'quiz.q2.stem',
    clue: 'quiz.q2.clue',
    options: ['quiz.q2.o1', 'quiz.q2.o2', 'quiz.q2.o3', 'quiz.q2.o4'],
    correct: 0,
    explain: 'quiz.q2.explain',
  },
  {
    id: 'bcell_cd19_bite',
    stem: 'quiz.q3.stem',
    clue: 'quiz.q3.clue',
    options: ['quiz.q3.o1', 'quiz.q3.o2', 'quiz.q3.o3', 'quiz.q3.o4'],
    correct: 0,
    explain: 'quiz.q3.explain',
  },
  {
    id: 'melanoma_checkpoint',
    stem: 'quiz.q4.stem',
    clue: 'quiz.q4.clue',
    options: ['quiz.q4.o1', 'quiz.q4.o2', 'quiz.q4.o3', 'quiz.q4.o4'],
    correct: 0,
    explain: 'quiz.q4.explain',
  },
  {
    id: 'braf_v600e',
    stem: 'quiz.q5.stem',
    clue: 'quiz.q5.clue',
    options: ['quiz.q5.o1', 'quiz.q5.o2', 'quiz.q5.o3', 'quiz.q5.o4'],
    correct: 0,
    explain: 'quiz.q5.explain',
  },
  {
    id: 'msi_high_io',
    stem: 'quiz.q6.stem',
    clue: 'quiz.q6.clue',
    options: ['quiz.q6.o1', 'quiz.q6.o2', 'quiz.q6.o3', 'quiz.q6.o4'],
    correct: 0,
    explain: 'quiz.q6.explain',
  },
  {
    id: 'kras_mss_chemo',
    stem: 'quiz.q7.stem',
    clue: 'quiz.q7.clue',
    options: ['quiz.q7.o1', 'quiz.q7.o2', 'quiz.q7.o3', 'quiz.q7.o4'],
    correct: 0,
    explain: 'quiz.q7.explain',
  },
  {
    id: 'nen_lu177',
    stem: 'quiz.q8.stem',
    clue: 'quiz.q8.clue',
    options: ['quiz.q8.o1', 'quiz.q8.o2', 'quiz.q8.o3', 'quiz.q8.o4'],
    correct: 0,
    explain: 'quiz.q8.explain',
  },
  {
    id: 'sarcoma_r0',
    stem: 'quiz.q9.stem',
    clue: 'quiz.q9.clue',
    options: ['quiz.q9.o1', 'quiz.q9.o2', 'quiz.q9.o3', 'quiz.q9.o4'],
    correct: 0,
    explain: 'quiz.q9.explain',
  },
  {
    id: 'pancreatic_unresectable',
    stem: 'quiz.q10.stem',
    clue: 'quiz.q10.clue',
    options: ['quiz.q10.o1', 'quiz.q10.o2', 'quiz.q10.o3', 'quiz.q10.o4'],
    correct: 0,
    explain: 'quiz.q10.explain',
  },
  {
    id: 'cml_tki',
    stem: 'quiz.q11.stem',
    clue: 'quiz.q11.clue',
    options: ['quiz.q11.o1', 'quiz.q11.o2', 'quiz.q11.o3', 'quiz.q11.o4'],
    correct: 0,
    explain: 'quiz.q11.explain',
  },
  {
    id: 'cml_t315i',
    stem: 'quiz.q12.stem',
    clue: 'quiz.q12.clue',
    options: ['quiz.q12.o1', 'quiz.q12.o2', 'quiz.q12.o3', 'quiz.q12.o4'],
    correct: 0,
    explain: 'quiz.q12.explain',
  },
]
