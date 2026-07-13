import Phaser from 'phaser'
import { PAL, TILE, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { CASE1_ID } from '../data/case1'
import { CAMPAIGN, caseById } from '../data/campaign'
import { Button, label } from '../ui/widgets'

// The Hospital hub (design doc §3.1) — a single-screen walkable ward. Doors are pads on the
// floor; walk onto one and press E to enter that room's scene. Patient Room 1 stays locked
// until the Tumor Board briefing is done, teaching the case loop by gating. Rooms 2–5 open
// the campaign's other cases (each carries its own briefing/resistance/epilogue).

// 30×15 tiles = 960×480; the bottom 60px is the HUD band.
// Three walled offices along the top (Tumor Board, Library, Pharmacy), each entered through a
// doorway gap, over an OPEN patient ward whose cases are beds/bays (no full walls → always
// reachable). # wall · . floor · T/L/Y office stations · P & 2–7 patient beds · @ start · N npc.
const LAYOUT = [
  '##############################',
  '#...T...#....L...#....Y......#',
  '#.......#........#...........#',
  '#.......#........#...........#',
  '####.#######.##########.######',
  '#............................#',
  '#............................#',
  '#..P......2......3......4....#',
  '#............................#',
  '#.............@..............#',
  '#............................#',
  '#..5......6......7......N....#',
  '#............................#',
  '#............................#',
  '##############################',
]

type DoorType = 'T' | 'P' | 'L' | 'Y' | '2' | '3' | '4' | '5' | '6' | '7'

interface Door {
  type: DoorType
  x: number
  y: number
  name: string
  sign: Phaser.GameObjects.Container
}

// Case doors 2–5 borrow their accent from the campaign registry so the ward reads as one game.
const DOOR_META: Record<DoorType, { name: string; color: number; caseId?: string }> = {
  T: { name: 'Tumor Board', color: PAL.scrub },
  P: { name: 'Patient Room 1', color: PAL.tumor, caseId: CASE1_ID },
  '2': { name: 'Room 2 · CAR-T', color: caseById('bcell_all')!.color, caseId: 'bcell_all' },
  '3': { name: 'Room 3 · Checkpoint', color: caseById('melanoma_checkpoint')!.color, caseId: 'melanoma_checkpoint' },
  '4': { name: 'Room 4 · Chemo', color: caseById('crc_hcc')!.color, caseId: 'crc_hcc' },
  '5': { name: 'Room 5 · RLT', color: caseById('nen_sstr')!.color, caseId: 'nen_sstr' },
  '6': { name: 'Room 6 · Surgery', color: caseById('sarcoma_surgery')!.color, caseId: 'sarcoma_surgery' },
  '7': { name: 'Room 7 · Radiation', color: caseById('pancreatic_rt')!.color, caseId: 'pancreatic_rt' },
  L: { name: 'Library', color: PAL.antigen },
  Y: { name: 'Pharmacy', color: PAL.warn },
}

// The walkable open floor of bg_ward (the central/lower mint-tiled aisle; beds & windows line the
// top and right). The player is confined here by invisible world bounds — no visible tiles.
const FLOOR = { x: 40, y: 300, w: 880, h: 178 }

// Interaction stations placed on the open floor. '@' is the entrance spawn (bottom-centre), 'N' the
// NPC; the rest are door markers whose names surface on proximity. Facilities sit in a back row,
// the patient cases in two tidy rows in front.
type StationType = DoorType | '@' | 'N'
const STATIONS: { type: StationType; x: number; y: number }[] = [
  { type: 'T', x: 150, y: 330 },
  { type: 'L', x: 370, y: 330 },
  { type: 'Y', x: 590, y: 330 },
  { type: 'P', x: 120, y: 398 },
  { type: '2', x: 258, y: 398 },
  { type: '3', x: 396, y: 398 },
  { type: '4', x: 534, y: 398 },
  { type: '5', x: 672, y: 398 },
  { type: '6', x: 258, y: 452 },
  { type: '7', x: 396, y: 452 },
  { type: 'N', x: 760, y: 430 },
  { type: '@', x: 540, y: 458 },
]

export default class Hub extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite
  private walls!: Phaser.Physics.Arcade.StaticGroup
  private doors: Door[] = []
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys
  private keyWASD!: Record<string, Phaser.Input.Keyboard.Key>
  private keyInteract!: Phaser.Input.Keyboard.Key
  private prompt!: Phaser.GameObjects.Container
  private promptLabel!: Phaser.GameObjects.Text
  private objective!: Phaser.GameObjects.Text
  private activeDoor: Door | null = null
  private npc!: { x: number; y: number }
  private newGameBtn!: Button
  private resetArmed = false
  private bobT = 0 // walk-cycle phase (a bounce + waddle while moving)

  constructor() {
    super('Hub')
  }

  create(): void {
    this.doors = []
    this.buildWorld()
    this.buildHud()
    this.setupInput()

    // Return-from-room feedback (set by minigame scenes via registry).
    const flash = this.registry.get('hubFlash') as string | undefined
    if (flash) {
      this.registry.remove('hubFlash')
      this.toast(flash)
    }
    this.refreshObjective()
  }

  private tileAt(tx: number, ty: number): string {
    if (ty < 0 || ty >= LAYOUT.length || tx < 0 || tx >= LAYOUT[ty].length) return '#'
    return LAYOUT[ty][tx]
  }

  // Room-coded floor tint: each office reads as its own room; the ward is a warm two-tone weave.
  private floorTint(tx: number, ty: number): number {
    if (ty >= 1 && ty <= 3) {
      if (tx >= 1 && tx <= 7) return PAL.roomFloorBoard
      if (tx >= 9 && tx <= 16) return PAL.roomFloorLib
      if (tx >= 18 && tx <= 28) return PAL.roomFloorPharm
    }
    return (tx + ty) % 2 === 0 ? PAL.wardFloor : PAL.wardFloorAlt
  }

  private buildWorld(): void {
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    // Full-scene painted ward (the art direction proven in the sibling project). The 16:9 image
    // fills the whole 960×540 canvas (no distortion); the HUD band overlays its bottom 60px. The
    // character walks the painted floor, confined by invisible bounds.
    this.add.image(0, 0, 'bg_ward').setOrigin(0).setDisplaySize(GAME_W, GAME_H).setDepth(0)
    this.walls = this.physics.add.staticGroup()
    this.physics.world.setBounds(FLOOR.x, FLOOR.y, FLOOR.w, FLOOR.h)

    for (const s of STATIONS) {
      if (s.type === '@') {
        this.spawnPlayer(s.x, s.y)
      } else if (s.type === 'N') {
        this.npc = { x: s.x, y: s.y }
        this.add.image(s.x, s.y - 6, 'npc_onc').setDepth(8)
        const tag = this.add.rectangle(s.x, s.y - 32, 70, 14, PAL.ink, 0.82).setStrokeStyle(1, PAL.line).setDepth(8)
        label(this, s.x, s.y - 32, 'Dr. Okafor', 10, PAL.muted).setDepth(9)
        tag.setData('x', s.x)
      } else {
        this.makeStation(s.type, s.x, s.y)
      }
    }
  }

  // A wood-trimmed wall block: lit top cap, trim highlight, dark skirting, and a soft shadow cast
  // onto the floor tile below — the depth cue that de-sterilises the flat grid.
  private drawWall(wallG: Phaser.GameObjects.Graphics, shadowG: Phaser.GameObjects.Graphics, tx: number, ty: number, x: number, y: number): void {
    wallG.fillStyle(PAL.wallFace, 1).fillRect(x, y, TILE, TILE)
    wallG.fillStyle(PAL.wallTop, 1).fillRect(x, y, TILE, 9)
    wallG.fillStyle(PAL.woodHi, 0.4).fillRect(x, y + 9, TILE, 2)
    wallG.fillStyle(PAL.wallBase, 1).fillRect(x, y + TILE - 5, TILE, 5)
    wallG.fillStyle(0x000000, 0.1).fillRect(x + TILE - 3, y, 3, TILE)
    if (this.tileAt(tx, ty + 1) !== '#') shadowG.fillStyle(0x000000, 0.18).fillRect(x, y + TILE, TILE, 9)
  }

  // A door marker sitting on the painted floor: a small arched doorway in the case accent, with a
  // compact name plate. The proximity prompt still shows "Press E — name" when you walk up.
  private makeStation(type: Door['type'], x: number, y: number): void {
    const meta = DOOR_META[type]
    const cont = this.add.container(x, y).setDepth(6)
    const shadow = this.add.ellipse(0, 15, 40, 11, 0x000000, 0.24)
    const frame = this.add.rectangle(0, -2, 34, 42, 0x5a4632).setStrokeStyle(2, meta.color)
    const leaf = this.add.rectangle(0, 0, 24, 34, 0x241f2e).setStrokeStyle(1, meta.color)
    const arch = this.add.rectangle(0, -20, 24, 8, meta.color, 0.85)
    const knob = this.add.circle(7, 2, 2.5, meta.color)
    const plateW = meta.name.length * 6 + 12
    const plate = this.add.rectangle(0, -36, plateW, 15, PAL.ink, 0.9).setStrokeStyle(1, meta.color)
    const txt = this.add.text(0, -36, meta.name, { fontFamily: FONT, fontSize: '10px', color: css(PAL.cream) }).setOrigin(0.5)
    cont.add([shadow, frame, leaf, arch, knob, plate, txt])
    this.doors.push({ type, x, y, name: meta.name, sign: cont })
  }

  // A patient bed on its own floor bay. Uses the pixel-art sprite when present; the case accent
  // rides as a small placard (its diegetic identity), with a full procedural fallback.
  private drawBed(cx: number, cy: number, accent: number): void {
    const patch = this.add.graphics().setDepth(2)
    patch.fillStyle(PAL.bayFloor, 1).fillRoundedRect(cx - 27, cy - 31, 54, 62, 8)
    patch.lineStyle(1, PAL.wardSeam, 0.35).strokeRoundedRect(cx - 27, cy - 31, 54, 62, 8)
    patch.fillStyle(0x000000, 0.18).fillEllipse(cx, cy + 25, 42, 12)
    if (this.textures.exists('prop_bed')) {
      this.add.image(cx, cy - 2, 'prop_bed').setDisplaySize(48, 62).setDepth(6)
      this.add.rectangle(cx, cy + 22, 22, 5, accent, 0.95).setDepth(7)
    } else {
      const g = this.add.graphics().setDepth(6)
      g.fillStyle(PAL.bedFrame, 1).fillRoundedRect(cx - 16, cy - 26, 32, 50, 5)
      g.fillStyle(PAL.sheet, 1).fillRoundedRect(cx - 13, cy - 22, 26, 42, 4)
      g.fillStyle(PAL.cream, 1).fillRoundedRect(cx - 11, cy - 20, 22, 11, 3)
      g.fillStyle(accent, 0.85).fillRoundedRect(cx - 13, cy - 3, 26, 23, 4)
    }
  }

  // An office desk + console (Tumor Board / Library / Pharmacy).
  private drawDesk(cx: number, cy: number, accent: number): void {
    this.add.graphics().setDepth(2).fillStyle(0x000000, 0.16).fillEllipse(cx, cy + 16, 44, 10)
    if (this.textures.exists('prop_desk')) {
      this.add.image(cx, cy - 2, 'prop_desk').setDisplaySize(46, 44).setDepth(6)
      this.add.rectangle(cx, cy - 20, 6, 6, accent, 0.95).setDepth(7)
      return
    }
    const g = this.add.graphics().setDepth(6)
    g.fillStyle(PAL.wood, 1).fillRoundedRect(cx - 22, cy - 4, 44, 22, 4)
    g.fillStyle(PAL.woodHi, 1).fillRect(cx - 22, cy - 4, 44, 4)
    g.fillStyle(PAL.ink, 1).fillRoundedRect(cx - 12, cy - 22, 24, 16, 3)
    g.fillStyle(accent, 0.9).fillRoundedRect(cx - 10, cy - 20, 20, 12, 2)
  }

  private decorate(): void {
    for (const [tx, ty] of [[1, 5], [28, 5], [1, 8], [28, 8], [1, 13], [28, 13]]) {
      if (this.tileAt(tx, ty) === '.') this.drawPlant(tx * TILE + TILE / 2, ty * TILE + TILE / 2)
    }
    this.drawBench(13 * TILE + 16, 13 * TILE + 4)
    this.drawBench(16 * TILE + 16, 13 * TILE + 4)
    // a couple of clinic chairs flanking the offices for lived-in detail
    for (const [tx, ty] of [[8, 6], [17, 6]]) {
      if (this.tileAt(tx, ty) === '.') this.drawChair(tx * TILE + TILE / 2, ty * TILE + TILE / 2)
    }
    for (const tx of [3, 12, 22]) this.drawPoster(tx * TILE + TILE / 2, 6) // on the top building wall
  }

  private drawChair(cx: number, cy: number): void {
    this.add.graphics().setDepth(2).fillStyle(0x000000, 0.14).fillEllipse(cx, cy + 10, 20, 6)
    if (this.textures.exists('prop_chair')) {
      this.add.image(cx, cy, 'prop_chair').setDisplaySize(26, 30).setDepth(6)
      return
    }
    const g = this.add.graphics().setDepth(6)
    g.fillStyle(PAL.scrub, 1).fillRoundedRect(cx - 9, cy - 6, 18, 14, 3)
    g.fillStyle(PAL.antigen, 0.5).fillRoundedRect(cx - 9, cy - 12, 18, 6, 2)
  }

  private drawPlant(cx: number, cy: number): void {
    this.add.graphics().setDepth(2).fillStyle(0x000000, 0.16).fillEllipse(cx, cy + 13, 22, 7)
    if (this.textures.exists('prop_plant')) {
      this.add.image(cx, cy, 'prop_plant').setDisplaySize(30, 38).setDepth(6)
      return
    }
    const g = this.add.graphics().setDepth(6)
    g.fillStyle(PAL.wood, 1).fillRoundedRect(cx - 8, cy + 4, 16, 12, 3)
    g.fillStyle(PAL.woodHi, 1).fillRect(cx - 8, cy + 4, 16, 3)
    g.fillStyle(PAL.plantLeaf, 1).fillCircle(cx, cy - 4, 11).fillCircle(cx - 8, cy + 2, 7).fillCircle(cx + 8, cy + 2, 7)
    g.fillStyle(PAL.plantHi, 1).fillCircle(cx - 3, cy - 7, 5)
  }

  private drawBench(cx: number, cy: number): void {
    this.add.graphics().setDepth(2).fillStyle(0x000000, 0.14).fillEllipse(cx, cy + 12, 48, 9)
    if (this.textures.exists('prop_bench')) {
      this.add.image(cx, cy, 'prop_bench').setDisplaySize(54, 30).setDepth(6)
      return
    }
    const g = this.add.graphics().setDepth(6)
    g.fillStyle(PAL.wood, 1).fillRoundedRect(cx - 20, cy - 2, 40, 12, 3)
    g.fillStyle(PAL.woodHi, 1).fillRoundedRect(cx - 20, cy - 12, 40, 6, 3)
  }

  private drawPoster(cx: number, cy: number): void {
    const g = this.add.graphics().setDepth(5)
    g.fillStyle(PAL.cream, 1).fillRoundedRect(cx - 9, cy - 11, 18, 22, 2)
    g.fillStyle(PAL.bad, 0.9).fillRect(cx - 2, cy - 7, 4, 14).fillRect(cx - 7, cy - 2, 14, 4) // red cross
  }

  private spawnPlayer(x: number, y: number): void {
    this.player = this.physics.add.sprite(x, y, 'player').setDepth(10)
    this.player.setCollideWorldBounds(true)
    const body = this.player.body as Phaser.Physics.Arcade.Body
    body.setSize(18, 12).setOffset(4, 16) // feet-ish collision box for a 2.5D feel
    this.physics.add.collider(this.player, this.walls)
  }

  private setupInput(): void {
    this.cursors = this.input.keyboard!.createCursorKeys()
    this.keyWASD = this.input.keyboard!.addKeys('W,A,S,D') as Record<string, Phaser.Input.Keyboard.Key>
    this.keyInteract = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.E)
    this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE).on('down', () => this.tryInteract())
    this.keyInteract.on('down', () => this.tryInteract())

    // floating "Press E" prompt (hidden until near a door)
    this.prompt = this.add.container(0, 0).setDepth(20).setVisible(false)
    const bg = this.add.rectangle(0, 0, 150, 28, PAL.ink, 0.95).setStrokeStyle(1, PAL.cream)
    this.promptLabel = this.add
      .text(0, 0, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) })
      .setOrigin(0.5)
    this.prompt.add([bg, this.promptLabel])
  }

  private buildHud(): void {
    this.add.rectangle(0, GAME_H - 60, GAME_W, 60, PAL.ink).setOrigin(0).setDepth(15)
    this.add.rectangle(0, GAME_H - 60, GAME_W, 2, PAL.line).setOrigin(0).setDepth(15)
    this.objective = this.add
      .text(20, GAME_H - 44, '', { fontFamily: FONT, fontSize: '16px', color: css(PAL.cream) })
      .setDepth(16)
    const mode = State.difficulty === 'attending' ? 'Attending Mode' : 'General Audience'
    this.add
      .text(GAME_W - 20, GAME_H - 46, `${mode}   ·   WASD / arrows to move · E to enter`, {
        fontFamily: FONT,
        fontSize: '13px',
        color: css(PAL.muted),
      })
      .setOrigin(1, 0)
      .setDepth(16)

    // New Game / reset — a playtesting convenience; two-tap to avoid an accidental wipe.
    this.newGameBtn = new Button(this, {
      x: GAME_W - 82,
      y: GAME_H - 17,
      w: 132,
      h: 26,
      label: 'New Game',
      color: PAL.panel,
      textColor: PAL.cream,
      onClick: () => this.onNewGame(),
    })
    this.newGameBtn.setDepth(17)
  }

  private onNewGame(): void {
    if (!this.resetArmed) {
      this.resetArmed = true
      this.newGameBtn.setLabel('Confirm reset?')
      this.toast('Reset all progress? Click New Game again to confirm.', 3000)
      this.time.delayedCall(3200, () => {
        this.resetArmed = false
        this.newGameBtn.setLabel('New Game')
      })
      return
    }
    State.reset()
    this.registry.set('hubFlash', 'New game — all progress cleared. Start at the Tumor Board.')
    this.scene.restart()
  }

  private refreshObjective(): void {
    const active = CAMPAIGN.find((cd) => !State.case(cd.id).complete)
    let msg: string
    if (!active) {
      msg = 'All five cases cleared. ✓  The ward is quiet — nice work.'
    } else {
      const p = State.case(active.id)
      const room = active.id === CASE1_ID ? 'Patient Room 1 (P)' : `Room ${active.n}`
      if (!p.briefingDone) {
        msg = `Case ${active.n} — ${active.patient}  ›  review the case at the Tumor Board (T).`
      } else if (active.id === CASE1_ID && p.roomsCleared.includes('mab')) {
        msg = 'Case 1 — resistance is emerging. Return to Patient Room 1 (P) and switch to the ADC.'
      } else {
        msg = `Case ${active.n} — ${active.patient} is briefed. Treat in ${room}.`
      }
    }
    this.objective.setText(msg)
  }

  update(_t: number, delta: number): void {
    if (!this.player) return
    const speed = 180
    const b = this.player.body as Phaser.Physics.Arcade.Body
    b.setVelocity(0)
    const left = this.cursors.left.isDown || this.keyWASD.A.isDown
    const right = this.cursors.right.isDown || this.keyWASD.D.isDown
    const up = this.cursors.up.isDown || this.keyWASD.W.isDown
    const down = this.cursors.down.isDown || this.keyWASD.S.isDown
    if (left) b.setVelocityX(-speed)
    else if (right) b.setVelocityX(speed)
    if (up) b.setVelocityY(-speed)
    else if (down) b.setVelocityY(speed)
    b.velocity.normalize().scale(speed)
    if (right) this.player.setFlipX(false)
    if (left) this.player.setFlipX(true)

    // walk animation: a springy squash-and-waddle while moving; settle to neutral when idle.
    if (left || right || up || down) {
      this.bobT += delta
      const s = Math.sin(this.bobT * 0.02)
      this.player.setScale(1 + Math.abs(s) * 0.04, 1 - Math.abs(s) * 0.06)
      this.player.setRotation(s * 0.05)
    } else if (this.bobT !== 0) {
      this.bobT = 0
      this.player.setScale(1, 1).setRotation(0)
    }

    // nearest door within range
    let near: Door | null = null
    let best = 44
    for (const d of this.doors) {
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, d.x, d.y)
      if (dist < best) {
        best = dist
        near = d
      }
    }
    this.activeDoor = near
    if (near) {
      const unlocked = this.doorUnlocked(near)
      this.promptLabel.setText(unlocked ? `Press E — ${near.name}` : `${near.name} · locked`)
      this.promptLabel.setColor(css(unlocked ? PAL.cream : PAL.muted))
      this.prompt.setPosition(near.x, near.y + 30).setVisible(true)
    } else {
      this.prompt.setVisible(false)
    }

    // NPC hint proximity
    if (this.npc) {
      const dn = Phaser.Math.Distance.Between(this.player.x, this.player.y, this.npc.x, this.npc.y)
      if (dn < 40 && Phaser.Input.Keyboard.JustDown(this.keyInteract)) this.talkToNpc()
    }
  }

  private doorUnlocked(d: Door): boolean {
    const meta = DOOR_META[d.type]
    if (meta.caseId) return State.case(meta.caseId).briefingDone // review the case at the Tumor Board first
    return true
  }

  private tryInteract(): void {
    const d = this.activeDoor
    if (!d) return
    if (!this.doorUnlocked(d)) {
      this.toast(`${d.name} — review this case at the Tumor Board (T) first.`)
      return
    }
    switch (d.type) {
      case 'T':
        this.enter('TumorBoard')
        break
      case 'P': {
        const c = State.case(CASE1_ID)
        if (c.complete) this.toast('Case 1 is complete — Dana had a durable response. ✓')
        else if (c.roomsCleared.includes('mab')) this.enter('AdcRoom') // resistance beat → ADC
        else this.enter('MabRoom')
        break
      }
      case '2':
      case '3':
      case '4':
      case '5':
      case '6':
      case '7':
        this.enterCase(DOOR_META[d.type].caseId!)
        break
      case 'L':
        this.enter('LibraryRoom')
        break
      case 'Y':
        this.enter('PharmacyRoom')
        break
    }
  }

  // Cases 2–5 each launch a single self-contained minigame scene (its own briefing/epilogue).
  private enterCase(id: string): void {
    const def = caseById(id)
    if (!def) return
    if (State.case(id).complete) {
      this.toast(`${def.title} — case complete. ✓`)
      return
    }
    this.enter(def.entryScene)
  }

  private talkToNpc(): void {
    const active = CAMPAIGN.find((cd) => !State.case(cd.id).complete)
    let line: string
    if (!active) {
      line = '“Board’s clear. Every clone accounted for — go home, doctor.”'
    } else if (active.id === CASE1_ID) {
      const c = State.case(CASE1_ID)
      line = !c.briefingDone
        ? '“Dana’s panel is up in the Tumor Board. HER2 is loud on this one — start there.”'
        : !c.roomsCleared.includes('mab')
          ? '“Trastuzumab first. Get the antibody on the HER2 receptors, then call in the NK cells.”'
          : '“The quiet HER2-low clones regrew. Switch to the ADC — its payload splashes onto the neighbours.”'
    } else {
      const p = State.case(active.id)
      line = !p.briefingDone
        ? `“${active.patient}’s case is up on the board — read it at the Tumor Board, then treat in Room ${active.n}.”`
        : `“${active.patient} is prepped. Room ${active.n} whenever you’re ready.”`
    }
    this.toast(line, 3200)
  }

  private enter(scene: string): void {
    this.cameras.main.fadeOut(180, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(scene))
  }

  private toast(text: string, ms = 2400): void {
    const t = this.add.container(GAME_W / 2, 90).setDepth(30)
    const bg = this.add.rectangle(0, 0, Math.min(GAME_W - 60, text.length * 8.5 + 40), 40, PAL.ink, 0.96).setStrokeStyle(1, PAL.scrub)
    const txt = this.add
      .text(0, 0, text, { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream), align: 'center' })
      .setOrigin(0.5)
    t.add([bg, txt])
    t.setAlpha(0)
    this.tweens.add({ targets: t, alpha: 1, y: 100, duration: 180 })
    this.time.delayedCall(ms, () =>
      this.tweens.add({ targets: t, alpha: 0, y: 84, duration: 220, onComplete: () => t.destroy() }),
    )
  }
}
