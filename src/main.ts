import Phaser from 'phaser'
import { GAME_W, GAME_H, css, PAL } from './config'
import { t, getLocale } from './i18n'
import { State } from './state/GameState'
import { Telemetry } from './systems/telemetry'
import Boot from './scenes/Boot'
import Intro from './scenes/Intro'
import Commute from './scenes/Commute'
import Hub from './scenes/Hub'
import TumorBoard from './scenes/TumorBoard'
import MabRoom from './scenes/MabRoom'
import AdcRoom from './scenes/AdcRoom'
import ChemoRoom from './scenes/ChemoRoom'
import RltRoom from './scenes/RltRoom'
import CheckpointRoom from './scenes/CheckpointRoom'
import CarTRoom from './scenes/CarTRoom'
import SurgeryRoom from './scenes/SurgeryRoom'
import RadiationRoom from './scenes/RadiationRoom'
import BrachyRoom from './scenes/BrachyRoom'
import LibraryRoom from './scenes/LibraryRoom'
import PharmacyRoom from './scenes/PharmacyRoom'
import DevMenu from './scenes/DevMenu'
import VizLab from './scenes/VizLab'
import TkiRoom from './scenes/TkiRoom'
import KinaseRoom from './scenes/KinaseRoom'
import BiteRoom from './scenes/BiteRoom'
import RelapseRoom from './scenes/RelapseRoom'
import RebiopsyRoom from './scenes/RebiopsyRoom'
import SarcomaRecurrenceRoom from './scenes/SarcomaRecurrenceRoom'
import MelanomaVaccineRoom from './scenes/MelanomaVaccineRoom'
import VaccineRoom from './scenes/VaccineRoom'
import AboutRoom from './scenes/AboutRoom'
import SepsisRoom from './scenes/SepsisRoom'
import WardRoundScene from './scenes/WardRoundScene'
import TerraceScene from './scenes/TerraceScene'
import CantinaScene from './scenes/CantinaScene'
import FlowRoom from './scenes/FlowRoom'
import PcrRoom from './scenes/PcrRoom'
import IHCRoom from './scenes/IHCRoom'
import FishRoom from './scenes/FishRoom'
import PdlRoom from './scenes/PdlRoom'
import NgsRoom from './scenes/NgsRoom'
import RecistRoom from './scenes/RecistRoom'

// Tumor Board - entry point. Fixed design resolution, FIT-scaled to the window with crisp
// integer pixels. Arcade physics powers the hub's walk-and-collide; the minigames are
// tween/particle-driven and ignore it.
// The portrait "rotate your device" overlay is static HTML (it must show before Phaser boots); localize it.
document.getElementById('rotate-title')?.replaceChildren(t('touch.rotate'))
document.getElementById('rotate-sub')?.replaceChildren(t('touch.rotateSub'))

// Phones: go fullscreen on the first tap so the browser bars stop eating the canvas (Android Chrome;
// iOS Safari has no fullscreen API for pages, there "Add to Home Screen" gives the same via the manifest).
if (window.matchMedia('(pointer: coarse)').matches && document.fullscreenEnabled) {
  const goFull = (): void => {
    if (document.fullscreenElement) return
    document.documentElement
      .requestFullscreen({ navigationUI: 'hide' })
      .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
      .catch(() => undefined)
  }
  document.addEventListener('touchend', goFull, { passive: true })
}

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_W,
  height: GAME_H,
  backgroundColor: css(PAL.bg),
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  // Touch: room for a thumbstick + an action button held at once (mouse + 2 touches); harmless on desktop.
  input: { activePointers: 3 },
  physics: {
    default: 'arcade',
    arcade: { gravity: { x: 0, y: 0 }, debug: false },
  },
  scene: [Boot, Intro, Commute, Hub, TumorBoard, MabRoom, AdcRoom, ChemoRoom, RltRoom, CheckpointRoom, CarTRoom, SurgeryRoom, RadiationRoom, BrachyRoom, LibraryRoom, PharmacyRoom, DevMenu, VizLab, TkiRoom, KinaseRoom, BiteRoom, RelapseRoom, RebiopsyRoom, AboutRoom, SepsisRoom, WardRoundScene, TerraceScene, CantinaScene, FlowRoom, PcrRoom, IHCRoom, FishRoom, PdlRoom, NgsRoom, RecistRoom, SarcomaRecurrenceRoom, MelanomaVaccineRoom, VaccineRoom],
})

// Exposed for debugging / automated smoke tests (jump scenes, inspect state). Harmless in prod.
;(globalThis as Record<string, unknown>).__game = game
Telemetry.init(() => ({ locale: getLocale(), difficulty: State.difficulty }))
game.events.once(Phaser.Core.Events.READY, () => {
  for (const s of game.scene.scenes) {
    s.events.on(Phaser.Scenes.Events.CREATE, () => {
      const d = (s.sys.settings.data ?? {}) as Record<string, unknown>
      const hm = game.registry.get('hubMode') as string | undefined
      Telemetry.trackScene(s.scene.key, d, hm)
    })
  }
})

// Dev-only: backtick (`) opens the DevMenu scene launcher from anywhere. Gated on import.meta.env.DEV,
// so this listener is dead code in the shipped build (Vite strips the branch). Physical-key check
// (event.code) so it's keyboard-layout independent.
if (import.meta.env.DEV) {
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Backquote') return
    const active = game.scene.getScenes(true)
    if (active.some((s) => s.scene.key === 'DevMenu')) return // already there
    for (const s of active) game.scene.stop(s.scene.key)
    game.scene.start('DevMenu')
  })

  // Dev "playthrough" helper: instantly WIN the active minigame so you can walk the real campaign
  // SEQUENCE (board → lab → bedside → return → next) without playing each game. Press \ (Backslash) or
  // click the floating tag. Calls the scene's own win() (writes the campaign completion), then its win
  // card's Back returns you to the ward. Dead code in the shipped build.
  const MINIGAMES = ['MabRoom', 'AdcRoom', 'CarTRoom', 'BiteRoom', 'CheckpointRoom', 'VaccineRoom', 'ChemoRoom', 'RltRoom', 'SurgeryRoom', 'RadiationRoom', 'TkiRoom', 'SepsisRoom', 'FlowRoom', 'PcrRoom', 'IHCRoom', 'FishRoom', 'PdlRoom', 'NgsRoom', 'RecistRoom']
  const activeMinigame = (): Phaser.Scene | undefined => game.scene.getScenes(true).find((s) => MINIGAMES.includes(s.scene.key))
  const devWin = (): void => {
    const s = activeMinigame() as (Phaser.Scene & { win?: () => void }) | undefined
    if (s && typeof s.win === 'function') s.win()
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Backslash') devWin()
  })
  const btn = document.createElement('button')
  btn.textContent = '⏭ dev-win'
  btn.title = 'Instantly win the active minigame (or press \\)'
  btn.style.cssText = 'position:fixed;top:6px;right:6px;z-index:99999;font:12px system-ui;padding:4px 9px;background:#1a1f28;color:#e0a86a;border:1px solid #e0a86a;border-radius:6px;cursor:pointer;opacity:0.5;transition:opacity .15s'
  btn.onmouseenter = () => (btn.style.opacity = '1')
  btn.onmouseleave = () => (btn.style.opacity = activeMinigame() ? '0.85' : '0.35')
  btn.onclick = devWin
  document.body.appendChild(btn)
  // brighten the tag only while a minigame is on-screen, so it's unobtrusive elsewhere
  setInterval(() => { btn.style.opacity = activeMinigame() ? '0.85' : '0.35' }, 700)
}
