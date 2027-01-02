import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { State } from '../state/GameState'
import { isPractice, LaunchData } from '../systems/practice'
import { Audio } from '../systems/audio'
import { Telemetry } from '../systems/telemetry'
import { Button } from '../ui/widgets'
import { t } from '../i18n'

// Day-1 cold-open. Two beats:
//   1. THE RIDE - a side-scrolling dawn valley: drifting clouds + birds, layered snow-capped mountains
//      and rolling hills, a textured grass verge with a passing lake, a roadside line of varied houses
//      / a bakery / trees / lamps / benches (each grounded with a shadow), a textured asphalt road with
//      oncoming cars in the far lane, and hedges + flowers in the near foreground - all in parallax,
//      while the doctor pedals the near lane and four lines of narration read in a top caption.
//   2. ARRIVAL - narration done, cut to the painted hospital (bg_commute) and pan slowly up it, then
//      fade into the lobby where the charge nurse meets you.
// Fires ONCE (Intro routes here only when 'day1_open' is unplayed). Practice mode (#Commute) skips the
// save write and returns to the launcher.

const HORIZON = 296
const ROAD_Y = 360
const ROAD_H = 150
const DIV_Y = 406 // lane divider - ABOVE the doctor
const CAR_Y = 384 // far (oncoming) lane
const CYCLIST_Y = 436 // near lane
const CYCLIST_SCALE = 1.15
const CAR_SPEED = 4.8

interface FieldItem {
  c: Phaser.GameObjects.Container
  s: Phaser.GameObjects.Image
}
interface Field {
  items: FieldItem[]
  speed: number
  keys: string[]
  y: number
  sMin: number
  sMax: number
  gapMin: number
  gapMax: number
  jitter: number
  flip: boolean
  lastKey?: string
}

export default class Commute extends Phaser.Scene {
  private launch: LaunchData = {}
  private phase: 'ride' | 'arrive' | 'done' = 'ride'
  private fields: Field[] = []
  private cars: { img: Phaser.GameObjects.Image; vx: number }[] = []
  private drifters: { obj: Phaser.GameObjects.Image | Phaser.GameObjects.Container; speed: number }[] = []
  private scrollers: { ts: Phaser.GameObjects.TileSprite; speed: number }[] = []
  private cyclist?: Phaser.GameObjects.Image
  private carTimer?: Phaser.Time.TimerEvent
  private bobT = 0
  private home = false // 'home' mode = the dusk ride-home epilogue (vs the Day-1 ride in)

  constructor() {
    super('Commute')
  }

  create(data: LaunchData & { mode?: 'in' | 'home' }): void {
    this.launch = data ?? {}
    this.home = data?.mode === 'home'
    this.phase = 'ride'
    this.fields = []
    this.cars = []
    this.drifters = []
    this.scrollers = []
    this.bobT = 0
    this.cameras.main.fadeIn(600, 0, 0, 0)
    Audio.music(this.home ? 'melancholy' : 'calm') // the ride HOME (epilogue) gets the reflective bed
    this.buildRide()
    this.showTitle()
    if (!this.home) {
      const skip = new Button(this, {
        x: GAME_W - 86,
        y: GAME_H - 28,
        w: 140,
        h: 32,
        fontSize: 12.5,
        label: t('commute.skip'),
        color: PAL.ink,
        textColor: PAL.cream,
        onClick: () => {
          if (this.phase === 'done') return
          Telemetry.track('commute_skip')
          this.carTimer?.remove()
          this.finish()
        },
      })
      skip.setDepth(40)
    }
    this.time.delayedCall(1400, () => this.spawnCar())
    this.carTimer = this.time.addEvent({ delay: 3000, loop: true, callback: () => this.spawnCar() })
    this.time.delayedCall(3300, () => this.narrate())
  }

