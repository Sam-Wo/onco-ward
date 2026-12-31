// Staff canteen - a short colleague beat where the doctor takes a coffee with Dr. Okafor, a senior
// colleague, and gets a moment to breathe before heading back to the ward. Reuses the painted
// bg_cantina and the static npc_onc sprite. The doctor is a small WALKABLE figure here (WASD/arrows):
// after the opening chat she strolls to the coffee machine, presses E on a glowing floor pad, and a
// coffee brews while her energy bar tops up (a satisfying fill + rising percolation ticks + a confirm
// cue). Then the warmer half of the conversation plays out and she heads back. The pad + prompt mirror
// the walkable hub/rooms; the "energy" here is a self-contained animation (there is no persistent
// stamina stat in GameState - the coffee/energy arc is purely narrative fire-once beats).
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Dialog, NO_PORTRAIT } from '../systems/dialog'
import { Audio } from '../systems/audio'
import { t } from '../i18n'
import { isTouch, onTap, tapMarker } from '../ui/touch'

interface CantinaLaunch {
  returnScene?: string // where to go back to when the beat ends (default DevMenu; the ward once wired)
  returnData?: object
}

const CHAR_H = 120
const OKAFOR = 'Dr. Okafor'
// 4-direction sprite (matches the Hub cast): idle = the legs-together PASS frame of each row.
const DIR_IDLE = { down: 1, left: 5, right: 9, up: 13 } as const
const WALK_SPEED = 165 // px/s - an unhurried break-room stroll, not a sprint

// The open floor the doctor may roam - the light-tiled clearing in front of the counter, clear of the
// tables. Feet are clamped to this box.
const FLOOR = { minX: 164, maxX: 796, minY: 304, maxY: 462 }
// The coffee-machine pad: on the floor right at the counter base, directly below the centered espresso
// machine in the new orthographic canteen.
const COFFEE = { x: 452, y: 308 }

export default class CantinaScene extends Phaser.Scene {
  private returnScene = 'DevMenu'
  private returnData: object = {}

  private doctor!: Phaser.GameObjects.Sprite
  private doctorShadow!: Phaser.GameObjects.Ellipse
  private doctorScale = 1
  private docDir = false // true when the 128px 4-direction sheet is loaded (use frames, not flipX)
  private docFace: keyof typeof DIR_IDLE = 'right'
  private bobT = 0
  private stepSfxT = 0
  private canWalk = false
  private brewed = false

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys
  private wasd!: Record<string, Phaser.Input.Keyboard.Key>
  private keyE!: Phaser.Input.Keyboard.Key
  // Touch: tap-to-walk like the Hub - tap the floor to stroll there, tap the machine (or the prompt) to
  // walk over and brew. walkTo is the live tap destination (feet coords, inside FLOOR).
  private touch = false
  private walkTo: { x: number; y: number } | null = null

  private padCont!: Phaser.GameObjects.Container
  private prompt!: Phaser.GameObjects.Container
  private promptLabel!: Phaser.GameObjects.Text
  private hint!: Phaser.GameObjects.Container

  constructor() {
    super('CantinaScene')
  }

