// Tiny i18n engine. No files to fetch, no async - the locale tables are plain TS modules bundled by
// Vite. t(key) returns the active locale's string, falling back to English, then to the key itself
// (so a missing string is visible in-game, never a crash). The chosen locale persists to
// localStorage and is detected from the browser on first run.
//
// Usage in a scene:  import { t } from '../i18n'  →  this.add.text(x, y, t('intro.start'))
// To make a control switch language live, call cycleLocale()/setLocale() then this.scene.restart()
// (create() re-reads t()), or subscribe with onLocaleChange().

import { en, type I18nKey } from './en'
import { de } from './de'
import { fr } from './fr'
import { es } from './es'
import { it } from './it'

export type { I18nKey }
export type Locale = 'en' | 'de' | 'fr' | 'es' | 'it'

// Only locales with a table live here.
export const LOCALES: readonly Locale[] = ['en', 'de', 'fr', 'es', 'it']
// Native names, for a language switcher.
export const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español',
  it: 'Italiano',
}

const TABLES: Record<Locale, Partial<Record<I18nKey, string>>> = { en, de, fr, es, it }
const LANG_KEY = 'onco-ward:lang'

const isLocale = (s: string): s is Locale => (LOCALES as readonly string[]).includes(s)

function detect(): Locale {
  try {
    const saved = localStorage.getItem(LANG_KEY)
    if (saved && isLocale(saved)) return saved
  } catch {
    /* private mode */
  }
  try {
    const nav = (navigator.language || 'en').slice(0, 2).toLowerCase()
    if (isLocale(nav)) return nav
  } catch {
    /* no navigator */
  }
  return 'en'
}

let locale: Locale = detect()
const listeners = new Set<() => void>()

export function getLocale(): Locale {
  return locale
}

export function setLocale(next: Locale): void {
  if (next === locale) return
  locale = next
  try {
    localStorage.setItem(LANG_KEY, next)
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn())
}

// Advance to the next available locale (for a single cycling button). Returns the new locale.
export function cycleLocale(): Locale {
  const i = LOCALES.indexOf(locale)
  setLocale(LOCALES[(i + 1) % LOCALES.length])
  return locale
}

// Subscribe to locale changes; returns an unsubscribe fn. Scenes that don't fully restart can use
// this to re-render their text in place.
export function onLocaleChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// Translate. `params` fills {placeholder} tokens: t('intro.credit', { version: 'v0.4.0' }).
export function t(key: I18nKey, params?: Record<string, string | number>): string {
  let s: string = TABLES[locale][key] ?? en[key] ?? key
  if (params) {
    for (const k in params) s = s.split(`{${k}}`).join(String(params[k]))
  }
  return s
}
