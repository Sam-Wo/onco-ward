import Phaser from 'phaser'
import { GAME_W, GAME_H, css, PAL } from './config'
import Boot from './scenes/Boot'
import Intro from './scenes/Intro'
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

// Tumor Board — entry point. Fixed design resolution, FIT-scaled to the window with crisp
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
  scene: [Boot, Intro, Hub, TumorBoard, MabRoom, AdcRoom, ChemoRoom, RltRoom, CheckpointRoom, CarTRoom, SurgeryRoom, RadiationRoom, LibraryRoom, PharmacyRoom],
})

// Exposed for debugging / automated smoke tests (jump scenes, inspect state). Harmless in prod.
;(globalThis as Record<string, unknown>).__game = game
