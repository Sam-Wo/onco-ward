# Onco-Ward

**A narrative oncology game where the drug's mechanism is the game mechanic.** You work a hospital ward, read each case at the tumor board, and treat it by playing how the therapy really works. Then the tumor evolves, and the same weapon stops working.

**[Play it in your browser → onco-ward.xyz](https://onco-ward.xyz)** · **[Play on itch.io → samwo.itch.io/onco-ward](https://samwo.itch.io/onco-ward)** · free, no install, no account

![Walking the ward corridor](docs/img/hub_walk.gif)

![The game loop: tumor board, treat, tumor evolves, switch therapy](docs/img/game_loop.svg)

## What you play

<table>
<tr>
<td><img src="docs/img/tumor_board.png" alt="Tumor board briefing"><br><sub><b>Tumor board.</b> Every case starts with imaging, biomarkers and a decision.</sub></td>
<td><img src="docs/img/antibody.png" alt="Antibody therapy minigame"><br><sub><b>Antibody therapy.</b> Dock trastuzumab onto HER2, then call in the NK cells.</sub></td>
</tr>
<tr>
<td><img src="docs/img/checkpoint.png" alt="Checkpoint inhibitor minigame"><br><sub><b>Checkpoint inhibitor.</b> Release the brakes on T cells without letting immune side-effects pile up.</sub></td>
<td><img src="docs/img/radiation.png" alt="Radiation therapy minigame"><br><sub><b>Radiation.</b> Converge weak beams on the tumor while sparing kidney, bowel and cord.</sub></td>
</tr>
<tr>
<td><img src="docs/img/ihc.png" alt="Immunohistochemistry minigame"><br><sub><b>Diagnostics lab.</b> Stain and score a HER2 biopsy.</sub></td>
<td><img src="docs/img/ngs.png" alt="Sequencing minigame"><br><sub><b>Sequencing.</b> Call bases, align reads, find the driver mutation and match it to a drug.</sub></td>
</tr>
<tr>
<td colspan="2"><img src="docs/img/vaccine.png" alt="Personalized mRNA cancer vaccine minigame"><br><sub><b>Personalized mRNA vaccine.</b> Filter out self-antigens and HLA non-binders to encode a polyclonal neoantigen strand, then prime dendritic cells alongside anti-PD-1.</sub></td>
</tr>
</table>

## What's inside

- **14 treatment minigames:** antibody (ADCC), antibody-drug conjugate, CAR-T, bispecific T-cell engager, checkpoint inhibitor, personalized mRNA neoantigen vaccine, chemotherapy, radioligand therapy, surgery, external-beam radiation, brachytherapy, two tyrosine-kinase-inhibitor games, and a neutropenic-sepsis emergency.
- **7 diagnostics minigames:** flow cytometry, qPCR, HER2 immunohistochemistry, FISH, PD-L1 scoring, next-generation sequencing, and RECIST response assessment.
- **9 patient cases** across a multi-day campaign, with a tumor board, a point-and-click diagnostics lab, a library of mechanism cards and key papers, a pharmacy, and story scenes between shifts.
- **Resistance as the throughline.** Tumors change between rounds: antigen loss, subclonal immune escape, gatekeeper mutations, dedifferentiation. Sequencing and switching therapy is the skill the game teaches.
- **Built for non-gamers and clinicians alike.** One-hand mouse point-and-click or keyboard (`WASD + E`) controls, touch support on phones/tablets, live first-move coaching, a class-named **General Audience** mode vs. molecule-named **Attending Mode**, and an optional attending-assist fallback so no one gets stuck.
- **Five languages:** English, German, French, Spanish, and Italian.
- **Cited sources.** The in-game "Key Papers" list was cross-checked against PubMed records.

## Design principles

1. **Mechanism = mechanic.** Each minigame's controls map onto the biology of that therapy. It is never a generic game with a medical skin.
2. **Show, then tell.** Cause and effect come first; explainer cards are optional and never block play.
3. **Familiar genres.** Aiming, timing, docking and matching, so the onboarding cost is low.
4. **Small and hand-authored.** A designed campaign, not procedural content.

The original design document is in [`oncology-game-design-doc.md`](oncology-game-design-doc.md).

## Run it locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/
```

Requires Node 18 or newer. In the dev server, append `#dev` to the URL for a scene launcher, or `#CarTRoom` (any scene key) to jump straight into a minigame in practice mode.

## Tech

- [Phaser 3](https://phaser.io), TypeScript and Vite. The build is a static site with no backend; saves live in the browser.
- **Audio is synthesised in code.** There are no sound files.
- **Art is AI-assisted and pixel-locked** onto a unified `2×` orthographic pixel grid with warm espresso outlines using [`tools/harmonize-art.mjs`](tools/harmonize-art.mjs) and the generator scripts in [`tools/`](tools). The histology slides and scans are illustrations, not real patient images. The game runs without any API keys; keys are only needed to regenerate art (see [`.env.example`](.env.example)).
- `deploy/` holds the Caddy and Docker Compose files used to serve the built game.

## About

Built by Peter F. Renz, an oncology researcher (PhD, ETH Zurich) working in cancer drug discovery. Onco-Ward is a personal project.

**It is an educational game, not medical advice.** It explains real mechanisms of cancer therapy in simplified form and must not be used to make treatment decisions.

Feedback: onco-ward@proton.me

## Licence

- **Code** (`src/`, `tools/`, build and deploy configuration): [MIT](LICENSE).
- **Art, story, dialogue and educational text** (`assets/`, `docs/`, `DIALOGUE.md`, `CARDS-AND-TOASTS.md`, the design document, and the text strings in `src/i18n/` and `src/data/`): [CC BY-NC 4.0](LICENSE-ASSETS.md). You may share and adapt them with attribution, but not for commercial purposes.
