// Deutsch. Partial<Record<I18nKey, string>> - any key left out falls back to English at runtime, so
// this file can be filled in incrementally. Keys are checked against en.ts (typos won't compile).
// DRAFT translations - the user (a German-speaking oncologist) should verify, especially any
// medical terminology, before this ships.
import type { I18nKey } from './en'

export const de: Partial<Record<I18nKey, string>> = {
  'common.soundOn': 'Ton: an',
  'common.soundOff': 'Ton: aus',

  // 'intro.title' intentionally omitted - brand name, falls back to English.
  'intro.tagline': 'Behandle Krebs mit den Mechanismen, die wirklich wirken.',
  'intro.blurb':
    'Geh über die Station, lies jeden Fall und wähle die Therapie passend zur Biologie - \nund bleib der Resistenz voraus, während sich der Tumor weiterentwickelt.',
  'intro.continue': '▶ Fortsetzen',
  'intro.newGame': 'Neues Spiel',
  'intro.confirmWipe': 'Bestätigen - Spielstand löschen?',
  'intro.start': '▶ Starten',
  'intro.controls': 'WASD / Pfeile zum Bewegen  ·  E zum Interagieren  ·  ein Onkologie-Spiel für einen Spieler',
  'intro.credit': 'erstellt von PFR  ·  {version}',
}