  create(data?: CantinaLaunch): void {
    this.returnScene = data?.returnScene ?? 'DevMenu'
    this.returnData = data?.returnData ?? {}
    this.canWalk = false
    this.brewed = false
    this.bobT = 0
    this.touch = isTouch()
    this.walkTo = null
    this.cameras.main.fadeIn(600, 0, 0, 0)
    Audio.music('calm') // daytime, low-key: the day set down for a minute

    if (this.textures.exists('bg_cantina')) {
      this.add.image(0, 0, 'bg_cantina').setOrigin(0).setDisplaySize(GAME_W, GAME_H).setDepth(0)
      // Warm afternoon window glow + floating dust motes
      this.add.rectangle(0, 0, GAME_W, GAME_H, 0xffe4b8, 0.045).setOrigin(0).setDepth(1)
      for (let i = 0; i < 12; i++) {
        const mx = Phaser.Math.Between(80, GAME_W - 80)
        const my = Phaser.Math.Between(80, GAME_H - 90)
        const mote = this.add.circle(mx, my, Phaser.Math.FloatBetween(1.1, 2.1), 0xfff3d1, Phaser.Math.FloatBetween(0.15, 0.36)).setDepth(11)
        this.tweens.add({
          targets: mote,
          x: mx + Phaser.Math.Between(-24, 28),
          y: my + Phaser.Math.Between(-18, 16),
          duration: Phaser.Math.Between(4200, 7200),
          yoyo: true,
          repeat: -1,
          ease: 'Sine.inOut',
        })
      }
    } else {
      this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    }

    // Okafor stands in the central clearing, coffee in hand, flipped to face the doctor. The walkable
    // doctor spawns a step to his left; both feet sit above the dialogue box so they stay visible.
    this.placeStatic('npc_onc', 600, 384, true)
    this.spawnDoctor(496, 402)

    this.buildCoffeePad()
    this.buildOverlays()
    this.setupInput()

    this.time.delayedCall(700, () => this.introChat())
  }

  // A static character with a faint breathing bob, scaled to the shared on-screen height. Prefers the
  // 128px 4-direction sheet (the current cast) at its facing idle frame; left/right are their own rows,
  // so no flip. Falls back to the legacy single-facing sprite (flipped for facing).
  private placeStatic(key: string, x: number, y: number, faceLeft: boolean): void {
    this.add.ellipse(x, y - 4, 42, 13, 0x261a12, 0.28).setDepth(4)
    const hasDir = this.textures.exists(`${key}_dir`)
    const tex = hasDir ? `${key}_dir` : this.textures.exists(key) ? key : '__DEFAULT'
    const frame = hasDir ? (faceLeft ? DIR_IDLE.left : DIR_IDLE.right) : 0
    const img = this.add.image(x, y, tex, frame).setOrigin(0.5, 1).setDepth(5)
    img.setScale(CHAR_H / img.height).setFlipX(hasDir ? false : faceLeft)
    this.tweens.add({
      targets: img,
      scaleY: { from: img.scaleY, to: img.scaleY * 1.012 },
      duration: 2400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.inOut',
    })
  }

  // The doctor as a walkable sprite (plays her real 4-direction walk animation, plus a warm ground shadow).
  private spawnDoctor(x: number, y: number): void {
    this.docDir = this.textures.exists('player_dir')
    this.docFace = 'right'
    const tex = this.docDir ? 'player_dir' : this.textures.exists('player') ? 'player' : '__DEFAULT'
    this.doctorShadow = this.add.ellipse(x, y - 4, 42, 13, 0x261a12, 0.28).setDepth(9)
    this.doctor = this.add.sprite(x, y, tex, this.docDir ? DIR_IDLE.right : 0).setOrigin(0.5, 1).setDepth(10)
    this.doctorScale = CHAR_H / this.doctor.height
    this.doctor.setScale(this.doctorScale).setFlipX(false)
  }

