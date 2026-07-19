# Onco-Ward — Card & Toast Text (v0.7.2)

The educational / UI layer: minigame **how-to cards**, in-game **hints & warnings**, mid-game **resistance cards**, **win/result "notes" cards**, **lose** text, **toasts** (floating messages + completion flashes), the **campaign-complete** card, the **diagnostic quiz**, and the **sepsis** notes. Companion to `DIALOGUE.md` (story/character lines).

Same deal: edit here or mark it up and I'll apply it back. Sources: `[i18n: key]` = `src/i18n/en.ts`; `[SceneName]` = hardcoded in that scene. `{...}` marks a value filled at runtime (a name, a count). No em-dashes - hyphen with spaces ` - `.

**Flags I noticed while assembling (fixable any time):**
- **MabRoom** win card ends with a leftover dev note: "(Next build: the resistance beat + ADC room.)" - stale, should go.
- **how-to card `howto.bite.*`** still reads "B-ALL relapse / Blinatumomab / CD19" - the BiTE case is Nadia's CD20 lymphoma (glofitamab) now.
- **how-to card `howto.tki.*`** describes the OLD TkiRoom; the game now plays KinaseRoom (its how-to is inline, below). The keyed one is unused.

---

# 1. Toasts

## Completion flashes (shown on the ward after you finish a room)
- mAb/ADC (Dana): "Case 1 complete - T-DXd cleared the heterogeneous tumor. ✓"  `[AdcRoom]`
- Flow (Milo lab): "Flow cytometry: blasts confirmed CD19-positive - CAR-T is on target. ✓"  `[FlowRoom]`
- IHC (Dana lab): "IHC: HER2 3+ (positive). Dana R. is HER2-positive - HER2-directed therapy is on the table. ✓"  `[IHCRoom]`
- PCR (Ravi lab): "qPCR: BCR-ABL1 POSITIVE (Ph+), Ct {ct}. CML confirmed. ✓"  `[PcrRoom]`
- Kinase (Ravi): "Ravi S. - CML in deep molecular remission after re-sequencing past T315I to ponatinib. ✓"  `[KinaseRoom]`
- Brachy (Mara): "Brachytherapy: recurrence bed covered to prescription, organs spared. Salvage plan approved."  `[BrachyRoom]`
- Milo (CAR-T): "Milo's in remission - the marrow recovered. Keep an eye on his counts."  `[CarTRoom]`

## Lose flashes
- Checkpoint: "Case 3 - dose-limiting irAEs stopped therapy. Pace the releases and try again."  `[CheckpointRoom]`
- Chemo: "Chemo: dose-limiting toxicity - ease the pulses and try again."  `[ChemoRoom]`
- CML/Kinase: "CML progressed to blast crisis - keep the ATP pockets plugged and switch TKIs when T315I changes the lock."  `[KinaseRoom]`
- RLT: "Case 5: RLT - tumor progressed in cycle {cycle}. Clear faster and try again."  `[RltRoom]`
- Radiation: "Radiotherapy: dose-limiting toxicity - gate the beam and spread the arcs."  `[RadiationRoom]`
- Surgery: "Surgery: uncontrolled bleeding - control the inflow and spare the bundle."  `[SurgeryRoom]`
- Sepsis (win): "Sepsis: antibiotics in at {min} min - shock averted. ✓"  `[i18n: sepsis.flashWin]`
- Sepsis (lose): "Sepsis: the patient went into shock - antibiotics needed to be first and faster."  `[i18n: sepsis.flashLose]`

## Ward navigation & nudges  `[Hub.ts / i18n]`
- "You arrive for rounds. Check in with the charge nurse to start."  `[Hub]`
- "Have a word with the charge nurse before you head through."  `[Hub]`
- "The way through to the wards is open →"  `[Hub]`
- "Patients admitted - head to the Patient Wing to treat them."  `[TumorBoard hubFlash]`
- "New game - all progress cleared. Start at the Tumor Board."  `[Hub]`
- "Reset all progress? Click New Game again to confirm."  `[Hub]`
- "Progress saved"  `[i18n: story.saved]`
- "✦ New material unlocked in the Library"  `[i18n: story.libraryNew]`
- "◆ New on the ward - read up in the Library before you treat"  `[i18n: story.researchNudge]`
- "Take five - the cafeteria is off this hall →"  `[i18n: coffee.toast]`
- (The Bea lab nudges and Okafor guidance toasts are character lines - see DIALOGUE.md §6-8.)

