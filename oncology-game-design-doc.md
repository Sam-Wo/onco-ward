# Project Working Title: "Tumor Board" (placeholder name)

A single-player narrative browser game where the player walks a pixel-art 2.5D hospital, takes on patient cases, and treats cancer using mechanistically-accurate minigames (chemo, mAbs, ADCs, CAR-T, checkpoint inhibitors, RLT). The core theme is **resistance**: tumors adapt to treatment, forcing the player to switch or combine modalities, mirroring real oncology decision-making.

Goal: fun and replayable for a general audience, while being genuinely educational and accurate enough to satisfy someone with a biology/oncology background.

---

## 1. Core Pillars

1. **Mechanism = mechanic.** Every minigame's controls should map onto the actual biology of that modality, not be an arbitrary skin on a generic game type.
2. **Resistance is the throughline.** Tumors visibly evolve between rounds. Repeating the same weapon should stop working — this teaches sequencing/combination therapy implicitly.
3. **Familiar genres, low onboarding cost.** Borrow well-worn, instantly-legible mechanics (tower defense, match-3, meter-balancing, rhythm/timing, puzzle-platformer, boids-swarm) rather than inventing new control schemes from scratch.
4. **Show, then tell.** Teach through visible cause-and-effect first (tumor sprite changes, meters, tooltips); optional deeper explainer content (mechanism cards, tumor board debriefs) is always dismissible and never blocks gameplay.
5. **Small, hand-authored campaign > big procedural system.** 5–6 patient cases, each a designed mini-arc. Replayability comes from harder modes and alternate resistance branches, not infinite content generation.

---

## 2. Tech Stack Recommendation

- **Platform:** Browser game (HTML5 Canvas or WebGL)
- **Engine:** Phaser 3 (JS/TS) — good fit for 2.5D pixel-art tile-based hub + minigame-as-scene architecture, huge community, easy to ship as a static site.
  - Alternative if the developer prefers a component-driven approach: Kaboom.js / Kaplay for lighter-weight minigame prototyping.
- **Art:** 16x16 or 32x32 pixel art tileset (hospital interior), can start with free/CC0 asset packs (e.g., Kenney.nl) for prototyping before commissioning custom art.
- **State management:** Simple global game-state object (JSON-serializable) tracking: current case, current room, tumor state (antigen expression %, resistance flags, clone composition), unlocked codex entries, completed cases, difficulty mode.
- **Persistence:** localStorage for save state (single browser, no backend needed for v1).
- **Deployment:** Static site, itch.io or similar for distribution.

---

## 3. Meta-Structure

### 3.1 Hub: The Hospital
Top-down walkable 2.5D hospital, Stardew Valley / Pokémon-style movement (arrow keys / WASD, simple collision).

Rooms in the hub:
- **Ward hallway** — connects everything, patient room doors branch off, NPCs (nurses/doctors) give flavor dialogue and hints.
- **Tumor Board room** — where each case begins. Biomarker/diagnostic info revealed here (imaging, IHC stains, biomarker panel as simplified UI). Player picks or confirms treatment branch. Doubles as the tutorial/explainer hub.
- **Patient rooms** — one per active case; door only unlocks once tumor board briefing for that case is done. Entering starts a treatment round.
- **Library/Codex room** — browse unlocked "Mechanism Cards" (see 3.3) at leisure, no time pressure.
- **Pharmacy/Lab room** — cosmetic/minor-perk unlocks as campaign progresses (e.g., faster minigame intro skips, unlockable "Attending Mode" difficulty).

