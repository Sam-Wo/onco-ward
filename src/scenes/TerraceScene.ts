// Nightshift terrace - a fully on-rails, cinematic contemplative beat (no free player movement). At 3am
// the doctor steps onto the hospital terrace; the camera CRANES UP from her to the open starfield while
// she takes a breath, then her pager drags the view back down to reality and she hurries off the terrace
// (a railed stage exit) straight into the febrile-neutropenia emergency (SepsisRoom). Reuses the painted
// bg_terrace + the doctor walk sheet + the Dialog system; the whole thing is scripted, plays the same
// every time. The world extends ABOVE the painted image (an added deep-navy starfield) so the crane has
// somewhere to go; the camera is bounded to it.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Dialog } from '../systems/dialog'
import { Audio } from '../systems/audio'
import { t } from '../i18n'

interface TerraceLaunch {
  returnScene?: string // where the emergency returns to afterwards (default DevMenu; the ward once wired)
  returnData?: object
  practice?: boolean // forwarded to SepsisRoom: DevMenu = practice (default), campaign = false (real)
}

// The doctor stands noticeably taller than the painted bench/planters (those props read large in this
// scene), so she is scaled well above the Hub's 120px character height.
const CHAR_H = 196
const DOC_X = 512 // clear tiled floor, centre-right (not wedged in the left planters)
const DOC_Y = 452 // feet on the floor, just into the bottom where the pager dialog box will sit
const SKY_TOP = -380 // top of the extended starfield the camera cranes up to
const EXIT_SPEED = 210 // px/s hurried walk to the exit (an emergency, so brisker than a calm stroll)

export default class TerraceScene extends Phaser.Scene {
  private returnScene = 'DevMenu'
  private returnData: object = {}
  private practice = true
  private doc!: Phaser.GameObjects.Sprite
  private docScale = 1
  private breath?: Phaser.Tweens.Tween
  private caption?: Phaser.GameObjects.Text

  constructor() {
    super('TerraceScene')
  }

  create(data?: TerraceLaunch): void {
    this.returnScene = data?.returnScene ?? 'DevMenu'
    this.returnData = data?.returnData ?? {}
    this.practice = data?.practice ?? true
    this.caption = undefined
    this.breath = undefined
    Audio.music('melancholy') // reflective 3am bed

    // The world is taller than the viewport: the painted terrace sits at y=0..GAME_H, with an added
    // starfield above it (y<0) for the crane. Bound the camera to that band and start on the terrace.
    this.cameras.main.setBounds(0, SKY_TOP, GAME_W, GAME_H - SKY_TOP)
    this.cameras.main.setScroll(0, 0)
    this.cameras.main.fadeIn(700, 0, 0, 0)

    this.buildSky()

    if (this.textures.exists('bg_terrace')) {
      this.add.image(0, 0, 'bg_terrace').setOrigin(0).setDisplaySize(GAME_W, GAME_H).setDepth(0)
    } else {
      this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink).setOrigin(0)
    }

    this.addTwinkles() // stars inside the image's own sky band

    // The doctor, out on the floor catching her breath. Prefer the 128px 4-direction sheet (the current
    // cast) at its legs-together idle frame (DIR_IDLE.down = 1); fall back to the legacy walk sheet / static
    // frame. A faint breathing squash while she is still.
    const hasDir = this.textures.exists('player_dir')
    const tex = hasDir ? 'player_dir' : this.anims.exists('player_walk') ? 'player_walk' : 'player'
    const doc = this.add.sprite(DOC_X, DOC_Y, tex, hasDir ? 1 : 0).setOrigin(0.5, 1).setDepth(5)
    doc.setScale(CHAR_H / doc.height)
    this.doc = doc
    this.docScale = doc.scaleX
    this.breath = this.tweens.add({
      targets: doc,
      scaleY: { from: doc.scaleY, to: doc.scaleY * 1.015 },
      duration: 2200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.inOut',
    })