---

# 2. Minigame cards

## mAb - Trastuzumab / ADCC (Dana, Act 1)  `[MabRoom]`
- Banner: "Trastuzumab: bind the HER2 receptor (cyan), then call in the NK cells."
- How-to  `[i18n: howto.mab.*]`: "HER2+ Breast - Trastuzumab (ADCC)" · Why: "Trastuzumab is an antibody that flags HER2 receptors so NK immune cells destroy the tumor cell." · Do: "Move the antibody - drag it with the mouse, or fly it with the arrow keys - and dock onto each HER2 receptor." · Goal: "Coat the receptors to bring in the immune kill."
- Hint: "Drag antibody → cyan HER2 receptor · decoys (amber/red) won't bind · then Call in NK cells"
- Win: "⚠ Resistance emerging - HER2-low clones survived" / "{n} clone(s) survived - and they're the ones expressing less HER2. That heterogeneity is exactly what drives resistance. **(Next build: the resistance beat + ADC room.)**"  ← the bracketed bit is a stale dev note.
- Flash: "Case 1: durable response. {n} resistant clone(s) remain."

## ADC - T-DXd (Dana, Act 2)  `[AdcRoom]`
- Banner: "T-DXd: bind HER2-high cells, then release the payload - the splash hits HER2-low neighbors."
- How-to  `[i18n: howto.adc.*]`: Why: "An antibody-drug conjugate carries a chemo payload to HER2, then leaks it to neighboring cells - the bystander effect." · Do: "Deliver the ADC to HER2+ cells; the payload spills to nearby cells." · Goal: "Clear the tumor, including antigen-low cells the payload reaches."
- Hint: "Bright cells = HER2-high (bindable) · dim cells = HER2-low (only the payload splash reaches them)"
- Resistance card: "Trastuzumab cleared the HER2-high bulk - but {patient}'s tumor regrew from clones that make little HER2. It's now a MIX: some cells still HER2-high, many HER2-low. A bare antibody can't see the low ones. Switch weapon - same HER2 target, different delivery: an antibody-drug conjugate (T-DXd). It binds the HER2-high cells, then releases a payload whose splash also kills the HER2-low neighbors. ★ Mechanism Card unlocked: {…}"
- Win notes: "Trastuzumab reduced the tumor burden but antigen-low clones persisted and regrew. The ADC's bystander payload reached those HER2-low cells the antibody alone could not - clearing the heterogeneous population. Real-world grounding: HER2+ breast-cancer patients who progress on trastuzumab-based regimens are often moved to T-DXd (trastuzumab deruxtecan) - partly for exactly this bystander effect against heterogeneous, HER2-low disease."
- (Dana's spoken close is in DIALOGUE.md §11.)

## CAR-T (Milo)  `[CarTRoom]`
- Banner / hint: "CAR built: CD19 · {domain}. Infuse on the pads - the cells expand as they hit antigen."
- How-to  `[i18n: howto.cart.*]`: Why: "CAR-T cells are engineered to recognize CD19 on the leukemia and multiply as they kill." · Do: "Position CAR-T cells along the vessel and manage cytokine release (CRS) as they fire." · Goal: "Clear the blasts without letting CRS become a fatal storm."
- Win: "Milo's in remission - the marrow recovered. Keep an eye on his counts."
- (Escapee note: "{n} slipped through - the CAR literally could not see them." - CD19-negative escape.)

## Checkpoint inhibitor (Sofia)  `[CheckpointRoom]`
- Banner: "Cut the PD-1 / CTLA-4 brakes to free T-cells; herd the swarm with chemokines." / "Multiple metastatic sites - pace releases; immune toxicity accumulates across them."
- How-to  `[i18n: howto.checkpoint.*]`: Why: "Checkpoint inhibitors release the brakes on T-cells so they attack the tumor." · Do: "Slash the PD-1 / CTLA-4 brakes to free the T-cells, then drop chemokines to herd the swarm onto the tumor." · Goal: "Clear every metastatic site before immune side-effects pile up."
- Site-clear beat: "Checkpoint blockade is SYSTEMIC: as the swarm cleared this site, Sofia's other deposits began regressing too. …into the next site, where releases cost more and cool slower. More clones there have lost MHC-I. Pace it."  /  "SITE {n}/{total} - {name}"
- Win notes: "You worked all {total} metastatic sites - cutting the PD-1/PD-L1 and CTLA-4 brakes so freed T-cells {…} that lost MHC-I/B2M stayed invisible and survived - mostly at the later sites. Key ideas: a checkpoint inhibitor RELEASES the immune brakes rather than attacking; blockade acts SYSTEMICALLY across every metastatic site at once; you steer the swarm only INDIRECTLY (chemokine), unlike CAR-T; and immune toxicity ACCUMULATES the longer you treat, so pacing matters more with each site. Real-world grounding: anti-PD-1 (pembrolizumab/nivolumab) and anti-CTLA-4 (ipilimumab) transformed metastatic melanoma survival. irAEs - colitis, pneumonitis, hepatitis, endocrinopathies - are the dose-limiting toxicity and build up over a course. 'Cold' immune-excluded lesions and MHC-I/B2M loss remain major routes of resistance."
- Lose: "…and checkpoint blockade had to be stopped. Immune toxicity ACCUMULATES the more and longer you treat: the immune system stays revved across sites, so each release costs more and cools slower. Pace the cuts - free a few brakes, let the flare risk cool, herd the swarm, and only then release more. CTLA-4 blockade in particular drives irAEs harder."

## Chemotherapy (Arun)  `[ChemoRoom]`
- How-to  `[i18n: howto.chemo.*]`: Why: "Cytotoxic chemo kills cells while they divide - during S-phase, when their DNA lights up." · Do: "Time your pulse to hit tumor cells while they glow in S-phase." · Goal: "Clear the tumor before marrow and gut toxicity max out."
- Lose: "You maxed out the {organ} - the toxicity that caps a cytotoxic's dose. Your pulses were catching healthy dividing tissue, not just tumor. Wait for tumor-lit moments, let toxicity recover between pulses, and lean on clean-pulse combos for kill instead of spamming the drug."

## Radioligand therapy (Greta)  `[RltRoom]`
- How-to  `[i18n: howto.rlt.*]`: Why: "Radioligand therapy homes to SSTR2 receptors and irradiates the cell and its neighbors (crossfire)." · Do: "Aim and fire the radioligand; line up crossfire to chain-clear clusters." · Goal: "Clear every wave while sparing the kidneys."
- Cycle beat: "{n} SSTR-negative clone(s) escaped this cycle{ - and beta-crossfire cleared the SSTR-negative clones too.}"
- Lose: "The lesion in cycle {cycle} crossed the progression line before you cleared it. Later cycles are bigger and descend {faster}."

## Surgery (Mara, Act 1)  `[SurgeryRoom]`
- How-to  `[i18n: howto.surgery.*]`: Why: "Surgery can cure by removing the whole tumor with a clean margin (R0)." · Do: "Work the five steps: incise, ligate the feeding vessels, dissect the margin, excise, close." · Goal: "Get a clean R0 margin without heavy blood loss."
- (Win = R0/R1 readout + margin summary; Lose: "{…}, and the field bled faster than it could be controlled." Full result strings are built from fragments in `SurgeryRoom.win()`/`lose()` - say the word and I'll pull the exact assembled text.)

## Radiation - external beam (Tomas)  `[RadiationRoom]`
- Banner: "The abdomen drifts as the patient breathes - fire only when the tumor is back in the gate, threading a gap between organs." / "Green band = gate: the tumor is back on the ◉ isocenter. Fire there; off-gate wastes the beam and lets organs drift into it."
- How-to  `[i18n: howto.radiation.*]`: Why: "Radiation cross-fires many weak beams that only add up to a lethal dose where they meet - the tumor." · Do: "Aim the beams to converge on the tumor while sparing kidney, bowel and cord." · Goal: "Reach the target dose while keeping healthy organs under tolerance."
- Win notes: "…shot to end-exhale, and the radioresistant hypoxic core took the extra dose to clear. Real-world grounding: external-beam radiotherapy fires photon beams from a gantry that rotates around the patient. Each beam deposits entrance AND exit dose along its whole path, so no single beam can cure without harming healthy tissue. 3D-conformal / IMRT planning crosses many beams from different angles so their dose SUMS at the tumor (the isocenter) while each organ-at-risk - spinal cord, kidney, bowel - is crossed by only a few and stays under its tolerance; exceed it and you get dose-limiting toxicity (e.g. cord myelitis). Abdominal tumors MOVE with breathing, so RESPIRATORY GATING triggers the beam only in a chosen breath phase (usually end-exhale). Treatment is split into daily FRACTIONS so normal tissue repairs between sessions, and a HYPOXIC core is radioresistant - low oxygen blunts the DNA damage, so it needs extra dose and clears last."

## Brachytherapy (Mara salvage) — NEW  `[BrachyRoom]`
- Banner: "PATIENT ROOM - BRACHYTHERAPY (sarcoma recurrence)" / "Implant seeds into the tumour bed. Each seed's dose falls off sharply - blanket the bed, keep every organ under tolerance."
- How-to (inline): "The sarcoma has recurred in the old surgical bed, which already had external beam. Brachytherapy implants sealed sources INSIDE the bed: dose falls off with the square of distance, so it treats the bed hard while sparing tissue a short step away - ideal for a small re-irradiation target."
- Hints: "All {max} seeds placed. Move or remove one, or select a seed to lower its strength." / "{organ} is over tolerance ({n}% of the limit). Pull the nearest seed back or lower its strength - dose falls off fast, so a little distance spares it."

## BiTE - glofitamab (Nadia)  `[BiteRoom]`
- Banner: "Bridge a T-cell to a CD20+ lymphoma cell - CD3 arm on the T-cell, CD20 arm on the cell - to form the synapse." / "One T-cell serially kills many. Pace how many synapses fire at once - concurrency spikes CRS / neurotoxicity."
- Field label: "lymph-node field - continuous glofitamab infusion" · Banner: "Continuous infusion running - bridge T-cells onto the CD20+ lymphoma cells."
- Hints/warnings: "Space out the engagements - too many synapses at once spikes cytokine release / neurotoxicity." / "⚠ CRS / neurotoxicity climbing - let synapses finish before opening more." / "CD20-low cells are invisible to the BiTE - antigen escape, foreshadowing further resistance." / "CD20-negative escape - under selection the leukemia dropped its CD20. The BiTE cannot grab these." / "{Nadia}'s disease runs deeper now - and under pressure some cells may shed CD20 entirely."
- Win notes: "You cleared the CD20+ lymphoma cells from {Nadia}'s nodes… while keeping cytokines survivable. {…window/consolidation line…} Real-world grounding: glofitamab is a CD20×CD3 bispecific T-cell engager - it recruits the patient's OWN T-cells (no engineering) and one T-cell serially kills many lymphoma cells. Given as a continuous IV infusion because the molecule is tiny and short-lived. Its signature toxicities are cytokine release syndrome and neurotoxicity, worst when too many synapses fire at once. CD20-negative escape is why deep responses are often consolidated with a CD19-directed CAR-T (or, in selected patients, transplant)."
- Flash: "Case 2 - glofitamab cleared the marrow; remission bridged to consolidation."  ← NOTE: says "marrow"; Nadia's is nodal lymphoma.
- Lose: "CD20+ lymphoma cells proliferated faster than you could bridge and lyse them, and the burden crossed the ceiling. Keep the count down: one T-cell serially kills many, so re-bridge a freed T-cell straight onto the next {cell}; don't let dawdling let the field regrow - proliferation escalates the longer the infusion runs."

## TKI - kinase lock-and-key (Ravi) — NEW  `[KinaseRoom]`
- Banner: "Fit the TKI key into each kinase's ATP pocket to silence it - when T315I changes the lock, switch keys."
- How-to (inline): "Kinases keep firing. Drag the imatinib KEY into a pocket to snap it shut (or tap a pocket). Each pocket has a SHAPE - the right-shaped key locks; the wrong one bounces." / "When the T315I gatekeeper mutation changes a pocket, imatinib no longer fits - switch to the ponatinib key that reaches past it. Drive the burden to 0 for a molecular remission."
- Hints: "Drag imatinib into each open pocket before its charge ring completes and it fires." / "MUTATION ANALYSIS: T315I gatekeeper - the ATP pocket changed shape. Imatinib no longer fits." / "Read each pocket: wild-type → imatinib, red T315I → ponatinib. Snap them shut before they fire."
- Win notes: "You silenced BCR-ABL by fitting a TKI into its ATP pocket - the same ATP-competitive mechanism imatinib uses to switch the constitutively active fusion kinase OFF, so the leukaemic clone stops proliferating. When the T315I gatekeeper mutation reshaped the pocket, imatinib bounced - a single bulky residue is enough to abolish the fit. Recognising that and switching to PONATINIB, a 3rd-generation TKI shaped to reach past the gatekeeper, restored control and drove Ravi to a deep molecular response. The idea to keep: targeted therapy is structural complementarity. Resistance is often a shape change at the target, and the answer is a differently-shaped drug - not just more of the same one."
- Lose: "Ravi's leukaemic burden hit 100% and the CML transformed to blast phase. {why: e.g. 'The kinases fired faster than you could seat a key. Once T315I is on the field, read each pocket by shape - red gatekeeper pockets only take ponatinib - and snap them shut before their charge rings complete.' / 'ATP kept docking the open pockets and the kinase fired unchecked. Drag imatinib into each open pocket the moment it appears, before its charge ring fills.'}"

## Diagnostics — Flow cytometry (Milo lab)  `[FlowRoom]`
- Banner: "Draw a gate around a cell population, then confirm. Two plots confirm the blasts are CD19+."
- How-to (inline): "CAR-T is engineered against ONE antigen. Before you build it you must prove the blasts actually carry that antigen - here, CD19." / "On each dot-plot, click-drag a box (a gate) around the target cell cluster and confirm. Gate the blasts, then gate the CD19+ CD10+ cells among them." / "Capture the blasts cleanly on both plots - most of them in, few normal cells inside - to confirm the leukemia is CD19-positive."
- Step hints: "Leukemic blasts are larger than mature lymphocytes, so they sit at higher FSC as a distinct magenta cluster. Click-drag a box around them; only gated events go to the CD19/CD10 plot." / "STEP 2 - Confirm CD19+ CD10+ on the gated cells" / "The gated events re-plot on CD19 vs CD10. B-lymphoblasts are CD19+ CD10+ (upper-right quadrant). Gate that cluster; leave the CD10-negative normal cells out." / "Gate is too tight - it is clipping blasts (recovery {…})"
- Win notes: "CD19 is on every blast - anti-CD19 CAR-T is on target. You gated the blasts on FSC/SSC, then showed the gated cells are CD19+ CD10+ B-lymphoblasts. A single antigen shared by the whole leukemic population is exactly what a CAR-T product needs. Real-world grounding: flow-cytometric immunophenotyping is how B-ALL is diagnosed and how CD19 (and CD10, CD22) expression is confirmed before CD19-directed therapy such as blinatumomab or tisagenlecleucel."

## Diagnostics — IHC (Dana lab)  `[IHCRoom]`
- Banner: "Pick the antibody, develop the DAB stain, then score the membrane: 0 / 1+ / 2+ / 3+."
- Antibody-pick prompt (inline): "{Dana}'s breast tumour may over-express HER2. Only a HER2-directed antibody answers that - the stain you choose IS the question you ask."
- Antibody one-liners (wrong picks): "Anti-HER2 binds the membrane receptor - the right question for a HER2 call." / "Anti-ER stains tumour NUCLEI. It reports hormone-receptor status - a different question, not HER2." / "CD20 is a B-cell lymphoma marker. On a breast carcinoma it finds nothing relevant - wrong target entirely." / "Ki67 is a nuclear proliferation marker. It reports the growth fraction, not HER2 status."
- Win notes: "HER2 IHC 3+ - positive. Strong, complete circumferential membrane staining in >10% of tumour cells - that is a 3+, and 3+ is HER2-positive. {Dana}'s breast cancer is HER2-positive. You asked the right question by choosing anti-HER2, developed a clean stain against a valid positive and negative control, and read the pattern (membrane, not cytoplasmic blush) plus the quantity - not just 'is it brown'. Real-world grounding: HER2 IHC 3+ opens HER2-directed therapy - trastuzumab, and antibody-drug conjugates such as T-DXd - because the tumour over-expresses the receptor these drugs home to."

## Diagnostics — qPCR (Ravi lab)  `[PcrRoom]`
- Banner: "Run the thermocycler to amplify the fusion transcript, then watch the curve cross threshold." / "qPCR AMPLIFICATION - fluorescence vs PCR cycle" / "Amplifying - waiting for the patient curve to cross threshold"
- How-to (inline): "This CML patient may carry the Philadelphia chromosome: the BCR-ABL1 fusion that builds a hyperactive tyrosine kinase. Fusion-specific primers amplify it only if it is present." / "Press CYCLE (E / click / the button) when the pointer sits in the glowing phase zone - Denature 95, Anneal 60, Extend 72. Each full cycle DOUBLES the DNA copies." / "Amplify until the fluorescence curve crosses the dashed threshold. The patient lane rises, the control stays flat. A crossing means BCR-ABL1 POSITIVE - read the Ct."
- Win notes: "BCR-ABL1 fusion detected (Ph+). Ct = {ct}. Chronic myeloid leukemia confirmed - a tyrosine-kinase inhibitor plugs this fusion kinase's ATP pocket, starving it of ATP so the constitutive proliferation signal switches off. The no-template control stayed flat, so the signal is specific to the fusion transcript, not contamination. And qPCR does more than detect it: the same assay quantifies BCR-ABL1 over time, so treatment response is tracked as a log reduction toward a major molecular response (MR3)."

---

# 3. Campaign-complete card  `[TumorBoard.buildCampaignComplete]`
- "Every case on the board is closed"
- "★ Congratulations, Doctor"
- "You've treated every patient on the ward - nine cancers, ten treatment modalities."
- "Experience gained across every major arm of modern oncology:" — then the list: Monoclonal antibodies & ADCC · Antibody-drug conjugates · CAR-T cell therapy · Bispecific engagers (BiTE) · Checkpoint immunotherapy · Cytotoxic chemotherapy · Radioligand therapy · Surgical resection · Radiotherapy · Targeted therapy (TKI)
- "The through-line: every tumor evolved, so no single therapy held forever - you matched the mechanism to the biology and stayed ahead of the resistance. Revisit any mechanism in the Library, replay any game from there, or hit New Game on the ward to run the whole board again."
- Button: "♥ Support cancer research"

---

# 4. Diagnostic quiz  `[i18n: quiz.*]`
Chrome: "DIAGNOSTIC QUIZ - match the therapy to the biology" · "Question {n} of {total}" · "KEY CLUE" · "✓ Correct" / "✗ Not quite" · results: "You scored {score} / {total}" → "Flawless - a practicing oncologist would nod along." / "Strong work - the core diagnostic reasoning is there." / "A solid start - revisit the cases on the ward and try again."

Each question = stem · clue · four options (correct first below) · explanation:

1. Stem: "A breast tumor is tested for HER2. The pathologist reports strong, complete membranous staining, scored 3+." · Clue: "HER2 immunohistochemistry 3+ - a strong, complete membrane stain." · Options: Trastuzumab (anti-HER2) [✓] / Imatinib / a checkpoint inhibitor / Lu-177-DOTATATE. · Explain: "A HER2 3+ score means the target is abundant and specific, so an anti-HER2 antibody such as trastuzumab can flag the cells for immune (ADCC) killing."
2. Stem: "After an initial response to trastuzumab, the breast tumor regrows. The rebiopsy now reads HER2-low." · Clue: "The rebiopsy is HER2-low - the same tumor, but far less target on each cell." · Options: Switch to a HER2 ADC such as T-DXd [✓] / push the bare antibody higher / stop all HER2 therapy / add anti-EGFR. · Explain: "A bare antibody needs dense HER2 to recruit the immune kill and slides off HER2-low cells. An antibody-drug conjugate delivers a payload that also splashes onto HER2-low neighbors - the bystander effect."
3. Stem: "A child with B-ALL relapses after CD19 CAR-T therapy. Flow cytometry shows the relapsed blasts still carry CD19." · Clue: "The relapsed blasts remain CD19-positive - the target is still on the cell." · Options: Blinatumomab, a CD19 BiTE [✓] / switch to CD22 / repeat identical CAR-T / anti-HER2. · Explain: "CD19 is retained, so stay CD19-directed - a CD19 BiTE (blinatumomab) bridges a T-cell to each blast. CD22-directed therapy is reserved for CD19-negative relapse."
4. Stem: "A melanoma is profiled before treatment. It carries a high tumor mutational burden and expresses PD-L1." · Clue: "High tumor mutational burden plus PD-L1 - a highly immunogenic tumor." · Options: A checkpoint inhibitor [✓] / a BCR-ABL TKI / Lu-177-DOTATATE / anti-HER2. · Explain: "A high mutational burden and PD-L1 make the tumor visible to the immune system, so first-line is checkpoint blockade - freeing the patient's own T-cells rather than delivering a drug that kills the cell directly."
5. Stem: "The same melanoma is also found to carry a BRAF V600E mutation." · Clue: "BRAF V600E - a MAPK growth switch locked in the on state." · Options: Combined BRAF and MEK inhibitors [✓] / BCR-ABL TKI / anti-CD19 CAR-T / SSTR2 radioligand. · Explain: "V600E jams the MAPK cascade on. Blocking BRAF together with MEK downstream switches the signal off, and the paired MEK inhibitor also curbs resistance."
6. Stem: "Across many tumor types, one biomarker strongly predicts benefit from a checkpoint inhibitor." · Clue: "Which feature flags a tumor as likely to respond to immunotherapy?" · Options: Mismatch-repair deficiency (MSI-high) [✓] / KRAS G12 / HER2 amplification / BCR-ABL1 fusion. · Explain: "Mismatch-repair-deficient (MSI-high) tumors accumulate many mutations, which makes them immunogenic and responsive to checkpoint blockade - unlike a mismatch-repair-proficient (MSS) tumor."
7. Stem: "A colon adenocarcinoma is profiled: KRAS-mutant, BRAF wild-type, and mismatch-repair proficient (MSS)." · Clue: "KRAS-mutant and MSS - the targeted and immune doors are both closed." · Options: A cytotoxic chemo backbone such as FOLFOX [✓] / anti-EGFR / checkpoint inhibitor / HER2 ADC. · Explain: "A KRAS mutation acts downstream of EGFR, so anti-EGFR antibodies cannot help; MSS predicts a checkpoint inhibitor will not work either. That leaves cytotoxic chemotherapy to do the heavy lifting."
8. Stem: "A well-differentiated neuroendocrine tumor lights up intensely on a Ga-68-DOTATATE PET scan." · Clue: "Intense SSTR2 uptake on Ga-68-DOTATATE - the receptor is confirmed on the tumor." · Options: Lu-177-DOTATATE [✓] / imaging rules out targeted treatment / anti-HER2 / BRAF+MEK. · Explain: "This is theranostics: image the SSTR2 target with Ga-68, then treat the very same target with Lu-177-DOTATATE, whose beta particles also crossfire nearby cells. The kidneys are the dose-limiting organ."
9. Stem: "A localized, high-grade soft-tissue sarcoma is taken to the operating room for curative-intent surgery." · Clue: "What defines an adequate cancer resection?" · Options: An R0 resection - microscopically clear margins [✓] / R1 (ink on tumor) / debulking / repeat biopsy. · Explain: "R0 means the whole tumor is removed inside a cuff of normal tissue with clear margins. A positive margin (R1, ink on tumor) is the strongest driver of local recurrence."
10. Stem: "A pancreatic-head cancer is staged on a pancreatic-protocol CT. The tumor encases the superior mesenteric artery by more than 180 degrees." · Clue: "The tumor wraps a major artery (the SMA) - locally advanced disease." · Options: Chemoradiation, because unresectable [✓] / immediate Whipple / checkpoint alone / no treatment. · Explain: "Arterial encasement makes the tumor locally advanced and unresectable - surgery cannot achieve a clear margin. Radiation leads, cross-firing beams onto the tumor while sparing the kidney, bowel, and cord."
11. Stem: "A patient with chronic myeloid leukemia carries the BCR-ABL1 fusion created by the Philadelphia chromosome." · Clue: "BCR-ABL1 is a single, constitutively active tyrosine kinase driving the disease." · Options: A TKI such as imatinib [✓] / checkpoint inhibitor / radioligand / wide resection. · Explain: "One always-on kinase drives the whole leukemia, which makes it the ideal target - a tyrosine-kinase inhibitor plugs its ATP pocket and switches the signal off."
12. Stem: "On a first-generation TKI, the CML acquires a T315I gatekeeper mutation and the BCR-ABL1 transcript climbs again." · Clue: "The T315I gatekeeper mutation resists imatinib and the standard 2nd-generation ATP-site TKIs." · Options: Ponatinib or asciminib [✓] / imatinib / nilotinib / dasatinib. · Explain: "T315I blocks the ATP-pocket TKIs. Ponatinib reaches past the gatekeeper, and asciminib binds the separate allosteric (myristoyl) pocket, so both stay active against T315I."

---

# 5. Sepsis — notes & key text  `[i18n: sepsis.*]`
- Title/subtitle: "WARD · 3 AM - FEBRILE NEUTROPENIA" / "Arun is neutropenic after his chemotherapy and has spiked a fever overnight. Recognize sepsis and stabilize him before the golden hour runs out."
- How-to  `[i18n: howto.sepsis.*]`: Why: "After chemo the patient has almost no neutrophils, so an infection can race to septic shock. Empiric antibiotics within the hour are the one action that changes survival." · Do: "Walk to a station, hold E to act. RECOGNISE first: draw cultures + lactate to gauge the shock, which unlocks the bundle. Then GIVE it: oxygen, antibiotics, fluids, and pressors if fluids will not hold the pressure." · Goal: "Antibiotics FAST - the infection worsens every minute - then keep every vital steady while they take hold. It is the real Sepsis Six: take bloods, then give the bundle."
- Win note: "You ran the full Sepsis Six and empiric broad-spectrum antibiotics reached Arun at {min} min - inside the golden hour. Cultures before antibiotics, lactate to read the perfusion, fluids titrated (not poured) and then pressors when the pressure would not hold on fluids alone, oxygen for the sats. In febrile neutropenia the first antibiotic dose within 60 minutes is the single action that changes survival - but none of the bundle may delay that dose."
- Lose (no antibiotics): "Arun tipped into septic shock and the antibiotics never went up - his {vital} crossed the line. Febrile neutropenia is an emergency: give empiric broad-spectrum IV antibiotics within the hour, before imaging and before culture results. Take cultures first only if it does not delay the dose."
- Lose (too late): "Arun tipped into septic shock. Antibiotics did not reach him until {min} min, and by then his {vital} had crossed into shock. Recognize febrile neutropenia early and give empiric antibiotics fast - the clock is the enemy."
- Hint: "You have one pair of hands - actions take time. Antibiotics within the hour are the priority; do not wait for cultures."
- (There are ~80 more short HUD/action micro-labels in `sepsis.*` - station verbs, reassess reads, event alerts. Say the word and I'll list them.)

---

# 6. Exit hatch & misc chrome  `[i18n]`
- Exit hatch (every room): "‹ Leave" / "Leave this case?" / "You can pick it up again from the ward. Nothing's saved yet." / "Leave the simulator and head back?" / "Leave" / "Stay"  `[exit.*]`
- How-to card chrome: "How to play" / "Begin ▸" / "Why" / "Do" / "Goal"  `[howto.*]`
- Audio/UI toggles: "Music: on/off" · "SFX: on/off" · "Sound: on/off"  `[common.*]`
- Break room card: "MID-SHIFT" / "A minute in the break room"  `[story.break.*]`

---

*Not pulled in full: SurgeryRoom's assembled R0/R1 result strings, the ~80 sepsis HUD micro-labels, and the Library mechanism-card bodies / glossary / key-papers (those live in `LibraryRoom.ts` + `data/`). Ask and I'll add any section.*