### 3.2 Case Structure (applies to every patient case)
1. **Tumor Board briefing** — diagnosis revealed, biomarkers shown, player chooses/confirms first-line modality branch.
2. **Treatment Room(s)** — 1 minigame per room, sequential. Success = tumor-kill progress. Every round also has a chance (visualized, not hidden RNG) of triggering a **resistance event**.
3. **Resistance visualization** — tumor sprite (a cluster of clonal blobs) visibly changes: some blobs die, survivors mutate visually (color/marker change) reflecting the specific resistance mechanism.
4. **Branch decision** — if resistance triggers, player must pick a different/combination modality for the next room (game explains why the old one won't work as well now, via a tooltip + optional Mechanism Card).
5. **Outcome/Epilogue screen** — "Tumor Board Notes": recap of what happened biologically + real-world grounding sentence (what actually happens with real patients in this scenario). Case marked complete on the hub map.

### 3.3 Educational Layer (non-blocking)
- **Mechanism Cards** — unlock first time a modality is used. Short (~100-150 word) explainer + simple diagram. Viewable anytime in Library room.
- **Diegetic tooltips** — hovering/selecting a resistant clone in a treatment room shows *why* it resisted and hints at what might work better next.
- **Tumor Board Notes** (post-case debrief) — the "streak screen" moment; biology recap + real-world analog.
- **Difficulty toggle:**
  - *General Audience Mode* — simplified drug class names, more forgiving mechanics, more tooltip hand-holding.
  - *Attending Mode* (unlocked after first campaign clear) — real drug names, tighter mechanic tolerances, deeper biomarker detail, less hand-holding. This is the "New Game+" for replay value.

---

## 4. Modality → Minigame Mapping (reference table)

| Modality | Minigame genre | Core mechanic | What it teaches |
|---|---|---|---|
| Chemo | Meter-balancing (Overcooked-ish) | Dose slider: push tumor-kill meter up without maxing out side-effect meters (marrow/gut/hair); optional cell-cycle timing bonus window | Therapeutic index, non-specificity, cell-cycle specificity |
| mAbs | Match/spot-the-target | Drag antibody to correct surface antigen among decoy antigens; second stage = "call in support" (ADCC via NK/macrophages) | Target specificity, antigen heterogeneity, Fc effector function |
| ADCs | Two-stage puzzle-platformer | Stage 1: guide conjugate to bind correct antigen. Stage 2: navigate internalization → lysosomal cleavage → payload release; bystander splash-damage radius for antigen-low neighbors | Linker-payload logic, internalization requirement, bystander effect |
| CAR-T | Tower defense | Build phase: choose scFv + costimulatory domain (4-1BB persistence vs CD28 speed trade-off). Defense phase: waves of tumor cells; manage a cytokine-storm meter that punishes overaggression; exhaustion = stamina bar | Engineered specificity, CRS risk/reward, T-cell exhaustion |
| Checkpoint inhibitors | Puzzle release + boids swarm | "Cut the brake lines" puzzle (PD-1/PD-L1 or CTLA-4), then watch autonomous T-cell swarm clean up — player has indirect control only after release; irAE risk meter for pacing | Immune "brakes" concept, hot vs cold tumors, indirect mechanism vs CAR-T's direct control |
| RLT (bonus/finale modality) | Rhythm/precision-timing | Hit decay-window timing targets correctly (half-life as a ticking clock); dosimetry balancing similar to chemo meter but time-based | Targeted radiation logic, half-life, dosimetry |

---

## 5. Campaign: Patient Cases (v1 scope = 5, optional 6th capstone)

1. **Case 1 — HER2+ Breast Cancer** (opening case; build this one first as prototype)
   - Branch: mAb (trastuzumab) → resistance (HER2 heterogeneity/loss) → ADC (T-DXd style)
   - Teaches: "escalate same target, different weapon" logic; antigen heterogeneity
   - See Section 6 for full beat-by-beat design.

2. **Case 2 — B-ALL / Lymphoma**
   - Branch: CAR-T
   - Resistance: CD19 antigen loss/escape
   - Higher emotional stakes, dramatic tower-defense spike mid-campaign

3. **Case 3 — Melanoma**
   - Branch: Checkpoint inhibitor
   - Resistance: T-cell exclusion (cold tumor), IFN-γ pathway loss, beta-2-microglobulin/MHC-I loss
   - Teaches indirect-control mechanism, hot vs cold tumor concept

4. **Case 4 — CRC or HCC**
   - Branch: Chemo → mAb (VEGF/EGFR) → ADC
   - Resistance: efflux pumps (ABCB1/MRP1), KRAS mutation
   - Most mechanistically dense case; good "expert" showcase

5. **Case 5 — Neuroendocrine Tumor**
   - Branch: RLT
   - Resistance: SSTR downregulation
   - Finale case; least publicly known modality, "wow I didn't know this existed" moment

6. **(Optional) Case 6 — Combination Capstone**
   - Forces synthesis: e.g., checkpoint inhibitor + something to convert a cold tumor, or dual-payload ADC logic
   - Requires player to draw on lessons from all prior cases

---

## 6. Full Design: Case 1 — HER2+ Breast Cancer (build this first)

### Beat 1: Tumor Board Briefing
- Player enters Tumor Board room, meets patient case file (name, age, brief backstory — keep light, 2-3 sentences, humanizing but not heavy).
- Biomarker panel shown as simplified UI: IHC stain result revealing HER2 3+ overexpression (visual: a stained tissue sprite with visibly dense brown staining vs a "normal" comparison).
- Dialogue/tooltip explains HER2 amplification in plain language.
- Player is guided (not fully free-choice on this first case, to teach the pattern) to select **mAb (trastuzumab)** as first-line.
- Unlocks Patient Room 1 door.

### Beat 2: Treatment Room 1 — mAb minigame
- Tumor sprite: cluster of ~12-16 clonal blobs, all HER2-antigen-positive (marked with a visible surface icon).
- Match/spot-the-target mechanic: antibody icons dragged to correct antigen among 1-2 decoy surface markers (teaches specificity).
- Second stage: successful binds trigger a "call in support" mini-sequence (NK cell/macrophage sprites arrive, ADCC kill animation).
- Success threshold clears ~70-80% of blobs; remainder survive → sets up resistance beat.
- Return to hub; tumor sprite in Patient Room icon visibly shrunk but not gone.

### Beat 3: Resistance Event
- On re-entering Tumor Board or Patient Room, a short animated/dialogue beat: surviving blobs shown with reduced/absent HER2 surface marker on some (antigen loss/heterogeneity), plus a couple new lower-expressing clone visuals.
- Tooltip: "Some cells have downregulated HER2 — trastuzumab alone won't clear these as effectively anymore."
- Mechanism Card unlocked: "Antigen Heterogeneity & Target Loss" (short explainer).
- Player is prompted to select next modality: **ADC (T-DXd style)** — framed as "same target family, but a different delivery mechanism with bystander effect that can still hit lower-expressing neighbors."

### Beat 4: Treatment Room 2 — ADC minigame
- Stage 1: same bind-to-antigen mechanic as mAb room, but now includes both high-expressing and low-expressing blobs (only high-expressing are directly targetable).
- Stage 2 (puzzle-platformer): guide bound conjugate through a simple membrane-crossing/internalization maze → lysosomal cleavage trigger → payload release animation.
- Payload release creates a small "bystander" splash radius that also damages adjacent low-HER2 blobs — this is the payoff moment that visually demonstrates why ADCs can address the resistance from Beat 3.
- Success clears remaining tumor population (or drops it below a "durable response" threshold).

### Beat 5: Outcome / Epilogue
- "Tumor Board Notes" debrief screen:
  - Recap: trastuzumab reduced tumor burden but antigen-low clones persisted; T-DXd's bystander effect addressed the heterogeneous population.
  - Real-world grounding line: real HER2+ breast cancer patients who progress on trastuzumab-based regimens are often moved to T-DXd, partly for this bystander-effect reason.
- Case marked complete on hub. Codex fully unlocked for this case's two Mechanism Cards.
- Unlocks Case 2 patient room door in hallway.

### Success/Fail & Difficulty Notes
- General Audience Mode: generous timing windows, decoys are visually obvious, tooltips always available.
- Attending Mode (post-campaign unlock): real drug names shown (trastuzumab, fam-trastuzumab deruxtecan), tighter timing, decoys more subtle, optional "no full mAb response" harder variant where resistance triggers faster.

---

## 7. Open Design Questions (for later, not blocking prototype)

- Exact tumor-sprite "clone cluster" visual system — reusable across all cases, worth designing once and reusing (recommend building this as a shared component early).
- Whether combination-therapy rooms (two modalities deployed simultaneously) are needed before Case 6, or if sequential-only is sufficient for v1.
- Scope of NPC dialogue/writing — keep light for v1, can expand later.
- Sound/music — not blocking for prototype, but pixel-art hospital + gentle ambient loop suggested for hub, more tense loops for treatment rooms.

## 8. Suggested Build Order

1. Hub scene with walkable movement + collision (no content yet, just a blank hospital shell with door triggers).
2. Case 1 Tumor Board briefing scene (static UI, dialogue).
3. Case 1 Treatment Room 1 (mAb minigame) as standalone playable scene — validate the "mechanism = mechanic" feel here before building anything else.
4. Resistance event transition + tumor sprite state system (build this as a reusable system, not case-specific).
5. Case 1 Treatment Room 2 (ADC minigame).
6. Case 1 Outcome screen + hub integration (case completion state, door unlocking).
7. Only after Case 1 is fully playable end-to-end: build out Cases 2-5 using the same systems.
