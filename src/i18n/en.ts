// English - the SOURCE OF TRUTH for every UI/educational string. Its keys define the canonical set;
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
  'common.musicOn': 'Music: on',
  'common.musicOff': 'Music: off',
  'common.sfxOn': 'SFX: on',
  'common.sfxOff': 'SFX: off',

  // title / load screen
  'intro.title': 'ONCO-WARD',
  'intro.tagline': 'Treat cancer with the mechanisms that actually work.',
  'intro.blurb':
    'Walk the ward, read each case, and match the therapy to the biology - \nthen stay ahead of the resistance as the tumor evolves.',
  'intro.continue': '▶ Continue',
  'intro.newGame': 'New Game',
  'intro.confirmWipe': 'Confirm - wipe save?',
  'intro.start': '▶ Start',
  'intro.controls': 'WASD / arrows to move  ·  E to interact  ·  a single-player oncology ward',
  'intro.credit': 'made by PFR  ·  {version}',

  // How-to-play card (shown before each minigame). Per room: title + why (mechanism) / do (action)
  // / goal (win). Authored EN-first; DE/FR/ES fall back to these until translated.
  'howto.header': 'How to play',
  'howto.begin': 'Begin ▸',
  'howto.help': '? Help',
  'howto.gotit': 'Got it ▸',
  'howto.labelWhy': 'Why',
  'howto.labelDo': 'Do',
  'howto.labelGoal': 'Goal',

  'howto.mab.title': 'HER2+ Breast - Trastuzumab (ADCC)',
  'howto.mab.why': 'Trastuzumab is an antibody that flags HER2 receptors so NK immune cells destroy the tumor cell.',
  'howto.mab.action': 'Move the antibody - drag it with the mouse, or fly it with the arrow keys - and dock onto each HER2 receptor.',
  'howto.mab.goal': 'Coat the receptors to bring in the immune kill.',

  'howto.adc.title': 'HER2+ Breast - T-DXd (antibody-drug conjugate)',
  'howto.adc.why': 'An antibody-drug conjugate carries a chemo payload to HER2, then leaks it to neighboring cells - the bystander effect.',
  'howto.adc.action': 'Deliver the ADC to HER2+ cells; the payload spills to nearby cells.',
  'howto.adc.goal': 'Clear the tumor, including antigen-low cells the payload reaches.',

  'howto.chemo.title': 'Colorectal - Cytotoxic chemotherapy',
  'howto.chemo.why': 'Cytotoxic chemo kills cells while they divide - during S-phase, when their DNA lights up.',
  'howto.chemo.action': 'Time your pulse to hit tumor cells while they glow in S-phase.',
  'howto.chemo.goal': 'Clear the tumor before marrow and gut toxicity max out.',

  'howto.rlt.title': 'Neuroendocrine - Lu-177 radioligand therapy',
  'howto.rlt.why': 'Radioligand therapy homes to SSTR2 receptors and irradiates the cell and its neighbors (crossfire).',
  'howto.rlt.action': 'Aim and fire the radioligand; line up crossfire to chain-clear clusters.',
  'howto.rlt.goal': 'Clear every wave while sparing the kidneys.',

  'howto.checkpoint.title': 'Melanoma - Checkpoint inhibitor',
  'howto.checkpoint.why': 'Checkpoint inhibitors release the brakes on T-cells so they attack the tumor.',
  'howto.checkpoint.action': 'Slash the PD-1 / CTLA-4 brakes to free the T-cells, then drop chemokines to herd the swarm onto the tumor.',
  'howto.checkpoint.goal': 'Clear every metastatic site before immune side-effects pile up.',

  'howto.cart.title': 'B-ALL - CAR-T cells',
  'howto.cart.why': 'CAR-T cells are engineered to recognize CD19 on the leukemia and multiply as they kill.',
  'howto.cart.action': 'Position the CAR-T cells and fire on the blasts. Firing sheds cytokines (CRS) - give tocilizumab, which blocks IL-6, before CRS climbs to a fatal storm.',
  'howto.cart.goal': 'Clear the blasts without letting CRS become a fatal storm. Tocilizumab is your brake on the cytokines.',
  // CAR-T CRS coaching (the "why tocilizumab" line beside the patient), escalating by grade
  'cart.crs.g1': 'Each CAR-T kill sheds cytokines (IL-6). Low for now - the patient is stable.',
  'cart.crs.g2': 'IL-6 climbing → fever. Give tocilizumab - it blocks IL-6 to calm the CRS.',
  'cart.crs.g3': 'Cytokines high. Give tocilizumab (anti-IL-6R) for the CRS, or hold fire to cool it.',
  'cart.crs.g4': 'Cytokine storm! Tocilizumab now - it treats the CRS by blocking IL-6, without disabling the CAR-T.',

  'howto.surgery.title': 'Sarcoma - Wide surgical resection',
  'howto.surgery.why': 'Surgery can cure by removing the whole tumor with a clean margin (R0).',
  'howto.surgery.action': 'Work the five steps: incise, ligate the feeding vessels, dissect the margin, excise, close.',
  'howto.surgery.goal': 'Get a clean R0 margin without heavy blood loss.',

  'howto.radiation.title': 'Pancreatic - Radiation therapy',
  'howto.radiation.why': 'Radiation cross-fires many weak beams that only add up to a lethal dose where they meet - the tumor.',
  'howto.radiation.action': 'Aim the beams to converge on the tumor while sparing kidney, bowel and cord.',
  'howto.radiation.goal': 'Reach the target dose while keeping healthy organs under tolerance.',

  'howto.bite.title': 'B-ALL relapse - Blinatumomab (BiTE)',
  'howto.bite.why': 'Blinatumomab is a BiTE: it bridges a T-cell to a CD19+ blast so the T-cell kills it.',
  'howto.bite.action': 'Click a T-cell, then a CD19+ blast in range, to bridge them - one T-cell kills many.',
  'howto.bite.goal': 'Clear the blasts without triggering severe CRS.',

  'howto.tki.title': 'CML - Tyrosine kinase inhibitor',
  'howto.tki.why': 'A TKI plugs the ATP pocket of BCR-ABL, switching off the signal that drives CML.',
  'howto.tki.action': 'Click the pocket to seat the drug and re-seat it as it slips. Set the DOSE (more control, but more toxicity) and SWITCH drugs each time resistance comes back.',
  'howto.tki.goal': 'Hold the blast burden down across three lines of therapy - without letting toxicity max out - to reach a durable remission.',

  'howto.sepsis.title': 'Febrile neutropenia - a golden-hour emergency',
  'howto.sepsis.why': 'After chemo the patient has almost no neutrophils, so an infection can race to septic shock. Empiric antibiotics within the hour are the one action that changes survival.',
  'howto.sepsis.action': 'Walk to a station, hold E to act. RECOGNISE first: draw cultures + lactate to gauge the shock, which unlocks the bundle. Then GIVE it: oxygen, antibiotics, fluids, and pressors if fluids will not hold the pressure.',
  'howto.sepsis.goal': 'Antibiotics FAST - the infection worsens every minute - then keep every vital steady while they take hold. It is the real Sepsis Six: take bloods, then give the bundle.',

  // B-ALL two-act bridge (RelapseRoom): CAR-T Act 1 → CD19+ relapse → switch decision → BiTE Act 2.
  'relapse.title': 'PATIENT ROOM 2 · RELAPSE',
  'relapse.subtitle': 'Months on, Milo’s B-ALL is back after CAR-T. Read the marrow before you choose.',
  'relapse.cap1': 'Remission: a few CAR-T cells patrol an almost-empty marrow.',
  'relapse.cap2': 'Months on, the CAR-T cells fail to persist and fade away.',
  'relapse.cap3': 'The disease regrows, and the blasts still carry CD19 (cyan). Antigen RETAINED.',
  'relapse.milo1': '“The fevers stayed away for months, doctor. But I’ve gone all tired again. Mom says my counts slipped.”',
  'relapse.clin1':
    'Milo’s leukemia has come back. But the marrow carries good news. The blasts still show CD19. The CAR-T cells just didn’t stick around long enough. The target is still sitting right there on the cell.',
  'relapse.milo2': '“So the hunter cells got tired, but the bad cells still wear the tag?”',
  'relapse.clin2': 'Exactly. So we go after the same CD19 a different way. A drug that grabs his own T-cells and the blast at the same time.',
  'relapse.prompt': 'CD19-POSITIVE relapse. What’s the next move?',
  'relapse.blina': 'Blinatumomab · CD19 BiTE',
  'relapse.cd22': 'Switch target → CD22',
  'relapse.trap':
    'Hold on. The relapse blasts still show CD19, so there’s no reason to abandon it. The CD19-directed BiTE is the evidence-based move. (CD22 is for CD19-negative relapse.)',
  'relapse.proceed': 'Proceed with blinatumomab →',
  'relapse.confirm': 'CD19 is retained. Recruit Milo’s own T-cells against it.',
  'relapse.overnight': 'Months into remission, Milo’s counts slip. The marrow tells the story.',
  'relapse.milo1b': '“Mom went quiet when the nurse read out my numbers. She only goes quiet when it’s bad. Is it bad?”',
  'relapse.clin1b': 'Here’s what matters, Milo. This isn’t the cancer outsmarting us. The hunter cells we sent in just didn’t stay on patrol, and that’s a problem we know how to fix.',
  'relapse.milo2b': '“Okay. But I don’t want the fever to come back. I really don’t.”',

  // HER2 two-act bridge (RebiopsyRoom): mAb Act 1 → days later, HER2-low rebiopsy → switch → ADC Act 2.
  'rebiopsy.title': 'PATIENT ROOM 1 · REBIOPSY',
  'rebiopsy.subtitle': 'Weeks on, Dana’s tumor has regrown despite the antibody. Read the rebiopsy before you choose.',
  'rebiopsy.cap1': 'After trastuzumab: the HER2-high bulk (bright) is clearing.',
  'rebiopsy.cap2': 'A bare antibody needs dense HER2. It slides off the HER2-low clones.',
  'rebiopsy.cap3': 'Weeks later, a nodule regrows. The rebiopsy reads HER2-LOW (dim). Same tumor, less target.',
  'rebiopsy.dana1': '“You told me the first scan looked brighter. I saw it too. So why change the medicine now?”',
  'rebiopsy.clin1':
    'The antibody did its job. It cleared the cells carrying lots of HER2. But the tumor regrew from clones that make only a little. The rebiopsy reads HER2-low. The target’s still there, just too sparse for a bare antibody to grip.',
  'rebiopsy.dana2': '“So the new one’s stronger?”',
  'rebiopsy.clin2': 'Cleverer. Same HER2 homing, but it carries a chemo payload. It docks on the few HER2-high cells, and the payload spills onto the HER2-low neighbors too.',
  'rebiopsy.prompt': 'The rebiopsy is HER2-LOW. What now?',
  'rebiopsy.adc': 'Switch to T-DXd · ADC',
  'rebiopsy.keep': 'Keep pushing trastuzumab',
  'rebiopsy.trap':
    'A bare antibody needs dense HER2 to recruit the immune kill, and it slides off HER2-low cells. Same target, wrong delivery. You need a payload that reaches them. That’s the ADC.',
  'rebiopsy.confirm': 'T-DXd it is. Bind the HER2-high cells, and let the payload reach the HER2-low neighbors.',
  'rebiopsy.dayslater': 'Two weeks on. The mass that had been melting away has thrown up a new nodule, and the rebiopsy needle goes back in.',
  'rebiopsy.dana1b': '“I’d finally let myself believe it was working. And now you’re telling me it found a way round already?”',
  'rebiopsy.clin1b': 'Not the whole tumor, Dana. Just a stubborn pocket that stopped showing much HER2. This isn’t the cancer beating the idea. This particular drug just needs a denser target than these cells give it now.',
  'rebiopsy.dana2b': '“Two kids at home, doctor. Whatever gives me the best shot. Let’s do it.”',

  // Relapse RE-PRESENTATION at the Tumor Board (readmission beat before the bridge scene): a board
  // framing line, then the patient's worry - sells that they were discharged and have come back.
  'board.relapse.her2.l1': 'Next on the board is Dana R., readmitted. Six weeks out from the antibody, a new nodule turned up on her chest wall, and the rebiopsy has changed.',
  'board.relapse.her2.l2': '“I thought we’d beaten it, doctor. You said the last scan looked clear…”',
  'board.relapse.bcell.l1': 'Next is Milo T., back on the ward. His counts crept up at home, and his mom brought him straight in overnight.',
  'board.relapse.bcell.l2': '“The fever came back. You told me the fixed-up cells were winning…”',

  // Universal "leave this minigame early" hatch (corner button + Esc), wired into every room.
  'exit.button': '‹ Leave',
  'exit.title': 'Leave this case?',
  'exit.campaign': 'You can pick it up again from the ward. Nothing’s saved yet.',
  'exit.practice': 'Leave the simulator and head back?',
  'exit.leave': 'Leave',
  'exit.stay': 'Stay',

  // Story arc - fire-once interludes that frame the campaign as three days on the ward, narrated by
  // the charge nurse. Triggered on completed-case COUNT (order-independent), so the copy never names a
  // specific patient. Kept warm and patient-centered; light flavor, not heavy narration.
  'story.nurse': 'Nurse Bea',
  'story.you': 'You', // speaker label for the player/doctor's own spoken lines (kept faceless)

  // Day-1 cold-open: the bike ride in (Commute scene, plain narration over the painted exterior).
  'story.day1.title': 'Day One · morning',
  'story.commute.l1': 'The ride in is the quiet part of the day. No bleeps, no phones. Just you and the road.',
  'story.commute.l2': 'Past the park, the same dog-walkers. The tempting smell of fresh bread wafting over from the bakery. The town is waking up around you while you mentally prepare for today’s cases.',
  'story.commute.l3': 'Every name on that board is someone who woke up frightened this morning. They’re the reason you pedal a bit harder. The biology is the puzzle you need to solve.',
  'story.commute.l5': 'A heron lifts off the water as you pass. A school bell somewhere, a garbage truck grumbling. The ordinary world getting on with itself. That’s the thing you’re really fighting for.',
  'story.commute.l6': 'You run the list one more time. The antibody cases, the ones on cell therapy, the two that have kept you up at night. A plan for each of them.',
  'story.commute.l4': 'By the time the hospital comes into view your head is clear. Park the bike, badge in. Let’s see who’s on the board.',

  // Day-1 greeting: the charge nurse introduces herself in the lobby (replaces the generic intro on a
  // first playthrough; returning sessions keep the old walk-in narration).
  'story.day1.l1': 'Morning, doctor. Good ride in? I’m Bea, the charge nurse. I’ll be your compass on the ward today.',
  'story.day1.l2': 'Three fresh on the board this morning. Read each one, match the treatment to the biology, and keep an eye on the ones that come back. More names come up over the next few days. Off you go. I’ll be right here.',
  'story.day1.controls': 'And since it’s your first day here - the arrow keys or WASD walk you around, and E talks to someone or opens the door in front of you. You’ll have it in no time.',
  'story.day1.idle': '“Board’s ready when you are, doctor. Just holler if you need anything.”',
  'story.day1.back': 'Morning again, doctor. The board’s much as you left it. Go on through, the ward’s waiting.',

  // --- Ward-round day transitions: the day turns over (nightfall → dawn) once the day's work is done. ---
  'story.saved': 'Progress saved',
  'story.libraryNew': '✦ New material unlocked in the Library',
  'story.researchNudge': '◆ New on the ward - read up in the Library before you treat',
  // Mid-shift breather in the break room (one-time). Placeholder lines - the user will rewrite Bea/solo voice.
  'story.break.eyebrow': 'MID-SHIFT',
  'story.break.title': 'A minute in the break room',
  'story.break.l1': 'Just a minute off your feet. Tea’s hot, the pager’s quiet. Then back to it.',
  // Bea initiates the mid-shift breather on the ward, so it doesn't arrive out of nowhere.
  'story.break.bea': 'You’ve been on your feet since the handover, doctor. Five minutes in the break room - the ward will keep, and I’ll shout if it doesn’t. Go on.',
  'story.dusk.title': 'Dusk on the ward',
  // Said on the ward when Bea comes to collect the doctor at the end of the day (the walk to the break room).
  'story.dusk.fetch': 'That’s them all settled for the night, doctor. Leave the notes where they are. Come on through to the break room with me.',
  // Said over tea in the break room. Two distinct beats: sit/rest, then a warm goodnight (no overlap).
  // Generic fallback; the day-specific pairs below are preferred so the goodnight isn't identical each night.
  // Day-end goodnights - a plain nightfall now (the break room is a mid-shift beat), so no tea/chair here.
  'story.dusk.l1': 'That’s the ward settled for the night, doctor. You did right by that lot today.',
  'story.dusk.l2': 'Get yourself home and sleep. The night team have the ward, and I’ll call you if it comes to it.',
  // Day-varied goodnights, keyed on the morning you wake into (d2 = end of day one, etc.).
  'story.dusk.d2.l1': 'First proper day, and every bed on it settled for the night. That’s not nothing, doctor.',
  'story.dusk.d2.l2': 'Off home with you now - the night team have the ward, and I’ll ring you if it comes to it.',
  'story.dusk.d3.l1': 'A couple of them turned a corner today. You held the line, and they felt it.',
  'story.dusk.d3.l2': 'Get some sleep. The ones still on your mind will keep till morning, and so will I.',
  'story.dusk.d4.l1': 'You’ve got that faraway look you get when the hard ones are on your mind.',
  'story.dusk.d4.l2': 'Nearly through the week. Home, doctor - a tired head helps nobody. I’ll hold the fort tonight.',
  // Charge nurse's send-off when the LAST case is cleared, just before the ride home (avoids the abrupt cut).
  'story.sendoff.l1': 'That’s the last of them, doctor. Every bed on this ward settled - every one of them going home. Twenty years I’ve done this. Some days it doesn’t go like this. Today it did.',
  'story.sendoff.l2': 'Go on, now. Get your bike, get some air - you’ve earned the ride home. I’ll see the ward’s tucked in.',
  // The sepsis night. Corridor lead-in (the doctor's own voice, faceless) before she slips out the fire exit
  // onto the terrace; then Bea's reflection over the resus once she's back, in place of the usual goodnight.
  'story.sepsis.corridor1': 'Charts signed. The ward’s finally quiet. I need a minute of air before I fall over.',
  'story.sepsis.corridor2': 'The fire door at the end of the hall opens onto the terrace. Just a minute up there. Then home.',
  'story.sepsis.reflect1': 'You handled that well, doctor. Cultures drawn and broad-spectrum antibiotics in within the hour - that’s exactly the drill for a neutropenic fever. Arun’s stable, and his temperature is already turning.',
  'story.sepsis.reflect2': 'Hard way to end a shift, mind. Sit a moment, then get yourself home - the night team have him, and I’ll ring you the second anything changes.',
  // Only the morning CARD is shown at dawn now (no spoken line); the day's first words come from the
  // charge nurse back in the lobby (story.day1.back), so the transition doesn't double the greeting.
  'story.dawn.title': 'Day {n} · morning',

  // --- Milo's mom: a family-member cutscene. She walks up to the doctor on the ward.
  // Beat 1 (pre) catches you just before Milo's first treatment; beat 2 (post) after he's cured.
  // The "bad cells lost" line calls back to Milo's own win line. Doctor's replies stay faceless (NO_PORTRAIT).
  'story.mum.name': 'Milo’s mom',
  'story.mum.pre1': 'Doctor - sorry, do you have a second? I’m Milo’s mom. They said you’re the one taking him in today. The one who fixes up his own blood cells to go after it.',
  'story.mum.pre2': 'He’s nine. He still sleeps with the hall light on. I won’t fall apart on you, I promise - I just need you to be straight with me. Is this going to work?',
  'story.mum.predoc': 'I won’t dress it up for you. It’s a serious illness, and I won’t promise you a number. But it’s a good plan, aimed right at his leukemia, and I’ll look after him like he’s my own. Go and sit with him - I’ll come and find you the moment there’s anything to tell.',
  'story.mum.post1': 'The nurse told me his counts came back clean. I made her say it twice. He’s sitting up in bed asking for fries and he won’t stop talking.',
  'story.mum.post2': 'I don’t have the words, doctor. You gave me my boy back. He made me promise to tell you - the bad cells lost.',
  'story.mum.postdoc': 'He did the hard part, honestly. Go on in - he’s asking for you.',

  // Bedside "recovering" lines - a two-act patient the day after their first treatment, before it turns.
  'story.pending.her2': '“The first scan looked brighter. You saw it too, didn’t you? I’m just so tired again. They’ve sent off another biopsy…”',
  'story.pending.bcell': '“I feel okay! Honest. The nurse keeps taking my blood, though. That means something’s wrong, doesn’t it?”',

  // After the 2nd case cleared - a breather partway through day one.
  'story.coffee1.title': 'Day One · a moment',
  'story.coffee1.l1': 'Two seen, two settled. Go on - five minutes and a bad machine coffee. You’ve earned both.',
  'story.coffee1.l2': 'Take the seat by the window, the one where you can still hear the monitors. We never quite clock out, do we?',

  // After the 3rd case - the ward at dusk, then a time-skip into the next morning.
  'story.day2.title': 'Day One · dusk',
  'story.day2.l1': 'That’s the round done. Lights low, families gone home, the good kind of quiet on the ward.',
  'story.day2.l2': 'Go home, doctor. Sleep. The charts will keep till morning - I’ll page you if they don’t.',
  'story.day2.l3': '…Morning. Kettle’s on, sun barely up. Fresh names on the board - ready when you are.',

  // After the 5th case - a breather partway through day two.
  'story.coffee2.title': 'Day Two · a moment',
  'story.coffee2.l1': 'Halfway through the second day. You’re finding the rhythm of the place now.',
  'story.coffee2.l2': 'Sit. Breathe. The tumors aren’t going anywhere in the next five minutes - and neither are we.',

  // After the 6th case - dusk on day two, then into the last morning.
  'story.day3.title': 'Day Two · dusk',
  'story.day3.l1': 'Two days down. Look at the board - more of it in the good column than when you started.',
  'story.day3.l2': 'Rest up. Tomorrow’s a short list - but they’re the tricky ones, the ones that fight back.',
  'story.day3.l3': '…Last morning. Two names left. Let’s finish what we started.',

  // After all 8 cases - the closing round.
  'story.epilogue.title': 'The ward · morning round',
  'story.epilogue.l1': 'That’s everyone. Eight patients, and every one of them is going home.',
  'story.epilogue.l2': 'Some of the cancers slipped past the first drug. You changed the treatment and kept up with them. That’s the job.',
  'story.epilogue.l3': 'Go on. Take the long way out, past the beds. They’re why we’re here.',
  // The ride home - the ending. The doctor's reflective outgoing narration over a dusk version of the
  // Day-1 bike ride, then the campaign summary. Bookends 'story.commute.*' (the ride in).
  'story.home.title': 'The ride home',
  'story.home.l1': 'Last patient signed off. Badge back in the tray, the ward handed over to the night team. Same road home, going the other way this time.',
  'story.home.l2': 'Everyone on the board made it. That isn’t how it always goes, and you’ve done this long enough to know it. Tonight it went well.',
  'story.home.l3': 'None of them held still. Every time a tumor changed you changed the treatment to match, and this time you kept up.',
  'story.home.l4': 'The light is going down over the hills. There will be new names in the morning. For now you just ride.',

  // ── Diagnostic Quiz (a Library station): an immediate-feedback, multiple-choice quiz that tests the
  // diagnostic reasoning the eight campaign cases teach. The structure lives in data/quiz.ts; every
  // player-facing string is keyed here. Content is drafted from the real case teaching points - an
  // oncologist should recognize every call. Option order is randomized at render time.
  'quiz.station.title': 'Diagnostic Quiz',
  'quiz.station.sub': 'test your reasoning',
  'quiz.station.head': 'DIAGNOSTIC QUIZ - match the therapy to the biology',
  'quiz.station.count': '{n} questions',

  'quiz.progress': 'Question {n} of {total}',
  'quiz.scoreRunning': 'Score: {score}',
  'quiz.clueLabel': 'KEY CLUE',
  'quiz.badgeCorrect': '✓ Correct',
  'quiz.badgeWrong': '✗ Not quite',
  'quiz.next': 'Next question ▸',
  'quiz.seeResults': 'See results ▸',
  'quiz.retry': '↻ Retry quiz',

  'quiz.resultsHead': 'QUIZ COMPLETE',
  'quiz.resultsScore': 'You scored {score} / {total}',
  'quiz.resultPerfect': 'Flawless - a practicing oncologist would nod along.',
  'quiz.resultGood': 'Strong work - the core diagnostic reasoning is there.',
  'quiz.resultOkay': 'A solid start - revisit the cases on the ward and try again.',

  // Q1 - HER2 IHC 3+ → trastuzumab
  'quiz.q1.stem': 'A breast tumor is tested for HER2. The pathologist reports strong, complete membranous staining, scored 3+.',
  'quiz.q1.clue': 'HER2 immunohistochemistry 3+ - a strong, complete membrane stain.',
  'quiz.q1.o1': 'Trastuzumab, an anti-HER2 antibody',
  'quiz.q1.o2': 'Imatinib, a BCR-ABL inhibitor',
  'quiz.q1.o3': 'A checkpoint inhibitor',
  'quiz.q1.o4': 'Lu-177-DOTATATE radioligand therapy',
  'quiz.q1.explain': 'A HER2 3+ score means the target is abundant and specific, so an anti-HER2 antibody such as trastuzumab can flag the cells for immune (ADCC) killing.',

  // Q2 - HER2-low relapse → antibody-drug conjugate (T-DXd)
  'quiz.q2.stem': 'After an initial response to trastuzumab, the breast tumor regrows. The rebiopsy now reads HER2-low.',
  'quiz.q2.clue': 'The rebiopsy is HER2-low - the same tumor, but far less target on each cell.',
  'quiz.q2.o1': 'Switch to a HER2 antibody-drug conjugate such as T-DXd',
  'quiz.q2.o2': 'Push the bare antibody at a higher dose',
  'quiz.q2.o3': 'Stop all HER2-directed therapy',
  'quiz.q2.o4': 'Add an anti-EGFR antibody',
  'quiz.q2.explain': 'A bare antibody needs dense HER2 to recruit the immune kill and slides off HER2-low cells. An antibody-drug conjugate delivers a payload that also splashes onto HER2-low neighbors - the bystander effect.',

  // Q3 - CD19-positive B-ALL relapse after CAR-T → blinatumomab (CD19 BiTE); CD22 only if CD19-negative
  'quiz.q3.stem': 'A child with B-ALL relapses after CD19 CAR-T therapy. Flow cytometry shows the relapsed blasts still carry CD19.',
  'quiz.q3.clue': 'The relapsed blasts remain CD19-positive - the target is still on the cell.',
  'quiz.q3.o1': 'Blinatumomab, a CD19 BiTE',
  'quiz.q3.o2': 'Switch the target to CD22',
  'quiz.q3.o3': 'Repeat the identical CAR-T and expect it to persist',
  'quiz.q3.o4': 'An anti-HER2 antibody',
  'quiz.q3.explain': 'CD19 is retained, so stay CD19-directed - a CD19 BiTE (blinatumomab) bridges a T-cell to each blast. CD22-directed therapy is reserved for CD19-negative relapse.',

  // Q4 - immunogenic melanoma → checkpoint inhibitor first-line
  'quiz.q4.stem': 'A melanoma is profiled before treatment. It carries a high tumor mutational burden and expresses PD-L1.',
  'quiz.q4.clue': 'High tumor mutational burden plus PD-L1 - a highly immunogenic tumor.',
  'quiz.q4.o1': 'A checkpoint inhibitor, releasing the T-cell brakes',
  'quiz.q4.o2': 'A BCR-ABL tyrosine-kinase inhibitor',
  'quiz.q4.o3': 'Lu-177-DOTATATE radioligand therapy',
  'quiz.q4.o4': 'An anti-HER2 antibody',
  'quiz.q4.explain': 'A high mutational burden and PD-L1 make the tumor visible to the immune system, so first-line is checkpoint blockade - freeing the patient’s own T-cells rather than delivering a drug that kills the cell directly.',

  // Q5 - BRAF V600E melanoma → BRAF + MEK inhibitors
  'quiz.q5.stem': 'The same melanoma is also found to carry a BRAF V600E mutation.',
  'quiz.q5.clue': 'BRAF V600E - a MAPK growth switch locked in the on state.',
  'quiz.q5.o1': 'Combined BRAF and MEK inhibitors',
  'quiz.q5.o2': 'A BCR-ABL tyrosine-kinase inhibitor',
  'quiz.q5.o3': 'An anti-CD19 CAR-T',
  'quiz.q5.o4': 'An SSTR2 radioligand',
  'quiz.q5.explain': 'V600E jams the MAPK cascade on. Blocking BRAF together with MEK downstream switches the signal off, and the paired MEK inhibitor also curbs resistance.',

  // Q6 - dMMR / MSI-high predicts checkpoint-inhibitor benefit
  'quiz.q6.stem': 'Across many tumor types, one biomarker strongly predicts benefit from a checkpoint inhibitor.',
  'quiz.q6.clue': 'Which feature flags a tumor as likely to respond to immunotherapy?',
  'quiz.q6.o1': 'Mismatch-repair deficiency (MSI-high)',
  'quiz.q6.o2': 'A KRAS G12 mutation',
  'quiz.q6.o3': 'HER2 amplification',
  'quiz.q6.o4': 'A BCR-ABL1 fusion',
  'quiz.q6.explain': 'Mismatch-repair-deficient (MSI-high) tumors accumulate many mutations, which makes them immunogenic and responsive to checkpoint blockade - unlike a mismatch-repair-proficient (MSS) tumor.',

  // Q7 - KRAS-mutant, MSS colon cancer → cytotoxic chemotherapy backbone
  'quiz.q7.stem': 'A colon adenocarcinoma is profiled: KRAS-mutant, BRAF wild-type, and mismatch-repair proficient (MSS).',
  'quiz.q7.clue': 'KRAS-mutant and MSS - the targeted and immune doors are both closed.',
  'quiz.q7.o1': 'A cytotoxic chemotherapy backbone such as FOLFOX',
  'quiz.q7.o2': 'An anti-EGFR antibody',
  'quiz.q7.o3': 'A checkpoint inhibitor',
  'quiz.q7.o4': 'A HER2 antibody-drug conjugate',
  'quiz.q7.explain': 'A KRAS mutation acts downstream of EGFR, so anti-EGFR antibodies cannot help; MSS predicts a checkpoint inhibitor will not work either. That leaves cytotoxic chemotherapy to do the heavy lifting.',

  // Q8 - SSTR2-avid NET on Ga-68-DOTATATE → Lu-177-DOTATATE (theranostics)
  'quiz.q8.stem': 'A well-differentiated neuroendocrine tumor lights up intensely on a Ga-68-DOTATATE PET scan.',
  'quiz.q8.clue': 'Intense SSTR2 uptake on Ga-68-DOTATATE - the receptor is confirmed on the tumor.',
  'quiz.q8.o1': 'Lu-177-DOTATATE radioligand therapy',
  'quiz.q8.o2': 'The imaging avidity rules out any targeted treatment',
  'quiz.q8.o3': 'An anti-HER2 antibody',
  'quiz.q8.o4': 'BRAF and MEK inhibitors',
  'quiz.q8.explain': 'This is theranostics: image the SSTR2 target with Ga-68, then treat the very same target with Lu-177-DOTATATE, whose beta particles also crossfire nearby cells. The kidneys are the dose-limiting organ.',

  // Q9 - curative sarcoma surgery = R0, clear margins
  'quiz.q9.stem': 'A localized, high-grade soft-tissue sarcoma is taken to the operating room for curative-intent surgery.',
  'quiz.q9.clue': 'What defines an adequate cancer resection?',
  'quiz.q9.o1': 'An R0 resection - microscopically clear margins',
  'quiz.q9.o2': 'An R1 resection - tumor cells at the inked edge',
  'quiz.q9.o3': 'Debulking that deliberately leaves visible tumor',
  'quiz.q9.o4': 'A repeat biopsy only',
  'quiz.q9.explain': 'R0 means the whole tumor is removed inside a cuff of normal tissue with clear margins. A positive margin (R1, ink on tumor) is the strongest driver of local recurrence.',

  // Q10 - SMA-encased pancreatic cancer = locally advanced, unresectable → radiation
  'quiz.q10.stem': 'A pancreatic-head cancer is staged on a pancreatic-protocol CT. The tumor encases the superior mesenteric artery by more than 180 degrees.',
  'quiz.q10.clue': 'The tumor wraps a major artery (the SMA) - locally advanced disease.',
  'quiz.q10.o1': 'Chemoradiation, because the tumor is unresectable',
  'quiz.q10.o2': 'An immediate curative Whipple resection',
  'quiz.q10.o3': 'A checkpoint inhibitor alone',
  'quiz.q10.o4': 'No treatment is needed',
  'quiz.q10.explain': 'Arterial encasement makes the tumor locally advanced and unresectable - surgery cannot achieve a clear margin. Radiation leads, cross-firing beams onto the tumor while sparing the kidney, bowel, and cord.',

  // Q11 - BCR-ABL1-driven CML → tyrosine-kinase inhibitor
  'quiz.q11.stem': 'A patient with chronic myeloid leukemia carries the BCR-ABL1 fusion created by the Philadelphia chromosome.',
  'quiz.q11.clue': 'BCR-ABL1 is a single, constitutively active tyrosine kinase driving the disease.',
  'quiz.q11.o1': 'A tyrosine-kinase inhibitor such as imatinib',
  'quiz.q11.o2': 'A checkpoint inhibitor',
  'quiz.q11.o3': 'Radioligand therapy',
  'quiz.q11.o4': 'Wide surgical resection',
  'quiz.q11.explain': 'One always-on kinase drives the whole leukemia, which makes it the ideal target - a tyrosine-kinase inhibitor plugs its ATP pocket and switches the signal off.',

  // Q12 - T315I gatekeeper mutation → ponatinib or asciminib
  'quiz.q12.stem': 'On a first-generation TKI, the CML acquires a T315I gatekeeper mutation and the BCR-ABL1 transcript climbs again.',
  'quiz.q12.clue': 'The T315I gatekeeper mutation resists imatinib and the standard 2nd-generation ATP-site TKIs.',
  'quiz.q12.o1': 'Ponatinib or asciminib',
  'quiz.q12.o2': 'Imatinib',
  'quiz.q12.o3': 'Nilotinib',
  'quiz.q12.o4': 'Dasatinib',
  'quiz.q12.explain': 'T315I blocks the ATP-pocket TKIs. Ponatinib reaches past the gatekeeper, and asciminib binds the separate allosteric (myristoyl) pocket, so both stay active against T315I.',

  // Febrile-neutropenic sepsis emergency (SepsisRoom) - golden-hour supportive-care minigame
  'sepsis.title': 'WARD · 3 AM - FEBRILE NEUTROPENIA',
  'sepsis.subtitle': 'Arun is neutropenic after his chemotherapy and has spiked a fever overnight. Recognize sepsis and stabilize him before the golden hour runs out.',
  'sepsis.patientName': 'Arun P., 58',
  // clock strip
  'sepsis.goldenHour': 'GOLDEN HOUR',
  'sepsis.ghHint': 'antibiotics due within 60 minutes',
  'sepsis.minLabel': 'MIN {min} / 60',
  'sepsis.abxStatus': 'ANTIBIOTICS',
  'sepsis.abxNotGiven': 'NOT GIVEN',
  'sepsis.abxGivenAt': 'GIVEN · {min} min',
  'sepsis.pastHour': 'PAST THE GOLDEN HOUR',
  // vitals
  'sepsis.vitalsTitle': 'VITALS',
  'sepsis.vTemp': 'Temperature',
  'sepsis.vHr': 'Heart rate',
  'sepsis.vBp': 'Systolic BP',
  'sepsis.vSpo2': 'Oxygen sats',
  // right-hand workup readout
  'sepsis.statusTitle': 'SEPSIS WORKUP',
  'sepsis.shockRisk': 'Shock risk',
  'sepsis.lactateLabel': 'Lactate',
  'sepsis.lactatePending': 'draw bloods',
  'sepsis.lactateVal': '{val} mmol/L',
  'sepsis.abxTimeLabel': 'Antibiotic time',
  'sepsis.abxTimeVal': '{min} min',
  // action buttons
  'sepsis.actCultures': 'Blood cultures',
  'sepsis.actAbx': 'IV antibiotics',
  'sepsis.actFluids': 'IV fluids',
  'sepsis.actOxygen': 'Oxygen',
  'sepsis.actLabs': 'Reassess / lactate',
  'sepsis.actEscalate': 'Escalate + pressors',
  'sepsis.doneCultures': 'Cultures ✓',
  'sepsis.doneAbx': 'Antibiotics ✓',
  'sepsis.doneOxygen': 'Oxygen · L{lvl}',
  'sepsis.doneLabs': 'Bloods ✓',
  'sepsis.doneEscalate': 'ICU + pressors ✓',
  'sepsis.fluidsCount': 'IV fluids ×{n}',
  // one-pair-of-hands task strip
  'sepsis.taskDoing': 'DOING',
  'sepsis.taskIdle': 'ready - pick the next priority',
  'sepsis.taskBusy': 'One thing at a time - your hands are full',
  // action toasts
  'sepsis.flashCultures': 'Cultures sent',
  'sepsis.flashAbx': 'Empiric antibiotics running',
  'sepsis.flashFluids': 'Fluid bolus in',
  'sepsis.flashOxygen': 'Oxygen up',
  'sepsis.flashLabs': 'Bloods away · lactate {val}',
  'sepsis.flashEscalate': 'Senior + ICU · pressors up',
  'sepsis.flashOverload': 'Fluid overload - his sats are falling',
  'sepsis.flashPressorsEarly': 'Try fluids first - is he fluid-responsive?',
  'sepsis.flashReassess': 'Reassess: {read}',
  // deterioration events
  'sepsis.evDesat': 'DESATURATING - turn the oxygen up',
  'sepsis.evHypo': 'PRESSURE DROPPING - give fluids',
  'sepsis.evCaught': 'Caught it ✓',
  'sepsis.evRigor': 'RIGORS - fever spiking; antibiotics break it',
  // triage interaction hints
  'sepsis.pAct': 'E  ·  {item}',
  'sepsis.pHold': 'hold E  ·  {item}',
  'sepsis.pDone': 'done',
  'sepsis.pLockFluids': 'give fluids first',
  'sepsis.pCultFirst': 'draw cultures first',
  'sepsis.pAssess': 'assess him first',
  'sepsis.pShock': 'SEPTIC SHOCK  ·  lactate {v}',
  'sepsis.pSepsis': 'SEPSIS  ·  lactate {v}',
  'sepsis.takeHdr': 'TAKE - recognise',
  'sepsis.giveHdr': 'GIVE - resuscitate',
  'sepsis.pAbxWait': 'ANTIBIOTICS not given  ·  {min} min',
  'sepsis.pAbxDone': 'antibiotics in at {min} min  ✓',
  'sepsis.pEdema': 'lungs wetting up  ·  ease off the fluids, start pressors',
  'sepsis.pLac': 'Lac {v}',
  // frantic-bedside interaction hints
  'sepsis.moveHint': 'Move to a station and work it',
  'sepsis.actHint': '{verb}  ·  {item}',
  'sepsis.verbTap': 'E to step up',
  'sepsis.verbHold': 'hold E to draw',
  'sepsis.verbStop': 'E to start, E again to STOP in the green',
  'sepsis.verbBalance': 'E to raise the rate; hold BP in the band',
  'sepsis.verbSteady': 'hold E + steer A/D to keep it in the vein',
  'sepsis.verbSequence': 'E to spike, then hold E to prime',
  'sepsis.interrupted': 'let go too soon',
  'sepsis.busyNudge': 'already done',
  // micro-action captions shown over the doctor while she works
  'sepsis.mStop': 'STOP in the green',
  'sepsis.mBalance': 'hold BP in the band',
  'sepsis.mSteady': 'keep it in the vein',
  'sepsis.mSpike': 'E: spike the bag',
  'sepsis.mPrime': 'hold E: prime the line',
  'sepsis.mDraw': 'drawing…',
  // Sepsis Six checklist (the win needs the whole bundle, not just stable vitals)
  'sepsis.sixTitle': 'SEPSIS SIX',
  'sepsis.sixCultures': 'Blood cultures',
  'sepsis.sixLactate': 'Serum lactate',
  'sepsis.sixAbx': 'IV antibiotics',
  'sepsis.sixFluids': 'IV fluids',
  'sepsis.sixOxygen': 'Oxygen',
  'sepsis.sixPressors': 'Pressors (if refractory)',
  // reassessment reads (what to do next)
  'sepsis.readAbx': 'antibiotics still not running - top priority',
  'sepsis.readBp': 'pressure low - fluids first, then pressors if refractory',
  'sepsis.readSpo2': 'sats low - turn the oxygen up',
  'sepsis.readTemp': 'fever still climbing - antibiotics are what break it',
  'sepsis.readOk': 'trending the right way - hold your course',
  'sepsis.hint': 'You have one pair of hands - actions take time. Antibiotics within the hour are the priority; do not wait for cultures.',
  // win
  'sepsis.winTag': 'HANDOVER NOTE',
  'sepsis.winTitle': 'Septic shock averted',
  'sepsis.winBody':
    'You ran the full Sepsis Six and empiric broad-spectrum antibiotics reached Arun at {min} min - inside the golden hour. Cultures before antibiotics, lactate to read the perfusion, fluids titrated (not poured) and then pressors when the pressure would not hold on fluids alone, oxygen for the sats. In febrile neutropenia the first antibiotic dose within 60 minutes is the single action that changes survival - but none of the bundle may delay that dose.',
  'sepsis.flashWin': 'Sepsis: antibiotics in at {min} min - shock averted. ✓',
  // lose
  'sepsis.loseTitle': 'Septic shock',
  'sepsis.loseNoAbx':
    'Arun tipped into septic shock and the antibiotics never went up - his {vital} crossed the line. Febrile neutropenia is an emergency: give empiric broad-spectrum IV antibiotics within the hour, before imaging and before culture results. Take cultures first only if it does not delay the dose.',
  'sepsis.loseLate':
    'Arun tipped into septic shock. Antibiotics did not reach him until {min} min, and by then his {vital} had crossed into shock. Recognize febrile neutropenia early and give empiric antibiotics fast - the clock is the enemy.',
  'sepsis.retry': '↻ Retry',
  'sepsis.flashLose': 'Sepsis: the patient went into shock - antibiotics needed to be first and faster.',

  // Ward-round-complete recap (WardRound scene) - the finale roster of every patient treated
  'recap.title': 'WARD ROUND COMPLETE',
  'recap.subtitle': 'Nine patients. Every one of them, going home.',
  'recap.discharged': 'Discharged',
  'recap.continue': 'Continue →',
  // a short, patient-specific "going home to..." line for each case
  'recap.home.her2_breast': 'Home to her family.',
  'recap.home.bcell_all': 'Back to school in the spring.',
  'recap.home.melanoma_checkpoint': 'Back out on the trails.',
  'recap.home.crc_hcc': 'Back in his kitchen.',
  'recap.home.nen_sstr': 'Home to her garden.',
  'recap.home.sarcoma_surgery': 'Back to the dance studio.',
  'recap.home.pancreatic_rt': 'Home, and steady for now.',
  'recap.home.cml_tki': 'Home to his quiet routine.',
  'recap.home.lymphoma_bite': 'Home, back to her essays.',

  // Nightshift terrace - an on-rails contemplative beat that hands into the sepsis emergency
  'terrace.l1': 'The small hours. The ward has finally gone quiet.',
  'terrace.l2': 'You slip out onto the terrace. Cold air, and the whole sky open above you.',
  'terrace.l3': 'Past the rail, the town keeps a few lights burning.',
  'terrace.l4': 'A minute to yourself. Just breathe.',
  'terrace.page1': 'Your pager breaks the quiet.',
  'terrace.page2': 'Bed 4 - Arun. Temp 39.8 and climbing, heart racing. Febrile, and neutropenic.',
  'terrace.page3': 'No time to think. Go.',
  'terrace.close1': 'Outside again. The sky has gone gray at its edges.',
  'terrace.close2': 'The antibiotics are running. He held on.',
  'terrace.close3': 'Dawn soon. You did the job.',

  // Staff canteen - a colleague coffee beat with Dr. Okafor (both on-screen, so lines run bare).
  'cantina.set': 'The cafeteria is near empty this time of day. Trays clatter somewhere; the coffee machine sighs. For a few minutes, nobody needs anything.',
  'cantina.l1': 'There you are. Sit before you fall down - I got you the passable coffee, not the truly terrible one.',
  'cantina.l2': 'That obvious?',
  'cantina.l3': 'You have the look. Still up on the ward in your head.',
  'cantina.l4': 'One of yours was asking after you, by the way - the little one, all the questions. You are on his fridge now, apparently.',
  'cantina.l5': 'Whatever is on the board will keep for one cup. Drink. The work is better for a doctor who remembered to breathe.',
  'cantina.close': 'The coffee is, as promised, passable. It helps more than it has any right to.',

  // One-time mid-shift nudge (fires the first time you reach the far ward with real work behind you):
  // the doctor's own fatigue surfaces as bare internal monologue, steering toward the cantina coffee beat.
  'coffee.nudge1': '(The morning has caught up with me. Focus fraying at the edges, and there is a fair bit of list still to go.)',
  'coffee.nudge2': '(A coffee would not be a luxury right now. The cafeteria is just off this hall, and Okafor all but lives in there this time of day.)',
  'coffee.toast': 'Take five - the cafeteria is off this hall →',
} satisfies Record<string, string>

// The canonical key set. t() and the other locale tables are typed against this.
export type I18nKey = keyof typeof en
