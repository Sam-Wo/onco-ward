import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { CASE1_ID } from '../data/case1'
import { CAMPAIGN, caseById } from '../data/campaign'
import { Button, label } from '../ui/widgets'
import { Audio } from '../systems/audio'

// The hospital hub — ONE walkable scene rendered in several modes over full-scene painted backgrounds:
//   • 'lobby'    — the entrance you walk into first; a door on to the corridor.
//   • 'corridor' — four doors (Tumor Board, Library, Pharmacy, Patient Wing).
//   • 'wardA'    — patient wing beds 1–4 (one pad per painted door), a "Beds 5–7 →" door.
//   • 'wardB'    — patient wing beds 5–7, a "← Beds 1–4" door.
// Doors gate on progress (a case bed stays locked until you review it at the Tumor Board). The player
// walks a painted floor, confined by invisible world bounds; interaction points are glowing floor
// pads with a name plate (the doors/beds themselves are painted into the background).

type DoorType = 'T' | 'P' | 'L' | 'Y' | '2' | '3' | '4' | '5' | '6' | '7' | 'W' | 'B' | 'C' | 'X' | 'A'
type StationType = DoorType | '@' | 'N'
type Mode = 'lobby' | 'corridor' | 'wardA' | 'wardB'

interface Door {
  type: DoorType
  x: number
  y: number
  name: string
  sign: Phaser.GameObjects.Container
}

const DOOR_META: Record<DoorType, { name: string; color: number; caseId?: string }> = {
  T: { name: 'Tumor Board', color: PAL.scrub },
  L: { name: 'Library', color: PAL.antigen },
  Y: { name: 'Pharmacy', color: PAL.warn },
  W: { name: 'Patient Wing', color: PAL.good },
  B: { name: '← Corridor', color: PAL.muted },
  C: { name: 'To the wards →', color: PAL.good },
  X: { name: 'Beds 5–7 →', color: PAL.good },
  A: { name: '← Beds 1–4', color: PAL.muted },
  P: { name: 'Dana R. · HER2', color: PAL.tumor, caseId: CASE1_ID },
  '2': { name: 'Milo T. · CAR-T', color: caseById('bcell_all')!.color, caseId: 'bcell_all' },
  '3': { name: 'Sofia L. · Checkpoint', color: caseById('melanoma_checkpoint')!.color, caseId: 'melanoma_checkpoint' },
  '4': { name: 'Arun P. · Chemo', color: caseById('crc_hcc')!.color, caseId: 'crc_hcc' },
  '5': { name: 'Greta V. · RLT', color: caseById('nen_sstr')!.color, caseId: 'nen_sstr' },
  '6': { name: 'Mara T. · Surgery', color: caseById('sarcoma_surgery')!.color, caseId: 'sarcoma_surgery' },
  '7': { name: 'Tomas K. · Radiation', color: caseById('pancreatic_rt')!.color, caseId: 'pancreatic_rt' },
}

interface SceneCfg {
  bg: string
  floor: { x: number; y: number; w: number; h: number }
  stations: { type: StationType; x: number; y: number }[]
}

// The character sprites are 48px; the painted rooms are large, so scale them up to read at a
// believable size on the floor.
const PLAYER_SCALE = 1.7
const NPC_SCALE = 1.6

// Lobby: the entrance you walk into first; one door on to the corridor/wards.
const LOBBY: SceneCfg = {
  bg: 'bg_lobby',
  floor: { x: 70, y: 300, w: 820, h: 178 },
  stations: [
    { type: 'C', x: 250, y: 312 }, // in front of the painted sliding doors (top-left)
    { type: '@', x: 470, y: 448 },
  ],
}

// Corridor: four painted doors along the back wall; pads sit on the floor in front of each.
const CORRIDOR: SceneCfg = {
  bg: 'bg_corridor',
  floor: { x: 30, y: 272, w: 900, h: 206 },
  stations: [
    { type: 'T', x: 324, y: 292 },
    { type: 'L', x: 515, y: 292 },
    { type: 'Y', x: 692, y: 292 },
    { type: 'W', x: 880, y: 292 },
    { type: 'N', x: 140, y: 430 },
    { type: '@', x: 470, y: 452 },
  ],
}