  // ---- The ride ----
  private buildRide(): void {
    // Sky + a soft low sun. Dawn for the ride in; a warmer, redder dusk for the ride home.
    const sky = this.add.graphics().setDepth(0)
    const skyTop = this.home ? 0x3a3357 : 0x2b2d5a
    const skyBot = this.home ? 0xe98a5f : 0xf3a877
    sky.fillGradientStyle(skyTop, skyTop, skyBot, skyBot, 1)
    sky.fillRect(0, 0, GAME_W, HORIZON)
    this.add.circle(GAME_W * 0.8, HORIZON - 46, this.home ? 40 : 34, this.home ? 0xffc38f : 0xffe9c2, 0.3).setDepth(0)
    this.add.circle(GAME_W * 0.8, HORIZON - 46, this.home ? 26 : 22, this.home ? 0xffab6a : 0xffe6b0, 0.95).setDepth(0)
    this.makeClouds()
    this.makeBirds()

    // Backdrop: two SEAMLESS, tileable snow-capped mountain ranges drawn column-by-column from periodic
    // ridgelines - because they tile perfectly there is no vertical seam/clip anywhere, at any height, so
    // we can sit them nice and high. A far hazy range behind a taller, darker, snowier near range, with a
    // faint warm haze melting their feet into the morning horizon. Then two textured rolling-hill layers.
    this.makeRangeTex('cx_range_far', 480, 96, { body: 0x8f86ad, lit: 0xb3aacb, snow: 0xe9ecf5, waves: [[1, 40], [2, 22], [3, 12], [4, 7]], snowline: 38, seed: 0.7 })
    this.makeRangeTex('cx_range_near', 520, 118, { body: 0x6d6390, lit: 0x928ab6, snow: 0xf3f4fa, waves: [[1, 52], [2, 28], [3, 15], [5, 9]], snowline: 48, seed: 2.3 })
    this.scrollers.push({ ts: this.add.tileSprite(0, HORIZON + 8, GAME_W, 96, 'cx_range_far').setOrigin(0, 1).setDepth(2), speed: 0.14 })
    this.scrollers.push({ ts: this.add.tileSprite(0, HORIZON + 12, GAME_W, 118, 'cx_range_near').setOrigin(0, 1).setDepth(2.4), speed: 0.2 })
    this.makeHazeTex('cx_haze', 52, 0xf0b48a, 0.34)
    this.add.image(0, HORIZON - 40, 'cx_haze').setOrigin(0, 0).setDisplaySize(GAME_W, 52).setDepth(2.6)
    this.makeHillTex('cx_hills_far', 340, 74, 0x8aa38c, 0xb6c9a6, 0x6f8a74, 12)
    this.makeHillTex('cx_hills_near', 300, 64, 0x6b8b6f, 0x93b189, 0x50704f, 16)
    this.scrollers.push({ ts: this.add.tileSprite(0, HORIZON + 8, GAME_W, 74, 'cx_hills_far').setOrigin(0, 1).setDepth(3), speed: 0.3 })
    this.scrollers.push({ ts: this.add.tileSprite(0, HORIZON + 20, GAME_W, 64, 'cx_hills_near').setOrigin(0, 1).setDepth(3.4), speed: 0.46 })

    // Grass ground plane (drawn in FRONT of the distant hills so they read as sitting on the horizon),
    // then a scrolling grass-fleck layer over it - blades, faint patches and the occasional wildflower.
    this.add.rectangle(0, HORIZON, GAME_W, GAME_H - HORIZON, 0x789e7f).setOrigin(0).setDepth(4)
    this.add.rectangle(0, ROAD_Y - 24, GAME_W, 24, 0x8bb187).setOrigin(0).setDepth(4) // mown strip by the road
    this.add.rectangle(0, ROAD_Y + ROAD_H, GAME_W, GAME_H - (ROAD_Y + ROAD_H), 0x6f9576).setOrigin(0).setDepth(4)
    this.makeGrassTex('cx_grass')
    this.scrollers.push({ ts: this.add.tileSprite(0, HORIZON, GAME_W, ROAD_Y - HORIZON, 'cx_grass').setOrigin(0, 0).setDepth(4.2), speed: 0.9 })
    this.makeTuftTex('cx_tuft', 0x5f8465)

    // A lake sits out in the mid-distance now and then - up near the horizon and BEHIND the roadside
    // houses (depth 5 < 6), so a house always occludes the water instead of floating over it.
    this.makeLakeTex('cx_lake')
    this.addField(['cx_lake'], HORIZON + 34, 5, 0.5, 0.5, 0.66, 1050, 1750, 0, {})

    // Roadside line: varied houses + a bakery further back, then a treeline of trees / lamps / benches
    // and the occasional dog on the pavement. All sprites are trimmed tight, so each shadow sits flush.
    this.addField(['cx_house', 'cx_house_b', 'cx_house_c', 'cx_shop'], ROAD_Y - 12, 6, 0.6, 0.56, 0.72, 150, 270, 4, { flip: true, shadow: true })
    this.addField(['cx_tree_a', 'cx_tree_a', 'cx_tree_b', 'cx_lamp', 'cx_bench', 'cx_dog'], ROAD_Y - 2, 8, 1.15, 0.72, 1.0, 98, 175, 3, { flip: true, shadow: true })

    // Road: base + two offset scrolling asphalt textures (different tile sizes → no obvious repeat) +
    // gutters + the scrolling lane divider.
    this.add.rectangle(0, ROAD_Y, GAME_W, ROAD_H, 0x565b64).setOrigin(0).setDepth(10)
    this.makeAsphaltTex('cx_asph', 128, 210, 0)
    this.makeAsphaltTex('cx_asph2', 112, 70, 1)
    this.scrollers.push({ ts: this.add.tileSprite(0, ROAD_Y, GAME_W, ROAD_H, 'cx_asph').setOrigin(0, 0).setDepth(11).setAlpha(0.42), speed: 3.6 })
    this.scrollers.push({ ts: this.add.tileSprite(0, ROAD_Y, GAME_W, ROAD_H, 'cx_asph2').setOrigin(0, 0).setDepth(11).setAlpha(0.3), speed: 3.6 })
    this.add.rectangle(0, ROAD_Y, GAME_W, 5, 0x43474f).setOrigin(0).setDepth(11)
    this.add.rectangle(0, ROAD_Y + ROAD_H - 4, GAME_W, 4, 0x43474f).setOrigin(0).setDepth(11)
    this.makeDashTex('cx_dash', 48, 8, 0xe7d8bf)
    this.scrollers.push({ ts: this.add.tileSprite(0, DIV_Y, GAME_W, 8, 'cx_dash').setOrigin(0, 0.5).setDepth(12), speed: 3.6 })

    this.cyclist = this.add.image(340, CYCLIST_Y, 'cyclist').setDepth(16).setScale(CYCLIST_SCALE)

    // Near foreground: hedges and dense grass tufts along the bottom verge (fast parallax), plus proper
    // little pixel wildflowers - stems, petals and a bright center - scattered sparsely so no two clumps
    // look alike (four colorways + never-repeat picking).
    this.addField(['cx_bush', 'cx_bush', 'cx_tuft'], GAME_H + 4, 18, 2.7, 0.6, 0.95, 120, 250, 0, { flip: true })
    this.addField(['cx_tuft'], GAME_H + 2, 17, 2.7, 0.9, 1.5, 26, 58, 0, { flip: true })
    this.makeFlowerTex('cx_fl_a', 0xf4f4f4) // daisy white
    this.makeFlowerTex('cx_fl_b', 0xe0473b) // poppy red
    this.makeFlowerTex('cx_fl_c', 0x9a6fc0) // cornflower purple
    this.makeFlowerTex('cx_fl_d', 0xe486ab) // pink
    this.addField(['cx_fl_a', 'cx_fl_b', 'cx_fl_c', 'cx_fl_d'], GAME_H - 4, 19, 2.7, 0.9, 1.5, 150, 340, 6, { flip: true })
  }

