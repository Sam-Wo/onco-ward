// English — the SOURCE OF TRUTH for every UI/educational string. Its keys define the canonical set;
// de.ts / fr.ts are Partial overrides typed against it, so a typo'd or missing key is a compile
// error there and falls back to English at runtime. Keep keys namespaced by screen (`intro.*`,
// `common.*`). `{name}`-style placeholders are filled by t(key, { name }).
//
// Convention going forward: NEVER hand a literal string to add.text / Button label. Add a key here
// and call t('key'). All new content (second-acts, onboarding, storytelling) is authored keyed so it
// never needs re-translating. Migrate existing hardcoded strings into here opportunistically.

export const en = {
  // shared chrome
  'common.soundOn': 'Sound: on',
  'common.soundOff': 'Sound: off',

  // title / load screen
  'intro.title': 'ONCO-WARD',
  'intro.tagline': 'Treat cancer with the mechanisms that actually work.',
  'intro.blurb':
    'Walk the ward, read each case, and match the therapy to the biology —\nthen stay ahead of the resistance as the tumour evolves.',
  'intro.continue': '▶ Continue',
  'intro.newGame': 'New Game',
  'intro.confirmWipe': 'Confirm — wipe save?',
  'intro.start': '▶ Start',
  'intro.controls': 'WASD / arrows to move  ·  E to interact  ·  a single-player oncology ward',
  'intro.credit': 'made by PFR  ·  {version}',

  // How-to-play card (shown before each minigame). Per room: title + why (mechanism) / do (action)
  // / goal (win). Authored EN-first; DE/FR/ES fall back to these until translated.
  'howto.header': 'How to play',
  'howto.begin': 'Begin ▸',
  'howto.labelWhy': 'Why',
  'howto.labelDo': 'Do',
  'howto.labelGoal': 'Goal',

  'howto.mab.title': 'HER2+ Breast — Trastuzumab (ADCC)',
  'howto.mab.why': 'Trastuzumab is an antibody that flags HER2 receptors so NK immune cells destroy the tumour cell.',
  'howto.mab.action': 'Move the antibody — drag it with the mouse, or fly it with the arrow keys — and dock onto each HER2 receptor.',
  'howto.mab.goal': 'Coat the receptors to bring in the immune kill.',

  'howto.adc.title': 'HER2+ Breast — T-DXd (antibody-drug conjugate)',
  'howto.adc.why': 'An antibody-drug conjugate carries a chemo payload to HER2, then leaks it to neighbouring cells — the bystander effect.',
  'howto.adc.action': 'Deliver the ADC to HER2+ cells; the payload spills to nearby cells.',
  'howto.adc.goal': 'Clear the tumour, including antigen-low cells the payload reaches.',

  'howto.chemo.title': 'Colorectal — Cytotoxic chemotherapy',
  'howto.chemo.why': 'Cytotoxic chemo kills cells while they divide — during S-phase, when their DNA lights up.',
  'howto.chemo.action': 'Time your pulse to hit tumour cells while they glow in S-phase.',
  'howto.chemo.goal': 'Clear the tumour before marrow and gut toxicity max out.',

  'howto.rlt.title': 'Neuroendocrine — Lu-177 radioligand therapy',
  'howto.rlt.why': 'Radioligand therapy homes to SSTR2 receptors and irradiates the cell and its neighbours (crossfire).',
  'howto.rlt.action': 'Aim and fire the radioligand; line up crossfire to chain-clear clusters.',
  'howto.rlt.goal': 'Clear every wave while sparing the kidneys.',

  'howto.checkpoint.title': 'Melanoma — Checkpoint inhibitor',
  'howto.checkpoint.why': 'Checkpoint inhibitors release the brakes on T-cells so they attack the tumour.',
  'howto.checkpoint.action': 'Slash the PD-1 / CTLA-4 brakes to free the T-cells, then drop chemokines to herd the swarm onto the tumour.',
  'howto.checkpoint.goal': 'Clear every metastatic site before immune side-effects pile up.',

  'howto.cart.title': 'B-ALL — CAR-T cells',
  'howto.cart.why': 'CAR-T cells are engineered to recognise CD19 on the leukaemia and multiply as they kill.',
  'howto.cart.action': 'Position CAR-T cells along the vessel and manage cytokine release (CRS) as they fire.',
  'howto.cart.goal': 'Clear the blasts without letting CRS become a fatal storm.',

  'howto.surgery.title': 'Sarcoma — Wide surgical resection',
  'howto.surgery.why': 'Surgery can cure by removing the whole tumour with a clean margin (R0).',
  'howto.surgery.action': 'Work the five steps: incise, ligate the feeding vessels, dissect the margin, excise, close.',
  'howto.surgery.goal': 'Get a clean R0 margin without heavy blood loss.',

  'howto.radiation.title': 'Pancreatic — Radiation therapy',
  'howto.radiation.why': 'Radiation cross-fires many weak beams that only add up to a lethal dose where they meet — the tumour.',
  'howto.radiation.action': 'Aim the beams to converge on the tumour while sparing kidney, bowel and cord.',
  'howto.radiation.goal': 'Reach the target dose while keeping healthy organs under tolerance.',

  'howto.bite.title': 'B-ALL relapse — Blinatumomab (BiTE)',
  'howto.bite.why': 'Blinatumomab is a BiTE: it bridges a T-cell to a CD19+ blast so the T-cell kills it.',
  'howto.bite.action': 'Click a T-cell, then a CD19+ blast in range, to bridge them — one T-cell kills many.',
  'howto.bite.goal': 'Clear the blasts without triggering severe CRS.',

  'howto.tki.title': 'CML — Tyrosine kinase inhibitor',
  'howto.tki.why': 'A TKI plugs the ATP pocket of BCR-ABL, switching off the signal that drives CML.',
  'howto.tki.action': 'Click the pocket to seat the drug, re-seat it as it slips, and switch drugs if resistance appears.',
  'howto.tki.goal': 'Drive the blast burden down and hold it — even after the T315I mutation.',

  // B-ALL two-act bridge (RelapseRoom): CAR-T Act 1 → CD19+ relapse → switch decision → BiTE Act 2.
  'relapse.title': 'PATIENT ROOM 2 — RELAPSE',
  'relapse.subtitle': 'Milo’s B-ALL is back after CAR-T — read the marrow before you choose.',
  'relapse.cap1': 'Remission: a few CAR-T cells patrol an almost-empty marrow.',
  'relapse.cap2': 'Months on — the CAR-T cells didn’t persist, and fade away.',
  'relapse.cap3': 'The disease regrows — and the blasts still carry CD19 (cyan). Antigen RETAINED.',
  'relapse.milo1': '“The fevers stayed away for months, doctor… but I’ve gone all tired again. Mum says my counts slipped.”',
  'relapse.clin1':
    'Milo’s leukaemia has relapsed. But the marrow flow carries good news: the blasts still express CD19. This is loss of CAR-T persistence — not antigen escape. The target is still on the cell.',
  'relapse.milo2': '“So the hunter cells got tired… but the bad cells still wear the tag?”',
  'relapse.clin2': 'Exactly. So we hit the same CD19 a different way — a drug that grabs his own T-cells and the blast at once.',
  'relapse.prompt': 'CD19-POSITIVE relapse. What’s the next move?',
  'relapse.blina': 'Blinatumomab · CD19 BiTE',
  'relapse.cd22': 'Switch target → CD22',
  'relapse.trap':
    'Hold on — the relapse blasts still express CD19, so abandoning it isn’t warranted; the CD19-directed BiTE is the evidence-based move. (CD22 is for CD19-NEGATIVE relapse.)',
  'relapse.proceed': 'Proceed with blinatumomab →',
  'relapse.confirm': 'CD19 is retained — recruit Milo’s own T-cells against it.',
  'relapse.overnight': 'Overnight, Milo’s counts slipped. The morning marrow tells the story —',

  // HER2 two-act bridge (RebiopsyRoom): mAb Act 1 → days later, HER2-low rebiopsy → switch → ADC Act 2.
  'rebiopsy.title': 'PATIENT ROOM 1 — REBIOPSY',
  'rebiopsy.subtitle': 'Dana’s tumour regrew days after the antibody — read the rebiopsy before you choose.',
  'rebiopsy.cap1': 'After trastuzumab: the HER2-high bulk (bright) is clearing.',
  'rebiopsy.cap2': 'A bare antibody needs dense HER2 — it slides off the HER2-low clones.',
  'rebiopsy.cap3': 'Days later a nodule regrows — rebiopsy reads HER2-LOW (dim). Same tumour, less target.',
  'rebiopsy.dana1': '“You told me the first scan looked brighter — I saw it too. So why change the medicine now?”',
  'rebiopsy.clin1':
    'The antibody did its job — it cleared the cells carrying lots of HER2. But it regrew from clones that make only a little. The rebiopsy is HER2-low: the target’s still there, just too sparse for a bare antibody to grip.',
  'rebiopsy.dana2': '“So the new one’s stronger?”',
  'rebiopsy.clin2': 'Cleverer. Same HER2 homing — but it carries a chemo payload. It docks on the few HER2-high cells and the payload splashes onto the HER2-low neighbours too.',
  'rebiopsy.prompt': 'The rebiopsy is HER2-LOW. What now?',
  'rebiopsy.adc': 'Switch to T-DXd · ADC',
  'rebiopsy.keep': 'Keep pushing trastuzumab',
  'rebiopsy.trap':
    'A bare antibody needs dense HER2 to recruit the immune kill — it slides off HER2-low cells. Same target, wrong delivery: you need a payload that splashes onto them. That’s the ADC.',
  'rebiopsy.confirm': 'T-DXd it is — bind the HER2-high cells, and let the payload reach the HER2-low neighbours.',

  // Relapse RE-PRESENTATION at the Tumor Board (readmission beat before the bridge scene): a board
  // framing line, then the patient's worry — sells that they were discharged and have come back.
  'board.relapse.her2.l1': 'Next on the board — Dana R., readmitted. Six weeks out from the antibody, a new nodule turned up on her chest wall, and the rebiopsy’s changed.',
  'board.relapse.her2.l2': '“I thought we’d beaten it, doctor. You said the last scan looked clear…”',
  'board.relapse.bcell.l1': 'Next — Milo T., back on the ward. His counts crept up at home; his mum brought him straight in overnight.',
  'board.relapse.bcell.l2': '“The fever came back. You told me the fixed-up cells were winning…”',

  // Universal "leave this minigame early" hatch (corner button + Esc), wired into every room.
  'exit.button': '‹ Leave',
  'exit.title': 'Leave this case?',
  'exit.campaign': 'You can pick it up again from the ward — nothing’s saved yet.',
  'exit.practice': 'Leave the simulator and head back?',
  'exit.leave': 'Leave',
  'exit.stay': 'Stay',

  // Story arc — fire-once interludes that frame the campaign as three days on the ward, narrated by
  // the charge nurse. Triggered on completed-case COUNT (order-independent), so the copy never names a
  // specific patient. Kept warm and patient-centred; light flavour, not heavy narration.
  'story.nurse': 'Nurse Bea',

  // Day-1 cold-open: the bike ride in (Commute scene, plain narration over the painted exterior).
  'story.day1.title': 'Day One · morning',
  'story.commute.l1': 'The ride in is the quiet part of the day — no bleeps, no phones. Just the road, and the morning coming up.',
  'story.commute.l2': 'Past the park, the same dog-walkers; the baker heaving up his shutters. The town stretching awake while you turn the day’s cases over in your head.',
  'story.commute.l3': 'Every name on that board is someone who woke frightened this morning. The biology is the puzzle — but they’re the reason you pedal a little harder.',
  'story.commute.l5': 'A heron lifts off the water as you pass. A school bell somewhere; a bin lorry grumbling. The ordinary world, carrying on — the thing you’re really fighting for.',
  'story.commute.l6': 'You run the list one more time: the antibody cases, the ones on cell therapy, the two that have kept you up at night. A plan for each of them.',
  'story.commute.l4': 'By the time the hospital’s in view, your head’s clear. Park the bike, badge on — let’s see who’s on the board.',

  // Day-1 greeting: the charge nurse introduces herself in the lobby (replaces the generic intro on a
  // first playthrough; returning sessions keep the old walk-in narration).
  'story.day1.l1': 'Morning, doctor — good ride in? I’m Bea, the charge nurse. I’ll be your compass on the ward today.',
  'story.day1.l2': 'Eight on the board this morning. Read each one, match the treatment to the biology, and mind the ones that come back. Off you go — I’ll be right here.',
  'story.day1.idle': '“Board’s ready when you are, doctor — shout if you need anything.”',
  'story.day1.back': 'Morning again, doctor. The board’s much as you left it — go on through, the ward’s waiting.',

  // --- Ward-round day transitions: the day turns over (nightfall → dawn) once the day's work is done. ---
  'story.saved': 'Progress saved',
  'story.dusk.title': 'Dusk on the ward',
  'story.dusk.l1': 'That’s the round done. Lights low, families gone home — the good kind of quiet on the ward.',
  'story.dusk.l2': 'Go home, doctor. Sleep. The charts will keep till morning — I’ll page you if they don’t.',
  'story.dawn.title': 'Day {n} · morning',
  'story.dawn.l1': 'Kettle’s on, sun barely up. Fresh names on the board — and one or two from yesterday I’d look in on. Ready when you are.',
  'story.dawn.last': 'Last morning, doctor. One name left on the board — let’s finish what we started.',
  // Bedside "recovering" lines — a two-act patient the day after their first treatment, before it turns.
  'story.pending.her2': '“The first scan looked brighter — you saw it too, didn’t you? I’m just so tired again. They’ve sent off another biopsy…”',
  'story.pending.bcell': '“I feel okay! Honest. …The nurse keeps taking my blood, though. That means something’s wrong, doesn’t it?”',

  // After the 2nd case cleared — a breather partway through day one.
  'story.coffee1.title': 'Day One · a moment',
  'story.coffee1.l1': 'Two seen, two settled. Go on — five minutes and a bad machine coffee. You’ve earned both.',
  'story.coffee1.l2': 'Take the seat by the window, the one where you can still hear the monitors. We never quite clock off, do we?',

  // After the 3rd case — the ward at dusk, then a time-skip into the next morning.
  'story.day2.title': 'Day One · dusk',
  'story.day2.l1': 'That’s the round done. Lights low, families gone home, the good kind of quiet on the ward.',
  'story.day2.l2': 'Go home, doctor. Sleep. The charts will keep till morning — I’ll page you if they don’t.',
  'story.day2.l3': '…Morning. Kettle’s on, sun barely up. Fresh names on the board — ready when you are.',

  // After the 5th case — a breather partway through day two.
  'story.coffee2.title': 'Day Two · a moment',
  'story.coffee2.l1': 'Halfway through the second day. You’re finding the rhythm of the place now.',
  'story.coffee2.l2': 'Sit. Breathe. The tumours aren’t going anywhere in the next five minutes — and neither are we.',

  // After the 6th case — dusk on day two, then into the last morning.
  'story.day3.title': 'Day Two · dusk',
  'story.day3.l1': 'Two days down. Look at the board — more of it in the good column than when you started.',
  'story.day3.l2': 'Rest up. Tomorrow’s a short list — but they’re the tricky ones, the ones that fight back.',
  'story.day3.l3': '…Last morning. Two names left. Let’s finish what we started.',

  // After all 8 cases — the closing round.
  'story.epilogue.title': 'The ward · morning round',
  'story.epilogue.l1': 'That’s everyone. Eight patients, eight stories that didn’t end the way the textbooks feared.',
  'story.epilogue.l2': 'Some clones slipped the first drug — you switched, and switched again, and stayed ahead of them. That’s the whole job, really.',
  'story.epilogue.l3': 'Go on. Take the long way out, past the beds. They’re why we’re here.',
} satisfies Record<string, string>

// The canonical key set. t() and the other locale tables are typed against this.
export type I18nKey = keyof typeof en