  // A glowing amber floor pad + name plate in front of the coffee machine, mirroring the hub's station
  // pads. Hidden until the doctor takes control (the scene opens as a still tableau).
  private buildCoffeePad(): void {
    const c = this.add.container(COFFEE.x, COFFEE.y).setDepth(6).setVisible(false)
    const pad = this.add.ellipse(0, 0, 48, 24, PAL.warn, 0.22).setStrokeStyle(2, PAL.warn, 0.85)
    this.tweens.add({ targets: pad, scaleX: 1.12, scaleY: 1.12, alpha: 0.45, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.inOut' })
    const nm = 'Coffee machine' // TODO i18n
    const plate = this.add.rectangle(0, -30, nm.length * 6 + 14, 16, PAL.ink, 0.9).setStrokeStyle(1, PAL.warn)
    const txt = this.add.text(0, -30, nm, { fontFamily: FONT, fontSize: '10px', color: css(PAL.cream) }).setOrigin(0.5)
    c.add([pad, plate, txt])
    this.padCont = c
  }

  // The near-pad "Press E" prompt and the one-line steer, both hidden until the break begins.
  private buildOverlays(): void {
    this.prompt = this.add.container(0, 0).setDepth(20).setVisible(false)
    const pbg = this.add.rectangle(0, 0, this.touch ? 200 : 188, this.touch ? 38 : 30, 0x261c16, 0.95).setStrokeStyle(1.5, 0xe8c38e)
    this.promptLabel = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '13px', color: '#f6efe2' }).setOrigin(0.5)
    this.prompt.add([pbg, this.promptLabel])
    pbg.setInteractive({ useHandCursor: true })
    pbg.on('pointerup', () => this.canWalk && this.prompt.visible && this.brew())

    const msg = this.touch ? t('touch.cantinaHint') : 'Take five - click the coffee machine (or walk over with WASD + E)'
    this.hint = this.add.container(GAME_W / 2, 52).setDepth(30).setVisible(false)
    const hbg = this.add.rectangle(0, 0, msg.length * 7 + 30, 30, 0x261c16, 0.92).setStrokeStyle(1.5, PAL.warn)
    const htx = this.add.text(0, 0, msg, { fontFamily: FONT, fontSize: '13px', color: '#f6efe2' }).setOrigin(0.5)
    this.hint.add([hbg, htx])
  }