  // Pick a key, weighted by duplicates, never the same as the last placed (kills "4 benches in a row").
  private pick(f: Field): string {
    const opts = f.keys.length > 1 ? f.keys.filter((k) => k !== f.lastKey) : f.keys
    const key = opts[Phaser.Math.Between(0, opts.length - 1)]
    f.lastKey = key
    return key
  }

  private addField(
    keys: string[],
    y: number,
    depth: number,
    speed: number,
    sMin: number,
    sMax: number,
    gapMin: number,
    gapMax: number,
    jitter: number,
    opts?: { flip?: boolean; shadow?: boolean },
  ): void {
    const flip = opts?.flip ?? false
    const shadow = opts?.shadow ?? false
    const f: Field = { items: [], speed, keys, y, sMin, sMax, gapMin, gapMax, jitter, flip }
    let x = Phaser.Math.Between(-40, 60)
    while (x < GAME_W + 320) {
      const c = this.add.container(x, y + Phaser.Math.Between(-jitter, jitter)).setDepth(depth)
      const s = this.add.image(0, 0, this.pick(f)).setOrigin(0.5, 1).setScale(Phaser.Math.FloatBetween(sMin, sMax))
      if (flip && Phaser.Math.Between(0, 1)) s.setFlipX(true)
      if (shadow) c.add(this.add.ellipse(0, 2, s.displayWidth * 0.9, 10, 0x243019, 0.3))
      c.add(s)
      f.items.push({ c, s })
      x += Phaser.Math.Between(gapMin, gapMax)
    }
    this.fields.push(f)
  }

