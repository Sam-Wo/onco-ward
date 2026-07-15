import Phaser from 'phaser'

// A drawn dermatoscopy SCHEMATIC of a melanoma, generated once into a texture ('derm_melanoma') and
// shown in the melanoma briefing via the ImagingViewer image path (with an ABCDE legend). A schematic
// (vs. a real photo) is cleaner, teaching-oriented, non-graphic, and fully under our control - it makes
// the ABCDE warning signs legible: an ASYMMETRIC lesion, an irregular/notched BORDER, several COLOURS
// at once (tan → brown → black + a blue-grey regression patch), over a circular dermatoscope field.

const S = 440 // texture size (square dermatoscope field)

// Palette (local, presentation): skin field + the melanin colour range + a blue-grey regression zone.
const SKIN = 0xeccaa6
const SKIN_HI = 0xf3d8ba
const BROWN = 0x7a4a28
const BROWN_D = 0x4a2c17
const BLACK = 0x18110c
const BLUEGREY = 0x74879a
const TAN = 0xc79a68

export function drawMelanomaSchematic(scene: Phaser.Scene, key = 'derm_melanoma'): void {
  if (scene.textures.exists(key)) return
  const g = scene.add.graphics()
  const cx = S / 2
  const cy = S / 2
  const R = S / 2 - 4

  // Circular skin field (transparent corners → reads as a dermatoscope aperture over the black scan field).
  g.fillStyle(SKIN, 1).fillCircle(cx, cy, R)
  g.fillStyle(SKIN_HI, 0.5).fillCircle(cx - R * 0.25, cy - R * 0.28, R * 0.45) // soft light from upper-left
  // faint healthy skin lines
  g.lineStyle(1, 0xd8b48c, 0.35)
  for (let i = -4; i <= 4; i++) g.lineBetween(cx - R, cy + i * 22, cx + R, cy + i * 22 + 8)

  // Lesion centre is OFFSET from the field centre - that off-centredness is the asymmetry (A).
  const lc = { x: cx - 26, y: cy + 14 }
  const baseR = R * 0.56

  // Irregular, notched border (B): a many-point polygon with a low-frequency bulge + per-point jitter.
  const ring = (rMul: number, jit: number): Phaser.Geom.Point[] => {
    const pts: Phaser.Geom.Point[] = []
    const N = 46
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2
      const bulge = 1 + 0.3 * Math.cos(a - 2.3) + 0.12 * Math.cos(a * 3 + 1) // asymmetric + a couple of notches
      const j = Phaser.Math.FloatBetween(1 - jit, 1 + jit)
      const r = baseR * rMul * bulge * j
      pts.push(new Phaser.Geom.Point(lc.x + Math.cos(a) * r, lc.y + Math.sin(a) * r))
    }
    return pts
  }

  // Colour zones (C), outer → inner, each smaller so they nest inside the lesion.
  g.fillStyle(TAN, 1).fillPoints(ring(1.0, 0.16), true) // tan margin
  g.fillStyle(BROWN, 1).fillPoints(ring(0.82, 0.14), true) // brown body
  g.fillStyle(BROWN_D, 1).fillPoints(ring(0.58, 0.13), true) // dark brown
  g.fillStyle(BLACK, 1).fillEllipse(lc.x - 18, lc.y - 6, baseR * 0.62, baseR * 0.5) // eccentric near-black blotch
  g.fillStyle(BLUEGREY, 0.85).fillEllipse(lc.x + baseR * 0.42, lc.y + baseR * 0.24, baseR * 0.5, baseR * 0.42) // blue-grey regression

  // Pigment speckle - small dots scattered across the lesion for texture (atypical network hint).
  for (let i = 0; i < 140; i++) {
    const a = Phaser.Math.FloatBetween(0, Math.PI * 2)
    const rr = Math.sqrt(Phaser.Math.FloatBetween(0, 1)) * baseR * 0.92
    const px = lc.x + Math.cos(a) * rr
    const py = lc.y + Math.sin(a) * rr
    g.fillStyle(i % 3 === 0 ? BLACK : BROWN_D, Phaser.Math.FloatBetween(0.35, 0.8)).fillCircle(px, py, Phaser.Math.FloatBetween(1, 3))
  }

  // Dark dermatoscope vignette around the rim.
  g.lineStyle(10, 0x0a0d10, 0.9).strokeCircle(cx, cy, R - 1)

  g.generateTexture(key, S, S)
  g.destroy()
}
