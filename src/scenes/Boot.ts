import Phaser from 'phaser'
import { PAL, TILE } from '../config'
import { drawMelanomaSchematic } from '../systems/dermSchematic'

// Boot does two jobs, in order:
//   1. preload() - load any REAL art that exists under /assets (PixelLab PNGs). Nothing there
//      yet on a fresh clone; the game still runs. Drop a matching PNG in and it wins automatically.
//   2. create() - generate a procedural placeholder for every texture key that real art did NOT
//      provide, so every scene can assume its textures exist. Then hand off to the hub.
//
// The key→file map is the single source of truth for "what art can be swapped in"; art/assets.json
// (the generator manifest) mirrors these keys.

// Real-art lookup. The big art (backgrounds/histology/imaging) SHIPS as .webp only - its .png
// sources stay in the repo but are deliberately NOT globbed here, so Vite never emits the heavy PNGs.
// The small alpha art (sprites/tiles/props) ships as .png (hard pixel edges, kept lossless). The
// loader prefers a .webp match, falling back to a .png. Regenerate art → re-run optimize-assets.mjs.
const ART_WEBP = import.meta.glob('../../assets/**/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const ART_PNG = import.meta.glob('../../assets/{sprites,tiles,props}/**/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const ART_FILES: Record<string, string> = { ...ART_PNG, ...ART_WEBP }

// textureKey -> path suffix we expect it at (matched against ART_FILES keys).
const ART_MAP: Record<string, string> = {
  tile_floor: 'assets/tiles/tile_floor.png',
  tile_wall: 'assets/tiles/tile_wall.png',
  player: 'assets/sprites/player.png',
  npc_onc: 'assets/sprites/npc_onc.png',
  npc_nurse: 'assets/sprites/npc_nurse.png', // charge nurse (Nurse Bea) - lobby greeter
  npc_mum: 'assets/sprites/npc_mum.png', // Milo's mum - family-member cutscene
  arun_bed: 'assets/sprites/arun_bed.png', // Arun lying in the bed - sepsis emergency
  cyclist: 'assets/sprites/cyclist.png', // side-view cyclist for the Day-1 cold-open ride
  // Day-1 cold-open ride scenery (side-view sprites scrolled through the parallax)
  cx_tree_a: 'assets/sprites/cx_tree_a.png',
  cx_tree_b: 'assets/sprites/cx_tree_b.png',
  cx_car_a: 'assets/sprites/cx_car_a.png',
  cx_car_b: 'assets/sprites/cx_car_b.png',
  cx_lamp: 'assets/sprites/cx_lamp.png',
  cx_house: 'assets/sprites/cx_house.png',
  cx_house_b: 'assets/sprites/cx_house_b.png',
  cx_house_c: 'assets/sprites/cx_house_c.png',
  cx_shop: 'assets/sprites/cx_shop.png',
  cx_bench: 'assets/sprites/cx_bench.png',
  cx_bush: 'assets/sprites/cx_bush.png',
  cx_flowers: 'assets/sprites/cx_flowers.png',
  cx_mtn_a: 'assets/sprites/cx_mtn_a.png', // pixel-drawn snow-capped mountain ranges (distant parallax)
  cx_mtn_b: 'assets/sprites/cx_mtn_b.png',
  cx_dog: 'assets/sprites/cx_dog.png', // a roadside dog on the ride (and a ward therapy dog, later)
  // patient bust portraits (PixelLab pixflux, transparent) shown in the bedside Dialog box
  portrait_dana: 'assets/sprites/portrait_dana.png',
  portrait_milo: 'assets/sprites/portrait_milo.png',
  portrait_milo_strained: 'assets/sprites/portrait_milo_strained.png', // pale/exhausted (moderate distress) - derived from portrait_milo
  portrait_milo_flushed: 'assets/sprites/portrait_milo_flushed.png', // feverish/flushed (severe distress) - derived from portrait_milo
  portrait_sofia: 'assets/sprites/portrait_sofia.png',
  portrait_arun: 'assets/sprites/portrait_arun.png',
  portrait_greta: 'assets/sprites/portrait_greta.png',
  portrait_mara: 'assets/sprites/portrait_mara.png',
  portrait_tomas: 'assets/sprites/portrait_tomas.png',
  portrait_ravi: 'assets/sprites/portrait_ravi.png',
  portrait_nadia: 'assets/sprites/portrait_nadia.png', // relapsed B-cell lymphoma (bispecific / BiTE case)
  portrait_bea: 'assets/sprites/portrait_bea.png', // charge nurse bust for the dialog box
  portrait_okafor: 'assets/sprites/portrait_okafor.png', // attending (Tumor Board chair + ward guide) bust
  portrait_milomum: 'assets/sprites/portrait_milomum.png', // Milo's mum bust (family cutscene)
  // ward furniture (pixel-art props, background-stripped)
  prop_bed: 'assets/props/prop_bed.png',
  prop_plant: 'assets/props/prop_plant.png',
  prop_desk: 'assets/props/prop_desk.png',
  prop_chair: 'assets/props/prop_chair.png',
  prop_bench: 'assets/props/prop_bench.png',
  blob: 'assets/sprites/blob.png',
  antibody: 'assets/sprites/antibody.png',
  nk: 'assets/sprites/nk.png',
  // Realistic histology (Imagen-generated; swap for reference plates by replacing the PNGs).
  ihc_her2_3plus: 'assets/histology/ihc_her2_3plus.png',
  ihc_her2_0: 'assets/histology/ihc_her2_0.png',
  he_breast: 'assets/histology/he_breast_carcinoma.png',
  smear_ball: 'assets/histology/smear_ball.png',
  smear_cml: 'assets/histology/smear_cml.png', // chronic-phase CML peripheral smear (Ravi)
  // Radiology (Imagen-generated grayscale scans) shown in the ImagingViewer.
  mri_sarcoma: 'assets/imaging/mri_sarcoma.png',
  ct_pancreas: 'assets/imaging/ct_pancreas.png',
  pet_dotatate: 'assets/imaging/pet_dotatate.png', // real Ga-68-DOTATATE PET MIP (RLT case) - replaces the schematic
  endo_crc: 'assets/imaging/endo_crc.png', // real colonoscopy of a fungating colorectal adenocarcinoma (CRC case)
  // derm_melanoma is NOT a file - it is drawn procedurally as an ABCDE schematic (see drawMelanomaSchematic).
  // Full-scene painted room backgrounds (Imagen; the sibling project's art direction).
  bg_ward: 'assets/backgrounds/bg_ward.png',
  bg_corridor: 'assets/backgrounds/bg_corridor.png',
  bg_wardhall: 'assets/backgrounds/bg_wardhall.png',
  bg_wardhall_b: 'assets/backgrounds/bg_wardhall_b.png',
  bg_lobby: 'assets/backgrounds/bg_lobby.png',
  bg_tumorboard: 'assets/backgrounds/bg_tumorboard.png',
  bg_library: 'assets/backgrounds/bg_library.png',
  bg_pharmacy: 'assets/backgrounds/bg_pharmacy.png',
  bg_commute: 'assets/backgrounds/bg_commute.png', // exterior establishing shot for the Day-1 cold-open
  bg_breakroom: 'assets/backgrounds/bg_breakroom.png', // end-of-day staff break room (day-rollover interlude)
  bg_terrace: 'assets/backgrounds/bg_terrace.png', // hospital terrace at night - nightshift contemplation beat
  bg_cantina: 'assets/backgrounds/bg_cantina.png', // hospital staff canteen - the Okafor colleague beat over coffee
  bg_patient_room: 'assets/backgrounds/bg_patient_room.png', // single patient room (day; unused by sepsis now)
  bg_sepsis: 'assets/backgrounds/bg_sepsis.png', // single-bed resus room - the frantic-bedside sepsis emergency
  bg_lab: 'assets/backgrounds/bg_lab.png', // diagnostic lab (off the corridor) - the flow-cytometry / PCR stations
}

// Optional walk-cycle spritesheets (task #60). Convention: assets/sprites/<key>_walk.png is a HORIZONTAL
// strip of square WALK_CELL x WALK_CELL frames (PixelLab's 64 canvas; on-screen height is normalized by
// Hub.CHAR_H, so the cell size need not match the static sprite's). Drop a matching sheet in and the
// character animates when it moves; with no sheet the ward falls back to the static sprite + squash bob.
// Idle uses frame 0. Keep the standing pose readable as frame 0 so a stopped character looks right.
const WALK_CELL = 64
const DIR_CELL = 128 // 4-direction skeleton sheets are higher-res (128px cells) to match the painted backgrounds
const WALK_SHEETS: Record<string, { frames: number; fps: number }> = {
  // Every _walk sheet is now a "foot-shuffle": the character's OWN static sprite with the upper body/arms
  // held still and only the feet stepping (built by tools/gen-shuffle-all.mjs from the static PNG). Because
  // it is the real sprite's pixels, the character can never drift off-model - no ballooning limbs / colour
  // shift like the old animate-with-text strips. Understated on purpose (reads as walking at CHAR_H scale).
  player: { frames: 4, fps: 8 }, // the doctor
  npc_nurse: { frames: 4, fps: 8 }, // Nurse Bea
  npc_onc: { frames: 4, fps: 8 }, // Dr. Okafor (coat stays planted; scrub-pant legs step below it)
  npc_mum: { frames: 4, fps: 8 }, // Milo's mum
}

// 4-directional walk sheets (skeleton-animated cast). assets/sprites/<key>_dir.png is a ROW-major grid of
// <cols> x 4 cells (WALK_CELL each); rows top->bottom = down/left/right/up. Boot registers four anims
// <key>_walk_{down,left,right,up}; Hub's facing state-machine plays the row for the current heading (idle =
// that row's first frame). Preferred over the single-facing _walk sheet when both are present.
const DIR_ROWS = ['down', 'left', 'right', 'up'] as const
const DIR_SHEETS: Record<string, { cols: number; fps: number }> = {
  player: { cols: 4, fps: 8 }, // the doctor - realistic_female, calm 4-direction walk (skeleton-animated)
  npc_onc: { cols: 4, fps: 8 }, // Dr. Okafor
  npc_nurse: { cols: 4, fps: 8 }, // Nurse Bea
  npc_mum: { cols: 4, fps: 8 }, // Milo's mum
}

export default class Boot extends Phaser.Scene {
  constructor() {
    super('Boot')
  }

  preload(): void {
    const files = Object.entries(ART_FILES)
    for (const [key, suffix] of Object.entries(ART_MAP)) {
      const webp = suffix.replace(/\.png$/i, '.webp')
      const hit = files.find(([p]) => p.endsWith(webp)) ?? files.find(([p]) => p.endsWith(suffix))
      if (hit) this.load.image(key, hit[1])
    }
    // Optional walk-cycle sheets: loaded as spritesheets only when the art is actually present.
    for (const key of Object.keys(WALK_SHEETS)) {
      const suffix = `assets/sprites/${key}_walk.png`
      const webp = suffix.replace(/\.png$/i, '.webp')
      const hit = files.find(([p]) => p.endsWith(webp)) ?? files.find(([p]) => p.endsWith(suffix))
      if (hit) this.load.spritesheet(`${key}_walk`, hit[1], { frameWidth: WALK_CELL, frameHeight: WALK_CELL })
    }
    // 4-directional sheets: same lookup, loaded as <key>_dir when present.
    for (const key of Object.keys(DIR_SHEETS)) {
      const suffix = `assets/sprites/${key}_dir.png`
      const webp = suffix.replace(/\.png$/i, '.webp')
      const hit = files.find(([p]) => p.endsWith(webp)) ?? files.find(([p]) => p.endsWith(suffix))
      if (hit) this.load.spritesheet(`${key}_dir`, hit[1], { frameWidth: DIR_CELL, frameHeight: DIR_CELL })
    }
  }

  create(): void {
    this.makePlaceholders()
    this.registerWalkAnims()
    this.registerDirAnims()
    drawMelanomaSchematic(this) // ABCDE dermatoscopy schematic for the melanoma briefing
    // Dev-only URL entry: #dev opens the launcher; #<SceneKey> boots straight into that scene in
    // practice mode (e.g. localhost:5177/#CarTRoom). Stripped from the shipped build.
    if (import.meta.env.DEV) {
      const hash = location.hash.replace(/^#/, '')
      if (hash === 'dev') return void this.scene.start('DevMenu')
      if (hash && this.game.scene.getScene(hash)) return void this.scene.start(hash, { practice: true, returnScene: 'DevMenu' })
    }
    this.scene.start('Intro')
  }

  // Register a looping walk anim for every character whose _walk sheet actually loaded. No-op when the
  // art is absent, so the ward keeps its static-sprite + squash-bob fallback (see Hub).
  private registerWalkAnims(): void {
    for (const [key, cfg] of Object.entries(WALK_SHEETS)) {
      if (!this.textures.exists(`${key}_walk`) || this.anims.exists(`${key}_walk`)) continue
      this.anims.create({
        key: `${key}_walk`,
        frames: this.anims.generateFrameNumbers(`${key}_walk`, { start: 0, end: cfg.frames - 1 }),
        frameRate: cfg.fps,
        repeat: -1,
      })
    }
  }

  // For every loaded <key>_dir sheet, register one looping anim per row: <key>_walk_{down,left,right,up}.
  // Frames are row-major, so row r spans [r*cols, r*cols+cols-1]. No-op when the art is absent.
  private registerDirAnims(): void {
    for (const [key, cfg] of Object.entries(DIR_SHEETS)) {
      if (!this.textures.exists(`${key}_dir`)) continue
      DIR_ROWS.forEach((dir, r) => {
        const animKey = `${key}_walk_${dir}`
        if (this.anims.exists(animKey)) return
        this.anims.create({
          key: animKey,
          frames: this.anims.generateFrameNumbers(`${key}_dir`, { start: r * cfg.cols, end: r * cfg.cols + cfg.cols - 1 }),
          frameRate: cfg.fps,
          repeat: -1,
        })
      })
    }
  }

  // ---- Procedural placeholders (only for keys real art didn't supply) ----
  private makePlaceholders(): void {
    const g = this.add.graphics()
    const need = (k: string) => !this.textures.exists(k)

    // Hospital floor tile - teal with a faint seam so movement reads.
    if (need('tile_floor')) {
      g.clear()
      g.fillStyle(PAL.floor, 1).fillRect(0, 0, TILE, TILE)
      g.fillStyle(PAL.floorAlt, 1).fillRect(0, 0, TILE / 2, TILE / 2).fillRect(TILE / 2, TILE / 2, TILE / 2, TILE / 2)
      g.lineStyle(1, PAL.bg, 0.25).strokeRect(0.5, 0.5, TILE - 1, TILE - 1)
      g.generateTexture('tile_floor', TILE, TILE)
    }

    // Wall tile - slate block with a top-left highlight (soft 2.5D bevel).
    if (need('tile_wall')) {
      g.clear()
      g.fillStyle(PAL.wall, 1).fillRect(0, 0, TILE, TILE)
      g.fillStyle(PAL.wallHi, 1).fillRect(0, 0, TILE, 5)
      g.fillStyle(PAL.bg, 0.35).fillRect(0, TILE - 4, TILE, 4)
      g.generateTexture('tile_wall', TILE, TILE)
    }

    // Player - top-down oncologist: white coat shoulders, head, hair, soft shadow. 26×30.
    if (need('player')) {
      g.clear()
      g.fillStyle(PAL.bg, 0.18).fillEllipse(13, 27, 20, 7)
      g.fillStyle(PAL.coat, 1).fillRoundedRect(2, 12, 22, 14, 6)
      g.fillStyle(PAL.scrub, 1).fillRect(11, 12, 4, 14) // scrub V
      g.fillStyle(PAL.skin, 1).fillCircle(13, 10, 8)
      g.fillStyle(PAL.hair, 1).fillRoundedRect(5, 2, 16, 7, 4)
      g.generateTexture('player', 26, 30)
    }

    // NPC oncologist - same build, scrub-blue coat so they read as staff, not the player.
    if (need('npc_onc')) {
      g.clear()
      g.fillStyle(PAL.bg, 0.18).fillEllipse(13, 27, 20, 7)
      g.fillStyle(PAL.scrub, 1).fillRoundedRect(2, 12, 22, 14, 6)
      g.fillStyle(PAL.skin2, 1).fillCircle(13, 10, 8)
      g.fillStyle(PAL.hair, 1).fillRoundedRect(5, 2, 16, 6, 4)
      g.generateTexture('npc_onc', 26, 30)
    }

    // Tumor cell blob - drawn WHITE so each clone is tinted at runtime (body color = antigen
    // level). Soft highlight + shadow so it reads as a 3D-ish cell. 64×64.
    if (need('blob')) {
      g.clear()
      g.fillStyle(0x000000, 0.16).fillEllipse(32, 54, 44, 12)
      g.fillStyle(0xffffff, 1).fillCircle(32, 30, 24)
      g.fillStyle(0xffffff, 0.0) // keep pure white body; highlight via separate soft dot
      g.fillStyle(0xffffff, 0.9).fillCircle(24, 22, 7) // top-left sheen (still white; subtle under tint)
      g.generateTexture('blob', 64, 64)
    }

    // A generic soft round pip - receptors (tinted HER2/decoy) and particles reuse it. 16×16.
    if (need('pip')) {
      g.clear()
      g.fillStyle(0xffffff, 0.28).fillCircle(8, 8, 8)
      g.fillStyle(0xffffff, 0.6).fillCircle(8, 8, 5)
      g.fillStyle(0xffffff, 1).fillCircle(8, 8, 3)
      g.generateTexture('pip', 16, 16)
    }
    // alias used by particle emitters
    if (need('spark')) {
      this.textures.exists('pip') && this.textures.get('pip')
      g.clear()
      g.fillStyle(0xffffff, 0.35).fillCircle(8, 8, 8)
      g.fillStyle(0xffffff, 1).fillCircle(8, 8, 3)
      g.generateTexture('spark', 16, 16)
    }

    // Antibody token - a Y-shaped IgG, white so it tints. 30×30.
    if (need('antibody')) {
      g.clear()
      g.lineStyle(5, 0xffffff, 1)
      g.beginPath()
      g.moveTo(15, 28)
      g.lineTo(15, 15)
      g.moveTo(15, 15)
      g.lineTo(6, 4)
      g.moveTo(15, 15)
      g.lineTo(24, 4)
      g.strokePath()
      g.fillStyle(0xffffff, 1).fillCircle(6, 4, 3).fillCircle(24, 4, 3) // paratopes
      g.generateTexture('antibody', 30, 30)
    }

    // NK / immune effector - a round cell with a ring of little pseudopods. White → tinted green.
    if (need('nk')) {
      g.clear()
      g.fillStyle(0xffffff, 1).fillCircle(20, 20, 13)
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2
        g.fillCircle(20 + Math.cos(a) * 15, 20 + Math.sin(a) * 15, 3)
      }
      g.fillStyle(0x000000, 0.18).fillCircle(24, 22, 5) // nucleus hint
      g.generateTexture('nk', 40, 40)
    }

    g.destroy()
  }
}
