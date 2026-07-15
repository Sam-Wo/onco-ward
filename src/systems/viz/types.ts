import Phaser from 'phaser'

// Shared contract for the animated MECHANISM PANELS (one per weaker case). Each panel is a
// self-contained, config-free visual explainer built in the GeneScape mould: constructed at a
// top-left (x, y) with a (w, h) drawing area, it owns every object/tween/timer it creates and tears
// them all down in destroy(). It is surfaced in BOTH the case briefing AND the Library
// Scans/Simulator station, so it must NOT assume anything about the host scene beyond a Phaser.Scene.
//
// Conventions every panel MUST follow (so the VizLab harness and the Library can treat them alike):
//   • default export a class implementing MechPanel with EXACTLY this constructor signature.
//   • draw only within the [x, y, x+w, y+h] rect (x,y = top-left, like GeneScape/SlideViewer).
//   • pull all colours from PAL and all text from FONT/css (../config) — no hard-coded palette.
//   • play() (re)starts the animation from the top; it may loop. destroy() removes EVERYTHING and
//     stops every tween/timer (no leaks when the host swaps panels).
export interface MechPanel {
  play(): void
  destroy(): void
}

export type MechPanelCtor = new (scene: Phaser.Scene, x: number, y: number, w: number, h: number) => MechPanel
