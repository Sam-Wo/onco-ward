// Français. Partial<Record<I18nKey, string>> - missing keys fall back to English at runtime; keys are
// checked against en.ts. DRAFT translations - the user should verify medical terminology before ship.
import type { I18nKey } from './en'

export const fr: Partial<Record<I18nKey, string>> = {
  'common.soundOn': 'Son : activé',
  'common.soundOff': 'Son : coupé',
  'common.musicOn': 'Musique : activée',
  'common.musicOff': 'Musique : coupée',
  'common.sfxOn': 'Effets : activés',
  'common.sfxOff': 'Effets : coupés',

  // 'intro.title' intentionally omitted - brand name, falls back to English.
  'intro.tagline': 'Traitez le cancer avec les mécanismes qui fonctionnent vraiment.',
  'intro.blurb':
    'Parcourez le service, lisez chaque cas et associez le traitement à la biologie - \npuis gardez une longueur d’avance sur la résistance à mesure que la tumeur évolue.',
  'intro.continue': '▶ Continuer',
  'intro.newGame': 'Nouvelle partie',
  'intro.confirmWipe': 'Confirmer - effacer la sauvegarde ?',
  'intro.start': '▶ Commencer',
  'intro.controls': 'WASD / flèches pour se déplacer  ·  E pour interagir  ·  un jeu d’oncologie solo',
  'intro.credit': 'créé par PFR  ·  {version}',
}
