## Onco-Ward — Narration & Dialogue Script (v0.7.2)

Every player-facing line, in roughly the order a player meets it. This is a **generated reference for your edit pass**, not the source of truth — edit here (or mark it up), and I'll apply changes back to the real files. Each line notes its **source** so I can find it: `[i18n: key]` = a string in `src/i18n/en.ts`; `[file]` = hardcoded in that scene.

**House style** (please keep): no em-dashes — use a hyphen with spaces ` - `; Swiss/British-ish warmth; curly quotes in the game strings (I'll handle the punctuation when applying).

Speaker key: **Bea** = Nurse Bea (charge nurse). **Okafor** = Dr. Okafor (attending, chairs the board). **You** = the doctor's own voice (shown faceless). Narration = unattributed scene text.

---

## 1. Title screen  `[Intro.ts]`
- Tagline: "Treat cancer with the mechanisms that actually work."  `[i18n: intro.tagline]`
- Blurb: "Walk the ward, read each case, and match the therapy to the biology - then stay ahead of the resistance as the tumor evolves."  `[i18n: intro.blurb]`
- Controls: "WASD / arrows to move · E to interact · a single-player oncology ward"  `[i18n: intro.controls]`

## 2. Cold open — the ride in  `[Commute.ts, i18n story.commute.*]`  (shown in this order: l1, l2, l3, l5, l6, l4)
- "The ride in is the quiet part of the day. No bleeps, no phones. Just you and the road."  `[story.commute.l1]`
- "Past the park, the same dog-walkers. The tempting smell of fresh bread wafting over from the bakery. The town is waking up around you while you mentally prepare for today's cases."  `[story.commute.l2]`
- "Every name on that board is someone who woke up frightened this morning. They're the reason you pedal a bit harder. The biology is the puzzle you need to solve."  `[story.commute.l3]`
- "A heron lifts off the water as you pass. A school bell somewhere, a garbage truck grumbling. The ordinary world getting on with itself. That's the thing you're really fighting for."  `[story.commute.l5]`
- "You run the list one more time. The antibody cases, the ones on cell therapy, the two that have kept you up at night. A plan for each of them."  `[story.commute.l6]`
- "By the time the hospital comes into view your head is clear. Park the bike, badge in. Let's see who's on the board."  `[story.commute.l4]`

## 3. Day 1 — the lobby, Nurse Bea  `[Hub.ts, i18n story.day1.*]`
- Bea: "Morning, doctor. Good ride in? I'm Bea, the charge nurse. I'll be your compass on the ward today."  `[story.day1.l1]`
- Bea: "Three fresh on the board this morning. Read each one, match the treatment to the biology, and keep an eye on the ones that come back. More names come up over the next few days. Off you go. I'll be right here."  `[story.day1.l2]`
- Bea (idle): "Board's ready when you are, doctor. Just holler if you need anything."  `[story.day1.idle]`
- Bea (returning days): "Morning again, doctor. The board's much as you left it. Go on through, the ward's waiting."  `[story.day1.back]`

## 4. Tumor Board — Dr. Okafor introduces himself (first visit only)  `[TumorBoard.ts OKAFOR_INTRO]`
- Okafor: "Ah - our new doctor. I'm Okafor; I chair this board. Glad to have you."
- Okafor: "This is where the thinking happens. We lay out the biology, agree the line of treatment, and only then do you take it to the bedside. No one here treats a patient they haven't first understood."
- Okafor: "Bea hands you the new names each morning; admit them here and the wing is yours. Right - let's see who came up."

---

## 5. The patients  `[patients.ts PATIENT_TALK]`
For each case: **Arrival** (Bea presents at the board, then the patient's first words) → **Bedside intro** (treatment day) → **Win** (when it works). Plus a "recovering" line the day before a relapse turns.

### Dana R. — HER2+ breast cancer  (`her2_breast`)
- Arrival · Bea: "First on the board is Dana R., forty-two. She found the lump herself in the shower and came straight in. Two little ones at home. Putting a brave face on it, but only just."
- Arrival · Dana: "So you're the one who decides what we do next. Okay. Just tell me what's the plan, and I'll do my part."
- Bedside · Dana: "You came back with a plan, then. Good. I've done nothing but read since we spoke."
- Bedside · Dana: "HER2-positive, the letter said. If there's a drug that actually goes after that, I'm ready. I've got two kids. Whatever it takes."
- Win · Dana: "The scan looks better? Really? I keep waiting for the catch. Thank you, doctor. Truly."
- Recovering (before relapse): "The first scan looked brighter. You saw it too, didn't you? I'm just so tired again. They've sent off another biopsy…"  `[i18n: story.pending.her2]`

### Milo T. — B-ALL  (`bcell_all`)
- Arrival · Bea: "Bed 2 is a brave one. Milo, nine. Bruises that wouldn't fade, then his blood work came back wrong. His mom's out in the corridor, trying not to cry where he can see."
- Arrival · Milo: "Are you the blood doctor? I've got a bruise shaped like Australia. Want to see it?"
- Bedside · Milo: "You came back! Are those the fixed-up cells? Mom says you taught my own blood to hunt the bad ones."
- Bedside · Milo: "Will the fever come back? I don't like the fever."
- Win · Milo: "The fever's gone! Can I have juice now? And can I tell Mom the bad cells lost?"

### Sofia L. — Melanoma  (`melanoma_checkpoint`)
- Arrival · Bea: "Sofia L., thirty-six. Always out on some trail. A mole on her shoulder started changing shape. She caught it early, which matters more than she knows."
- Arrival · Sofia: "I nearly didn't come in over a mole. Then it started looking wrong. Tell me I wasn't being dramatic."
- Bedside · Sofia: "So it's in the lymph nodes now, like you thought it might be."
- Bedside · Sofia: "This one doesn't poison the cancer. It wakes up my own immune system to do it. Just tell me what I should watch for."
- Win · Sofia: "My own T-cells did that. That's wild. I'll keep an eye on the rash and the rest. Thank you."

### Arun P. — Colorectal  (`crc_hcc`)
- Arrival · Bea: "Arun P., fifty-eight. Runs the bistro on Mill Street. Bowel screening picked it up. He's already asking when he can get back to the kitchen."
- Arrival · Arun: "Doc. I've got a kitchen to run and a wedding to cater Saturday. Give it to me straight. What are we doing?"
- Bedside · Arun: "Right, so this is the chemo you told me about. I run a kitchen. I can't be flat on my back for weeks."
- Bedside · Arun: "Be straight with me about the dose. How hard is this going to hit?"
- Win · Arun: "Rough few days, but the tumor's shrinking and I kept my feet under me. That's the deal I wanted. Thanks, doc."

### Greta V. — Neuroendocrine tumor  (`nen_sstr`)
- Arrival · Bea: "Greta V., seventy-one. Years of being told it was 'just the flushing' before anyone thought to scan her. Sharp as a tack, and she's done her reading."
- Arrival · Greta: "Don't you dare talk over my head, dear. I've looked it all up. Now. What lights up on that clever scan of yours?"
- Bedside · Greta: "So it's the scan that finds the little tumors, and now the treatment that follows them. Clever."
- Bedside · Greta: "You send a speck of radiation straight to them. Marvelous. Only mind my kidneys, dear. They're not young."
- Win · Greta: "The flushing's settling and my kidneys held. At my age, that's a very good day. Thank you, dear."

### Mara T. — Soft-tissue sarcoma  (`sarcoma_surgery`)
- Arrival · Bea: "Mara T., twenty-four. A dancer. A lump in the thigh that turned out to be a sarcoma. She's more frightened about the leg than the cancer."
- Arrival · Mara: "Please tell me you know what you're doing. I need the leg. I dance. Sorry. I just… please."
- Bedside · Mara: "So today's the day you cut it out."
- Bedside · Mara: "Take a clean margin, they said. Just get all of it, and leave me the nerve. I'm trusting you."
- Win · Mara: "Clean margins, and I can still feel my foot. When can I try to stand? Sorry. Thank you. Really."
- Recovering (before recurrence): "Recovering from the resection - we watch the surgical bed and wait on the margins."  `[Hub.ts, hardcoded patientLine]`

### Tomas K. — Pancreatic cancer  (`pancreatic_rt`)
- Arrival · Bea: "Tomas K., sixty-three. Pancreatic, wrapped around a vessel, so the surgeons have already said no. He knows exactly what that means."
- Arrival · Tomas: "I've read the survival curves, doctor. I'm not here for a miracle. I'm here for good weeks. Let's talk about how we get them."
- Bedside · Tomas: "So we aim the beams, like you said. Surgery's off the table, I know."
- Bedside · Tomas: "Hold it back, keep the pain down. I'll take good weeks wherever I can get them."
- Win · Tomas: "Smaller, and it hasn't spread. Not a cure. I know that. But it bought me time, and the pain's eased. I'll take it."

### Ravi S. — Chronic myeloid leukemia  (`cml_tki`)
- Arrival · Bea: "Last of the morning is Ravi S., fifty-eight. Tired, heavy under the left ribs, a white count off the chart. About to be a granddad. Keen to keep it quiet at work."
- Arrival · Ravi: "The nurse said this might be the kind you manage with a pill. Is that really true? I've got my grandchilds birthday to be around for."
- Bedside · Ravi: "So it really is a pill. Chronic myeloid, you called it. One rogue broken overactive gene."
- Bedside · Ravi: "If a pill can switch it back off, I'll take it every day without fail. Just let me keep this quiet, and let me see my grandson again."
- Win · Ravi: "Counts back to normal, and I barely feel the pill. When that stubborn clone flared up you changed the drug and stayed ahead of it. I'll take the pill for as long as it takes. Thank you, doctor."

### Nadia R. — Relapsed B-cell lymphoma  (`lymphoma_bite`)
- Arrival · Bea: "New referral: Nadia R., sixty-two. Follicular lymphoma, treated years ago, kept quiet, and now it's back. Retired teacher, still marks essays for the school down the road. Steady as they come."
- Arrival · Nadia: "It came back, then. I rather suspected. I taught long enough to read a room. So, doctor, what's the new plan?"
- Bedside · Nadia: "The chemo did its work last time, but not for good. This one's different, you said. It uses my own cells."
- Bedside · Nadia: "A bridge, was it, between my T-cells and the lymphoma. I like the thought of my own body finishing the job. Tell me what to watch for."
- Win · Nadia: "The nodes have settled and I feel like myself again. My own T-cells did that, with a little matchmaking. Thank you, doctor. I've essays to get back to."

---

## 6. Diagnostics — Bea sends you to the lab first  `[Hub.ts LAB_FOR beaLines]`
Fires once at the bedside when a case still needs its lab diagnosis; a lighter toast repeats after.
- Dana / IHC · Bea: "Before you start Dana, doctor - her HER2 slide is up on the scope down in the lab. Score it yourself and confirm the staining, so we're sure HER2-directed therapy is on the table. It's just left off the corridor."
- Milo / flow · Bea: "Before you start Milo, doctor - his marrow flow is set up down in the lab. Run it and confirm the blasts are CD19-positive, so we know the CAR-T has a target. It's just left off the corridor."
- Ravi / PCR · Bea: "Hold on for Ravi - his bloods are down in the lab. Run the PCR for BCR-ABL first, so we know the TKI has a kinase to switch off. The lab's just left off the corridor."
- Repeat toast: "Run {the analyser} in the Diagnostics Lab (left, off the corridor) first, then come back to {patient}."
- At the analyser with no sample yet · Bea: "No sample's come down for that analyser yet, doctor - admit them at the Tumor Board and I'll send the specimen down."

## 7. Understand before you treat — Okafor's research gate (Sofia)  `[Hub.ts RESEARCH_GATE]`
- Okafor: "Hold on, doctor - before you treat Sofia, do you actually know what a checkpoint inhibitor does? It doesn't touch the tumor; it takes the brakes off her own T-cells. Go and read the mechanism in the Library first - it's the one lit on the ward. Understand it, then come back and treat her. Nobody on my ward treats blind."
- Repeat toast: "Read the checkpoint inhibitor mechanism in the Library first, then come back to treat Sofia."

## 8. Okafor on the ward — "what do I do next?"  `[Hub.ts talkToNpc]`  (whichever is most urgent)
- Board clear (all done): "Board's clear. Every clone accounted for - go home, doctor."
- A relapse readmitted, waiting at the bed: "{patient} is readmitted and waiting in the wing - go and start the next line at the bedside."
- A relapse still on the board: (Dana) "Dana's back - a new nodule, and the rebiopsy's HER2-low. She's up on the Tumor Board; re-present her and we'll switch to the ADC."  /  (Mara) "Mara's back - the sarcoma's recurred right in the surgical bed. She's on the Tumor Board again; re-present her and we'll take it on with radiotherapy."  ← NOTE: Mara's is now brachytherapy, not "radiotherapy".
- A patient resting a day out: "A couple of them are only a day out from treatment - resting, but I'd look in. These are the ones that come back."
- New admits: "Fresh names on the board this morning - {patient} among them. Admit at the Tumor Board, then treat them here."
- Someone prepped: "{patient} is prepped in the Patient Wing whenever you're ready."
- Quiet: "Quiet for now - everyone's settled. Call it a day, and we'll see what the morning brings."
- Bumping an un-admitted bed · Okafor: "{patient} is still up on the board - present them at the Tumor Board first, then treat them here."  (or, generic) "Review that case at the Tumor Board before you treat them."

---

## 9. Relapse re-presented at the board  `[i18n board.relapse.* + TumorBoard.ts]`
- Dana · board framing: "Next on the board is Dana R., readmitted. Six weeks out from the antibody, a new nodule turned up on her chest wall, and the rebiopsy has changed."  `[board.relapse.her2.l1]`
- Dana: "I thought we'd beaten it, doctor. You said the last scan looked clear…"  `[board.relapse.her2.l2]`
- Mara · board framing (hardcoded): "Back on the board weeks later - a firm new mass at the old surgical scar."  `[TumorBoard.ts]`
- Mara: "It came back. Tell me straight - what do we do now?"  `[TumorBoard.ts]`

## 10. Relapse bridges

### Dana — the rebiopsy (leads to the ADC)  `[i18n rebiopsy.*]`
- Narration: "Two weeks on. The mass that had been melting away has thrown up a new nodule, and the rebiopsy needle goes back in."  `[rebiopsy.dayslater]`
- Dana: "I'd finally let myself believe it was working. And now you're telling me it found a way round already?"  `[rebiopsy.dana1b]`
- You: "Not the whole tumor, Dana. Just a stubborn pocket that stopped showing much HER2. This isn't the cancer beating the idea. This particular drug just needs a denser target than these cells give it now."  `[rebiopsy.clin1b]`
- Dana: "Two kids at home, doctor. Whatever gives me the best shot. Let's do it."  `[rebiopsy.dana2b]`
- Decision prompt: "The rebiopsy is HER2-LOW. What now?" → "Switch to T-DXd · ADC" (correct) / "Keep pushing trastuzumab" (trap).  `[rebiopsy.prompt / adc / keep]`
- Trap feedback: "A bare antibody needs dense HER2 to recruit the immune kill, and it slides off HER2-low cells. Same target, wrong delivery. You need a payload that reaches them. That's the ADC."  `[rebiopsy.trap]`
- Confirm: "T-DXd it is. Bind the HER2-high cells, and let the payload reach the HER2-low neighbors."  `[rebiopsy.confirm]`
- (There is also an earlier full 3-slide version: `rebiopsy.cap1-3`, `dana1/clin1/dana2/clin2` — same beat, longer.)

### Mara — the recurrence (leads to brachytherapy)  `[SarcomaRecurrenceRoom.ts]`
- Narration: "Weeks later. A firm new lump at the old scar; the MRI shows it deep in the thigh, right against the nerve."
- Mara: "It's back, isn't it. I could feel it before the scan even said so."
- Mara: "Can you just cut it out again?"
- You: "It has come back deep in the bed, wrapped against the nerve we fought to spare - another operation risks the leg and is unlikely to get a clean margin."
- You: "The better move is radiotherapy - brachytherapy here: implant tiny sources right in the tumour bed, where the dose falls off so sharply that the skin and the nerve alongside stay under tolerance."
- Mara: "Then let's put it exactly where it needs to be."
- Decision: "A deep local recurrence against the nerve - what now?" → "Salvage brachytherapy" (correct) / "Back to theatre" (soft trap).
- Trap: "So close to the nerve, a re-excision risks the leg and could still leave disease behind. Brachytherapy is the salvage that covers the bed while sparing the nerve and skin."
- Confirm: "Planning the brachytherapy implant to the surgical bed."

## 11. Dana's ADC closing beat  `[AdcRoom.ts DANA_CLOSE]`  (plays after the ADC clears her tumor, before the clinical notes)
- Dana: "You switched the drug the moment the first one stopped holding it back. Nobody explained it to me half so plainly."
- Dana: "Best scan yet, you said. I'll still be here for every check - I'm not taking chances, not with two at home. But tonight I get to tell them their mum's doing alright."

## 12. Milo's mum  `[i18n story.mum.*]`
Beat 1 (pre) — before Milo's CAR-T; Beat 2 (post) — after he's cured. She walks up to the doctor on the ward.
- Mum (pre): "Doctor - sorry, do you have a second? I'm Milo's mom. They said you're the one taking him in today. The one who fixes up his own blood cells to go after it."  `[story.mum.pre1]`
- Mum (pre): "He's nine. He still sleeps with the hall light on. I won't fall apart on you, I promise - I just need you to be straight with me. Is this going to work?"  `[story.mum.pre2]`
- You: "I won't dress it up for you. It's a serious illness, and I won't promise you a number. But it's a good plan, aimed right at his leukemia, and I'll look after him like he's my own. Go and sit with him - I'll come and find you the moment there's anything to tell."  `[story.mum.predoc]`
- Mum (post): "The nurse told me his counts came back clean. I made her say it twice. He's sitting up in bed asking for fries and he won't stop talking."  `[story.mum.post1]`
- Mum (post): "I don't have the words, doctor. You gave me my boy back. He made me promise to tell you - the bad cells lost."  `[story.mum.post2]`
- You: "He did the hard part, honestly. Go on in - he's asking for you."  `[story.mum.postdoc]`

## 13. Mid-shift coffee with Okafor (cantina)  `[CantinaScene.ts, i18n cantina.* + hardcoded]`
First a one-time nudge on the far ward `[i18n coffee.*]`:
- (internal) "(The morning has caught up with me. Focus fraying at the edges, and there is a fair bit of list still to go.)"  `[coffee.nudge1]`
- (internal) "(A coffee would not be a luxury right now. The cafeteria is just off this hall, and Okafor all but lives in there this time of day.)"  `[coffee.nudge2]`
- Toast: "Take five - the cafeteria is off this hall →"  `[coffee.toast]`
Then the beat:
- Narration: "The cafeteria is near empty this time of day. Trays clatter somewhere; the coffee machine sighs. For a few minutes, nobody needs anything."  `[cantina.set]`
- Okafor: "There you are. Sit before you fall down - I got you the passable coffee, not the truly terrible one."  `[cantina.l1]`
- You: "That obvious?"  `[cantina.l2]`
- Okafor: "You have the look. Still up on the ward in your head."  `[cantina.l3]`
- Okafor (hardcoded): "Go on - pull a fresh one off the machine while it's hot. The table isn't going anywhere."
- You (hardcoded): "Mm. First still moment since the handover."
- Okafor (hardcoded): "There it is - a bit of the colour back. Sit properly a minute; the ward can spare you that much."
- Okafor: "One of yours was asking after you, by the way - the little one, all the questions. You are on his fridge now, apparently."  `[cantina.l4]`
- Okafor: "Whatever is on the board will keep for one cup. Drink. The work is better for a doctor who remembered to breathe."  `[cantina.l5]`
- Narration: "The coffee is, as promised, passable. It helps more than it has any right to."  `[cantina.close]`

## 14. Mid-shift break room (Bea walks you off for five)  `[Hub.ts, i18n story.break.*]`
- Bea (on the ward): "You've been on your feet since the handover, doctor. Five minutes in the break room - the ward will keep, and I'll shout if it doesn't. Go on."  `[story.break.bea]`
- Eyebrow / title: "MID-SHIFT" / "A minute in the break room"  `[story.break.eyebrow / title]`
- Interlude line: "Just a minute off your feet. Tea's hot, the pager's quiet. Then back to it."  `[story.break.l1]`

## 15. The sepsis night  `[i18n terrace.* + story.sepsis.*]`  (the night after Arun's chemo)
- You (corridor): "Charts signed. The ward's finally quiet. I need a minute of air before I fall over."  `[story.sepsis.corridor1]`
- You (corridor): "The fire door at the end of the hall opens onto the terrace. Just a minute up there. Then home."  `[story.sepsis.corridor2]`
- Terrace narration: "The small hours. The ward has finally gone quiet." / "You slip out onto the terrace. Cold air, and the whole sky open above you." / "Past the rail, the town keeps a few lights burning." / "A minute to yourself. Just breathe."  `[terrace.l1-l4]`
- Pager: "Your pager breaks the quiet." / "Bed 4 - Arun. Temp 39.8 and climbing, heart racing. Febrile, and neutropenic." / "No time to think. Go."  `[terrace.page1-3]`
- (After the resus, back on the terrace, if used) "Outside again. The sky has gone gray at its edges." / "The antibiotics are running. He held on." / "Dawn soon. You did the job."  `[terrace.close1-3]`
- Bea's reflection (the goodnight that night): "You handled that well, doctor. Cultures drawn and broad-spectrum antibiotics in within the hour - that's exactly the drill for a neutropenic fever. Arun's stable, and his temperature is already turning."  `[story.sepsis.reflect1]`
- Bea: "Hard way to end a shift, mind. Sit a moment, then get yourself home - the night team have him, and I'll ring you the second anything changes."  `[story.sepsis.reflect2]`

## 16. End of day — nightfall goodnight  `[i18n story.dusk.*]`  (a plain nightfall; day-varied)
- Chip: "Progress saved"  `[story.saved]`  ·  Card: "Dusk on the ward" → "Day {n} · morning"  `[story.dusk.title / story.dawn.title]`
- Generic: "That's the ward settled for the night, doctor. You did right by that lot today." / "Get yourself home and sleep. The night team have the ward, and I'll call you if it comes to it."  `[story.dusk.l1/l2]`
- End of Day 1: "First proper day, and every bed on it settled for the night. That's not nothing, doctor." / "Off home with you now - the night team have the ward, and I'll ring you if it comes to it."  `[story.dusk.d2.l1/l2]`
- End of Day 2: "A couple of them turned a corner today. You held the line, and they felt it." / "Get some sleep. The ones still on your mind will keep till morning, and so will I."  `[story.dusk.d3.l1/l2]`
- End of Day 3: "You've got that faraway look you get when the hard ones are on your mind." / "Nearly through the week. Home, doctor - a tired head helps nobody. I'll hold the fort tonight."  `[story.dusk.d4.l1/l2]`

## 17. The ending  (last case → Okafor → ward round → congrats → ride home → Support)
- Okafor (closing, on the ward)  `[Hub.ts]`: "That's the board clear, doctor. Every case we opened, closed - and closed well. I've chaired a lot of these; today was a good one."
- Okafor: "Go and round on them one last time before you sign out - see who you're sending home. You earned that walk."
- Ward-round roster  `[i18n recap.*]`: "WARD ROUND COMPLETE" / "Nine patients. Every one of them, going home." Each card's "going home to" line: Dana "Home to her family." · Milo "Back to school in the spring." · Sofia "Back out on the trails." · Arun "Back in his kitchen." · Greta "Home to her garden." · Mara "Back to the dance studio." · Tomas "Home, and steady for now." · Ravi "Home to his quiet routine." · Nadia "Home, back to her essays."  `[recap.home.*]`
- The ride home  `[i18n story.home.*]`: "Last patient signed off. Badge back in the tray, the ward handed over to the night team. Same road home, going the other way this time." / "Everyone on the board made it. That isn't how it always goes, and you've done this long enough to know it. Tonight it went well." / "None of them held still. Every time a tumor changed you changed the treatment to match, and this time you kept up." / "The light is going down over the hills. There will be new names in the morning. For now you just ride."  `[story.home.l1-4]`
- Then the campaign summary + "♥ Support cancer research" (TumorBoard buildCampaignComplete).

---

## Appendix A — Minigame "How to play" cards  `[i18n howto.*]`
(One card per game: title / Why / Do / Goal. Player-facing but instructional — flagging in case you want to edit them too.)
- **mAb** — "HER2+ Breast - Trastuzumab (ADCC)" · Why: "Trastuzumab is an antibody that flags HER2 receptors so NK immune cells destroy the tumor cell." · Do: "Move the antibody - drag it with the mouse, or fly it with the arrow keys - and dock onto each HER2 receptor." · Goal: "Coat the receptors to bring in the immune kill."
- **ADC** — "HER2+ Breast - T-DXd (antibody-drug conjugate)" · Why: "An antibody-drug conjugate carries a chemo payload to HER2, then leaks it to neighboring cells - the bystander effect." · Do: "Deliver the ADC to HER2+ cells; the payload spills to nearby cells." · Goal: "Clear the tumor, including antigen-low cells the payload reaches."
- **Chemo** — Why: "Cytotoxic chemo kills cells while they divide - during S-phase, when their DNA lights up." · Do: "Time your pulse to hit tumor cells while they glow in S-phase." · Goal: "Clear the tumor before marrow and gut toxicity max out."
- **RLT** — Why: "Radioligand therapy homes to SSTR2 receptors and irradiates the cell and its neighbors (crossfire)." · Do: "Aim and fire the radioligand; line up crossfire to chain-clear clusters." · Goal: "Clear every wave while sparing the kidneys."
- **Checkpoint** — Why: "Checkpoint inhibitors release the brakes on T-cells so they attack the tumor." · Do: "Slash the PD-1 / CTLA-4 brakes to free the T-cells, then drop chemokines to herd the swarm onto the tumor." · Goal: "Clear every metastatic site before immune side-effects pile up."
- **CAR-T** — Why: "CAR-T cells are engineered to recognize CD19 on the leukemia and multiply as they kill." · Do: "Position CAR-T cells along the vessel and manage cytokine release (CRS) as they fire." · Goal: "Clear the blasts without letting CRS become a fatal storm."
- **Surgery** — Why: "Surgery can cure by removing the whole tumor with a clean margin (R0)." · Do: "Work the five steps: incise, ligate the feeding vessels, dissect the margin, excise, close." · Goal: "Get a clean R0 margin without heavy blood loss."
- **Radiation** — Why: "Radiation cross-fires many weak beams that only add up to a lethal dose where they meet - the tumor." · Do: "Aim the beams to converge on the tumor while sparing kidney, bowel and cord." · Goal: "Reach the target dose while keeping healthy organs under tolerance."
- **BiTE** — "B-ALL relapse - Blinatumomab (BiTE)"  ← NOTE: this how-to still reads B-ALL/blinatumomab/CD19; the BiTE case is now Nadia's CD20 lymphoma (glofitamab). The in-room text was relabelled but this how-to key was not.
- **TKI** — the old TkiRoom how-to (`howto.tki.*`) still exists but the game now plays KinaseRoom, whose how-to is inline (not keyed). The keyed one is effectively unused.

## Appendix B — Longer educational prose (not pulled in full here; say the word and I'll add any)
- Minigame **result / notes cards** (the "what you just did + real-world grounding" panels): AdcRoom, BiteRoom, IHCRoom, CheckpointRoom, etc. — hardcoded in each scene's `win()`.
- **Sepsis** narrative + handover notes: `sepsis.subtitle`, `sepsis.winBody`, `sepsis.loseNoAbx`, `sepsis.loseLate` (plus ~80 short HUD/action micro-labels).
- **Diagnostic quiz** (12 Q&A with explanations): `[i18n quiz.*]` + `src/data/quiz.ts`.

## Appendix C — Legacy / not in the current flow (safe to ignore for the story edit)
- **Milo's BiTE relapse** — Milo is single-act now (CAR-T cures him), so these no longer fire: `relapse.*` (RelapseRoom), `board.relapse.bcell.*`, and the `story.pending.bcell` recovering line. The BiTE mechanic moved to Nadia (a fresh single-act case with its own lines in §5).
- **Old count-based day interludes** — likely superseded by the day-based sequencing + the break room + the new ending: `story.coffee1.*`, `story.day2.*`, `story.coffee2.*`, `story.day3.*`, and `story.epilogue.*` (the last is kept only as a fallback). Tell me if you want these confirmed live/dead before you edit.