// Patient wing, split so every case lines up one-per-door (bg_wardhall reliably paints 4 doors).
// Wing A = beds 1–4, Wing B = beds 5–7. Each has "← Corridor"; A has "Beds 5–7 →", B has "← Beds 1–4".
const WARD_A: SceneCfg = {
  bg: 'bg_wardhall',
  floor: { x: 30, y: 262, w: 900, h: 216 },
  stations: [
    { type: 'P', x: 150, y: 288 },
    { type: '2', x: 360, y: 288 },
    { type: '3', x: 560, y: 288 },
    { type: '4', x: 775, y: 288 },
    { type: 'B', x: 66, y: 300 },
    { type: 'X', x: 892, y: 300 },
    { type: 'N', x: 780, y: 434 },
    { type: '@', x: 450, y: 456 },
  ],
}
const WARD_B: SceneCfg = {
  bg: 'bg_wardhall',
  floor: { x: 30, y: 262, w: 900, h: 216 },
  stations: [
    { type: '5', x: 150, y: 288 },
    { type: '6', x: 360, y: 288 },
    { type: '7', x: 560, y: 288 },
    { type: 'A', x: 892, y: 300 },
    { type: 'B', x: 66, y: 300 },
    { type: 'N', x: 780, y: 434 },
    { type: '@', x: 450, y: 456 },
  ],
}

export default class Hub extends Phaser.Scene {
  private mode: Mode = 'corridor'
  private player!: Phaser.Physics.Arcade.Sprite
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
  private muteBtn!: Button
  private resetArmed = false
  private bobT = 0
  private entering = false // brief scripted "walking in" beat in the lobby

  constructor() {
    super('Hub')
  }

  create(data?: { mode?: Mode }): void {
    this.mode = data?.mode ?? (this.registry.get('hubMode') as Mode) ?? 'corridor'
    this.registry.set('hubMode', this.mode)
    this.doors = []
    this.entering = false
    this.cameras.main.fadeIn(160, 0, 0, 0)
    const cfg = this.mode === 'lobby' ? LOBBY : this.mode === 'wardA' ? WARD_A : this.mode === 'wardB' ? WARD_B : CORRIDOR
    this.buildWorld(cfg)
    this.buildHud()
    this.setupInput()

    const flash = this.registry.get('hubFlash') as string | undefined
    if (flash) {
      this.registry.remove('hubFlash')
      this.toast(flash)
    }
    if (this.mode === 'lobby') this.doEntrance()
    this.refreshObjective()
    Audio.music('calm') // idempotent; keeps the ward ambience going
  }

  // The oncologist walks in through the entrance — a short scripted approach before you take control.
  private doEntrance(): void {
    this.entering = true
    const ty = this.player.y
    this.player.y = ty + 46
    this.player.setFlipX(false)
    this.tweens.add({
      targets: this.player,
      y: ty,
      duration: 1000,
      ease: 'Sine.inOut',
      onUpdate: () => this.player.setScale(PLAYER_SCALE, PLAYER_SCALE * (1 - Math.abs(Math.sin(this.time.now * 0.02)) * 0.05)),
      onComplete: () => {
        this.entering = false
        this.player.setScale(PLAYER_SCALE)
      },
    })
    this.toast('You arrive for rounds — head in to the wards.', 2800)
  }

  private buildWorld(cfg: SceneCfg): void {
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.image(0, 0, cfg.bg).setOrigin(0).setDisplaySize(GAME_W, GAME_H).setDepth(0)
    this.physics.world.setBounds(cfg.floor.x, cfg.floor.y, cfg.floor.w, cfg.floor.h)

    for (const s of cfg.stations) {
      if (s.type === '@') {
        this.spawnPlayer(s.x, s.y)
      } else if (s.type === 'N') {
        this.npc = { x: s.x, y: s.y }
        this.add.image(s.x, s.y - 10, 'npc_onc').setScale(NPC_SCALE).setDepth(8)
        this.add.rectangle(s.x, s.y - 32, 70, 14, PAL.ink, 0.82).setStrokeStyle(1, PAL.line).setDepth(8)
        label(this, s.x, s.y - 32, 'Dr. Okafor', 10, PAL.muted).setDepth(9)
      } else {
        this.makeStation(s.type, s.x, s.y)
      }
    }
  }

