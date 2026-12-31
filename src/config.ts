// Shared constants + the locked palette. See art/STYLE_GUIDE.md - every generated asset and
// every procedural texture pulls from these same hexes so the ward, the UI, and the tumor
// biology all read as one game.

export const GAME_W = 960
export const GAME_H = 540
export const TILE = 32 // hub tile size (px)

// Build version - shown small on the title + ward so playtesters can quote what they played.
// Bump this on every deploy (kept in step with package.json "version").
export const VERSION = 'v0.8.0'

// Palette (LOCKED). A calm 2.5D hospital - cool clinical teals and slate, warm human accents,
// and vivid magenta tumor biology so clone blobs pop against the ward.
export const PAL = {
  bg: 0x0e1116,
  ink: 0x151b24,
  panel: 0x1e2733,
  panelHi: 0x2a3644,
  line: 0x3b4a5a,

  // ward surfaces
  floor: 0x2b6f6a,
  floorAlt: 0x2f7a74,
  wall: 0x39485a,
  wallHi: 0x4a5d72,
  door: 0x8a6a4a,
  doorLocked: 0x4a4550,

  // warm ward (Hub overhaul) - a lived-in hospital: warm oak floors, wood-trimmed walls, soft
  // room-coded floor tints, and furniture. Reads warmer than the clinical teal without clashing
  // with the cool minigames (which keep the palette above).
  wardFloor: 0xcabb9c,
  wardFloorAlt: 0xc0b08e,
  wardSeam: 0x9a8a68,
  roomFloorBoard: 0xbfbdd2, // Tumor Board room (cool paper-lilac)
  roomFloorLib: 0xccc6ac, // Library (parchment)
  roomFloorPharm: 0xd2c4a6, // Pharmacy (warm sand)
  bayFloor: 0xd6c7b0, // patient bay patch
  wallFace: 0x7c6247, // wood wall face
  wallTop: 0xa5865e, // lit top cap
  wallBase: 0x4f3d2c, // dark skirting
  wood: 0x8a6a4a,
  woodHi: 0xac8a5f,
  plantLeaf: 0x5f8a4e,
  plantHi: 0x7cab63,
  bedFrame: 0x9fb0bd,
  sheet: 0xece7dd,
  blanket: 0x6a9bb0,

  // ink / paper
  cream: 0xf2ede3,
  muted: 0x93a1b0,

  // people
  coat: 0xeef2f7,
  scrub: 0x5bb3c9,
  skin: 0xd6a781,
  skin2: 0x9e6b45,
  hair: 0x2e2733,

  // biology
  tumor: 0xb5479b, // HER2+ clone body
  tumorLo: 0x7c5077, // antigen-low clone (dimmer, for later beats)
  antigen: 0x6fe3c8, // HER2 receptor - the true target
  decoyA: 0xe6b34d, // decoy receptor (amber)
  decoyB: 0xe0674f, // decoy receptor (red-orange)
  antibody: 0xdfe8f2, // trastuzumab token
  nk: 0x7ed957, // NK cell / immune effector (ADCC)

  // feedback
  good: 0x6fcf7f,
  warn: 0xe6b34d,
  bad: 0xe0674f,
} as const

// Cozy Ward UI theme - warm espresso, walnut, brass, and chart-parchment used across the walkable
// hospital (Hub, Cantina, Dialog boxes) so UI chrome harmonizes with the honey-wood rooms instead of
// clashing in cold clinical slate. Minigames keep `PAL` above so fluorescent biology still pops.
export const WARM = {
  ink: 0x221914,
  panel: 0x2e221b,
  panelHi: 0x3e2f25,
  line: 0x6b523e,
  brass: 0xd9ad73,
  gold: 0xf3c778,
  cream: 0xf6efe2,
  muted: 0xbda892,
  shadow: 0x23160e,
} as const

// Numeric 0xRRGGBB → CSS "#rrggbb" for Phaser text styles.
export const css = (n: number): string => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6)

export const FONT = 'system-ui, "Segoe UI", sans-serif'
