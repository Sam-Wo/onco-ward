import Phaser from 'phaser'
import { PAL, WARM, css, FONT, GAME_W, GAME_H, VERSION } from '../config'
import { State } from '../state/GameState'
import { CASE1_ID } from '../data/case1'
import { CAMPAIGN, caseById } from '../data/campaign'
import { patientTalk } from '../data/patients'
import { caseState, allCasesComplete, dayWorkRemaining, admittableCases, type CaseState } from '../data/schedule'
import { runDayTransition } from '../systems/dayTransition'
import { syncCodexUnlocks, researchAvailable } from './LibraryRoom'
import { t } from '../i18n'
import { Button, label } from '../ui/widgets'
import { isTouch, onTap, tapMarker } from '../ui/touch'
import { Audio } from '../systems/audio'
import { Dialog, DialogLine, NO_PORTRAIT } from '../systems/dialog'

// The hospital hub - ONE walkable scene rendered in several modes over full-scene painted backgrounds:
//   • 'lobby' - the entrance you walk into first; a door on to the corridor.
//   • 'corridor' - four doors (Tumor Board, Library, Pharmacy, Patient Wing).
//   • 'wardA' - patient wing beds 1–4 (one pad per painted door), a "Beds 5–8 →" door.
//   • 'wardB' - patient wing beds 5–8, a "← Beds 1–4" door.
// Doors gate on progress (a case bed stays locked until you review it at the Tumor Board). The player
// walks a painted floor, confined by invisible world bounds; interaction points are glowing floor
// pads with a name plate (the doors/beds themselves are painted into the background).

type DoorType = 'T' | 'P' | 'L' | 'Y' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'W' | 'B' | 'C' | 'X' | 'A' | 'K' | 'M' | 'F' | 'Q' | 'I'
type StationType = DoorType | '@' | 'N'
type Mode = 'lobby' | 'corridor' | 'wardA' | 'wardB' | 'lab'

interface Door {
  type: DoorType
  x: number
  y: number
  name: string
  sign: Phaser.GameObjects.Container
  state?: CaseState // for case beds: the case's current lifecycle state (cached at build; stable per visit)
}

const DOOR_META: Record<DoorType, { name: string; color: number; caseId?: string }> = {
  T: { name: 'Tumor Board', color: PAL.scrub },
  L: { name: 'Library', color: PAL.antigen },
  Y: { name: 'Pharmacy', color: PAL.warn },
  W: { name: 'Patient Wing', color: PAL.good },
  B: { name: '← Corridor', color: PAL.muted },
  C: { name: 'To the wards →', color: PAL.good },
  X: { name: 'Beds 5–8 →', color: PAL.good },
  A: { name: '← Beds 1–4', color: PAL.muted },
  K: { name: 'Cafeteria →', color: PAL.warn }, // the staff cafeteria - Dr. Okafor coffee beat (off the second ward hall)
  M: { name: '← Diagnostics Lab', color: PAL.antigen }, // corridor pad leading LEFT into the lab
  F: { name: 'Flow cytometer', color: PAL.scrub }, // lab station → flow-cytometry diagnosis (Milo / CD19)
  Q: { name: 'PCR thermocycler', color: PAL.antigen }, // lab station → qPCR diagnosis (Ravi / BCR-ABL)
  I: { name: 'HER2 IHC scope', color: PAL.antibody }, // lab station → IHC stain & score (Dana / HER2)
  P: { name: 'Dana R. · HER2', color: PAL.tumor, caseId: CASE1_ID },
  '2': { name: 'Milo T. · CAR-T', color: caseById('bcell_all')!.color, caseId: 'bcell_all' },
  '3': { name: 'Sofia L. · Checkpoint', color: caseById('melanoma_checkpoint')!.color, caseId: 'melanoma_checkpoint' },
  '4': { name: 'Arun P. · Chemo', color: caseById('crc_hcc')!.color, caseId: 'crc_hcc' },
  '5': { name: 'Greta V. · RLT', color: caseById('nen_sstr')!.color, caseId: 'nen_sstr' },
  '6': { name: 'Mara T. · Surgery', color: caseById('sarcoma_surgery')!.color, caseId: 'sarcoma_surgery' },
  '7': { name: 'Tomas K. · Radiation', color: caseById('pancreatic_rt')!.color, caseId: 'pancreatic_rt' },
  '8': { name: 'Ravi S. · CML', color: caseById('cml_tki')!.color, caseId: 'cml_tki' },
  '9': { name: 'Nadia R. · Bispecific', color: caseById('lymphoma_bite')!.color, caseId: 'lymphoma_bite' }, // reuses Milo's bed (bed '2') after he's discharged
}

interface SceneCfg {
  bg: string
  fallbackBg?: string
  floor: { x: number; y: number; w: number; h: number }
  obstacles?: [number, number, number, number][] // static furniture colliders [cx, cy, w, h] in feet-space
  stations: { type: StationType; x: number; y: number }[]
}

// Cases whose treatment is gated behind a diagnostic run in the Lab (presentation → LAB → treatment).
// token = roomsCleared marker the lab writes on a win; station = the lab pad; scene = the minigame.
const LAB_FOR: Record<string, { token: string; scene: string; station: DoorType; name: string; beaLine: string }> = {
  her2_breast: { token: 'ihc', scene: 'IHCRoom', station: 'I', name: 'the HER2 IHC', beaLine: '“Before you start Dana, doctor - her HER2 slide is up on the scope down in the lab. Score it yourself and confirm the staining, so we’re sure HER2-directed therapy is on the table. It’s just left off the corridor.”' },
  bcell_all: { token: 'flow', scene: 'FlowRoom', station: 'F', name: 'flow cytometry', beaLine: '“Before you start Milo, doctor - his marrow flow is set up down in the lab. Run it and confirm the blasts are CD19-positive, so we know the CAR-T has a target. It’s just left off the corridor.”' },
  cml_tki: { token: 'pcr', scene: 'PcrRoom', station: 'Q', name: 'the PCR', beaLine: '“Hold on for Ravi - his bloods are down in the lab. Run the PCR for BCR-ABL first, so we know the TKI has a kinase to switch off. The lab’s just left off the corridor.”' },
}

// One case is gated on UNDERSTANDING, not a lab: Okafor stops the doctor at the bedside and sends her to
// the Library to read the mechanism before she may treat. `card` is the mechanism-card id (LibraryRoom
// CARDS); reading its primer marks it researched and clears the gate. Deliberately a single, teaching case.
const RESEARCH_GATE: Record<string, { card: string; topic: string; line: string }> = {
  melanoma_checkpoint: {
    card: 'checkpoint',
    topic: 'checkpoint inhibitor',
    line: '“Hold on, doctor - before you treat Sofia, do you actually know what a checkpoint inhibitor does? It doesn’t touch the tumor; it takes the brakes off her own T-cells. Go and read the mechanism in the Library first - it’s the one lit on the ward. Understand it, then come back and treat her. Nobody on my ward treats blind.”',
  },
}

// Every character renders to the SAME on-screen height (CHAR_H), so the doctor and the nurses read as
// the same height regardless of their source art. The art sizes differ (doctor 48px tall, nurse 56px),
// so a shared SCALE factor would make them different heights; scale each sprite by CHAR_H / its own
// texture height instead. The doctor's LIVE scale is this.playerScale (computed from its sprite height
// in spawnPlayer, so any art size works); PLAYER_SCALE is only the initial default.
const CHAR_H = 118 // slightly pulled-back character height so rooms feel roomier and cosier
const PLAYER_SCALE = CHAR_H / 48
// Scripted-cutscene walk pace (px/sec). Deliberately a slow, unhurried stroll - well under the player's
// own 180 px/s run - so characters walk ONTO a scene rather than sprint. walkSprite derives its tween
// duration from the distance at this speed, so every scripted walk reads at the same calm pace.
const WALK_SPEED = 85

// 4-directional facing. Row order in the <key>_dir sheet is down/left/right/up (4 frames each). The walk
// loop is contact/pass/contact/pass, so the STANDING idle is the "pass" frame (legs together) = row*4 + 1;
// row*4 + 0 is a mid-stride contact pose (one foot forward), which read as walking-in-place while at rest.
type Facing = 'down' | 'left' | 'right' | 'up'
const DIR_IDLE: Record<Facing, number> = { down: 1, left: 5, right: 9, up: 13 }

// Lobby: the entrance you walk into first; one door on to the corridor/wards.
const LOBBY: SceneCfg = {
  bg: 'bg_lobby',
  floor: { x: 70, y: 300, w: 820, h: 178 },
  obstacles: [
    [575, 305, 330, 74], // curved reception desk
    [112, 412, 74, 130], // left waiting chairs
    [880, 412, 64, 130], // right waiting chairs
  ],
  stations: [
    { type: 'C', x: 250, y: 322 }, // in front of the painted sliding doors (top-left)
    { type: 'N', x: 700, y: 372 }, // the charge nurse, on the open floor by reception
    { type: '@', x: 330, y: 450 }, // open tiled floor left-of-center (clear of the center plant)
  ],
}

// Corridor: four painted doors along the back wall; pads sit on the floor in front of each.
const CORRIDOR: SceneCfg = {
  bg: 'bg_corridor',
  floor: { x: 30, y: 272, w: 900, h: 206 },
  obstacles: [
    [430, 488, 54, 28], // foreground potted plants
    [922, 466, 76, 68], // bottom-right counter corner
  ],
  stations: [
    { type: 'T', x: 324, y: 292 },
    { type: 'L', x: 515, y: 292 },
    { type: 'Y', x: 692, y: 292 },
    { type: 'W', x: 880, y: 292 },
    { type: 'M', x: 70, y: 360 }, // pad on the far left → the diagnostics lab
    { type: 'N', x: 180, y: 452 },
    { type: '@', x: 470, y: 452 },
  ],
}

// Diagnostics lab (off the LEFT of the corridor): three analyser pads on painted equipment + back to corridor.
const LAB: SceneCfg = {
  bg: 'bg_lab',
  floor: { x: 40, y: 300, w: 880, h: 180 },
  obstacles: [
    [64, 412, 84, 136], // left wall bench & centrifuge cart
    [894, 424, 88, 124], // right wall desk & plant
  ],
  stations: [
    { type: 'Q', x: 250, y: 316 }, // PCR thermocycler (left bench)
    { type: 'I', x: 448, y: 316 }, // HER2 IHC scope (centre bench, by the microscopes)
    { type: 'F', x: 650, y: 316 }, // flow cytometer (right bench, by the scatter-plot screen)
    { type: 'B', x: 148, y: 462 }, // ← Corridor (bottom-left open floor, clear of the left-wall equipment)
    { type: '@', x: 470, y: 452 },
  ],
}

// Patient wing, split so every case lines up one-per-door.
// Wing A = beds 1–4, Wing B = beds 5–8 (uses its own distinct sunlit wing background when present).
const WARD_A: SceneCfg = {
  bg: 'bg_wardhall',
  floor: { x: 30, y: 262, w: 900, h: 216 },
  stations: [
    { type: 'P', x: 150, y: 288 },
    { type: '2', x: 360, y: 288 },
    { type: '9', x: 360, y: 288 }, // Nadia (lymphoma) reuses Milo's bed once he's discharged; one shows at a time
    { type: '3', x: 560, y: 288 },
    { type: '4', x: 775, y: 288 },
    { type: 'B', x: 66, y: 300 },
    { type: 'X', x: 892, y: 300 },
    { type: 'N', x: 780, y: 434 },
    { type: '@', x: 450, y: 456 },
  ],
}
const WARD_B: SceneCfg = {
  bg: 'bg_wardhall_b',
  fallbackBg: 'bg_wardhall',
  floor: { x: 30, y: 262, w: 900, h: 216 },
  stations: [
    { type: '5', x: 150, y: 288 },
    { type: '6', x: 360, y: 288 },
    { type: '7', x: 560, y: 288 },
    { type: '8', x: 775, y: 288 },
    { type: 'A', x: 66, y: 300 }, // ← Beds 1-4 (back down the chain; the Corridor is reached from there)
    { type: 'K', x: 892, y: 300 }, // Cantina → (replaces the redundant back-to-Beds-1-4 pad that sat here)
    { type: 'N', x: 780, y: 434 },
    { type: '@', x: 450, y: 456 },
  ],
}

