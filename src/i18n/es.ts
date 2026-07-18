// Español (castellano). Partial<Record<I18nKey, string>> - missing keys fall back to English at
// runtime; keys are checked against en.ts. DRAFT translations - the user should verify medical
// terminology before ship.
import type { I18nKey } from './en'

export const es: Partial<Record<I18nKey, string>> = {
  'common.soundOn': 'Sonido: sí',
  'common.soundOff': 'Sonido: no',
  'common.musicOn': 'Música: sí',
  'common.musicOff': 'Música: no',
  'common.sfxOn': 'Efectos: sí',
  'common.sfxOff': 'Efectos: no',

  // 'intro.title' intentionally omitted - brand name, falls back to English.
  'intro.tagline': 'Trata el cáncer con los mecanismos que de verdad funcionan.',
  'intro.blurb':
    'Recorre la sala, lee cada caso y adapta el tratamiento a la biología - \ny anticípate a la resistencia a medida que el tumor evoluciona.',
  'intro.continue': '▶ Continuar',
  'intro.newGame': 'Nueva partida',
  'intro.confirmWipe': 'Confirmar - ¿borrar la partida?',
  'intro.start': '▶ Empezar',
  'intro.controls': 'WASD / flechas para moverte  ·  E para interactuar  ·  un juego de oncología para un jugador',
  'intro.credit': 'creado por PFR  ·  {version}',
}
