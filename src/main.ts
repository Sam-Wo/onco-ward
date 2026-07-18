import Phaser from 'phaser'
import { GAME_W, GAME_H, css, PAL } from './config'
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
import LibraryRoom from './scenes/LibraryRoom'
import PharmacyRoom from './scenes/PharmacyRoom'
import DevMenu from './scenes/DevMenu'
import VizLab from './scenes/VizLab'
import TkiRoom from './scenes/TkiRoom'
import BiteRoom from './scenes/BiteRoom'
import RelapseRoom from './scenes/RelapseRoom'
import RebiopsyRoom from './scenes/RebiopsyRoom'
import SarcomaRecurrenceRoom from './scenes/SarcomaRecurrenceRoom'
import AboutRoom from './scenes/AboutRoom'
import SepsisRoom from './scenes/SepsisRoom'
import WardRoundScene from './scenes/WardRoundScene'
import TerraceScene from './scenes/TerraceScene'
import CantinaScene from './scenes/CantinaScene'
import FlowRoom from './scenes/FlowRoom'
import PcrRoom from './scenes/PcrRoom'

// Tumor Board - entry point. Fixed design resolution, FIT-scaled to the window with crisp
// integer pixels. Arcade physics powers the hub's walk-and-collide; the minigames are
// tween/particle-driven and ignore it.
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
  physics: {
    default: 'arcade',
    arcade: { gravity: { x: 0, y: 0 }, debug: false },
  },
  scene: [Boot, Intro, Commute, Hub, TumorBoard, MabRoom, AdcRoom, ChemoRoom, RltRoom, CheckpointRoom, CarTRoom, SurgeryRoom, RadiationRoom, LibraryRoom, PharmacyRoom, DevMenu, VizLab, TkiRoom, BiteRoom, RelapseRoom, RebiopsyRoom, AboutRoom, SepsisRoom, WardRoundScene, TerraceScene, CantinaScene, FlowRoom, PcrRoom, SarcomaRecurrenceRoom],
})

// Exposed for debugging / automated smoke tests (jump scenes, inspect state). Harmless in prod.
;(globalThis as Record<string, unknown>).__game = game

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
}
