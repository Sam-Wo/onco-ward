// Staff canteen - a short, fully on-rails colleague beat. The doctor takes a coffee with Dr. Okafor,
// a senior colleague, and gets a moment to breathe before heading back to the ward. Reuses the painted
// bg_cantina, the static player + npc_onc sprites and the Dialog system; both characters are on-screen,
// so their lines run bare (speaker name, no portrait). Scripted, so it plays the same every time.
import Phaser from 'phaser'
import { PAL, GAME_W, GAME_H } from '../config'
import { Dialog, NO_PORTRAIT } from '../systems/dialog'
import { Audio } from '../systems/audio'
import { t } from '../i18n'

interface CantinaLaunch {
  returnScene?: string // where to go back to when the beat ends (default DevMenu; the ward once wired)
  returnData?: object
}

const CHAR_H = 120
const OKAFOR = 'Dr. Okafor'

export default class CantinaScene extends Phaser.Scene {
  private returnScene = 'DevMenu'
  private returnData: object = {}

  constructor() {
    super('CantinaScene')
  }

  create(data?: CantinaLaunch): void {
    this.returnScene = data?.returnScene ?? 'DevMenu'
    this.returnData = data?.returnData ?? {}
    this.cameras.main.fadeIn(600, 0, 0, 0)
    Audio.music('calm') // daytime, low-key: the day set down for a minute

    if (this.textures.exists('bg_cantina')) {
      this.add.image(0, 0, 'bg_cantina').setOrigin(0).setDisplaySize(GAME_W, GAME_H).setDepth(0)
    } else {
      this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    }

    // Two colleagues stood in the open floor, coffees in hand, facing each other. Feet sit just above the
    // dialogue box (which covers the lower ~110px) so both stay visible while they talk. Okafor is flipped
    // to face left, toward the doctor.
    this.placeCharacter('player', 452, 372, false)
    this.placeCharacter('npc_onc', 612, 368, true)

    this.time.delayedCall(700, () => this.converse())
  }

  // A static character with a faint breathing bob, scaled to the shared on-screen height.
  private placeCharacter(key: string, x: number, y: number, faceLeft: boolean): void {
    const img = this.add.image(x, y, this.textures.exists(key) ? key : '__DEFAULT').setOrigin(0.5, 1).setDepth(5)
    img.setScale(CHAR_H / img.height).setFlipX(faceLeft)
    this.tweens.add({
      targets: img,
      scaleY: { from: img.scaleY, to: img.scaleY * 1.012 },
      duration: 2400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.inOut',
    })
  }

  private converse(): void {
    const you = t('story.you')
    new Dialog(this).run(
      [
        { text: t('cantina.set') }, // scene-setting narration (no speaker)
        { name: OKAFOR, text: t('cantina.l1'), portrait: NO_PORTRAIT },
        { name: you, text: t('cantina.l2'), portrait: NO_PORTRAIT },
        { name: OKAFOR, text: t('cantina.l3'), portrait: NO_PORTRAIT },
        { name: OKAFOR, text: t('cantina.l4'), portrait: NO_PORTRAIT },
        { name: OKAFOR, text: t('cantina.l5'), portrait: NO_PORTRAIT },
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