export default class Hub extends Phaser.Scene {
  private mode: Mode = 'corridor'
  private player!: Phaser.Physics.Arcade.Sprite
  private playerShadow!: Phaser.GameObjects.Ellipse
  private playerScale = PLAYER_SCALE // the doctor's live on-screen scale; set from the sprite height in spawnPlayer
  private doors: Door[] = []
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys
  private keyWASD!: Record<string, Phaser.Input.Keyboard.Key>
  private keyInteract!: Phaser.Input.Keyboard.Key
  private prompt!: Phaser.GameObjects.Container
  private promptLabel!: Phaser.GameObjects.Text
  private objective!: Phaser.GameObjects.Text
  private guideBeacon?: Phaser.GameObjects.Container
  private activeDoor: Door | null = null
  private npc?: { x: number; y: number; name: string; spriteKey: string }
  private npcImg?: Phaser.GameObjects.Image // the roaming NPC's sprite (hidden while Bea does her day-1 walk-over)
  private npcDeco: Phaser.GameObjects.Components.Visible[] = [] // its shadow + nameplate + label, hidden alongside it
  private stepSfxT = 0 // cadence timer for soft footstep taps
  private newGameBtn!: Button
  private muteBtn!: Button // music toggle
  private sfxBtn!: Button // SFX toggle (music + SFX mute independently)
  private saveBtn!: Button // explicit "Save" - the game auto-saves, but a button + cue reassures players
  private resetArmed = false
  private bobT = 0
  private facing: Facing = 'down' // current heading, drives which _dir row plays
  private entering = false // brief scripted "walking in" beat in the lobby
  private wasEntering = false // edge tracker: freeze the player once when a beat begins (see update)
  private beaGreeted = false // lobby: has the doctor checked in with the charge nurse yet this visit?
  // Touch (tap-to-walk). `touch` swaps layout + copy; walkTo is the live tap destination the doctor is
  // heading for (a door/bed/NPC tap carries the interaction to fire on arrival, exactly as if E were
  // pressed there). Taps are ignored whenever `entering` (a dialog / cutscene) owns the screen.
  private touch = false
  private walkTo: { x: number; y: number; door?: Door; npc?: boolean; bestD: number; stallMs: number } | null = null
  private tapArrived: { door?: Door; npc?: boolean } | null = null
  private promptIsNpc = false // what the visible prompt points at (for tapping the prompt itself)

  constructor() {
    super('Hub')
  }

  create(data?: { mode?: Mode }): void {
    this.mode = data?.mode ?? (this.registry.get('hubMode') as Mode) ?? 'corridor'
    this.registry.set('hubMode', this.mode)
    this.doors = []
    this.entering = false
    this.beaGreeted = false
    this.touch = isTouch()
    this.walkTo = null
    this.tapArrived = null
    this.cameras.main.fadeIn(160, 0, 0, 0)
    const cfg = this.mode === 'lobby' ? LOBBY : this.mode === 'wardA' ? WARD_A : this.mode === 'wardB' ? WARD_B : this.mode === 'lab' ? LAB : CORRIDOR
    this.buildWorld(cfg)
    this.buildHud()
    this.setupInput()

    const flash = this.registry.get('hubFlash') as string | undefined
    if (flash) this.registry.remove('hubFlash')

    // If we just came back from a case we cured, the patient greets us at the bedside first; the
    // clinical summary toast then follows. (pending is set when a campaign case is entered.)
    const pending = this.registry.get('hubPendingCase') as string | undefined
    if (pending) this.registry.remove('hubPendingCase')
    const winTalk = pending && State.case(pending).complete ? patientTalk(pending)?.win : undefined

    if (this.mode === 'lobby') {
      this.beginLobby()
    } else if (winTalk) {
      this.entering = true // hold control while the patient thanks us
      new Dialog(this).run(
        winTalk,
        () => {
          const done = () => {
            this.entering = false
            syncCodexUnlocks() // unlock this case's mechanism card now, so the Library door lights up
            if (flash) this.toast(flash, 3200)
            if (!allCasesComplete() && State.libraryHasNew()) this.time.delayedCall(flash ? 3300 : 250, () => this.toast(t('story.libraryNew'), 3000))
            this.maybeAdvanceDay() // clearing this case may have finished the day's work
            this.maybeCoffeeNudge() // else, mid-shift: a one-time steer toward the cantina
            this.maybeBreakroom() // and, once, a quiet mid-shift breather in the break room
          }
          // Once Milo's arc is finished, his mum comes to find the doctor after his own thank-you (once).
          if (pending === 'bcell_all' && State.markBeat('mum:milo:post')) this.playMumScene('post', done)
          else done()
        },
        pending ? patientTalk(pending)?.portrait : undefined,
      )
    } else {
      if (flash) this.toast(flash)
      this.maybeAdvanceDay()
      this.maybeCoffeeNudge()
      this.maybeBreakroom()
      this.maybeResearchNudge() // once: steer toward the Library to read up on an admitted case
    }

    this.refreshObjective()
    Audio.music('calm') // idempotent; keeps the ward ambience going
  }

  // Play a patient's bedside intro (their worry) then continue; no-op if the case has no lines.
  private playPatientIntro(caseId: string, then: () => void): void {
    const talk = patientTalk(caseId)
    if (!talk || talk.intro.length === 0) {
      then()
      return
    }
    this.entering = true // freeze the doctor at the bedside while the patient speaks
    new Dialog(this).run(talk.intro, then, talk.portrait)
  }

  // Ward-round day model: once the day's actionable work is done (nothing to admit, no bed to treat
  // or review), the day turns over - night falls, progress saves, the charge nurse says goodnight and
  // dawn rises on the next day. When every case is closed, the epilogue plays instead. Only on the
  // ward, and only when nothing else owns the screen.
  private maybeAdvanceDay(): void {
    if (this.mode !== 'wardA' && this.mode !== 'wardB') return
    if (this.entering) return

    if (allCasesComplete()) {
      if (State.hasBeat('epilogue')) return
      // The finale, in order: the attending who chaired the board closes it and sends the doctor to
      // round on everyone one last time (WardRound roster) → the campaign summary (congrats) → the ride
      // home (Commute) → the Support screen. Okafor bookends his Day-1 board intro. 'epilogue' is marked
      // later, by Commute, so an interrupted finale replays from here on the next ward visit.
      this.entering = true
      new Dialog(this).run(
        [
          { name: 'Dr. Okafor', text: '“That’s the board clear, doctor. Every case we opened, closed - and closed well. I’ve chaired a lot of these; today was a good one.”', portrait: 'portrait_okafor' },
          { name: 'Dr. Okafor', text: '“Go and round on them one last time before you sign out - see who you’re sending home. You earned that walk.”', portrait: 'portrait_okafor' },
        ],
        () => this.scene.start('WardRound'),
        'portrait_okafor',
      )
      return
    }

    if (dayWorkRemaining()) return // still patients to admit / treat / review today

    // Nightshift emergency: the first night after Arun's chemo, he spikes a fever - febrile neutropenia,
    // the classic cytotoxic-chemo emergency. Plays once (the scripted terrace beat → the sepsis resus)
    // before the day rolls over. On return to the ward this method runs again; the beat is now set, so it
    // falls through to the normal rollover below.
    if (this.sepsisDue()) {
      this.runNightEmergency()
      return
    }

    // The night the resus happened winds down with Bea's reflection over the resus, in place of the
    // generic goodnight (fires once, on the roll-over right after the sepsis emergency).
    if (State.hasBeat('sepsis_arun') && !State.hasBeat('sepsis_reflected')) {
      State.markBeat('sepsis_reflected')
      this.rollOverToNextDay([
        { name: t('story.nurse'), text: t('story.sepsis.reflect1') },
        { name: t('story.nurse'), text: t('story.sepsis.reflect2') },
      ])
      return
    }

    this.rollOverToNextDay()
  }

  // The febrile-neutropenia emergency is due the first time the day ends with Arun's chemo behind us.
  private sepsisDue(): boolean {
    return State.case('crc_hcc').complete && !State.hasBeat('sepsis_arun')
  }

  private async runNightEmergency(): Promise<void> {
    this.entering = true
    State.markBeat('sepsis_arun') // fire once, ever
    this.prompt.setVisible(false)
    // Corridor lead-in: a couple of the doctor's own lines (faceless, like the terrace captions), then a
    // railed walk to the fire exit at the end of the hall, which opens onto the terrace. Then the cut.
    await new Promise<void>((res) =>
      new Dialog(this).run(
        [
          { name: t('story.you'), text: t('story.sepsis.corridor1'), portrait: NO_PORTRAIT },
          { name: t('story.you'), text: t('story.sepsis.corridor2'), portrait: NO_PORTRAIT },
        ],
        () => res(),
        NO_PORTRAIT,
      ),
    )
    await this.walkToFireExit()
    this.cameras.main.fadeOut(400, 0, 0, 0)
    // practice:false → SepsisRoom runs as a real campaign event and, on exit, returns to the Hub (which
    // re-runs maybeAdvanceDay → the post-sepsis reflection then the rollover, since the beat is now marked).
    this.cameras.main.once('camerafadeoutcomplete', () =>
      this.scene.start('TerraceScene', { practice: false, returnScene: 'Hub', returnData: { mode: this.mode } }),
    )
  }

