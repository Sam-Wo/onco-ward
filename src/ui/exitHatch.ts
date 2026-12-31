import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H } from '../config'
import { Button } from './widgets'
import { leaveRoom, isPractice, type LaunchData } from '../systems/practice'
import { t } from '../i18n'
import { isTouch } from './touch'

// A universal "leave this minigame early" hatch, wired into every room's create(). A small unobtrusive
// corner button (and the Esc key) pops a confirm; on confirm it exits WITHOUT completing - back to the
// ward (campaign) or the launcher (practice). Nothing is saved, so an abandoned case can be picked up
// again from the ward. Sits at a high depth so it's reachable even over the "How to play" card.
export function addExitHatch(scene: Phaser.Scene, launch: LaunchData): void {
  let confirming = false
  const D = 600

  const openConfirm = (): void => {
    if (confirming) return
    confirming = true
    const scrim = scene.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg, 0.74).setOrigin(0).setDepth(D + 10).setInteractive()
    const box = scene.add.rectangle(GAME_W / 2, GAME_H / 2, 448, 184, PAL.panel).setStrokeStyle(2, PAL.warn).setDepth(D + 11)
    const title = scene.add.text(GAME_W / 2, GAME_H / 2 - 52, t('exit.title'), { fontFamily: FONT, fontSize: '20px', color: css(PAL.cream) }).setOrigin(0.5).setDepth(D + 12)
    const body = scene.add
      .text(GAME_W / 2, GAME_H / 2 - 10, isPractice(launch) ? t('exit.practice') : t('exit.campaign'), {
        fontFamily: FONT,
        fontSize: '13px',
        color: css(PAL.muted),
        align: 'center',
        wordWrap: { width: 396 },
        lineSpacing: 4,
      })
      .setOrigin(0.5)
      .setDepth(D + 12)
    const leaveBtn = new Button(scene, { x: GAME_W / 2 - 100, y: GAME_H / 2 + 48, w: 176, h: 42, label: t('exit.leave'), color: PAL.warn, textColor: PAL.ink, onClick: () => leaveRoom(scene, launch) }).setDepth(D + 12)
    const stayBtn = new Button(scene, { x: GAME_W / 2 + 100, y: GAME_H / 2 + 48, w: 176, h: 42, label: t('exit.stay'), color: PAL.panel, textColor: PAL.cream, onClick: () => close() }).setDepth(D + 12)
    const close = (): void => {
      scrim.destroy()
      box.destroy()
      title.destroy()
      body.destroy()
      leaveBtn.destroy()
      stayBtn.destroy()
      confirming = false
    }
  }

  // On touch the corner hatch grows to a thumb-sized target (>= 120x44); desktop keeps a comfortable chip for EN/DE/FR/ES.
  const hatch = isTouch() ? { x: 68, y: 26, w: 120, h: 44 } : { x: 56, y: 20, w: 96, h: 28 }
  new Button(scene, { ...hatch, label: t('exit.button'), color: PAL.panel, textColor: PAL.muted, onClick: openConfirm }).setDepth(D)
  scene.input.keyboard?.on('keydown-ESC', openConfirm)
}