  private setupInput(): void {
    this.cursors = this.input.keyboard!.createCursorKeys()
    this.wasd = this.input.keyboard!.addKeys('W,A,S,D') as Record<string, Phaser.Input.Keyboard.Key>
    this.keyE = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.E)
    onTap(this, (x, y) => this.onFloorTap(x, y), { canTap: () => this.canWalk })
  }

  // A tap on the coffee machine (its pad, plate or the painted machine above) walks her to it - and
  // reaching the pad brews, exactly as walking onto it does. Anywhere else walks her to that spot.
  private onFloorTap(x: number, y: number): void {
    if (!this.canWalk) return
    const atMachine = Math.abs(x - COFFEE.x) < 64 && y > COFFEE.y - 130 && y < COFFEE.y + 40
    const tx = atMachine ? COFFEE.x : x
    const ty = atMachine ? COFFEE.y : y
    this.walkTo = { x: Phaser.Math.Clamp(tx, FLOOR.minX, FLOOR.maxX), y: Phaser.Math.Clamp(ty, FLOOR.minY, FLOOR.maxY) }
    if (!atMachine) {
      tapMarker(this, this.walkTo.x, this.walkTo.y)
    }
  }

  // Opening half: the scene-setting narration, Okafor sitting her down, and a nudge toward the machine.
  private introChat(): void {
    const you = t('story.you')
    new Dialog(this).run(
      [
        { text: t('cantina.set') }, // scene-setting narration (no speaker)
        { name: OKAFOR, text: t('cantina.l1'), portrait: 'portrait_okafor' },
        { name: you, text: t('cantina.l2'), portrait: NO_PORTRAIT },
        { name: OKAFOR, text: t('cantina.l3'), portrait: 'portrait_okafor' },
        // TODO i18n - new line: Okafor sends her to pull a fresh cup, handing over control.
        { name: OKAFOR, text: '“Go on - pull a fresh one off the machine while it’s hot. The table isn’t going anywhere.”', portrait: 'portrait_okafor' },
      ],
      () => this.beginBreak(),
    )
  }

  // Hand control to the player: reveal the pad + steer and let her walk to the coffee machine.
  private beginBreak(): void {
    this.canWalk = true
    this.padCont.setVisible(true)
    this.padCont.setScale(0.7)
    this.tweens.add({ targets: this.padCont, scale: 1, duration: 260, ease: 'Back.out' })
    this.hint.setVisible(true).setAlpha(0)
    this.tweens.add({ targets: this.hint, alpha: 1, duration: 220 })
  }

  update(_t: number, delta: number): void {
    if (!this.canWalk || !this.doctor) return
    const step = WALK_SPEED * (delta / 1000)
    let dx = 0
    let dy = 0
    if (this.cursors.left.isDown || this.wasd.A.isDown) dx -= 1
    if (this.cursors.right.isDown || this.wasd.D.isDown) dx += 1
    if (this.cursors.up.isDown || this.wasd.W.isDown) dy -= 1
    if (this.cursors.down.isDown || this.wasd.S.isDown) dy += 1
    // Tap-walk heading (dominant axis of travel), when a tap rather than a key is steering.
    let tapFace: keyof typeof DIR_IDLE | null = null
    if (dx !== 0 || dy !== 0) this.walkTo = null // a key takes over from a tap-walk
    else if (this.walkTo) {
      // A heading straight at the goal; the last step is shortened so she lands on it, not past it.
      const ex = this.walkTo.x - this.doctor.x
      const ey = this.walkTo.y - this.doctor.y
      const dist = Math.hypot(ex, ey)
      if (dist <= 2) this.walkTo = null
      else {
        const k = Math.min(1, dist / Math.max(step, 0.001)) / dist
        dx = ex * k
        dy = ey * k
        tapFace = Math.abs(ex) >= Math.abs(ey) ? (ex > 0 ? 'right' : 'left') : ey > 0 ? 'down' : 'up'
      }
    }

    if (dx !== 0 || dy !== 0) {
      if (dx !== 0 && dy !== 0 && !tapFace) {
        dx *= Math.SQRT1_2
        dy *= Math.SQRT1_2
      }
      this.doctor.x = Phaser.Math.Clamp(this.doctor.x + dx * step, FLOOR.minX, FLOOR.maxX)
      this.doctor.y = Phaser.Math.Clamp(this.doctor.y + dy * step, FLOOR.minY, FLOOR.maxY)
      this.doctorShadow.setPosition(this.doctor.x, this.doctor.y - 4)
      this.stepSfxT -= delta
      if (this.stepSfxT <= 0) {
        this.stepSfxT = 320
        Audio.sfx('step')
      }
      if (this.docDir) {
        this.docFace = tapFace ?? (dx > 0 ? 'right' : dx < 0 ? 'left' : dy > 0 ? 'down' : 'up')
        if (this.anims.exists(`player_walk_${this.docFace}`)) {
          this.doctor.anims.play(`player_walk_${this.docFace}`, true)
        } else {
          this.doctor.setFrame(DIR_IDLE[this.docFace])
        }
      } else {
        if (dx > 0) this.doctor.setFlipX(false)
        else if (dx < 0) this.doctor.setFlipX(true)
        this.bobT += delta
        const s = Math.abs(Math.sin(this.bobT * 0.017))
        this.doctor.setScale(this.doctorScale, this.doctorScale * (1 - s * 0.03))
      }
    } else {
      if (this.docDir && this.doctor.anims.isPlaying) {
        this.doctor.anims.stop()
        this.doctor.setFrame(DIR_IDLE[this.docFace])
      }
      if (this.bobT !== 0) {
        this.bobT = 0
        this.doctor.setScale(this.doctorScale)
      }
    }

    // Nearest-station prompt + trigger: walking onto the pad brews; so does clicking/pressing E while near it.
    const d = Phaser.Math.Distance.Between(this.doctor.x, this.doctor.y, COFFEE.x, COFFEE.y)
    if (d < 46) {
      this.promptLabel.setText(this.touch ? t('touch.cantinaPrompt') : 'Click / E - brew a coffee')
      this.prompt.setPosition(Phaser.Math.Clamp(COFFEE.x, 90, GAME_W - 90), COFFEE.y + 34).setVisible(true)
      if (d < 18 || Phaser.Input.Keyboard.JustDown(this.keyE)) this.brew()
    } else {
      this.prompt.setVisible(false)
    }
  }

  // The satisfying beat: the machine kicks on, an energy bar fills over ~1.25s with a rising percolation
  // patter, steam puffs, and a confirm chime when it tops up. Freezes control for its duration.
  private brew(): void {
    if (this.brewed) return
    this.brewed = true
    this.canWalk = false
    this.prompt.setVisible(false)
    this.tweens.add({ targets: this.hint, alpha: 0, duration: 200, onComplete: () => this.hint.setVisible(false) })
    // settle her, turned up to face the counter & espresso machine directly ahead of her
    if (this.docDir) {
      if (this.doctor.anims.isPlaying) this.doctor.anims.stop()
      this.doctor.setScale(this.doctorScale).setFrame(DIR_IDLE.up)
    } else this.doctor.setScale(this.doctorScale).setFlipX(true)
    Audio.sfx('pulse') // the machine thunks on

    const cx = COFFEE.x
    const cy = 244
    const cont = this.add.container(cx, cy).setDepth(40)
    const panelW = 224
    const panelH = 62
    const bg = this.add.rectangle(0, 0, panelW, panelH, PAL.ink, 0.94).setStrokeStyle(2, PAL.warn)
    const title = this.add.text(0, -17, 'BREWING…', { fontFamily: FONT, fontSize: '12px', color: css(PAL.antigen) }).setOrigin(0.5) // TODO i18n
    const barW = 188
    const barH = 16
    const barBg = this.add.rectangle(0, 9, barW, barH, PAL.panel, 1).setStrokeStyle(1, PAL.line)
    const fullW = barW - 6
    const fill = this.add.rectangle(-fullW / 2, 9, fullW, barH - 6, PAL.good).setOrigin(0, 0.5)
    fill.scaleX = 0
    cont.add([bg, title, barBg, fill])
    cont.setScale(0.9).setAlpha(0)
    this.tweens.add({ targets: cont, scale: 1, alpha: 1, duration: 160, ease: 'Back.out' })

    // Steam puffs drifting up off the machine while it brews.
    for (let i = 0; i < 4; i++) {
      this.time.delayedCall(200 + i * 260, () => {
        const puff = this.add.ellipse(COFFEE.x - 8 + Math.random() * 16, COFFEE.y - 60, 10, 14, PAL.cream, 0.5).setDepth(9)
        this.tweens.add({ targets: puff, y: puff.y - 46, alpha: 0, scaleX: 1.8, scaleY: 2.2, duration: 1100, ease: 'Sine.out', onComplete: () => puff.destroy() })
      })
    }

    // The fill itself, with a segmented rising tick so it reads as percolating up to full.
    const segs = 14
    let lastSeg = 0
    const prog = { p: 0 }
    this.tweens.add({
      targets: prog,
      p: 1,
      duration: 1250,
      ease: 'Sine.inOut',
      onUpdate: () => {
        fill.scaleX = prog.p
        const seg = Math.floor(prog.p * segs)
        if (seg > lastSeg) {
          lastSeg = seg
          Audio.sfx('type') // soft percolation tick as each segment fills
        }
      },
      onComplete: () => {
        Audio.sfx('confirm') // the rising two-note "ready" cue
        title.setText('ENERGY TOPPED UP').setColor(css(PAL.good)) // TODO i18n
        this.tweens.add({ targets: cont, scaleX: 1.06, scaleY: 1.06, duration: 130, yoyo: true, ease: 'Sine.inOut' })
        this.time.delayedCall(780, () => {
          this.tweens.add({ targets: cont, alpha: 0, y: cy - 18, duration: 280, ease: 'Sine.in', onComplete: () => cont.destroy() })
          this.afterBrew()
        })
      },
    })
  }

  // Closing half: the warmer stretch of the conversation, then back to the ward.
  private afterBrew(): void {
    const you = t('story.you')
    new Dialog(this).run(
      [
        // TODO i18n - new line: the doctor, thawing.
        { name: you, text: 'Mm. First still moment since the handover.', portrait: NO_PORTRAIT },
        // TODO i18n - new line: Okafor, warm.
        { name: OKAFOR, text: '“There it is - a bit of the colour back. Sit properly a minute; the ward can spare you that much.”', portrait: 'portrait_okafor' },
        { name: OKAFOR, text: t('cantina.l4'), portrait: 'portrait_okafor' },
        { name: OKAFOR, text: t('cantina.l5'), portrait: 'portrait_okafor' },
        { text: t('cantina.close') }, // closing narration
      ],
      () => this.leave(),
    )
  }

  private leave(): void {
    this.cameras.main.fadeOut(420, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(this.returnScene, this.returnData))
  }
}
