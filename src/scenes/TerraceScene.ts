// Nightshift terrace - a fully on-rails contemplative beat (no free player movement). At 3am the doctor
// steps out onto the hospital terrace, has a moment under the stars, then her pager goes off and it hands
// straight into the febrile-neutropenia emergency (SepsisRoom). Reuses the painted bg_terrace, the static
// doctor sprite and the Dialog system; the whole thing is scripted, so it plays the same every time.
import Phaser from 'phaser'
import { PAL, GAME_W, GAME_H } from '../config'
import { Dialog } from '../systems/dialog'
import { Audio } from '../systems/audio'
import { t } from '../i18n'

interface TerraceLaunch {
  returnScene?: string // where the emergency returns to afterwards (default DevMenu; the ward once wired)
  returnData?: object
  practice?: boolean // forwarded to SepsisRoom: DevMenu = practice (default), campaign = false (real)
}

const CHAR_H = 120

export default class TerraceScene extends Phaser.Scene {
  private returnScene = 'DevMenu'
  private returnData: object = {}
  private practice = true

  constructor() {
    super('TerraceScene')
  }

  create(data?: TerraceLaunch): void {
    this.returnScene = data?.returnScene ?? 'DevMenu'
    this.returnData = data?.returnData ?? {}
    this.practice = data?.practice ?? true
    this.cameras.main.fadeIn(600, 0, 0, 0)
    Audio.music('melancholy') // reflective 3am bed

    if (this.textures.exists('bg_terrace')) {
      this.add.image(0, 0, 'bg_terrace').setOrigin(0).setDisplaySize(GAME_W, GAME_H).setDepth(0)
    } else {
      this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.ink).setOrigin(0)
    }

    this.addTwinkles()

    // the doctor, out at the railing catching her breath (static sprite, faint breathing). Feet sit just
    // above the dialogue box (which covers the lower ~110px while lines are showing) so she stays visible.
    const doc = this.add.image(300, 372, 'player').setOrigin(0.5, 1).setDepth(5)
    doc.setScale(CHAR_H / doc.height)
    this.tweens.add({
      targets: doc,
      scaleY: { from: doc.scaleY, to: doc.scaleY * 1.015 },
      duration: 2200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.inOut',
    })

    this.time.delayedCall(800, () => this.contemplate())
  }

  // a scatter of soft, slowly-twinkling stars over the night sky (upper third)
  private addTwinkles(): void {
    for (let i = 0; i < 14; i++) {
      const x = Phaser.Math.Between(40, GAME_W - 40)
      const y = Phaser.Math.Between(28, 188)
      const star = this.add.circle(x, y, Phaser.Math.FloatBetween(0.8, 1.6), 0xfff6d8, 0.9).setDepth(2)
      this.tweens.add({
        targets: star,
        alpha: { from: 0.12, to: 0.9 },
        duration: Phaser.Math.Between(900, 2000),
        yoyo: true,
        repeat: -1,
        delay: Phaser.Math.Between(0, 1500),
      })
    }
  }

  private contemplate(): void {
    new Dialog(this).run(
      [t('terrace.l1'), t('terrace.l2'), t('terrace.l3'), t('terrace.l4')].map((text) => ({ text })),
      () => this.page(),
    )
  }

  private page(): void {
    Audio.sfx('alarm') // the pager
    this.cameras.main.flash(220, 120, 40, 40)
    new Dialog(this).run(
      [t('terrace.page1'), t('terrace.page2'), t('terrace.page3')].map((text) => ({ text })),
      () => this.toEmergency(),
    )
  }

  private toEmergency(): void {
    this.cameras.main.fadeOut(420, 0, 0, 0)
    this.cameras.main.once('camerafadeoutcomplete', () =>
      this.scene.start('SepsisRoom', { practice: this.practice, returnScene: this.returnScene, returnData: this.returnData }),
    )
  }
}
