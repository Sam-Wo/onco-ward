// About / feedback / donation content for the AboutRoom screen. This is the ONE place to edit the
// personal + external bits - every value below marked "TODO:" is a placeholder meant to be swapped
// before a live deploy. Nothing here is wired to a backend; the buttons just open links / a mail client.

export const CONTACT = {
  email: 'onco-ward@proton.me',
  // Paste your free Tally form URL here (e.g. 'https://tally.so/r/abc123') or set VITE_TALLY_FEEDBACK_URL in .env.
  // AboutRoom automatically appends hidden telemetry & quick-poll fields (?version=...&cases=...&mode=...&lang=...&role=...&clicked=...&ux=...).
  feedbackUrl: (import.meta.env.VITE_TALLY_FEEDBACK_URL as string | undefined) ?? '',
}

export interface FeedbackMeta {
  version: string
  cases: string
  mode: string
  lang: string
  role: string
  clicked: string
  ux: string
}

export function buildTallyUrl(baseUrl: string, meta: FeedbackMeta): string {
  const sep = baseUrl.includes('?') ? '&' : '?'
  const params = new URLSearchParams({
    version: meta.version,
    cases: meta.cases,
    mode: meta.mode,
    lang: meta.lang,
    role: meta.role,
    clicked: meta.clicked,
    ux: meta.ux,
  })
  return `${baseUrl}${sep}${params.toString()}`
}

// Maker credit. The "practising oncologist" line is the credibility signal (helps players trust the
// content and helps charity outreach) - lean into it. TODO: swap "PFR" for your full name if you want
// that signal to be explicit.
export const MAKER = {
  role: 'Made with ❤️ by an oncology researcher',
  by: '', // intentionally anonymous - the "oncology researcher" framing carries the credibility signal
  note: 'Onco-Ward is a personal edutainment project. It explains real mechanisms of cancer therapy - it is not medical advice.',
}

// With-thanks line (privacy: FIRST NAMES ONLY). Shown as a "With thanks to - " line; [] hides it.
export const THANKS: string[] = ['Flor', 'Dani', 'Mark', 'Max', '& many more']

export interface Charity {
  name: string
  blurb: string
  url: string
}

// The three charities. NOTE: the URLs point to each charity's HOMEPAGE (guaranteed valid). Swap in the
// exact donate page if you like - and for trackable totals, point the headline one (Krebsliga) at your
// OWN fundraiser page (Krebsliga "Spendenaktion" / betterplace / JustGiving) instead of the raw site.
export const CHARITIES: Charity[] = [
  { name: 'Krebsliga Schweiz', blurb: 'Swiss Cancer League - funds research and supports patients across Switzerland.', url: 'https://www.krebsliga.ch/' },
  { name: 'EORTC', blurb: 'European Organisation for Research and Treatment of Cancer - pan-European clinical trials.', url: 'https://www.eortc.org/' },
  { name: 'AACR', blurb: 'American Association for Cancer Research - the largest cancer-research organization in the world.', url: 'https://www.aacr.org/' },
]

// End-screen copy, ~as specified: encourage donating to research, NOT to the maker.
export const DONATE_MESSAGE = 'If you had fun playing this game, or learned something from it, please consider donating to cancer research.'
export const DONATE_NOTE = 'These links go straight to the charities - nothing comes to the maker of this game.'