  private showTitle(): void {
    const cx = GAME_W / 2
    const eyebrow = this.add.text(cx, 150, this.home ? 'EVENING' : 'MORNING', { fontFamily: FONT, fontSize: '13px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(20).setAlpha(0)
    eyebrow.setShadow(0, 2, '#000000', 6, false, true)
    const title = this.add.text(cx, 182, this.home ? t('story.home.title') : t('story.day1.title'), { fontFamily: FONT, fontSize: '30px', color: css(PAL.cream), fontStyle: 'bold' }).setOrigin(0.5).setDepth(20).setAlpha(0)
    title.setShadow(0, 3, '#000000', 8, false, true)
    this.tweens.add({ targets: [eyebrow, title], alpha: 1, duration: 500, delay: 300 })
    this.time.delayedCall(2300, () => this.tweens.add({ targets: [eyebrow, title], alpha: 0, duration: 400, onComplete: () => { eyebrow.destroy(); title.destroy() } }))
  }

  private narrate(): void {
    const lines = this.home
      ? [t('story.home.l1'), t('story.home.l2'), t('story.home.l3'), t('story.home.l4')]
      : [t('story.commute.l1'), t('story.commute.l2'), t('story.commute.l3'), t('story.commute.l5'), t('story.commute.l6'), t('story.commute.l4')]
    this.runCaption(lines, () => (this.home ? this.rideOff() : this.arrive()))
  }

  // Epilogue ending: the doctor pedals on into the dusk (phase stays 'ride', so the world keeps
  // scrolling) while the camera fades down, then we hand off to the campaign summary. No hospital pan - 
  // this ride is heading the other way.
  private rideOff(): void {
    if (this.phase !== 'ride') return
    this.carTimer?.remove()
    this.cameras.main.fadeOut(1900, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => this.finish())
  }

  // Lines advance on their own after a dwell so the ride plays as an unhurried journey; a click or SPACE
  // skips to the next line early. The pending auto-advance is canceled/rescheduled on every transition.
  private runCaption(lines: string[], onDone: () => void): void {
    // Auto-advance dwell scales with line length so even a fast reader isn't rushed (a click/SPACE still
    // skips early). ~2.8s base + ~52ms/char → a long line lingers ~11s, a short one ~6s.
    const dwellFor = (s: string) => Math.max(6000, 2800 + s.length * 52)
    const barY = 58
    const bar = this.add.rectangle(GAME_W / 2, barY, GAME_W - 36, 82, 0x0e1116, 0.84).setStrokeStyle(1, PAL.line, 0.7).setDepth(30)
    const txt = this.add
      .text(GAME_W / 2, barY - 6, '', { fontFamily: FONT, fontSize: '15.5px', color: css(PAL.cream), align: 'center', wordWrap: { width: GAME_W - 96 }, lineSpacing: 4 })
      .setOrigin(0.5)
      .setDepth(31)
    const hint = this.add.text(GAME_W - 28, barY + 30, 'click to skip ▸', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setOrigin(1, 0.5).setDepth(31)
    this.tweens.add({ targets: hint, alpha: { from: 1, to: 0.3 }, duration: 700, yoyo: true, repeat: -1 })

    let idx = 0
    let timer: Phaser.Time.TimerEvent | undefined
    const show = () => {
      txt.setText(lines[idx])
      const bh = Math.max(82, Math.ceil(txt.height) + 36)
      bar.setSize(GAME_W - 36, bh)
      bar.setY(20 + bh / 2)
      txt.setY(bar.y - 6)
      hint.setY(bar.y + bh / 2 - 11)
      txt.setAlpha(0)
      this.tweens.add({ targets: txt, alpha: 1, duration: 260 })
      timer?.remove()
      timer = this.time.delayedCall(dwellFor(lines[idx]), advance)
    }
    const advance = () => {
      timer?.remove()
      idx++
      if (idx >= lines.length) {
        this.input.off('pointerdown', advance)
        this.input.keyboard?.off('keydown-SPACE', advance)
        bar.destroy()
        txt.destroy()
        hint.destroy()
        onDone()
        return
      }
      show()
    }
    show()
    this.input.on('pointerdown', advance)
    this.input.keyboard?.on('keydown-SPACE', advance)
  }

  // Oncoming traffic only, far lane, fixed speed + cadence → evenly spaced, never overlapping. Each car
  // is flipped to face its travel direction based on the sprite's natural orientation.
  private spawnCar(): void {
    if (this.phase !== 'ride') return
    const key = Phaser.Math.Between(0, 1) ? 'cx_car_a' : 'cx_car_b'
    const img = this.add.image(GAME_W + 120, CAR_Y, key).setOrigin(0.5, 1).setDepth(13).setScale(0.85)
    img.setFlipX(key === 'cx_car_a') // cx_car_a faces right (flip to drive left); cx_car_b already faces left
    this.cars.push({ img, vx: -CAR_SPEED })
  }

  update(_t: number, dt: number): void {
    if (this.phase !== 'ride' || !this.cyclist) return
    const k = dt / 16.67
    for (const s of this.scrollers) s.ts.tilePositionX += s.speed * k

    for (const f of this.fields) {
      let maxX = -Infinity
      for (const it of f.items) {
        it.c.x -= f.speed * k
        if (it.c.x > maxX) maxX = it.c.x
      }
      for (const it of f.items) {
        if (it.c.x < -260) {
          it.s.setTexture(this.pick(f)).setScale(Phaser.Math.FloatBetween(f.sMin, f.sMax))
          it.s.setFlipX(f.flip ? !!Phaser.Math.Between(0, 1) : false)
          it.c.y = f.y + Phaser.Math.Between(-f.jitter, f.jitter)
          maxX += Phaser.Math.Between(f.gapMin, f.gapMax)
          it.c.x = maxX
        }
      }
    }

    for (const d of this.drifters) {
      d.obj.x -= d.speed * k
      if (d.obj.x < -80) d.obj.x = GAME_W + 80
    }

    for (const c of this.cars) c.img.x += c.vx * k
    this.cars = this.cars.filter((c) => {
      const on = c.img.x > -180
      if (!on) c.img.destroy()
      return on
    })

    this.bobT += dt
    this.cyclist.y = CYCLIST_Y + Math.sin(this.bobT * 0.013) * 2.4
    this.cyclist.setScale(CYCLIST_SCALE, CYCLIST_SCALE * (1 + Math.abs(Math.sin(this.bobT * 0.013)) * 0.02))
  }

  // ---- Arrival: cut to the painted hospital and pan slowly up it ----
  private arrive(): void {
    if (this.phase !== 'ride') return
    this.phase = 'arrive'
    this.carTimer?.remove()
    this.cameras.main.fadeOut(350, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.children.removeAll(true)
      const img = this.add.image(GAME_W / 2, 0, 'bg_commute').setDepth(0)
      const scale = (GAME_H * 1.42) / img.height
      img.setScale(scale)
      const hd = img.height * scale
      const startY = GAME_H - hd / 2
      const range = hd - GAME_H
      img.y = startY
      this.cameras.main.fadeIn(500, 0, 0, 0)
      this.tweens.add({ targets: img, y: startY + range * 0.82, duration: 5200, ease: 'Sine.inOut', onComplete: () => this.finish() })
      this.input.once('pointerdown', () => this.finish())
    })
  }

  private finish(): void {
    if (this.phase === 'done') return
    this.phase = 'done'
    if (this.home) {
      // rideOff() already faded us to black. The ward round + campaign summary already played BEFORE this
      // ride (the finale order is Okafor → ward round → congrats → ride home → Support), so the ride is the
      // last emotional beat and lands on the Support screen. Mark 'epilogue' now, so an interrupted ride
      // replays from the ward on the next visit.
      if (!isPractice(this.launch)) State.markBeat('epilogue')
      if (isPractice(this.launch)) return void this.scene.start(this.launch.returnScene ?? 'DevMenu', this.launch.returnData)
      return void this.scene.start('AboutRoom', { returnScene: 'TumorBoard', view: 'donate' })
    }
    if (!isPractice(this.launch)) State.markBeat('day1_open')
    this.cameras.main.fadeOut(500, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () => {
      if (isPractice(this.launch)) {
        this.scene.start(this.launch.returnScene ?? 'DevMenu', this.launch.returnData)
      } else {
        this.registry.set('hubMode', 'lobby')
        this.registry.set('fromCommute', true)
        this.scene.start('Hub', { mode: 'lobby' })
      }
    })
  }

  // ---- procedural bits ----
  private makeClouds(): void {
    for (let i = 0; i < 4; i++) {
      const cont = this.add.container(Phaser.Math.Between(0, GAME_W), Phaser.Math.Between(24, 130)).setDepth(1)
      for (const [dx, dy, w, h] of [[0, 0, 56, 26], [34, 6, 40, 20], [-32, 7, 36, 18], [14, -9, 30, 16]]) {
        cont.add(this.add.ellipse(dx, dy, w, h, 0xffffff, 0.16))
      }
      this.drifters.push({ obj: cont, speed: Phaser.Math.FloatBetween(0.1, 0.24) })
    }
  }

  private makeBirds(): void {
    if (!this.textures.exists('cx_bird')) {
      const g = this.add.graphics()
      g.lineStyle(2, 0x4b4b5e, 0.75)
      g.beginPath()
      g.moveTo(0, 5)
      g.lineTo(7, 0)
      g.lineTo(14, 5)
      g.strokePath()
      g.generateTexture('cx_bird', 14, 6)
      g.destroy()
    }
    for (let i = 0; i < 3; i++) {
      const b = this.add.image(Phaser.Math.Between(0, GAME_W), Phaser.Math.Between(40, 108), 'cx_bird').setDepth(1).setAlpha(0.8)
      this.drifters.push({ obj: b, speed: Phaser.Math.FloatBetween(0.5, 0.9) })
    }
  }

  // A rolling-hill silhouette (single sine hump per tile → seamless), lifted from flat color with a
  // sunlit crest ribbon and scattered shrub speckle for texture. bush speckle stays off the tile seams
  // so the tileSprite still repeats cleanly.
  private makeHillTex(key: string, w: number, h: number, color: number, crest: number, bush: number, bushes: number): void {
    if (this.textures.exists(key)) return
    const g = this.add.graphics()
    const steps = 48
    const amp = h * 0.8
    const topY = (i: number) => h - Math.sin((i / steps) * Math.PI) * amp
    g.fillStyle(color, 1).beginPath()
    g.moveTo(0, h)
    for (let i = 0; i <= steps; i++) g.lineTo((i / steps) * w, topY(i))
    g.lineTo(w, h)
    g.closePath()
    g.fillPath()
    g.fillStyle(crest, 0.55).beginPath()
    g.moveTo(0, topY(0))
    for (let i = 0; i <= steps; i++) g.lineTo((i / steps) * w, topY(i))
    for (let i = steps; i >= 0; i--) g.lineTo((i / steps) * w, topY(i) + 6)
    g.closePath()
    g.fillPath()
    for (let n = 0; n < bushes; n++) {
      const bx = Phaser.Math.Between(16, w - 16)
      const surf = topY((bx / w) * steps)
      const by = Phaser.Math.Between(Math.round(surf) + 7, h - 3)
      g.fillStyle(bush, 0.4)
      g.fillEllipse(bx, by, Phaser.Math.Between(7, 14), Phaser.Math.Between(4, 7))
    }
    g.generateTexture(key, w, h)
    g.destroy()
  }

  // A soft vertical haze band - opaque-ish at the bottom, fading to nothing upward - laid over the
  // mountain bases so they dissolve into the warm morning horizon instead of ending on a hard edge.
  private makeHazeTex(key: string, h: number, color: number, maxA: number): void {
    if (this.textures.exists(key)) return
    const g = this.add.graphics()
    for (let y = 0; y < h; y++) {
      g.fillStyle(color, maxA * Math.pow(y / (h - 1), 1.5))
      g.fillRect(0, y, 4, 1)
    }
    g.generateTexture(key, 4, h)
    g.destroy()
  }

  // Grass detail tile scrolled over the flat midground plane: short blades, faint darker patches and the
  // odd wildflower speck. Sub-pixel blades mean tile-seam cuts are invisible at this scroll speed.
  private makeGrassTex(key: string): void {
    if (this.textures.exists(key)) return
    const s = 56
    const g = this.add.graphics()
    for (let i = 0; i < 70; i++) {
      const x = Phaser.Math.Between(1, s - 1)
      const y = Phaser.Math.Between(6, s - 1)
      g.lineStyle(1, Phaser.Math.Between(0, 1) ? 0x6f9576 : 0x8bb187, Phaser.Math.FloatBetween(0.35, 0.7))
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + Phaser.Math.Between(-1, 1), y - Phaser.Math.Between(2, 4))
      g.strokePath()
    }
    for (let i = 0; i < 5; i++) {
      g.fillStyle(0x6b8f72, Phaser.Math.FloatBetween(0.12, 0.22))
      g.fillEllipse(Phaser.Math.Between(0, s), Phaser.Math.Between(0, s), Phaser.Math.Between(14, 26), Phaser.Math.Between(7, 12))
    }
    g.generateTexture(key, s, s)
    g.destroy()
  }

  // A seamless (tileable) snow-capped mountain range, rasterised one 1px column at a time from a periodic
  // ridgeline (integer wave frequencies → ridge(0) === ridge(w), so the tileSprite has no vertical seam).
  // Sunlit right faces are lifted, left faces shadowed, and peaks above the snowline get a tapering cap.
  private makeRangeTex(
    key: string,
    w: number,
    h: number,
    opts: { body: number; lit: number; snow: number; waves: [number, number][]; snowline: number; seed: number },
  ): void {
    if (this.textures.exists(key)) return
    const { body, lit, snow, waves, snowline, seed } = opts
    const ridge = (x: number): number => {
      let v = 0
      for (const [freq, amp] of waves) v += amp * (0.5 + 0.5 * Math.sin((2 * Math.PI * freq * x) / w + seed * (freq + 1)))
      return h - v
    }
    const g = this.add.graphics()
    for (let x = 0; x < w; x++) {
      const top = ridge(x)
      const ttop = Math.floor(top)
      const slope = ridge((x + 2) % w) - top // >0 descending to the right = sunlit; <0 = shadowed
      g.fillStyle(body, 1).fillRect(x, ttop, 1, h - ttop)
      const faceH = Math.min(18, h - ttop)
      if (slope > 0.2) {
        g.fillStyle(lit, 0.45).fillRect(x, ttop, 1, faceH)
      } else if (slope < -0.2) {
        g.fillStyle(0x1a1424, 0.16).fillRect(x, ttop, 1, faceH)
      }
      if (top < snowline) {
        const depth = Math.min(15, (snowline - top) * 0.55)
        g.fillStyle(snow, 0.95).fillRect(x, ttop, 1, Math.ceil(depth))
        g.fillStyle(0xcfd6ec, 0.5).fillRect(x, ttop + Math.ceil(depth), 1, 2)
      }
    }
    g.generateTexture(key, w, h)
    g.destroy()
  }

  // A small clump of pixel wildflowers: three stems of different heights, each topped with a ring of
  // petals around a bright center, plus a leaf or two. One colorway per texture.
  private makeFlowerTex(key: string, petal: number): void {
    if (this.textures.exists(key)) return
    const w = 20
    const h = 26
    const g = this.add.graphics()
    const stems: [number, number][] = [
      [4, 11],
      [10, 5],
      [16, 13],
    ]
    for (let i = 0; i < stems.length; i++) {
      const [sx, by] = stems[i]
      g.lineStyle(2, 0x4f7a4a, 1)
      g.beginPath()
      g.moveTo(sx, h)
      g.lineTo(sx, by)
      g.strokePath()
      g.fillStyle(0x5c8a54, 1).fillEllipse(sx + (i % 2 ? 3 : -3), h - 8, 5, 3)
      g.fillStyle(petal, 1)
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2 + i
        g.fillCircle(sx + Math.cos(a) * 3, by + Math.sin(a) * 3, 2.2)
      }
      g.fillStyle(0xffe08a, 1).fillCircle(sx, by, 1.8)
    }
    g.generateTexture(key, w, h)
    g.destroy()
  }

