// Localizable cast display NAMES. English is the base; a locale can override any name so its cast reads
// native (e.g. the German build). Portraits are shared across locales (reused). The player/doctor is
// deliberately faceless + second-person, so has no entry here.
//
// Resolved dynamically via getLocale() at each display site, so a live language switch + scene restart
// picks up the right name. This is ONLY the short display name (bed plates, vitals headers, the finale
// roster, objective lines). Patient DIALOGUE prose is localized separately (it is authored per locale).
import { getLocale } from '../i18n'
import { CAMPAIGN } from './campaign'

// Base (English) names: the campaign patient roster is the single source of truth for patient names;
// the fixed NPCs are added here. Keyed by campaign caseId for patients, or an NPC key.
const BASE: Record<string, string> = {
  ...Object.fromEntries(CAMPAIGN.map((c) => [c.id, c.patient])),
  nurse: 'Bea',
  okafor: 'Dr. Okafor',
}

// Per-locale overrides. Only names that actually change need an entry; anything omitted falls back to
// BASE. German: three localized; the rest are kept deliberately (Okafor/Arun/Ravi keep the diverse
// cast; Milo/Sofia/Greta already read natively in German).
const OVERRIDES: Partial<Record<string, Record<string, string>>> = {
  de: {
    her2_breast: 'Lena B.', // Dana R.
    sarcoma_surgery: 'Mara W.', // Mara T.
    pancreatic_rt: 'Thomas K.', // Tomas K.
  },
}

// Full display name for a cast member (a campaign caseId, or an NPC key like 'nurse' / 'okafor'),
// localized to the active locale. Falls back to the English base, then the id itself.
export function castName(id: string): string {
  return OVERRIDES[getLocale()]?.[id] ?? BASE[id] ?? id
}

// Just the given name (e.g. 'Dana' from 'Dana R.'), for prose that addresses a patient by first name.
export function castFirst(id: string): string {
  return castName(id).split(' ')[0]
}
