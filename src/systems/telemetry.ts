// Privacy-first, cookie-free longitudinal telemetry & 1-click feedback client.
//
// Design principles:
//   • Zero cookies, zero persistent cross-session tracking IDs, zero PII.
//   • Uses an ephemeral per-tab token in `sessionStorage` (wiped automatically when the tab closes)
//     solely to deduplicate `session_start` and link case completions to the arrival channel (`?ref=linkedin`,
//     `?ref=hn`, `itch.zone` host, or `document.referrer` hostname).
//   • Posts write-only JSON beacons to `https://onco-ward.xyz/api/{event,feedback}` so embedded `itch.io`
//     HTML5 sessions (`*.itch.zone`) and `onco-ward.xyz` sessions both land in the same longitudinal SQLite DB.
//   • Skips `localhost` / `127.0.0.1` automatically unless `?telemetry=1` is present so local dev never
//     pollutes real player numbers.

import { VERSION } from '../config'

const API_BASE = 'https://onco-ward.xyz/api'
const SID_KEY = 'oncoward:ephemeral_sid'
const ATTR_KEY = 'oncoward:ephemeral_attr'

interface Attribution {
  utm_source: string
  utm_campaign: string
  ref_host: string
  host: string
}

interface ContextState {
  locale: string
  difficulty: string
}

let ctxGetter: () => ContextState = () => ({ locale: 'en', difficulty: 'general' })
let started = false
const seenScenes = new Set<string>()

const MINIGAME_SCENES = new Set([
  'MabRoom',
  'AdcRoom',
  'CarTRoom',
  'BiteRoom',
  'CheckpointRoom',
  'VaccineRoom',
  'ChemoRoom',
  'RltRoom',
  'SurgeryRoom',
  'RadiationRoom',
  'BrachyRoom',
  'KinaseRoom',
  'TkiRoom',
  'SepsisRoom',
  'FlowRoom',
  'PcrRoom',
  'IHCRoom',
  'FishRoom',
  'PdlRoom',
  'NgsRoom',
  'RecistRoom',
])

function isAutomatedBot(): boolean {
  if (typeof navigator === 'undefined') return false
  if (new URLSearchParams(location.search).has('telemetry')) return false
  if (navigator.webdriver) return true
  const ua = navigator.userAgent || ''
  return /HeadlessChrome|Googlebot|bingbot|AhrefsBot|SemrushBot|Bytespider|UptimeRobot|StatusCake|Lighthouse|PTST/i.test(ua)
}

function isLocalDev(): boolean {
  const h = location.hostname
  if (h === 'localhost' || h === '127.0.0.1') {
    return !new URLSearchParams(location.search).has('telemetry')
  }
  return false
}

function getOrCreateSid(): string {
  try {
    const existing = sessionStorage.getItem(SID_KEY)
    if (existing) return existing
    const buf = new Uint8Array(12)
    crypto.getRandomValues(buf)
    const sid = Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('')
    sessionStorage.setItem(SID_KEY, sid)
    return sid
  } catch {
    return 'anon-' + Math.random().toString(36).slice(2, 12)
  }
}

function getAttribution(): Attribution {
  try {
    const cached = sessionStorage.getItem(ATTR_KEY)
    if (cached) return JSON.parse(cached) as Attribution
  } catch {
    /* ignore */
  }

  const qs = new URLSearchParams(location.search)
  const utm_source = (qs.get('utm_source') ?? qs.get('ref') ?? qs.get('src') ?? '').trim().slice(0, 32)
  const utm_campaign = (qs.get('utm_campaign') ?? '').trim().slice(0, 40)
  let ref_host = ''
  try {
    if (document.referrer) ref_host = new URL(document.referrer).hostname.slice(0, 64)
  } catch {
    ref_host = ''
  }
  const attr: Attribution = {
    utm_source,
    utm_campaign,
    ref_host,
    host: location.hostname.slice(0, 64),
  }
  try {
    sessionStorage.setItem(ATTR_KEY, JSON.stringify(attr))
  } catch {
    /* ignore */
  }
  return attr
}

function endpointFor(path: string): string {
  // Same-origin relative path on onco-ward.xyz; absolute HTTPS on itch.zone embeds
  if (location.hostname.endsWith('onco-ward.xyz') || location.hostname === 'localhost') {
    return `/api/${path}`
  }
  return `${API_BASE}/${path}`
}

function postBeacon(path: string, payload: Record<string, unknown>): void {
  if (isLocalDev() || isAutomatedBot()) return
  const url = endpointFor(path)
  const body = JSON.stringify(payload)
  try {
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
      mode: 'cors',
    }).catch(() => undefined)
  } catch {
    /* offline or blocked — silently ignore */
  }
}

export const Telemetry = {
  init(getCtx: () => ContextState): void {
    ctxGetter = getCtx
    if (started) return
    started = true
    this.track('session_start')
  },

  track(event: string, extra?: { case_id?: string; room?: string; detail?: string }): void {
    const attr = getAttribution()
    const ctx = ctxGetter()
    const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
    postBeacon('event', {
      sid: getOrCreateSid(),
      event,
      ...attr,
      device: touch ? 'touch' : 'desktop',
      locale: ctx.locale,
      difficulty: ctx.difficulty,
      version: VERSION,
      case_id: extra?.case_id ?? '',
      room: extra?.room ?? '',
      detail: extra?.detail ?? '',
    })
  },

  trackScene(sceneKey: string, data?: Record<string, unknown>, hubModeFallback?: string): void {
    if (sceneKey === 'Boot' || sceneKey === 'DevMenu' || sceneKey === 'Intro') return
    if (MINIGAME_SCENES.has(sceneKey)) {
      const mode = data?.practice ? 'quickplay' : 'campaign'
      this.track('room_enter', { room: sceneKey, detail: mode })
      return
    }
    let stage = sceneKey
    if (sceneKey === 'Hub') {
      const m = (typeof data?.mode === 'string' && data.mode) || hubModeFallback || 'corridor'
      stage = `Hub:${m}`
    } else if (sceneKey === 'LibraryRoom' && data?.quickPlay) {
      stage = 'LibraryRoom:quickplay'
    } else if (sceneKey === 'Commute' && data?.mode === 'home') {
      stage = 'Commute:home'
    }
    if (seenScenes.has(stage)) return
    seenScenes.add(stage)
    this.track('scene_enter', { room: stage })
  },

  async submitFeedback(data: {
    role: string
    clicked: string
    ux: string
    cases: string
    mode: string
    lang: string
    version: string
    comment: string
  }): Promise<boolean> {
    const attr = getAttribution()
    const url = isLocalDev() ? '/api/feedback' : endpointFor('feedback')
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sid: getOrCreateSid(),
          ...attr,
          ...data,
        }),
        mode: 'cors',
      })
      return res.ok
    } catch {
      return false
    }
  },
}