  // A green EXIT sign pulses at the right end of the hall; the doctor walks to it (railed) and off-frame,
  // heading for the terrace. Presentation only - control is already frozen by the caller.
  private async walkToFireExit(): Promise<void> {
    const pbody = this.player.body as Phaser.Physics.Arcade.Body
    pbody.enable = false // free the doctor from world bounds so the walk can carry her to the very edge
    const lane = Phaser.Math.Clamp(this.player.y, 300, 456)
    const doorX = GAME_W - 30
    const sign = this.add.container(doorX, lane - 104).setDepth(13)
    const bg = this.add.rectangle(0, 0, 60, 22, 0x0f2a16, 0.95).setStrokeStyle(1, PAL.good)
    const tx = this.add.text(0, -1, 'EXIT', { fontFamily: FONT, fontSize: '12px', color: css(PAL.good) }).setOrigin(0.5)
    const arrow = this.add.text(0, 13, '▼', { fontFamily: FONT, fontSize: '10px', color: css(PAL.good) }).setOrigin(0.5)
    sign.add([bg, tx, arrow])
    this.tweens.add({ targets: sign, alpha: { from: 1, to: 0.4 }, duration: 620, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    await this.walkSprite(this.player, doorX, lane, this.playerScale)
  }

  // A one-time, self-care beat: the first time the doctor reaches the far ward with a couple of cases
  // already behind her, her own fatigue surfaces (bare internal monologue) and steers her toward the
  // cantina, where Dr. Okafor is waiting with a coffee. A soft nudge - never a gate; it fires once, ever,
  // and only when nothing else owns the screen. Deliberately on wardB, where the Cantina pad + Okafor live.
  private maybeCoffeeNudge(): void {
    if (this.entering) return // a thanks / rollover / emergency beat is already playing
    if (!this.coffeeNudgeDue()) return
    this.runCoffeeNudge()
  }

  // A one-time steer toward the Library the first time there's a case you could read up on BEFORE
  // treating it. The pulsing ◆ on the Library door carries the nudge after that; this just names the
  // loop once. Skipped while another beat owns the screen or a "new material" toast is already due.
  private maybeResearchNudge(): void {
    if (this.entering) return
    if (this.mode === 'lobby') return
    if (State.hasBeat('research_nudge')) return
    if (allCasesComplete() || !researchAvailable()) return
    State.markBeat('research_nudge')
    // Fire it whenever research is available - it used to be suppressed whenever there was ALSO unseen new
    // material, which after day 1 is almost always, so it never fired. Just stagger it after that toast.
    const delay = State.libraryHasNew() ? 3800 : 700
    this.time.delayedCall(delay, () => this.toast(t('story.researchNudge'), 3600))
  }

  private coffeeNudgeDue(): boolean {
    if (this.mode !== 'wardB') return false
    if (State.hasBeat('coffee_nudge')) return false
    if (allCasesComplete()) return false // no "grab a coffee" on the very last stretch
    return CAMPAIGN.filter((c) => State.case(c.id).complete).length >= 2
  }

  private runCoffeeNudge(): void {
    this.entering = true
    State.markBeat('coffee_nudge') // fire once, ever
    new Dialog(this).run(
      [{ text: t('coffee.nudge1') }, { text: t('coffee.nudge2') }],
      () => {
        this.entering = false
        this.toast(t('coffee.toast'), 3400)
        this.flashCantinaPad() // pop the Cantina pad so the eye lands on where to go
      },
    )
  }

  // A brief attention pulse on the Cantina floor pad (its container), on top of its idle glow.
  private flashCantinaPad(): void {
    const k = this.doors.find((d) => d.type === 'K')
    if (k) this.tweens.add({ targets: k.sign, scale: { from: 1, to: 1.2 }, duration: 440, yoyo: true, repeat: 3, ease: 'Sine.inOut' })
  }

  // A one-time MID-SHIFT breather: partway through the round the doctor takes a quiet minute in the break
  // room. A soft interlude (painted backdrop + a calm card + a line), then back to the ward. The break
  // belongs in the middle of the shift, not wedged against going home. Fires once, ever.
  private maybeBreakroom(): void {
    if (this.entering) return
    if (this.mode !== 'wardA' && this.mode !== 'wardB') return
    if (State.hasBeat('breakroom') || allCasesComplete()) return
    if (CAMPAIGN.filter((c) => State.case(c.id).complete).length < 3) return
    this.runBreakroomBreather()
  }

  private runBreakroomBreather(): void {
    this.entering = true
    State.markBeat('breakroom') // fire once, ever
    // Bea walks on, tells the doctor to take five and RAILS her off to the break room, then the interlude.
    void this.leadToBreakroom(() => this.playBreakroomInterlude())
  }

  private playBreakroomInterlude(): void {
    const cx = GAME_W / 2
    const cy = GAME_H / 2
    const veil = this.add.rectangle(0, 0, GAME_W, GAME_H, 0x0f1830).setOrigin(0).setAlpha(0).setDepth(848).setInteractive()
    let room: Phaser.GameObjects.Image | undefined
    if (this.textures.exists('bg_breakroom')) {
      room = this.add.image(cx, cy, 'bg_breakroom').setDepth(849).setAlpha(0)
      room.setScale(Math.max(GAME_W / room.width, GAME_H / room.height))
    }
    const backdrop = room ?? veil
    const eyebrow = this.add.text(cx, cy - 28, t('story.break.eyebrow'), { fontFamily: FONT, fontSize: '13px', color: css(PAL.scrub) }).setOrigin(0.5).setDepth(862).setAlpha(0).setShadow(0, 2, '#000000', 6, false, true)
    const title = this.add.text(cx, cy + 8, t('story.break.title'), { fontFamily: FONT, fontSize: '26px', color: css(PAL.cream), fontStyle: 'bold' }).setOrigin(0.5).setDepth(862).setAlpha(0).setShadow(0, 3, '#000000', 8, false, true)
    const cleanup = (): void => {
      ;[veil, room, eyebrow, title].forEach((o) => o?.destroy())
      ;(this.player.body as Phaser.Physics.Arcade.Body).enable = true // leadToBreakroom disabled it; restore control
      this.entering = false
    }
    this.tweens.add({ targets: backdrop, alpha: room ? 1 : 0.82, duration: 700, ease: 'Sine.inOut' })
    this.time.delayedCall(760, () => {
      this.tweens.add({ targets: [eyebrow, title], alpha: 1, duration: 420, delay: 60 })
      this.time.delayedCall(1900, () =>
        void new Dialog(this).run([{ text: t('story.break.l1') }], () => {
          this.tweens.add({ targets: [eyebrow, title], alpha: 0, duration: 280 })
          this.tweens.add({ targets: backdrop, alpha: 0, duration: 600, delay: 100, onComplete: cleanup })
        }),
      )
    })
  }

  // Roll into the next day: a short railed cut - the charge nurse walks onto the ward, collects the
  // doctor and leads them to the break room; the goodnight/dawn cards take over, then the save advances
  // and a new morning starts back in the lobby.
  private rollOverToNextDay(duskLines?: DialogLine[]): void {
    const toDay = State.day + 1
    const lastDay = toDay >= Math.max(...CAMPAIGN.map((c) => c.admitDay))
    this.entering = true
    // Night falls on the ward directly - the break room is a mid-shift breather now (see maybeBreakroom),
    // so the day-end is a plain nightfall → goodnight → dawn, no "lead me off to a break" before bed.
    // duskLines, when given, replaces the charge nurse's goodnight (her reflection after the sepsis night).
    this.prompt.setVisible(false)
    runDayTransition(this, {
      kind: 'rollover',
      toDay,
      last: lastDay,
      plain: true,
      duskLines,
      onDone: () => {
        State.advanceDay() // persists the new day (the "Progress saved" cue)
        // A new morning starts back in the LOBBY: you walk in, check in with the charge nurse (her
        // returning-day greeting), then head through. The rebuild also matures resistances / new admits.
        this.registry.set('hubMode', 'lobby')
        this.enter('Hub', { mode: 'lobby' })
      },
    })
  }

  // A short railed cut for the mid-shift breather: Nurse Bea steps onto the ward from the corridor side,
  // walks over to the doctor, tells her to take five, then leads her off toward the break room with the
  // doctor a step behind. When they clear the frame, `arrived` runs (the break-room backdrop takes over).
  // Presentation only; control is already frozen (this.entering) by the caller.
  private async leadToBreakroom(arrived: () => void): Promise<void> {
    this.prompt.setVisible(false)
    const pbody = this.player.body as Phaser.Physics.Arcade.Body
    pbody.enable = false // free the doctor from world-bounds so the walk can carry them off-frame
    const lane = Phaser.Math.Clamp(this.player.y, 300, 464)
    // Bea enters from the corridor (left) edge and comes to the doctor's side. Use her walk sheet if
    // one exists (then walkSprite animates her); otherwise her static bust + the squash bob.
    const beaTex = this.bestTex('npc_nurse')
    const bea = this.add.sprite(-50, lane, beaTex, 0).setDepth(11)
    const beaScale = CHAR_H / bea.height // match the doctor's on-screen height (art sizes differ)
    bea.setScale(beaScale)
    await this.walkSprite(bea, Math.max(this.player.x - 78, 150), lane, beaScale)
    await this.sayBea(t('story.break.bea'))
    // She turns and leads back the way she came; the doctor falls in a step behind her.
    this.walkSprite(this.player, 74, lane, this.playerScale)
    await this.walkSprite(bea, -60, lane, beaScale)
    bea.destroy()
    arrived() // the break-room image (depth 848) fades in over the emptied ward
  }

  // The registered walk-anim key for a sprite's texture ('player'/'player_walk' -> 'player_walk'), or
  // null when no walk sheet was loaded for it (fall back to the squash bob).
  private walkAnimFor(textureKey: string): string | null {
    const k = textureKey.replace(/_(dir|walk)$/, '') + '_walk'
    return this.anims.exists(k) ? k : null
  }

  // Best texture for a character base key: prefer its 4-direction sheet, then its single-facing walk sheet,
  // then the static sprite. A character opts into _dir art just by dropping in <key>_dir.png (remove it to
  // revert). walkSprite handles directional playback; standing NPCs show frame 0 (facing down/camera).
  private bestTex(baseKey: string): string {
    if (this.textures.exists(`${baseKey}_dir`)) return `${baseKey}_dir`
    if (this.textures.exists(`${baseKey}_walk`)) return `${baseKey}_walk`
    return baseKey
  }

  // Tween a character across the floor, facing the direction of travel. Plays its frame-based walk
  // cycle if one exists; otherwise the little squash bob the live movement uses. The duration is derived
  // from the distance at WALK_SPEED, so a long entrance takes proportionally longer and every scripted
  // walk reads at the same calm, deliberate pace (never a sprint). Resolves when done.
  private walkSprite(s: Phaser.GameObjects.Sprite, toX: number, toY: number, base: number): Promise<void> {
    // If the sprite has a 4-direction sheet, face + walk in the travel direction (its own rows, no flip);
    // else fall back to the single-facing _walk sheet (flipX) or a squash bob.
    const baseKey = s.texture.key.replace(/_(dir|walk)$/, '')
    const dx = toX - s.x
    const dy = toY - s.y
    const dir: Facing = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down'
    const dirAnim = this.anims.exists(`${baseKey}_walk_${dir}`) ? `${baseKey}_walk_${dir}` : null
    const anim = dirAnim ?? this.walkAnimFor(s.texture.key)
    if (dirAnim) {
      s.setFlipX(false)
      if (s === this.player) this.facing = dir
    } else {
      s.setFlipX(toX < s.x) // single-facing sprites face right by default; flip when heading left
    }
    if (anim) s.play(anim, true)
    const dur = Math.max(500, (Phaser.Math.Distance.Between(s.x, s.y, toX, toY) / WALK_SPEED) * 1000)
    return new Promise((resolve) => {
      this.tweens.add({
        targets: s,
        x: toX,
        y: toY,
        duration: dur,
        ease: 'Sine.inOut',
        onUpdate: anim
          ? undefined
          : () => {
              const w = Math.abs(Math.sin(this.time.now * 0.019))
              s.setScale(base * (1 + w * 0.03), base * (1 - w * 0.05))
            },
        onComplete: () => {
          if (anim) {
            s.stop()
            s.setFrame(dirAnim ? DIR_IDLE[dir] : 0)
          } else {
            s.setScale(base).setRotation(0)
          }
          resolve()
        },
      })
    })
  }

  // A single spoken line from the charge nurse (her portrait), as a Promise for the scripted cut.
  private sayBea(text: string): Promise<void> {
    return new Promise((resolve) => new Dialog(this).run([{ name: t('story.nurse'), text }], () => resolve(), 'portrait_bea'))
  }

  // A single spoken line from Dr. Okafor (his bust), as a Promise. He is the ward's guiding voice: his
  // steer is a proper character line, not a flat toast.
  private sayOkafor(text: string): Promise<void> {
    return new Promise((resolve) => new Dialog(this).run([{ name: 'Dr. Okafor', text }], () => resolve(), 'portrait_okafor'))
  }

  // A family-member cutscene: Milo's mum walks onto the ward, comes to the doctor at the bedside and
  // says her piece, then steps away. Beat 'pre' catches you before his first treatment (frightened);
  // beat 'post' after he's cured (grateful, calling back to Milo's own "the bad cells lost"). Her lines
  // use her bust; the doctor's replies stay faceless (NO_PORTRAIT), matching the relapse cutscenes.
  // Presentation only - control is already frozen by the caller; `then` runs once she's gone.
  private async playMumScene(beat: 'pre' | 'post', then: () => void): Promise<void> {
    this.entering = true
    this.prompt.setVisible(false)
    // The grateful 'post' beat (Milo cured, her calling back to "the bad cells lost") is a peak moment -
    // let the piano leitmotif bloom under it. The frightened 'pre' beat keeps the plain ward bed.
    if (beat === 'post') Audio.theme({ loop: true })
    const lane = Phaser.Math.Clamp(this.player.y, 300, 464)
    // She enters from whichever side edge the doctor isn't near, and leaves that way again.
    const fromLeft = this.player.x > GAME_W / 2
    const edgeX = fromLeft ? -50 : GAME_W + 50
    const mumTex = this.bestTex('npc_mum')
    const mum = this.add.sprite(edgeX, lane, mumTex, 0).setDepth(11)
    const mumScale = CHAR_H / mum.height // match the doctor's on-screen height (art sizes differ)
    mum.setScale(mumScale)
    await this.walkSprite(mum, this.player.x + (fromLeft ? -80 : 80), lane, mumScale)
    mum.setFlipX(this.player.x < mum.x) // turn to face the doctor
    const name = t('story.mum.name')
    const lines: DialogLine[] =
      beat === 'pre'
        ? [
            { name, text: t('story.mum.pre1') },
            { name, text: t('story.mum.pre2') },
            { name: t('story.you'), text: t('story.mum.predoc'), portrait: NO_PORTRAIT },
          ]
        : [
            { name, text: t('story.mum.post1') },
            { name, text: t('story.mum.post2') },
            { name: t('story.you'), text: t('story.mum.postdoc'), portrait: NO_PORTRAIT },
          ]
    await new Promise<void>((resolve) => new Dialog(this).run(lines, () => resolve(), 'portrait_milomum'))
    // She heads for Milo's door (up, at his bedside) and fades as she steps through it - going in to him -
    // rather than walking off the side of the ward.
    await this.walkSprite(mum, this.player.x, 292, mumScale)
    await new Promise<void>((resolve) => this.tweens.add({ targets: mum, alpha: 0, duration: 320, ease: 'Sine.in', onComplete: () => resolve() }))
    mum.destroy()
    if (beat === 'post') Audio.music('calm') // restore the ward bed (also releases the leitmotif)
    then()
  }

  // Entering the lobby: the doctor just walks in and takes control. No narration fires on its own - 
  // the day's intro comes from the charge nurse, and only when the player walks up and talks to her
  // (which is also what unlocks the way through to the wards). See talkToBea().
  private beginLobby(): void {
    this.registry.remove('fromCommute') // consumed
    this.entering = true
    // Day 1: Bea walks over to greet the new doctor (and teach the controls). Later days: the doctor
    // walks in and checks in with her the old way.
    const firstDay = !State.hasBeat('day1_greeted')
    this.doEntrance(firstDay ? () => void this.day1BeaApproach() : undefined)
  }

  // Day-1 lobby welcome: Nurse Bea leaves her desk, walks over to the doctor, gives the day's intro plus
  // a quick controls primer (a non-gamer tester got stuck on movement), then heads back to her desk. Her
  // static desk sprite is hidden while her walking sprite is out so there's never two of her.
  private async day1BeaApproach(): Promise<void> {
    if (!this.npc) return // lobby-only; Bea's desk is the 'N' station set in buildWorld
    this.entering = true
    const deskX = this.npc.x
    const deskY = this.npc.y
    this.npcImg?.setVisible(false)
    this.npcDeco.forEach((o) => o.setVisible(false))
    const beaDir = this.textures.exists('npc_nurse_dir')
    const bea = this.add.sprite(deskX, deskY - 10, this.bestTex('npc_nurse'), 0).setDepth(11)
    const bs = CHAR_H / bea.height
    bea.setScale(bs)
    await this.walkSprite(bea, this.player.x + 84, this.player.y, bs) // over to the doctor's side
    if (beaDir) bea.setFrame(DIR_IDLE.left)
    else bea.setFlipX(true)
    if (this.textures.exists('player_dir')) this.player.setFrame(DIR_IDLE.right) // the doctor turns to face her
    await new Promise<void>((resolve) => {
      new Dialog(this).run(
        [
          { name: t('story.nurse'), text: t('story.day1.l1') },
          { name: t('story.nurse'), text: t('story.day1.l2') },
          { name: t('story.nurse'), text: t(this.touch ? 'touch.day1Controls' : 'story.day1.controls') },
        ],
        () => resolve(),
        'portrait_bea',
      )
    })
    await this.walkSprite(bea, deskX, deskY, bs) // back to her desk
    bea.destroy()
    this.npcImg?.setVisible(true)
    this.npcDeco.forEach((o) => o.setVisible(true))
    if (this.textures.exists('player_dir')) this.player.setFrame(DIR_IDLE.down)
    State.markBeat('day1_greeted')
    this.beaGreeted = true
    this.refreshObjective()
    this.entering = false
    this.toast('The way through to the wards is open →', 2600)
  }

  // The oncologist walks in through the entrance - a short scripted approach before you take control.
  // `then` (Day-1 path) runs on arrival and takes over control-release; otherwise control frees here.
  private doEntrance(then?: () => void): void {
    this.entering = true
    const ty = this.player.y
    this.player.y = ty + 46
    this.player.setFlipX(false)
    this.tweens.add({
      targets: this.player,
      y: ty,
      duration: 1000,
      ease: 'Sine.inOut',
      // One gentle squash keyed to tween progress (0→1→0), not a per-frame sine of the clock (which
      // oscillated ~3× a second and read as a vibration).
      onUpdate: (tw) => this.player.setScale(this.playerScale, this.playerScale * (1 - Math.sin(tw.progress * Math.PI) * 0.05)),
      onComplete: () => {
        this.player.setScale(this.playerScale)
        if (then) then()
        else this.entering = false
      },
    })
    if (!then) this.toast('You arrive for rounds. Check in with the charge nurse to start.', 3000)
  }

  private buildWorld(cfg: SceneCfg): void {
    // Reset roaming-colleague and player refs each map load (the Hub scene instance is reused across modes,
    // and 'lab' is now a diegetic point-and-click room like LibraryRoom with no walking character sprite).
    this.npc = undefined
    this.npcImg = undefined
    this.npcDeco = []
    this.player = undefined as unknown as Phaser.Physics.Arcade.Sprite
    this.playerShadow = undefined as unknown as Phaser.GameObjects.Ellipse
    this.stepSfxT = 0
    this.add.rectangle(0, 0, GAME_W, GAME_H, WARM.ink).setOrigin(0)
    const bgKey = this.textures.exists(cfg.bg) ? cfg.bg : (cfg.fallbackBg ?? cfg.bg)
    this.add.image(0, 0, bgKey).setOrigin(0).setDisplaySize(GAME_W, GAME_H).setDepth(0)
    this.buildAtmosphere()

    if (this.mode === 'lab') {
      this.registry.remove('hubReturnDoor')
      this.buildLabStations()
      return
    }

    this.physics.world.setBounds(cfg.floor.x, cfg.floor.y, cfg.floor.w, cfg.floor.h)

    // Spawn where the player came FROM - the door/bed they last used (set in enter()) - falling back to
    // the room's default '@' pad. Consumed once so a later ward switch spawns at the pad, not a stale door.
    const atPad = cfg.stations.find((s) => s.type === '@')
    const ret = this.registry.get('hubReturnDoor') as StationType | undefined
    this.registry.remove('hubReturnDoor')
    const retStation = ret ? cfg.stations.find((s) => s.type === ret) : undefined
    const spawn = retStation ?? atPad

    for (const s of cfg.stations) {
      if (s.type === '@') {
        continue // spawn is resolved after the loop (may be a return door instead of the pad)
      } else if (s.type === 'N') {
        // The roaming colleague: the charge nurse (Nurse Bea) in the lobby, Dr. Okafor on the wards.
        const who = this.mode === 'lobby' ? { sprite: 'npc_nurse', name: t('story.nurse') } : { sprite: 'npc_onc', name: 'Dr. Okafor' }
        this.npc = { x: s.x, y: s.y, name: who.name, spriteKey: who.sprite }
        const npcShadow = this.add.ellipse(s.x, s.y + 40, 42, 13, WARM.shadow, 0.28).setDepth(7)
        const npcIdle = this.textures.exists(who.sprite + '_dir') ? DIR_IDLE.down : 0
        // Bottom-origin compensated for the 12px transparent margin under feet (y=116 in 128px cell) so shoes rest squarely on npcShadow.
        const npcImg = this.add.image(s.x, s.y + 50, this.bestTex(who.sprite), npcIdle).setOrigin(0.5, 1).setDepth(8)
        const nScale = CHAR_H / npcImg.height
        npcImg.setScale(nScale)
        this.tweens.add({
          targets: npcImg,
          scaleY: { from: nScale, to: nScale * 1.015 },
          duration: 2300,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.inOut',
        })
        this.npcImg = npcImg
        const plateY = s.y - Math.round(CHAR_H * 0.62)
        const npcLabel = label(this, s.x, plateY, who.name, 10, WARM.cream).setDepth(9)
        const npcPlate = this.add
          .rectangle(s.x, plateY, Math.max(who.name.length * 6.4 + 16, npcLabel.width + 16), 16, WARM.panel, 0.92)
          .setStrokeStyle(1, WARM.brass, 0.85)
          .setDepth(8.8)
        this.npcDeco = [npcShadow, npcPlate, npcLabel]
      } else {
        this.makeStation(s.type, s.x, s.y)
      }
    }

    if (spawn) {
      this.spawnPlayer(spawn.x, spawn.y)
      if (cfg.obstacles) this.buildObstacles(cfg.obstacles)
      // A short "stepping back onto the floor" settle when arriving at a return door (not the pad).
      if (retStation && !this.entering) {
        const fy = this.player.y
        this.player.y = fy - 20
        this.tweens.add({ targets: this.player, y: fy, duration: 320, ease: 'Sine.out' })
      }
    }
  }

  // Warm ambient lighting + drifting sunbeam dust motes so rooms breathe instead of feeling like static JPEGs.
  private buildAtmosphere(): void {
    const g = this.add.graphics().setDepth(2)
    if (this.mode === 'lab') {
      // Gently clinical mint-daylight sheen + subtle pulsing analyser screen glow.
      g.fillStyle(0xb6f2e6, 0.035).fillRect(0, 0, GAME_W, GAME_H - 60)
      const screenGlow = this.add.ellipse(664, 214, 96, 62, PAL.antigen, 0.09).setDepth(2)
      this.tweens.add({ targets: screenGlow, alpha: { from: 0.05, to: 0.14 }, duration: 1900, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
      return
    }
    // Warm sunlight wash + soft golden shafts slanting in from the upper-left windows.
    const tint = this.mode === 'wardB' ? 0xffcf8b : 0xffe8be
    const washA = this.mode === 'wardB' ? 0.065 : 0.038
    g.fillStyle(tint, washA).fillRect(0, 0, GAME_W, GAME_H - 60)
    const shafts: [number, number][] =
      this.mode === 'wardB'
        ? [[80, 170], [380, 150], [690, 160]]
        : [[40, 180], [340, 140]]
    for (const [sx, sw] of shafts) {
      g.fillStyle(0xfff1cc, this.mode === 'wardB' ? 0.055 : 0.042)
      g.beginPath()
      g.moveTo(sx, 0)
      g.lineTo(sx + sw, 0)
      g.lineTo(sx + sw + 130, GAME_H - 60)
      g.lineTo(sx + 130, GAME_H - 60)
      g.closePath()
      g.fillPath()
    }
    // Soft warm dust motes drifting lazily through the sunbeams.
    for (let i = 0; i < 16; i++) {
      const mx = Phaser.Math.Between(40, GAME_W - 40)
      const my = Phaser.Math.Between(70, GAME_H - 110)
      const mote = this.add.circle(mx, my, Phaser.Math.FloatBetween(1.1, 2.2), 0xfff3d1, Phaser.Math.FloatBetween(0.16, 0.38)).setDepth(12)
      this.tweens.add({
        targets: mote,
        x: mx + Phaser.Math.Between(-28, 34),
        y: my + Phaser.Math.Between(-22, 18),
        alpha: { from: mote.alpha, to: Phaser.Math.FloatBetween(0.06, 0.42) },
        duration: Phaser.Math.Between(4200, 7600),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.inOut',
      })
    }
  }

  // Diegetic point-and-click station layout for the Diagnostics Lab (matching LibraryRoom, TumorBoard,
  // and PharmacyRoom so bg_lab's close-up interior scale works naturally without a miniature walking sprite).
  private buildLabStations(): void {
    const hx = 508
    const strip = this.add.rectangle(hx, 34, 548, 50, WARM.ink, 0.88).setStrokeStyle(1.5, WARM.brass, 0.72).setDepth(4)
    label(this, hx, 24, 'Diagnostics Lab', 20, WARM.gold).setDepth(5)
    label(this, hx, 45, 'Click an analyser bench to run a queued specimen — or practice a completed assay', 10.5, WARM.cream).setDepth(5)
    void strip

    const benches: {
      type: DoorType
      caseId: string
      emoji: string
      title: string
      standby: string
      accent: number
      zx: number
      zy: number
      zw: number
      zh: number
      px: number
      py: number
    }[] = [
      {
        type: 'Q',
        caseId: 'cml_tki',
        emoji: '🧬',
        title: 'PCR Thermocycler · BCR-ABL',
        standby: 'Standby · awaiting CML blood sample',
        accent: PAL.antigen,
        zx: 330,
        zy: 218,
        zw: 204,
        zh: 132,
        px: 304,
        py: 366,
      },
      {
        type: 'I',
        caseId: 'her2_breast',
        emoji: '🔬',
        title: 'HER2 IHC Scope',
        standby: 'Standby · awaiting biopsy slide',
        accent: PAL.antibody,
        zx: 546,
        zy: 218,
        zw: 192,
        zh: 132,
        px: 538,
        py: 366,
      },
      {
        type: 'F',
        caseId: 'bcell_all',
        emoji: '📊',
        title: 'Flow Cytometer · CD19',
        standby: 'Standby · awaiting marrow aspirate',
        accent: PAL.scrub,
        zx: 744,
        zy: 218,
        zw: 136,
        zh: 132,
        px: 760,
        py: 366,
      },
    ]

    for (const b of benches) {
      const lab = LAB_FOR[b.caseId]
      const c = State.case(b.caseId)
      const patient = caseById(b.caseId)?.patient ?? 'patient'
      const cleared = c.complete || c.roomsCleared.includes(lab.token)
      const queued = !cleared && caseState(b.caseId) === 'act1'

      const sub = queued
        ? `● Sample ready: ${patient} — click to run`
        : cleared
          ? `✓ ${patient} confirmed · Click to practice`
          : b.standby
      const subColor = queued ? WARM.gold : cleared ? PAL.good : WARM.muted
      const borderCol = queued ? WARM.gold : cleared ? PAL.good : WARM.line

      const glow = this.add.rectangle(b.zx, b.zy, b.zw, b.zh, b.accent, queued ? 0.1 : 0).setDepth(4)
      if (queued) {
        this.tweens.add({ targets: glow, alpha: { from: 0.06, to: 0.2 }, duration: 950, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
      }
      const zone = this.add.rectangle(b.zx, b.zy, b.zw, b.zh, b.accent, 0.001).setInteractive({ useHandCursor: true }).setDepth(6)

      const tt = this.add.text(b.px, b.py - 8, `${b.emoji}  ${b.title}`, { fontFamily: FONT, fontSize: '13px', color: css(WARM.cream), fontStyle: 'bold' }).setOrigin(0.5).setDepth(7)
      const cc = this.add.text(b.px, b.py + 10, sub, { fontFamily: FONT, fontSize: '10.5px', color: css(subColor) }).setOrigin(0.5).setDepth(7)
      const plateW = Math.max(tt.width, cc.width) + 24
      const plate = this.add
        .rectangle(b.px, b.py, plateW, 40, WARM.panel, 0.94)
        .setStrokeStyle(queued ? 2 : 1.5, borderCol)
        .setInteractive({ useHandCursor: true })
        .setDepth(6)

      const hoverOn = (): void => {
        glow.setFillStyle(b.accent, 0.2)
        plate.setFillStyle(WARM.panelHi, 0.98).setStrokeStyle(2, queued ? WARM.gold : b.accent)
      }
      const hoverOff = (): void => {
        glow.setFillStyle(b.accent, queued ? 0.12 : 0)
        plate.setFillStyle(WARM.panel, 0.94).setStrokeStyle(queued ? 2 : 1.5, borderCol)
      }
      const open = (): void => {
        if (this.entering || this.cameras.main.fadeEffect.isRunning) return
        Audio.sfx('click')
        this.enterLab(b.caseId)
      }
      for (const hit of [zone, plate]) {
        hit.on('pointerover', hoverOn)
        hit.on('pointerout', hoverOff)
        hit.on('pointerdown', open)
      }

      const sign = this.add.container(b.px, b.py + 22).setDepth(6)
      this.doors.push({ type: b.type, x: b.px, y: b.py + 22, name: DOOR_META[b.type].name, sign })
    }

    const backBtn = new Button(this, {
      x: 118,
      y: 452,
      w: 188,
      h: 38,
      label: '‹ Back to corridor',
      color: WARM.panel,
      hover: WARM.panelHi,
      textColor: WARM.cream,
      onClick: () => this.leaveLab(),
    })
    backBtn.setDepth(16)
    const backSign = this.add.container(118, 468).setDepth(6)
    this.doors.push({ type: 'B', x: 118, y: 468, name: DOOR_META.B.name, sign: backSign })
  }

  private leaveLab(): void {
    if (this.entering || this.cameras.main.fadeEffect.isRunning) return
    this.registry.set('hubReturnDoor', 'M')
    this.registry.set('hubMode', 'corridor')
    this.enter('Hub', { mode: 'corridor' })
  }

  // Static Arcade physics colliders for painted furniture (desk, waiting chairs, benches, plants).
  private buildObstacles(boxes: [number, number, number, number][]): void {
    for (const [cx, cy, w, h] of boxes) {
      const r = this.add.rectangle(cx, cy, w, h).setVisible(false)
      this.physics.add.existing(r, true)
      this.physics.add.collider(this.player, r)
    }
  }

  // A glowing floor pad + name plate marking an interactable spot in front of a painted door/bed.
  // Case beds are keyed off the case's day-state: not-yet-referred beds aren't drawn at all; recovering
  // and relapsing beds get their own color + plate so the ward reads at a glance.
  private makeStation(type: DoorType, x: number, y: number): void {
    const meta = DOOR_META[type]
    const st: CaseState | null = meta.caseId ? caseState(meta.caseId) : null
    // Bed REUSE: Nadia (lymphoma, bed '9') takes over Milo's bed slot ('2', same position) once Milo is
    // discharged. Exactly one of the two is drawn at a time so they never overlap.
    if (type === '2' && State.case('bcell_all').complete && caseState('lymphoma_bite') !== 'locked') return // Nadia has the bed now
    if (type === '9' && !State.case('bcell_all').complete) return // Milo still occupies it
    if (st === 'locked') return // patient not referred yet - the bed is empty this day
    // A relapsed patient's bed stays empty while they're back on the board (discharged, awaiting re-admit),
    // then REAPPEARS once re-presented so the doctor walks in to treat the relapse at the bedside.
    if (st === 'act2' && !State.hasBeat('represented:' + meta.caseId)) return

    let color = meta.color
    let suffix = ''
    let dim = false
    if (st === 'admittable') {
      color = PAL.doorLocked
      suffix = ' · at the board'
      dim = true
    } else if (st === 'pending') {
      color = PAL.scrub
      suffix = ' · recovering'
    } else if (st === 'complete') {
      color = PAL.good
    }

    const cont = this.add.container(x, y).setDepth(6)
    // Cozy warm floor light-mat + wooden/parchment door tag (replaces harsh neon sci-fi rings).
    const matOuter = this.add.ellipse(0, 2, 48, 20, color, dim ? 0.1 : 0.18)
    const matInner = this.add.ellipse(0, 2, 34, 13, WARM.gold, dim ? 0.08 : 0.2).setStrokeStyle(1.5, color, dim ? 0.45 : 0.78)
    this.tweens.add({ targets: [matOuter, matInner], scaleX: 1.08, scaleY: 1.08, alpha: '+=0.1', duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    const nm = st === 'complete' ? `${meta.name} ✓` : `${meta.name}${suffix}`
    const plateW = nm.length * 6.2 + 16
    const plate = this.add.rectangle(0, -26, plateW, 18, WARM.panel, 0.94).setStrokeStyle(1.5, dim ? WARM.line : color)
    const txt = this.add.text(0, -26, nm, { fontFamily: FONT, fontSize: '10.5px', color: css(dim ? WARM.muted : WARM.cream) }).setOrigin(0.5)
    cont.add([matOuter, matInner, plate, txt])
    // Pulsing dots on the Library door. TWO independent signals, shown side by side (not either/or, or
    // the retrospective one masks the prospective one): an accent ◆ = there's a case on the ward you
    // could RESEARCH before treating; a warn ● = a completed case unlocked NEW reading you haven't seen.
    // Either clears the moment you visit the Library. Research ◆ sits first so it never hides behind ●.
    if (type === 'L') {
      const dots: { glyph: string; color: number }[] = []
      if (researchAvailable()) dots.push({ glyph: '◆', color: PAL.antibody })
      if (State.libraryHasNew()) dots.push({ glyph: '●', color: PAL.warn })
      dots.forEach((d, i) => {
        const badge = this.add.text(plateW / 2 + 7 + i * 13, -26, d.glyph, { fontFamily: FONT, fontSize: '12px', color: css(d.color) }).setOrigin(0.5)
        cont.add(badge)
        this.tweens.add({ targets: badge, alpha: { from: 1, to: 0.25 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
      })
    }
    this.doors.push({ type, x, y, name: meta.name, sign: cont, state: st ?? undefined })
  }

  private spawnPlayer(x: number, y: number): void {
    const hasDir = this.textures.exists('player_dir')
    const animated = !hasDir && this.anims.exists('player_walk')
    const tex = hasDir ? 'player_dir' : animated ? 'player_walk' : 'player'
    this.playerShadow = this.add.ellipse(x, y + CHAR_H * 0.4, 42, 13, WARM.shadow, 0.28).setDepth(9)
    this.player = this.physics.add.sprite(x, y, tex, hasDir ? DIR_IDLE.down : 0).setDepth(10)
    this.playerScale = CHAR_H / this.player.height
    this.player.setScale(this.playerScale)
    this.player.setCollideWorldBounds(true)
    this.facing = 'down'
    const body = this.player.body as Phaser.Physics.Arcade.Body
    // Proportional feet collider so 64px and 128px character sheets align identically without magic constants.
    const fw = this.player.width
    const fh = this.player.height
    if (hasDir || animated) {
      body.setSize(Math.round(fw * 0.34), Math.round(fh * 0.25)).setOffset(Math.round(fw * 0.33), Math.round(fh * 0.69))
    } else {
      body.setSize(16, 12).setOffset(16, 42)
    }
  }

  private setupInput(): void {
    this.cursors = this.input.keyboard!.createCursorKeys()
    this.keyWASD = this.input.keyboard!.addKeys('W,A,S,D') as Record<string, Phaser.Input.Keyboard.Key>
    this.keyInteract = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.E)
    this.prompt = this.add.container(0, 0).setDepth(20).setVisible(false)
    if (this.mode === 'lab') {
      this.input.keyboard!.on('keydown-ESC', () => this.leaveLab())
      return
    }
    this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE).on('down', () => this.tryInteract())
    this.keyInteract.on('down', () => this.tryInteract())
    // Clickable on desktop AND touch: warm walnut/brass prompt chip harmonizing with the ward.
    const bg = this.add.rectangle(0, 0, this.touch ? 214 : 208, this.touch ? 38 : 30, WARM.panel, 0.96).setStrokeStyle(1.5, WARM.gold)
    this.promptLabel = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '13px', color: css(WARM.cream) }).setOrigin(0.5)
    this.prompt.add([bg, this.promptLabel])
    bg.setInteractive({ useHandCursor: true })
    // pointerUP, not down: a dialog opened on the down would swallow the same press as its first advance.
    bg.on('pointerup', () => {
      if (this.entering || !this.prompt.visible || this.cameras.main.fadeEffect.isRunning) return
      if (this.promptIsNpc) this.talkToNpc()
      else this.tryInteract()
    })
    onTap(this, (x, y) => this.onFloorTap(x, y), { canTap: () => !this.entering })
  }

  // ---- touch: tap-to-walk ----
  // A tap on a person, a door/bed (its pad, plate or the painted door above it) or bare floor. People and
  // doors walk the doctor over and then interact on arrival (the same call E makes); a tap on one she's
  // already standing at interacts at once. Bare floor just walks her there (straight line - the Hub has
  // only its world bounds, no obstacles).
  private onFloorTap(x: number, y: number): void {
    if (this.entering || !this.player || this.cameras.main.fadeEffect.isRunning) return
    if (y >= GAME_H - 60) return // the HUD band
    const npc = this.npc
    if (npc && Math.abs(x - npc.x) < 40 && y > npc.y - 84 && y < npc.y + 60) {
      if (Phaser.Math.Distance.Between(this.player.x, this.player.y, npc.x, npc.y) < 46) {
        this.talkToNpc()
        return
      }
      // Stop at her/his shoulder on the side we came from, ~40px off (inside the 46px talk range). When
      // the floor bound keeps the doctor's y off the NPC's, close in sideways to stay within range.
      const dyc = Math.abs(this.reach(npc.x, npc.y).y - npc.y)
      const side = (this.player.x < npc.x ? -1 : 1) * (dyc < 40 ? Math.sqrt(40 * 40 - dyc * dyc) : 0)
      this.setWalk(npc.x + side, npc.y, { npc: true })
      return
    }
    let door: Door | null = null
    let bestDx = 54
    for (const d of this.doors) {
      const dx = Math.abs(x - d.x)
      if (dx < bestDx && y > d.y - 150 && y < d.y + 40) {
        bestDx = dx
        door = d
      }
    }
    if (door) {
      if (this.activeDoor === door) {
        this.tryInteract()
        return
      }
      this.setWalk(door.x, door.y, { door })
      return
    }
    // Bare floor: aim so her FEET land on the tapped spot (the sprite's origin is mid-body).
    const b = this.player.body as Phaser.Physics.Arcade.Body
    this.setWalk(x, y - (b.bottom - this.player.y) + 6, {})
    this.tapMarker(x, y)
  }

  // Start a tap-walk, clamping the goal to where the feet box can actually reach inside the world bounds
  // (so she never grinds against an edge trying to reach an unreachable point).
  private setWalk(x: number, y: number, act: { door?: Door; npc?: boolean }): void {
    const r = this.reach(x, y)
    this.walkTo = { x: r.x, y: r.y, ...act, bestD: Number.POSITIVE_INFINITY, stallMs: 0 }
    this.tapArrived = null
  }

  // The nearest sprite position to (x, y) that keeps her feet box inside the world bounds.
  private reach(x: number, y: number): { x: number; y: number } {
    const b = this.player.body as Phaser.Physics.Arcade.Body
    const wb = this.physics.world.bounds
    const px = this.player.x
    const py = this.player.y
    return {
      x: Phaser.Math.Clamp(x, wb.x + (px - b.left), wb.right - (b.right - px)),
      y: Phaser.Math.Clamp(y, wb.y + (py - b.top), wb.bottom - (b.bottom - py)),
    }
  }

  // A small fading ring where a floor tap landed - confirms the order was heard.
  private tapMarker(x: number, y: number): void {
    tapMarker(this, x, y)
  }

  // One frame of a tap-walk: steer straight at the goal at the normal walk speed, facing the dominant axis
  // of travel. Arrives within a few px (or when she stops closing in, e.g. pinned on a bound), then hands
  // any door/NPC action to the end of update(). Returns whether she is still walking this frame.
  private steerWalk(b: Phaser.Physics.Arcade.Body, speed: number, delta: number): boolean {
    const w = this.walkTo!
    const dx = w.x - this.player.x
    const dy = w.y - this.player.y
    const dist = Math.hypot(dx, dy)
    if (dist < w.bestD - 0.5) {
      w.bestD = dist
      w.stallMs = 0
    } else {
      w.stallMs += delta
    }
    if (dist <= 5 || w.stallMs > 260) {
      this.walkTo = null
      b.setVelocity(0)
      if (w.door || w.npc) this.tapArrived = { door: w.door, npc: w.npc }
      return false
    }
    const v = Math.min(speed, (dist / Math.max(delta, 1)) * 1000) // ease into the final step, no overshoot
    b.setVelocity((dx / dist) * v, (dy / dist) * v)
    this.facing = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down'
    return true
  }

  private buildHud(): void {
    this.add.rectangle(0, GAME_H - 60, GAME_W, 60, WARM.ink).setOrigin(0).setDepth(15)
    this.add.rectangle(0, GAME_H - 60, GAME_W, 2, WARM.brass, 0.7).setOrigin(0).setDepth(15)
    const dm = State.difficulty === 'attending' ? 'Attending Mode' : 'General Audience'
    const where =
      this.mode === 'wardA'
        ? 'Patient Wing · Beds 1–4'
        : this.mode === 'wardB'
          ? 'Patient Wing · Beds 5–8'
          : this.mode === 'lab'
            ? 'Diagnostics Lab'
            : this.mode === 'lobby'
              ? 'Lobby'
              : 'Corridor'
    // Touch: the four buttons grow to a thumb-sized 40px, so the strip re-packs - the objective wraps in
    // the left half, the small status line rides the top edge of the strip above the buttons.
    const bh = this.touch ? 40 : 26
    const by = this.touch ? GAME_H - 22 : GAME_H - 17
    const ctrlHint = this.mode === 'lab' ? 'Click a bench · Esc to leave' : 'Click or WASD · E to enter'
    if (this.touch) {
      const status = this.add
        .text(GAME_W - 16, GAME_H - 58, `${where}   ·   ${dm}   ·   ${this.mode === 'lab' ? 'Tap a bench' : t('touch.hubHint')}`, { fontFamily: FONT, fontSize: '10px', color: css(WARM.muted) })
        .setOrigin(1, 0)
        .setDepth(16)
      // wrap the objective short of wherever the (locale-dependent) status line or button row starts, so they never overlap
      const wrapW = Math.min(408, status.x - status.width - 16 - 14)
      this.objective = this.add
        .text(16, GAME_H - 54, '', { fontFamily: FONT, fontSize: '14px', color: css(WARM.cream), wordWrap: { width: wrapW }, lineSpacing: 2 })
        .setDepth(16)
    } else {
      const status = this.add
        .text(GAME_W - 20, GAME_H - 50, `${where}   ·   ${dm}   ·   ${ctrlHint}`, { fontFamily: FONT, fontSize: '12.5px', color: css(WARM.muted) })
        .setOrigin(1, 0)
        .setDepth(16)
      const wrapW = Math.min(408, status.x - status.width - 20 - 16)
      this.objective = this.add
        .text(20, GAME_H - 51, '', { fontFamily: FONT, fontSize: '14px', color: css(WARM.cream), wordWrap: { width: wrapW }, lineSpacing: 2 })
        .setDepth(16)
    }

    this.newGameBtn = new Button(this, {
      x: GAME_W - 73,
      y: by,
      w: 118,
      h: bh,
      label: t('intro.newGame'),
      color: WARM.panel,
      hover: WARM.panelHi,
      textColor: WARM.cream,
      onClick: () => this.onNewGame(),
    })
    this.newGameBtn.setDepth(17)

    this.muteBtn = new Button(this, {
      x: GAME_W - 272,
      y: by,
      w: 96,
      h: bh,
      label: Audio.musicMuted ? t('common.musicOff') : t('common.musicOn'),
      color: WARM.panel,
      hover: WARM.panelHi,
      textColor: WARM.cream,
      onClick: () => this.muteBtn.setLabel(Audio.toggleMusic() ? t('common.musicOff') : t('common.musicOn')),
    })
    this.muteBtn.setDepth(17)

    this.sfxBtn = new Button(this, {
      x: GAME_W - 178,
      y: by,
      w: 80,
      h: bh,
      label: Audio.sfxMuted ? t('common.sfxOff') : t('common.sfxOn'),
      color: WARM.panel,
      hover: WARM.panelHi,
      textColor: WARM.cream,
      onClick: () => this.sfxBtn.setLabel(Audio.toggleSfx() ? t('common.sfxOff') : t('common.sfxOn')),
    })
    this.sfxBtn.setDepth(17)

    // Explicit Save. The game already auto-saves on every case/progress change, but non-gamers who play
    // in short sittings wanted the reassurance of a Save button + a clear "saved" cue that nothing is lost.
    this.saveBtn = new Button(this, {
      x: GAME_W - 372,
      y: by,
      w: 92,
      h: bh,
      label: t('common.save'),
      color: WARM.panel,
      hover: WARM.panelHi,
      textColor: PAL.good,
      onClick: () => {
        State.save()
        Audio.sfx('confirm')
        this.toast(t('common.saved'), 2800)
      },
    })
    this.saveBtn.setDepth(17)

    // 1-click 30-second feedback shortcut right in the ward so players who try 1-2 cases can leave
    // feedback without hunting for the title screen; returns straight back to the current ward room.
    const feedbackBtn = new Button(this, {
      x: GAME_W - 473,
      y: by,
      w: 98,
      h: bh,
      label: t('common.feedback'),
      color: WARM.panel,
      hover: WARM.panelHi,
      textColor: PAL.antigen,
      onClick: () => {
        State.save()
        Audio.sfx('confirm')
        this.scene.start('AboutRoom', { view: 'feedback', returnScene: 'Hub', returnData: { mode: this.mode } })
      },
    })
    feedbackBtn.setDepth(17)

    // Build version - small + muted, top-right corner, so playtesters can quote what they played.
    this.add
      .text(GAME_W - 8, 6, VERSION, { fontFamily: FONT, fontSize: '11px', color: css(WARM.cream) })
      .setOrigin(1, 0)
      .setDepth(16)
      .setAlpha(0.75)

    this.buildProgressMeter()
  }

  // A small, glanceable campaign anchor (top-left): one pip per case in its door colour, filled once the
  // case is fully treated, with an N/total count.
  private buildProgressMeter(): void {
    const total = CAMPAIGN.length
    const done = CAMPAIGN.filter((c) => State.case(c.id).complete).length
    const x = 10
    const y = 8
    const h = 28
    const padX = 12
    const gap = 14
    const pipStart = x + padX + 52
    const w = pipStart - x + total * gap + 44
    this.add.rectangle(x, y, w, h, WARM.ink, 0.88).setOrigin(0).setStrokeStyle(1, WARM.brass, 0.7).setDepth(16)
    this.add.text(x + padX, y + h / 2, 'TREATED', { fontFamily: FONT, fontSize: '9px', color: css(WARM.gold), fontStyle: 'bold' }).setOrigin(0, 0.5).setDepth(17)
    for (let i = 0; i < total; i++) {
      const cx = pipStart + i * gap
      const complete = State.case(CAMPAIGN[i].id).complete
      const dot = this.add.circle(cx, y + h / 2, 5, complete ? CAMPAIGN[i].color : WARM.panel, complete ? 1 : 0.65).setDepth(17)
      dot.setStrokeStyle(1.5, complete ? CAMPAIGN[i].color : WARM.line)
    }
    this.add
      .text(x + w - padX, y + h / 2, `${done}/${total}`, { fontFamily: FONT, fontSize: '12px', color: css(done === total ? PAL.good : WARM.cream) })
      .setOrigin(1, 0.5)
      .setDepth(17)
  }

  private onNewGame(): void {
    if (!this.resetArmed) {
      this.resetArmed = true
      this.newGameBtn.setLabel(t('intro.confirmWipe'))
      this.toast('Reset all progress? Click New Game again to confirm.', 3000)
      this.time.delayedCall(3200, () => {
        this.resetArmed = false
        this.newGameBtn.setLabel(t('intro.newGame'))
      })
      return
    }
    State.reset()
    this.registry.remove('hubMode')
    this.registry.remove('hubFlash')
    this.registry.remove('hubReturnDoor')
    this.registry.remove('hubPendingCase')
    this.cameras.main.fadeOut(200, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Intro'))
  }

  // Map a campaign caseId to its physical ward wing + door pad.
  private bedForCase(caseId: string): { mode: 'wardA' | 'wardB'; door: DoorType } | undefined {
    const map: Record<string, { mode: 'wardA' | 'wardB'; door: DoorType }> = {
      her2_breast: { mode: 'wardA', door: 'P' },
      bcell_all: { mode: 'wardA', door: '2' },
      lymphoma_bite: { mode: 'wardA', door: '9' },
      melanoma_checkpoint: { mode: 'wardA', door: '3' },
      crc_hcc: { mode: 'wardA', door: '4' },
      nen_sstr: { mode: 'wardB', door: '5' },
      sarcoma_surgery: { mode: 'wardB', door: '6' },
      pancreatic_rt: { mode: 'wardB', door: '7' },
      cml_tki: { mode: 'wardB', door: '8' },
    }
    return map[caseId]
  }

  // Which station on the CURRENT map moves the player toward `goalMode` (and `goalStation` once there)?
  private routeTowards(goalMode: Mode, goalStation?: StationType): StationType | undefined {
    if (this.mode === goalMode) return goalStation
    if (this.mode === 'lobby') return this.beaGreeted ? 'C' : 'N'
    if (goalMode === 'corridor') return this.mode === 'wardB' ? 'A' : 'B'
    if (goalMode === 'lab') return this.mode === 'corridor' ? 'M' : this.mode === 'wardB' ? 'A' : 'B'
    if (goalMode === 'wardA') return this.mode === 'corridor' ? 'W' : this.mode === 'wardB' ? 'A' : 'B'
    if (goalMode === 'wardB') return this.mode === 'wardA' ? 'X' : this.mode === 'corridor' ? 'W' : 'B'
    return undefined
  }

  // Partition admitted Act-1 cases by what actually blocks them right now (Lab diagnostic vs Library primer vs ready bedside).
  private classifyAct1() {
    const act1 = CAMPAIGN.filter((cd) => caseState(cd.id) === 'act1')
    const needsLab = act1.filter((cd) => LAB_FOR[cd.id] && !State.case(cd.id).roomsCleared.includes(LAB_FOR[cd.id].token))
    const needsResearch = act1.filter(
      (cd) => !needsLab.includes(cd) && RESEARCH_GATE[cd.id] && !State.hasResearched(RESEARCH_GATE[cd.id].card),
    )
    const readyBeds = act1.filter((cd) => !needsLab.includes(cd) && !needsResearch.includes(cd))
    return { act1, needsLab, needsResearch, readyBeds }
  }

  private refreshObjective(): void {
    if (this.mode === 'lobby') {
      this.objective.setText(
        this.beaGreeted
          ? 'Nurse Bea waved you through - click or walk to the ward doors →'
          : State.day <= 1
            ? 'Day one - check in with Nurse Bea before you start.'
            : `Day ${State.day} - check in with Nurse Bea, then head through.`,
      )
      this.updateGuideBeacon(this.beaGreeted ? 'C' : 'N')
      return
    }
    const day = State.day
    let msg: string
    let target: StationType | undefined

    if (allCasesComplete()) {
      msg = 'Every case cleared. ✓  The ward is quiet - nice work.'
    } else {
      const act2 = CAMPAIGN.filter((cd) => caseState(cd.id) === 'act2')
      const relapseAtBed = act2.find((cd) => State.hasBeat('represented:' + cd.id))
      const toBoard = act2.filter((cd) => !State.hasBeat('represented:' + cd.id))
      const admit = admittableCases()
      const { needsLab, needsResearch, readyBeds } = this.classifyAct1()
      const readyHere = readyBeds.find((cd) => this.bedForCase(cd.id)?.mode === this.mode)

      if (relapseAtBed) {
        const b = this.bedForCase(relapseAtBed.id)
        target = b ? this.routeTowards(b.mode, b.door) : undefined
        msg =
          b && this.mode === b.mode
            ? `Day ${day} - ${relapseAtBed.patient} is back in this wing. Treat the relapse at the bedside.`
            : `Day ${day} - ${relapseAtBed.patient} is readmitted. Head to the Patient Wing to treat the relapse →`
      } else if (toBoard.length >= 2) {
        target = this.routeTowards('corridor', 'T')
        msg = `Day ${day} - two patients are back on the board. Re-present them at the Tumor Board.`
      } else if (toBoard.length === 1) {
        target = this.routeTowards('corridor', 'T')
        msg = `Day ${day} - ${toBoard[0].patient} has relapsed. Re-present them at the Tumor Board.`
      } else if (admit.length) {
        target = this.routeTowards('corridor', 'T')
        msg = `Day ${day} - new admissions waiting. Review & admit them at the Tumor Board.`
      } else if (this.mode === 'lab' && needsLab.length > 0) {
        const first = needsLab[0]
        const lab = LAB_FOR[first.id]
        target = lab.station
        msg = `Day ${day} - run ${lab.name} for ${first.patient} at the ${DOOR_META[lab.station].name}.`
      } else if (readyHere) {
        const b = this.bedForCase(readyHere.id)!
        target = b.door
        msg = `Day ${day} - ${readyHere.patient} is prepped. Treat at the bedside.`
      } else if (needsLab.length > 0) {
        const first = needsLab[0]
        const lab = LAB_FOR[first.id]
        target = this.routeTowards('lab', lab.station)
        msg = `Day ${day} - run ${lab.name} for ${first.patient} in the Diagnostics Lab (← left off Corridor).`
      } else if (needsResearch.length > 0) {
        const first = needsResearch[0]
        const gate = RESEARCH_GATE[first.id]
        target = this.routeTowards('corridor', 'L')
        msg = `Day ${day} - read the ${gate.topic} primer in the Library before treating ${first.patient}.`
      } else if (readyBeds.length > 0) {
        const first = readyBeds[0]
        const b = this.bedForCase(first.id)
        target = b ? this.routeTowards(b.mode, b.door) : undefined
        msg = `Day ${day} - ${first.patient} is prepped. Head to the Patient Wing →`
      } else {
        msg = `Day ${day} - the ward settles. Look in on anyone recovering, then rest for tomorrow.`
      }
    }
    this.objective.setText(msg)
    this.updateGuideBeacon(target)
  }

  // A gentle warm-gold floating chevron above whichever door, analyser, bed, or person advances the
  // player's current objective - orienting non-gamers visually without taking away free exploration.
  private updateGuideBeacon(target?: StationType): void {
    this.guideBeacon?.destroy()
    this.guideBeacon = undefined
    if (!target) return
    let tx: number | undefined
    let ty: number | undefined
    if (target === 'N' && this.npc) {
      tx = this.npc.x
      ty = this.npc.y - Math.round(CHAR_H * 0.62) - 22
    } else {
      const d = this.doors.find((x) => x.type === target)
      if (d) {
        tx = d.x
        ty = d.y - 48
      }
    }
    if (tx === undefined || ty === undefined) return
    const c = this.add.container(tx, ty).setDepth(14)
    const glow = this.add.ellipse(0, 2, 34, 18, 0xf3c778, 0.24)
    const pill = this.add.rectangle(0, 0, 26, 16, 0x2b1f16, 0.92).setStrokeStyle(1.5, 0xf3c778)
    const chev = this.add.text(0, 0, '▾', { fontFamily: FONT, fontSize: '14px', color: '#f7d58b', fontStyle: 'bold' }).setOrigin(0.5)
    c.add([glow, pill, chev])
    this.tweens.add({ targets: c, y: ty - 6, duration: 720, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    this.guideBeacon = c
  }

  update(_t: number, delta: number): void {
    if (!this.player) return
    this.playerShadow?.setPosition(this.player.x, this.player.y + CHAR_H * 0.4)
    // Y-sort the doctor relative to the standing colleague so passing in front/behind reads naturally.
    if (this.npc && this.npcImg) {
      const front = this.player.y >= this.npc.y
      this.playerShadow?.setDepth(front ? 9.5 : 7.2)
      this.player.setDepth(front ? 10 : 7.5)
      // Colleague subtly turns toward the doctor when she walks up close.
      if (!this.entering && this.textures.exists(`${this.npc.spriteKey}_dir`)) {
        const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, this.npc.x, this.npc.y)
        if (d < 120) {
          const dx = this.player.x - this.npc.x
          const dy = this.player.y - this.npc.y
          const look: Facing = Math.abs(dx) > Math.abs(dy) + 12 ? (dx < 0 ? 'left' : 'right') : 'down'
          this.npcImg.setFrame(DIR_IDLE[look])
        } else {
          this.npcImg.setFrame(DIR_IDLE.down)
        }
      }
    }
    const b = this.player.body as Phaser.Physics.Arcade.Body
    if (this.entering) {
      // A dialogue / scripted beat owns input. Freeze the doctor once on the rising edge so she comes to
      // a clean stop (pressing E mid-stride used to leave her drifting with the walk cycle still looping).
      // Only on the edge, so scripted walks that drive the player themselves (e.g. leadToBreakroom) are
      // free to play their own walk anim afterwards.
      if (!this.wasEntering) {
        this.wasEntering = true
        this.walkTo = null // the game is driving now; drop any tap-walk in progress
        this.tapArrived = null
        b.setVelocity(0)
        if (this.player.anims.isPlaying) {
          this.player.anims.stop()
          this.player.setFrame(this.textures.exists('player_dir') ? DIR_IDLE[this.facing] : 0)
        }
        this.player.setScale(this.playerScale).setRotation(0)
        this.bobT = 0
      }
      return
    }
    this.wasEntering = false
    const speed = 180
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
    const keyMoving = left || right || up || down
    if (keyMoving) this.walkTo = null // any key takes over from a tap-walk
    const tapMoving = !keyMoving && this.walkTo !== null && this.steerWalk(b, speed, delta) // sets facing itself
    const moving = keyMoving || tapMoving
    if (moving) {
      this.stepSfxT -= delta
      if (this.stepSfxT <= 0) {
        this.stepSfxT = 320
        Audio.sfx('step')
      }
    } else {
      this.stepSfxT = 90
    }
    // Update heading. Horizontal wins on a diagonal (reads better than up/down while strafing).
    if (left) this.facing = 'left'
    else if (right) this.facing = 'right'
    else if (up) this.facing = 'up'
    else if (down) this.facing = 'down'

    if (this.textures.exists('player_dir')) {
      // 4-direction sheet: play the row for the current heading; hold that row's idle frame when stopped.
      // No flipX - left and right are their own (mirrored) rows.
      this.player.setFlipX(false)
      if (moving) this.player.anims.play(`player_walk_${this.facing}`, true)
      else {
        if (this.player.anims.isPlaying) this.player.anims.stop()
        this.player.setFrame(DIR_IDLE[this.facing])
      }
    } else if (this.anims.exists('player_walk')) {
      // Legacy single-facing sheet: flip for left/right, one walk cycle.
      if (right || (tapMoving && this.facing === 'right')) this.player.setFlipX(false)
      if (left || (tapMoving && this.facing === 'left')) this.player.setFlipX(true)
      if (moving) this.player.anims.play('player_walk', true)
      else if (this.player.anims.isPlaying) {
        this.player.anims.stop()
        this.player.setFrame(0)
      }
    } else if (moving) {
      // No walk sheet: a squash-and-stretch footfall bounce (no side-to-side tilt - that read as a
      // waddle). abs(sin) peaks on each step, so she compresses a touch on every footfall and springs
      // back between - a livelier gait than a flat bob, and physics-safe (scale only, body unaffected).
      this.bobT += delta
      const w = Math.abs(Math.sin(this.bobT * 0.019))
      this.player.setScale(this.playerScale * (1 + w * 0.03), this.playerScale * (1 - w * 0.05))
    } else if (this.bobT !== 0) {
      this.bobT = 0
      this.player.setScale(this.playerScale).setRotation(0)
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
    const npcNear = !!this.npc && Phaser.Math.Distance.Between(this.player.x, this.player.y, this.npc.x, this.npc.y) < 46
    const press = this.touch ? t('touch.tap') : 'Click / E' // clickable on both touch and desktop mouse!
    this.promptIsNpc = !near && npcNear
    if (near) {
      const meta = DOOR_META[near.type]
      const st = near.state
      const who = meta.caseId ? caseById(meta.caseId)?.patient ?? near.name : near.name
      const beaLock = near.type === 'C' && this.mode === 'lobby' && !this.beaGreeted
      let text: string
      let ok: boolean
      if (beaLock) {
        text = `${near.name} · speak to the charge nurse first`
        ok = false
      } else if (st === 'admittable') {
        text = `${near.name} · review at the Tumor Board first`
        ok = false
      } else if (st === 'complete') {
        text = `${press} - ↻ Replay ${near.name}`
        ok = true
      } else if (st === 'act2') {
        text = `${press} - ⚠ see ${who}`
        ok = true
      } else if (st === 'pending') {
        text = `${press} - look in on ${who}`
        ok = true
      } else {
        ok = this.doorUnlocked(near) // act1 bed, or a non-case door
        text = ok ? `${press} - ${near.name}` : `${near.name} · review at the board first`
      }
      this.promptLabel.setText(text)
      this.promptLabel.setColor(css(ok ? WARM.cream : WARM.muted))
      this.prompt.setPosition(Phaser.Math.Clamp(near.x, 108, GAME_W - 108), near.y + 34).setVisible(true)
    } else if (npcNear && this.npc) {
      this.promptLabel.setText(`${press} - speak to ${this.npc.name}`).setColor(css(WARM.cream))
      this.prompt.setPosition(Phaser.Math.Clamp(this.npc.x, 108, GAME_W - 108), this.npc.y + 24).setVisible(true)
    } else {
      this.prompt.setVisible(false)
    }

    if (npcNear && Phaser.Input.Keyboard.JustDown(this.keyInteract)) this.talkToNpc()

    // A tap-walk to a door / person just arrived: fire what E would have, if she really is there.
    const arrived = this.tapArrived
    this.tapArrived = null
    if (arrived?.door && this.activeDoor === arrived.door) this.tryInteract()
    else if (arrived?.npc && npcNear) this.talkToNpc()
  }

  private doorUnlocked(d: Door): boolean {
    const meta = DOOR_META[d.type]
    if (meta.caseId) {
      const st = d.state ?? caseState(meta.caseId)
      // Everything except 'admittable' (review at the board first) and 'locked' (not drawn) is enterable.
      return st === 'act1' || st === 'act2' || st === 'pending' || st === 'complete'
    }
    return true
  }

  // A single bedside line from a recovering patient (the day before their disease turns), with their
  // portrait - a beat of narration so the pending state isn't a silent "nothing happens".
  private patientLine(caseId: string, text: string): void {
    this.entering = true
    const name = caseById(caseId)?.patient ?? ''
    new Dialog(this).run([{ name, text }], () => (this.entering = false), patientTalk(caseId)?.portrait)
  }

  private tryInteract(): void {
    if (this.entering) return // a dialogue (intro / patient / lobby) owns input right now
    const d = this.activeDoor
    if (!d) return
    if (!this.doorUnlocked(d)) {
      // A bed the doctor hasn't admitted yet: the attending steers them to the board (his voice, not a toast).
      const who = DOOR_META[d.type].caseId ? caseById(DOOR_META[d.type].caseId!)?.patient : null
      const line = who
        ? `“${who} is still up on the board - present them at the Tumor Board first, then treat them here.”`
        : '“Review that case at the Tumor Board before you treat them.”'
      this.entering = true
      this.prompt.setVisible(false)
      void this.sayOkafor(line).then(() => (this.entering = false))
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
      case 'K':
        // Staff canteen (off the second ward hall). Scripted Okafor beat; returns to this ward, at this pad.
        this.enter('CantinaScene', { returnScene: 'Hub', returnData: { mode: 'wardB' } })
        break
      case 'M': // corridor → the diagnostics lab (off the left)
        this.registry.set('hubMode', 'lab')
        this.enter('Hub', { mode: 'lab' })
        break
      case 'F': // flow cytometer analyser → Milo's CD19 diagnosis
        this.enterLab('bcell_all')
        break
      case 'Q': // PCR thermocycler → Ravi's BCR-ABL diagnosis
        this.enterLab('cml_tki')
        break
      case 'I': // HER2 IHC scope → Dana's HER2 diagnosis
        this.enterLab('her2_breast')
        break
      case 'B':
      case 'C':
        if (this.mode === 'lobby' && !this.beaGreeted) {
          this.toast('Have a word with the charge nurse before you head through.', 2800)
          return
        }
        this.registry.set('hubMode', 'corridor')
        this.enter('Hub', { mode: 'corridor' })
        break
      case 'P': {
        // Two-act case (day-gated): mAb (Act 1) → [overnight] → HER2-low relapse, re-presented at the
        // Tumor Board (RebiopsyRoom bridge → ADC). 'act2' has no ward bed (discharged), so only act1 /
        // pending (recovering, the day of treatment) / complete are reachable here.
        switch (caseState(CASE1_ID)) {
          case 'complete':
            this.replay('MabRoom') // replay Dana's mAb game (the ADC is replayable from the Library)
            break
          case 'act2': // relapse re-presented at the board → walk in here for the re-biopsy bridge → ADC
            this.registry.set('hubPendingCase', CASE1_ID)
            this.enter('RebiopsyRoom')
            break
          case 'pending':
            this.patientLine(CASE1_ID, t('story.pending.her2'))
            break
          default: // act1
            if (this.labGate(CASE1_ID)) break // presentation → HER2 IHC in the Lab → treatment
            this.registry.set('hubPendingCase', CASE1_ID)
            this.playPatientIntro(CASE1_ID, () => this.enter('MabRoom'))
        }
        break
      }
      case '2': {
        // Two-act case (day-gated): CAR-T (Act 1) → [overnight] → CD19+ relapse, re-presented at the
        // Tumor Board (RelapseRoom bridge → BiTE). 'act2' has no ward bed; only act1 / pending / complete here.
        switch (caseState('bcell_all')) {
          case 'complete':
            this.replay('CarTRoom') // finished → replay Act 1 (the BiTE is replayable from the Library)
            break
          case 'pending':
            this.patientLine('bcell_all', t('story.pending.bcell'))
            break
          default: {
            if (this.labGate('bcell_all')) break // run the flow cytometry in the Lab first
            // act1: before his very first treatment, his mum catches the doctor at the bedside (once).
            this.registry.set('hubPendingCase', 'bcell_all')
            const go = () => this.playPatientIntro('bcell_all', () => this.enter('CarTRoom'))
            if (State.markBeat('mum:milo:pre')) this.playMumScene('pre', go)
            else go()
          }
        }
        break
      }
      case '6': {
        // Two-act case (day-gated): Surgery (Act 1) → [next day] → local recurrence in the surgical bed,
        // re-presented at the Tumor Board (SarcomaRecurrenceRoom → RT). 'act2' has no ward bed (hidden);
        // only act1 / pending (recovering, before the recurrence matures) / complete are reachable here.
        switch (caseState('sarcoma_surgery')) {
          case 'complete':
            this.replay('SurgeryRoom')
            break
          case 'act2': // recurrence re-presented at the board → walk in here for the recurrence bridge → RT
            this.registry.set('hubPendingCase', 'sarcoma_surgery')
            this.enter('SarcomaRecurrenceRoom')
            break
          case 'pending':
            this.patientLine('sarcoma_surgery', 'Recovering from the resection - we watch the surgical bed and wait on the margins.')
            break
          default: // act1
            this.enterCase('sarcoma_surgery')
        }
        break
      }
      case '3': {
        // Two-act case (day-gated): Checkpoint (Act 1) → [next day] → subclonal ctDNA rise, re-presented at
        // the Tumor Board (MelanomaVaccineRoom → VaccineRoom personalized mRNA neoantigen vaccine + anti-PD-1).
        switch (caseState('melanoma_checkpoint')) {
          case 'complete':
            this.replay('CheckpointRoom') // replay Act 1 (the mRNA vaccine is replayable from the Library)
            break
          case 'act2':
            this.registry.set('hubPendingCase', 'melanoma_checkpoint')
            this.enter('MelanomaVaccineRoom')
            break
          case 'pending':
            this.patientLine('melanoma_checkpoint', 'Resting after checkpoint therapy — her primary bulk shrank, and we’re tracking follow-up ctDNA closely.')
            break
          default: // act1
            this.enterCase('melanoma_checkpoint')
        }
        break
      }
      case '4':
      case '5':
      case '7':
      case '8':
      case '9': // Nadia (lymphoma) - reuses Milo's bed slot; routes to BiteRoom via enterCase
        this.enterCase(DOOR_META[d.type].caseId!)
        break
    }
  }

  // A case whose treatment is gated behind a Lab diagnostic: launch its analyser (campaign run writes the
  // token on a win; already-run or completed → a practice replay), or nudge if no sample is queued yet.
  private enterLab(caseId: string): void {
    const lab = LAB_FOR[caseId]
    if (!lab) return
    const c = State.case(caseId)
    if (c.complete || c.roomsCleared.includes(lab.token)) {
      this.replay(lab.scene)
      return
    }
    if (caseState(caseId) !== 'act1') {
      this.entering = true
      this.prompt.setVisible(false)
      void this.sayBea('“No sample’s come down for that analyser yet, doctor - admit them at the Tumor Board and I’ll send the specimen down.”').then(() => (this.entering = false))
      return
    }
    this.enter(lab.scene)
  }

  // True (and steers you) when a case still needs its Lab diagnostic before you can treat it. The FIRST
  // time, the charge nurse (Bea) gives the hand-off as a proper character line; after that, a light toast.
  private labGate(caseId: string): boolean {
    const lab = LAB_FOR[caseId]
    if (!lab) return false
    const c = State.case(caseId)
    if (c.complete || c.roomsCleared.includes(lab.token)) return false
    const patient = caseById(caseId)?.patient ?? 'them'
    if (State.markBeat(`labnudge:${caseId}`)) {
      this.entering = true
      this.prompt.setVisible(false)
      void this.sayBea(lab.beaLine).then(() => (this.entering = false))
    } else {
      this.toast(`Run ${lab.name} in the Diagnostics Lab (left, off the corridor) first, then come back to ${patient}.`, 3200)
    }
    return true
  }

  // True (and steers you) when a case must be READ UP ON before treating. The first time, Okafor stops
  // the doctor at the bedside with a proper character line; after that, a light toast. Clears once the
  // case's mechanism card has been opened in the Library (State.hasResearched). Only a completed case
  // (replay) bypasses it. Mirrors labGate, but the gate is the Library, and the voice is Okafor.
  private researchGate(caseId: string): boolean {
    const g = RESEARCH_GATE[caseId]
    if (!g) return false
    if (State.case(caseId).complete || State.hasResearched(g.card)) return false
    const patient = caseById(caseId)?.patient ?? 'them'
    if (State.markBeat(`researchnudge:${caseId}`)) {
      this.entering = true
      this.prompt.setVisible(false)
      void this.sayOkafor(g.line).then(() => (this.entering = false))
    } else {
      this.toast(`Read the ${g.topic} mechanism in the Library first, then come back to treat ${patient}.`, 3200)
    }
    return true
  }

  private enterCase(id: string): void {
    const def = caseById(id)
    if (!def) return
    if (this.labGate(id)) return // presentation → LAB → treatment: run the diagnostic first
    if (this.researchGate(id)) return // one case: read the mechanism in the Library before treating
    if (State.case(id).complete) {
      this.replay(def.entryScene) // finished → replay the minigame in practice mode
      return
    }
    this.registry.set('hubPendingCase', id) // so the patient can thank us on return
    this.playPatientIntro(id, () => this.enter(def.entryScene))
  }

  // Engaging the charge nurse in the lobby: she gives the day's intro (first time) or a quick word
  // (returning), and - crucially - checking in with her is what opens the way through to the wards.
  private talkToBea(): void {
    if (this.entering) return
    this.entering = true
    const first = !State.hasBeat('day1_greeted')
    const lines: DialogLine[] = first
      ? [
          { name: t('story.nurse'), text: t('story.day1.l1') },
          { name: t('story.nurse'), text: t('story.day1.l2') },
        ]
      : [{ name: t('story.nurse'), text: t('story.day1.back') }]
    new Dialog(this).run(
      lines,
      () => {
        this.entering = false
        if (first) State.markBeat('day1_greeted')
        this.beaGreeted = true
        this.refreshObjective()
        this.toast('The way through to the wards is open →', 2600)
      },
      'portrait_bea',
    )
  }

  // Per-case steer when a two-act case has relapsed and re-presented at the board (falls back to a
  // generic re-present line for any future two-act case without a bespoke one).
  private static readonly RELAPSE_STEER: Record<string, string> = {
    her2_breast: '“Dana’s back - a new nodule, and the rebiopsy’s HER2-low. She’s up on the Tumor Board; re-present her and we’ll switch to the ADC.”',
    melanoma_checkpoint: '“Sofia’s ctDNA ticked back up - three quiet subclones slipped past the checkpoint blockade. Her biopsy sequencing is on the Tumor Board; re-present her and we’ll design a personalized mRNA vaccine.”',
    sarcoma_surgery: '“Mara’s back - the sarcoma’s recurred right in the surgical bed. She’s on the Tumor Board again; re-present her and we’ll take it on with radiotherapy.”',
  }

  private talkToNpc(): void {
    if (this.entering) return
    if (this.mode === 'lobby') {
      this.talkToBea()
      return
    }
    // Dr. Okafor keys his steer off the most urgent day-state: a matured relapse first, then patients
    // resting a day out, then new admits to review, then whoever's prepped, then a quiet "call it a day".
    // Rendered as a proper character line (his name, no bust - matching the cantina), never a flat toast.
    const relapse = CAMPAIGN.find((cd) => caseState(cd.id) === 'act2')
    const pending = CAMPAIGN.find((cd) => caseState(cd.id) === 'pending')
    const admit = admittableCases()
    const { needsLab, needsResearch, readyBeds } = this.classifyAct1()
    let line: string
    if (allCasesComplete()) {
      line = '“Board’s clear. Every clone accounted for - go home, doctor.”'
    } else if (relapse) {
      line = State.hasBeat('represented:' + relapse.id)
        ? `“${relapse.patient} is readmitted and waiting in the wing - go and start the next line at the bedside.”`
        : (Hub.RELAPSE_STEER[relapse.id] ?? `“${relapse.patient} is back on the Tumor Board - re-present them and we’ll plan the next line.”`)
    } else if (admit.length) {
      line = `“Fresh names on the board this morning - ${admit[0].patient} among them. Admit at the Tumor Board first.”`
    } else if (needsLab.length) {
      const first = needsLab[0]
      line = `“Before you treat ${first.patient}, step into the Diagnostics Lab off the left of the corridor and run ${LAB_FOR[first.id].name} to confirm the target.”`
    } else if (needsResearch.length) {
      const first = needsResearch[0]
      line = `“Before you treat ${first.patient}, read up on the ${RESEARCH_GATE[first.id].topic} mechanism in the Library - nobody on my ward treats blind.”`
    } else if (readyBeds.length) {
      line = `“${readyBeds[0].patient} is prepped in the Patient Wing whenever you’re ready.”`
    } else if (pending) {
      line = '“A couple of them are only a day out from treatment - resting, but I’d look in. These are the ones that come back.”'
    } else {
      line = '“Quiet for now - everyone’s settled. Call it a day, and we’ll see what the morning brings.”'
    }
    this.entering = true
    this.prompt.setVisible(false)
    void this.sayOkafor(line).then(() => (this.entering = false))
  }

  private enter(scene: string, data?: object): void {
    // Remember the door we're stepping through (a room/bed, not a ward switch) so we spawn back at it.
    if (scene !== 'Hub' && this.activeDoor) this.registry.set('hubReturnDoor', this.activeDoor.type)
    this.walkTo = null
    this.tapArrived = null
    this.cameras.main.fadeOut(160, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(scene, data))
  }

  // Replay a finished case's minigame in practice mode (no save changes); returns to this wing.
  private replay(sceneKey: string): void {
    this.enter(sceneKey, { practice: true, returnScene: 'Hub', returnData: { mode: this.mode } })
  }

  private toast(text: string, ms = 2400): void {
    const t = this.add.container(GAME_W / 2, 90).setDepth(30)
    const bg = this.add.rectangle(0, 0, Math.min(GAME_W - 60, text.length * 8.5 + 44), 40, WARM.panel, 0.96).setStrokeStyle(1.5, WARM.brass)
    const txt = this.add.text(0, 0, text, { fontFamily: FONT, fontSize: '15px', color: css(WARM.cream), align: 'center' }).setOrigin(0.5)
    t.add([bg, txt])
    t.setAlpha(0)
    this.tweens.add({ targets: t, alpha: 1, y: 100, duration: 180 })
    this.time.delayedCall(ms, () => this.tweens.add({ targets: t, alpha: 0, y: 84, duration: 220, onComplete: () => t.destroy() }))
  }
}