  // A glowing floor pad + name plate marking an interactable spot in front of a painted door/bed.
  private makeStation(type: DoorType, x: number, y: number): void {
    const meta = DOOR_META[type]
    const locked = meta.caseId ? !State.case(meta.caseId).briefingDone : false
    const done = meta.caseId ? State.case(meta.caseId).complete : false
    const color = locked ? PAL.doorLocked : done ? PAL.good : meta.color
    const cont = this.add.container(x, y).setDepth(6)
    const pad = this.add.ellipse(0, 0, 44, 22, color, 0.22).setStrokeStyle(2, color, 0.85)
    this.tweens.add({ targets: pad, scaleX: 1.12, scaleY: 1.12, alpha: 0.45, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    const nm = done ? `${meta.name} ✓` : meta.name
    const plateW = nm.length * 6 + 14
    const plate = this.add.rectangle(0, -26, plateW, 16, PAL.ink, 0.9).setStrokeStyle(1, color)
    const txt = this.add.text(0, -26, nm, { fontFamily: FONT, fontSize: '10px', color: css(locked ? PAL.muted : PAL.cream) }).setOrigin(0.5)
    cont.add([pad, plate, txt])
    this.doors.push({ type, x, y, name: meta.name, sign: cont })
  }

  private spawnPlayer(x: number, y: number): void {
    this.player = this.physics.add.sprite(x, y, 'player').setDepth(10).setScale(PLAYER_SCALE)
    this.player.setCollideWorldBounds(true)
    const body = this.player.body as Phaser.Physics.Arcade.Body
    body.setSize(18, 14).setOffset(15, 28) // feet box near the bottom-centre of the sprite
  }

  private setupInput(): void {
    this.cursors = this.input.keyboard!.createCursorKeys()
    this.keyWASD = this.input.keyboard!.addKeys('W,A,S,D') as Record<string, Phaser.Input.Keyboard.Key>
    this.keyInteract = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.E)
    this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE).on('down', () => this.tryInteract())
    this.keyInteract.on('down', () => this.tryInteract())

    this.prompt = this.add.container(0, 0).setDepth(20).setVisible(false)
    const bg = this.add.rectangle(0, 0, 170, 28, PAL.ink, 0.95).setStrokeStyle(1, PAL.cream)
    this.promptLabel = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0.5)
    this.prompt.add([bg, this.promptLabel])
  }

  private buildHud(): void {
    this.add.rectangle(0, GAME_H - 60, GAME_W, 60, PAL.ink).setOrigin(0).setDepth(15)
    this.add.rectangle(0, GAME_H - 60, GAME_W, 2, PAL.line).setOrigin(0).setDepth(15)
    this.objective = this.add.text(20, GAME_H - 44, '', { fontFamily: FONT, fontSize: '16px', color: css(PAL.cream) }).setDepth(16)
    const dm = State.difficulty === 'attending' ? 'Attending Mode' : 'General Audience'
    const where = this.mode === 'wardA' ? 'Patient Wing · Beds 1–4' : this.mode === 'wardB' ? 'Patient Wing · Beds 5–7' : this.mode === 'lobby' ? 'Lobby' : 'Corridor'
    this.add
      .text(GAME_W - 20, GAME_H - 46, `${where}   ·   ${dm}   ·   WASD / arrows · E to enter`, { fontFamily: FONT, fontSize: '13px', color: css(PAL.muted) })
      .setOrigin(1, 0)
      .setDepth(16)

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

    this.muteBtn = new Button(this, {
      x: GAME_W - 202,
      y: GAME_H - 17,
      w: 96,
      h: 26,
      label: Audio.muted ? 'Sound: off' : 'Sound: on',
      color: PAL.panel,
      textColor: PAL.cream,
      onClick: () => this.muteBtn.setLabel(Audio.toggleMute() ? 'Sound: off' : 'Sound: on'),
    })
    this.muteBtn.setDepth(17)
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
    this.registry.set('hubMode', 'corridor')
    this.registry.set('hubFlash', 'New game — all progress cleared. Start at the Tumor Board.')
    this.scene.start('Hub', { mode: 'corridor' })
  }

  private refreshObjective(): void {
    const active = CAMPAIGN.find((cd) => !State.case(cd.id).complete)
    let msg: string
    if (!active) {
      msg = 'Every case cleared. ✓  The ward is quiet — nice work.'
    } else {
      const p = State.case(active.id)
      if (!p.briefingDone) {
        msg = `Case ${active.n} — ${active.patient}  ›  review the case at the Tumor Board.`
      } else if (active.id === CASE1_ID && p.roomsCleared.includes('mab')) {
        msg = 'Case 1 — resistance emerging. Return to the Patient Wing and switch to the ADC.'
      } else {
        const inWard = this.mode === 'wardA' || this.mode === 'wardB'
        msg = inWard
          ? `Case ${active.n} — ${active.patient} is briefed. Walk to their bed to treat.`
          : `Case ${active.n} — ${active.patient} is briefed. Patient Wing → Beds ${active.n <= 4 ? '1–4' : '5–7'}.`
      }
    }
    this.objective.setText(msg)
  }

  update(_t: number, delta: number): void {
    if (!this.player || this.entering) return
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

    if (left || right || up || down) {
      this.bobT += delta
      const s = Math.sin(this.bobT * 0.02)
      this.player.setScale(PLAYER_SCALE * (1 + Math.abs(s) * 0.04), PLAYER_SCALE * (1 - Math.abs(s) * 0.06))
      this.player.setRotation(s * 0.05)
    } else if (this.bobT !== 0) {
      this.bobT = 0
      this.player.setScale(PLAYER_SCALE).setRotation(0)
    }

    let near: Door | null = null
    let best = 46
    for (const d of this.doors) {
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, d.x, d.y)
      if (dist < best) {
        best = dist
        near = d
      }
    }
    this.activeDoor = near
    if (near) {
      const meta = DOOR_META[near.type]
      const done = meta.caseId ? State.case(meta.caseId).complete : false
      const unlocked = this.doorUnlocked(near)
      this.promptLabel.setText(done ? `Press E — ↻ Replay ${near.name}` : unlocked ? `Press E — ${near.name}` : `${near.name} · review at the board first`)
      this.promptLabel.setColor(css(unlocked ? PAL.cream : PAL.muted))
      this.prompt.setPosition(Phaser.Math.Clamp(near.x, 90, GAME_W - 90), near.y + 34).setVisible(true)
    } else {
      this.prompt.setVisible(false)
    }

    if (this.npc) {
      const dn = Phaser.Math.Distance.Between(this.player.x, this.player.y, this.npc.x, this.npc.y)
      if (dn < 42 && Phaser.Input.Keyboard.JustDown(this.keyInteract)) this.talkToNpc()
    }
  }

  private doorUnlocked(d: Door): boolean {
    const meta = DOOR_META[d.type]
    if (meta.caseId) return State.case(meta.caseId).briefingDone
    return true
  }

  private tryInteract(): void {
    const d = this.activeDoor
    if (!d) return
    if (!this.doorUnlocked(d)) {
      this.toast(`${d.name} — review this case at the Tumor Board first.`)
      return
    }
    switch (d.type) {
      case 'T':
        this.enter('TumorBoard')
        break
      case 'L':
        this.enter('LibraryRoom')
        break
      case 'Y':
        this.enter('PharmacyRoom')
        break
      case 'W':
      case 'A':
        this.registry.set('hubMode', 'wardA')
        this.enter('Hub', { mode: 'wardA' })
        break
      case 'X':
        this.registry.set('hubMode', 'wardB')
        this.enter('Hub', { mode: 'wardB' })
        break
      case 'B':
      case 'C':
        this.registry.set('hubMode', 'corridor')
        this.enter('Hub', { mode: 'corridor' })
        break
      case 'P': {
        const c = State.case(CASE1_ID)
        if (c.complete) this.replay('MabRoom') // replay Dana's mAb game (the ADC is replayable from the Library)
        else if (c.roomsCleared.includes('mab')) this.enter('AdcRoom')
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
    }
  }

  private enterCase(id: string): void {
    const def = caseById(id)
    if (!def) return
    if (State.case(id).complete) {
      this.replay(def.entryScene) // finished → replay the minigame in practice mode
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
          ? '“Trastuzumab first — she’s in the Patient Wing. Antibody on the HER2 receptors, then the NK cells.”'
          : '“The quiet HER2-low clones regrew. Switch to the ADC — its payload splashes onto the neighbours.”'
    } else {
      const p = State.case(active.id)
      line = !p.briefingDone
        ? `“${active.patient}’s case is up on the board — read it, then treat them in the Patient Wing.”`
        : `“${active.patient} is prepped in the Patient Wing whenever you’re ready.”`
    }
    this.toast(line, 3200)
  }

  private enter(scene: string, data?: object): void {
    this.cameras.main.fadeOut(160, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(scene, data))
  }

  // Replay a finished case's minigame in practice mode (no save changes); returns to this wing.
  private replay(sceneKey: string): void {
    this.enter(sceneKey, { practice: true, returnScene: 'Hub', returnData: { mode: this.mode } })
  }

  private toast(text: string, ms = 2400): void {
    const t = this.add.container(GAME_W / 2, 90).setDepth(30)
    const bg = this.add.rectangle(0, 0, Math.min(GAME_W - 60, text.length * 8.5 + 40), 40, PAL.ink, 0.96).setStrokeStyle(1, PAL.scrub)
    const txt = this.add.text(0, 0, text, { fontFamily: FONT, fontSize: '15px', color: css(PAL.cream), align: 'center' }).setOrigin(0.5)
    t.add([bg, txt])
    t.setAlpha(0)
    this.tweens.add({ targets: t, alpha: 1, y: 100, duration: 180 })
    this.time.delayedCall(ms, () => this.tweens.add({ targets: t, alpha: 0, y: 84, duration: 220, onComplete: () => t.destroy() }))
  }
}
