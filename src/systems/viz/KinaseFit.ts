// Structural-fit drawing helpers for the KinaseRoom minigame (CML / BCR-ABL). This is the visual
// vocabulary of a "lock and key" puzzle: a BCR-ABL kinase with an ATP pocket that has a SHAPE (a
// keyway), and TKI "keys" whose shape either fits that keyway or bounces off it.
//
// The whole biology lives in one idea: a TKI is an ATP-competitive inhibitor - a small molecule
// shaped to slot into the kinase's ATP-binding pocket and switch it OFF. The T315I "gatekeeper"
// mutation swaps a small residue for a bulky one, changing the pocket's shape so imatinib no longer
// fits - you need a differently-shaped 3rd-generation TKI (ponatinib) to reach past it.
//
// So each pocket carries a `Keyway` ('wt' or 't315i') and so does each key; keyFits() is a pure
// shape test. These are stateless draw functions (no MechPanel timeline) so the scene can redraw
// many kinases cheaply each frame. Everything pulls colour from PAL - no hard-coded palette.
import Phaser from 'phaser'
import { PAL } from '../../config'

export type Keyway = 'wt' | 't315i'

const TAU = Math.PI * 2

// A key of shape kd seats a pocket of shape kp only when the shapes agree (structural complementarity).
export function keyFits(kd: Keyway, kp: Keyway): boolean {
  return kd === kp
}

// The two-lobed kinase body, centred on the pocket (x, y). The pocket sits in the cleft between the
// smaller upper N-lobe and the larger lower C-lobe (where ATP is normally bound and burned).
export function drawKinaseBody(g: Phaser.GameObjects.Graphics, x: number, y: number, dim = false): void {
  const a = dim ? 0.55 : 1
  // drop shadow
  g.fillStyle(0x000000, 0.22 * a).fillEllipse(x, y + 52, 96, 22)
  // C-lobe (larger, lower)
  g.fillStyle(PAL.panelHi, a).fillEllipse(x, y + 22, 92, 74)
  g.fillStyle(PAL.wallHi, 0.32 * a).fillEllipse(x - 12, y + 12, 56, 44)
  g.lineStyle(2, PAL.line, 0.9 * a).strokeEllipse(x, y + 22, 92, 74)
  // N-lobe (smaller, upper)
  g.fillStyle(PAL.wall, a).fillEllipse(x, y - 22, 74, 50)
  g.fillStyle(PAL.wallHi, 0.4 * a).fillEllipse(x - 10, y - 28, 44, 28)
  g.lineStyle(2, PAL.line, 0.9 * a).strokeEllipse(x, y - 22, 74, 50)
  // the cleft shadow between the lobes - where the ATP pocket sits
  g.fillStyle(0x000000, 0.26 * a).fillEllipse(x, y - 4, 72, 22)
}

// The ATP pocket, drawn as a keyed socket. 'wt' has a clean downward wedge keyway (teal). 't315i'
// has a bulky red gatekeeper residue crowding the mouth and a narrow off-set keyway - imatinib's wide
// wedge can't reach past it. When silenced, the rim + a seated key token recolour to the drug.
export function drawPocket(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  r: number,
  way: Keyway,
  opts: { silenced?: boolean; seatColor?: number } = {},
): void {
  const silenced = !!opts.silenced
  const baseRim = way === 't315i' ? PAL.bad : PAL.antigen
  const rim = silenced && opts.seatColor !== undefined ? opts.seatColor : baseRim

  // socket mouth
  g.fillStyle(PAL.ink, 1).fillCircle(x, y, r)
  g.fillStyle(0x000000, 0.5).fillCircle(x, y + 2, r - 4)

  if (way === 'wt') {
    // downward wedge keyway (a V-slot at the top of the pocket)
    g.fillStyle(PAL.bg, 1).fillTriangle(x - r * 0.5, y - r + 2, x + r * 0.5, y - r + 2, x, y + r * 0.2)
    g.lineStyle(2, rim, 0.85).strokeTriangle(x - r * 0.5, y - r + 2, x + r * 0.5, y - r + 2, x, y + r * 0.2)
  } else {
    // a narrow vertical keyway, offset from centre (only a slim key reaches it)
    g.fillStyle(PAL.bg, 1).fillRoundedRect(x + r * 0.08 - 3, y - r * 0.66, 6, r * 1.24, 2)
    g.lineStyle(1.5, PAL.warn, 0.8).strokeRoundedRect(x + r * 0.08 - 3, y - r * 0.66, 6, r * 1.24, 2)
  }

  // rim
  g.lineStyle(3, rim, 0.95).strokeCircle(x, y, r)

  if (way === 't315i' && !silenced) {
    // the T315I gatekeeper: a bulky isoleucine residue blocking the pocket entrance
    g.fillStyle(PAL.bad, 0.95).fillCircle(x - r * 0.34, y - r * 0.78, r * 0.5)
    g.fillStyle(PAL.decoyB, 0.9).fillCircle(x + r * 0.12, y - r * 0.72, r * 0.38)
    g.lineStyle(1.5, PAL.cream, 0.5).strokeCircle(x - r * 0.34, y - r * 0.78, r * 0.5)
  }

  if (silenced && opts.seatColor !== undefined) {
    // a seated TKI plug filling the pocket
    drawKeyToken(g, x, y, r * 0.82, way, opts.seatColor, 0.5)
  }
}

// A drug "key": a rounded hexagon body plus a shape-specific tab. 'wt' keys (imatinib) carry a wide
// downward wedge; 't315i' keys (ponatinib) carry a slim prong that reaches past the gatekeeper.
export function drawKeyToken(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  r: number,
  way: Keyway,
  color: number,
  tabAlpha = 1,
): void {
  // the tab (drawn first so the body overlaps its root)
  if (way === 'wt') {
    g.fillStyle(color, tabAlpha).fillTriangle(cx - r * 0.42, cy + r * 0.5, cx + r * 0.42, cy + r * 0.5, cx, cy + r * 1.18)
  } else {
    g.fillStyle(color, tabAlpha).fillRoundedRect(cx - r * 0.16, cy + r * 0.3, r * 0.32, r * 0.9, 2)
  }
  // hexagon body
  const pts: Phaser.Math.Vector2[] = []
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * TAU - Math.PI / 2
    pts.push(new Phaser.Math.Vector2(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r))
  }
  g.fillStyle(color, 1).fillPoints(pts, true)
  g.lineStyle(1.5, PAL.ink, 0.8).strokePoints(pts, true, true)
  g.fillStyle(0xffffff, 0.4).fillCircle(cx - r * 0.32, cy - r * 0.32, r * 0.22)
}