  private makeDashTex(key: string, w: number, h: number, color: number): void {
    if (this.textures.exists(key)) return
    const g = this.add.graphics()
    g.fillStyle(color, 0.85).fillRect(0, h / 2 - 2, w * 0.5, 4)
    g.generateTexture(key, w, h)
    g.destroy()
  }

  private makeTuftTex(key: string, color: number): void {
    if (this.textures.exists(key)) return
    const g = this.add.graphics()
    g.lineStyle(2, color, 1)
    for (const [x0, x1, ty] of [[3, 1, 2], [6, 6, 0], [9, 12, 3], [12, 14, 1]] as [number, number, number][]) {
      g.beginPath()
      g.moveTo(x0, 12)
      g.lineTo(x1, ty)
      g.strokePath()
    }
    g.generateTexture(key, 16, 12)
    g.destroy()
  }

  // Two variants tiled together break up the repeat: variant 0 = fine multi-tone speckle + hairline
  // cracks; variant 1 = sparse dark oil blotches. Different tile SIZES (128 vs 112) mean the composite
  // never lines up to an obvious period.
  private makeAsphaltTex(key: string, size: number, grains: number, variant: number): void {
    if (this.textures.exists(key)) return
    const g = this.add.graphics()
    for (let i = 0; i < grains; i++) {
      const light = Phaser.Math.Between(0, 1)
      g.fillStyle(light ? 0x6d727b : 0x494e56, Phaser.Math.FloatBetween(0.2, 0.55))
      g.fillRect(Phaser.Math.Between(0, size - 1), Phaser.Math.Between(0, size - 1), Phaser.Math.Between(1, 2), 1)
    }
    if (variant === 0) {
      g.lineStyle(1, 0x41464e, 0.32)
      for (let i = 0; i < 4; i++) {
        const sx = Phaser.Math.Between(6, size - 32)
        const sy = Phaser.Math.Between(8, size - 8)
        g.beginPath()
        g.moveTo(sx, sy)
        g.lineTo(sx + 14, sy + 6)
        g.lineTo(sx + 26, sy + 2)
        g.strokePath()
      }
    } else {
      for (let i = 0; i < 5; i++) {
        g.fillStyle(0x3c4048, Phaser.Math.FloatBetween(0.1, 0.22))
        g.fillEllipse(Phaser.Math.Between(0, size), Phaser.Math.Between(0, size), Phaser.Math.Between(10, 26), Phaser.Math.Between(5, 12))
      }
    }
    g.generateTexture(key, size, size)
    g.destroy()
  }

  private makeLakeTex(key: string): void {
    if (this.textures.exists(key)) return
    const w = 224
    const h = 62
    const g = this.add.graphics()
    g.fillStyle(0x99a86e, 1).fillEllipse(w / 2, h - 9, w - 6, 32) // grassy shore rim
    g.fillStyle(0x5f97b8, 1).fillEllipse(w / 2, h - 12, w - 34, 26) // water
    g.fillStyle(0x7fb6d0, 0.9).fillEllipse(w / 2, h - 16, w - 70, 14) // highlight
    g.fillStyle(0xd6eef7, 0.85)
    g.fillRect(w / 2 - 44, h - 16, 30, 2)
    g.fillRect(w / 2 + 8, h - 12, 24, 2)
    g.fillRect(w / 2 - 16, h - 20, 18, 2)
    g.generateTexture(key, w, h)
    g.destroy()
  }
}