    this.runSequence()
  }

  // ---- the extended starfield above the painted terrace (the crane's destination) ----
  private buildSky(): void {
    // deep-navy gradient, darkest at the very top, blending into the image's own night sky at y=0. The
    // bottom colour is sampled to match the painted sky's top edge (0x232e5b) so there is no seam.
    const g = this.add.graphics().setDepth(-2)
    g.fillGradientStyle(0x121a3c, 0x121a3c, 0x232e5b, 0x232e5b, 1)
    g.fillRect(0, SKY_TOP, GAME_W, -SKY_TOP + 80) // reaches to y=80 but is hidden behind the image below y=0

    // scattered slow-twinkling stars in the extended region
    for (let i = 0; i < 48; i++) {
      const x = Phaser.Math.Between(14, GAME_W - 14)
      const y = Phaser.Math.Between(SKY_TOP + 14, -14)
      const star = this.add.circle(x, y, Phaser.Math.FloatBetween(0.7, 1.7), 0xfff6d8, 0.9).setDepth(-1)
      this.tweens.add({ targets: star, alpha: { from: 0.15, to: 0.95 }, duration: Phaser.Math.Between(900, 2200), yoyo: true, repeat: -1, delay: Phaser.Math.Between(0, 1800) })
    }
    // a couple of brighter anchor stars high up, so the crane lands on something
    for (const [sx, sy] of [[GAME_W * 0.32, SKY_TOP + 84], [GAME_W * 0.66, SKY_TOP + 128]]) {
      const s = this.add.circle(sx, sy, 2.3, 0xffffff, 1).setDepth(-1)
      this.tweens.add({ targets: s, alpha: { from: 0.55, to: 1 }, scale: { from: 0.9, to: 1.25 }, duration: 1600, yoyo: true, repeat: -1 })
    }

    // The painted sky has a soft cloud touching the top-LEFT edge; against the extended sky it read as
    // "cut off". Patch that corner with matching flat sky (0x242f5d) + a few stars so it reads as clean
    // open sky. (Kept clear of the moon, which is top-right.)
    const patch = this.add.graphics().setDepth(1)
    patch.fillStyle(0x242f5d, 1)
    patch.fillRect(0, 0, 196, 58)
    for (const [sx, sy] of [[42, 20], [104, 36], [150, 15], [178, 44]]) {
      const st = this.add.circle(sx, sy, Phaser.Math.FloatBetween(0.9, 1.4), 0xfff6d8, 0.85).setDepth(2)
      this.tweens.add({ targets: st, alpha: { from: 0.2, to: 0.9 }, duration: Phaser.Math.Between(1000, 1900), yoyo: true, repeat: -1, delay: Phaser.Math.Between(0, 1300) })
    }
  }

  // a scatter of soft, slowly-twinkling stars over the image's own sky (upper third)
  private addTwinkles(): void {
    for (let i = 0; i < 14; i++) {
      const x = Phaser.Math.Between(40, GAME_W - 40)
      const y = Phaser.Math.Between(28, 188)
      const star = this.add.circle(x, y, Phaser.Math.FloatBetween(0.8, 1.6), 0xfff6d8, 0.9).setDepth(2)
      this.tweens.add({ targets: star, alpha: { from: 0.12, to: 0.9 }, duration: Phaser.Math.Between(900, 2000), yoyo: true, repeat: -1, delay: Phaser.Math.Between(0, 1500) })
    }
  }

  // ---- the scripted timeline ----
  private runSequence(): void {
    // 1. establish on the terrace, then crane UP to the stars while she contemplates (floating captions,
    //    screen-fixed so they stay put through the pan).
    this.time.delayedCall(900, () => this.showCaption(t('terrace.l1')))
    this.time.delayedCall(3500, () => {
      this.showCaption(t('terrace.l2'))
      this.tweens.add({ targets: this.cameras.main, scrollY: SKY_TOP, duration: 5200, ease: 'Sine.inOut' })
    })
    this.time.delayedCall(6400, () => this.showCaption(t('terrace.l3')))
    this.time.delayedCall(9000, () => this.showCaption(t('terrace.l4')))
    // 2. the pager drags us back to reality.
    this.time.delayedCall(11800, () => this.beatPager())
  }

  // A screen-fixed contemplative caption (lower third); each fades the previous out.
  private showCaption(text: string): void {
    this.clearCaption()
    const c = this.add
      .text(GAME_W / 2, GAME_H - 66, text, { fontFamily: FONT, fontSize: '17px', color: css(PAL.cream), align: 'center', fontStyle: 'italic', wordWrap: { width: GAME_W - 180 }, lineSpacing: 4 })
      .setOrigin(0.5)
      .setDepth(50)
      .setScrollFactor(0)
      .setAlpha(0)
    c.setShadow(0, 2, '#000000', 7, false, true)
    this.caption = c
    this.tweens.add({ targets: c, alpha: 1, duration: 650 })
  }

  private clearCaption(): void {
    const old = this.caption
    this.caption = undefined
    if (old) this.tweens.add({ targets: old, alpha: 0, duration: 400, onComplete: () => old.destroy() })
  }

  private beatPager(): void {
    this.clearCaption()
    Audio.sfx('alarm') // the pager
    this.cameras.main.flash(240, 150, 40, 40)
    // crane back DOWN to the terrace - snappier than the drift up, a jolt back to reality
    this.tweens.add({
      targets: this.cameras.main,
      scrollY: 0,
      duration: 720,
      ease: 'Quad.inOut',
      onComplete: () => this.pagerLines(),
    })
  }

  private pagerLines(): void {
    new Dialog(this).run(
      [t('terrace.page1'), t('terrace.page2'), t('terrace.page3')].map((text) => ({ text })),
      () => this.exitDoc(),
    )
  }

  // Railed stage exit toward the CAMERA (front): she walks straight down out of frame, growing as she
  // nears us. The building/wall is off to the left, so a left exit would clip through it; walking to the
  // front reads cleanly as heading back inside to the ward.
  private exitDoc(): void {
    this.breath?.stop()
    this.doc.setScale(this.docScale) // clear any residual breathing squash; she stays front-facing (frame 0)
    const startScale = this.docScale
    const targetY = GAME_H + 220
    const dur = Math.max(900, (Math.abs(targetY - this.doc.y) / EXIT_SPEED) * 1000)
    this.tweens.add({
      targets: this.doc,
      y: targetY,
      duration: dur,
      ease: 'Sine.in',
      onUpdate: (tw) => {
        const p = tw.progress
        const s = startScale * (1 + p * 0.55) // grow toward the camera
        const bob = Math.abs(Math.sin(p * Math.PI * 7)) * 0.028 // a walking squash
        this.doc.setScale(s, s * (1 - bob))
      },
      onComplete: () => this.toEmergency(),
    })
    // begin the fade a touch before she is fully clear, so the hand-off reads smooth
    this.time.delayedCall(Math.max(300, dur - 460), () => this.cameras.main.fadeOut(440, 0, 0, 0))
  }

  private toEmergency(): void {
    // the fade is already running from exitDoc; start once it completes (or immediately if it somehow isn't)
    if (this.cameras.main.fadeEffect.isRunning) {
      this.cameras.main.once('camerafadeoutcomplete', () => this.launchEmergency())
    } else {
      this.cameras.main.fadeOut(300, 0, 0, 0)
      this.cameras.main.once('camerafadeoutcomplete', () => this.launchEmergency())
    }
  }

  private launchEmergency(): void {
    this.scene.start('SepsisRoom', { practice: this.practice, returnScene: this.returnScene, returnData: this.returnData })
  }
}
