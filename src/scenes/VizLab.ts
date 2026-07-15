// Dev-only harness for the animated MECHANISM PANELS. Reached via #VizLab (or the Dev menu). Shows
// one panel at a time in a fixed drawing area, with a button row to switch and a Replay. Headless
// verification: boot #VizLab then call __game.scene.getScene('VizLab').show('<key>') and screenshot.
// This is NOT shipped to players directly - the finished panels get wired into the Library + the case
// briefings separately. Keeping the harness stops four parallel panel builds from colliding.
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W } from '../config'
import { Button, label } from '../ui/widgets'
import type { MechPanel, MechPanelCtor } from '../systems/viz/types'
import Theranostics from '../systems/viz/Theranostics'
import CellCycle from '../systems/viz/CellCycle'
import BeamConvergence from '../systems/viz/BeamConvergence'
import CarTConstruct from '../systems/viz/CarTConstruct'

const PANELS: { key: string; label: string; ctor: MechPanelCtor }[] = [
  { key: 'theranostics', label: 'Theranostics (RLT)', ctor: Theranostics },
  { key: 'cellcycle', label: 'Cell cycle (Chemo)', ctor: CellCycle },
  { key: 'beams', label: 'Beam cross-fire (RT)', ctor: BeamConvergence },
  { key: 'cart', label: 'CAR-T construct', ctor: CarTConstruct },
]

const PX = 130
const PY = 100
const PW = 700
const PH = 384

export default class VizLab extends Phaser.Scene {
  private panel?: MechPanel
  private current = 'theranostics'
  private returnScene = 'DevMenu'

  constructor() {
    super('VizLab')
  }

  create(data?: { panel?: string; returnScene?: string }): void {
    if (data?.panel) this.current = data.panel
    if (data?.returnScene) this.returnScene = data.returnScene

    this.add.rectangle(0, 0, GAME_W, 540, PAL.bg).setOrigin(0).setDepth(-10)
    label(this, GAME_W / 2, 28, 'MECHANISM PANEL LAB (dev)', 18, PAL.scrub).setDepth(5)

    // switch buttons
    const startX = 162
    const step = 212
    PANELS.forEach((p, i) => {
      const active = p.key === this.current
      new Button(this, {
        x: startX + i * step,
        y: 64,
        w: 200,
        h: 34,
        label: p.label,
        color: active ? PAL.scrub : PAL.panelHi,
        textColor: active ? PAL.ink : PAL.cream,
        onClick: () => this.show(p.key),
      }).setDepth(5)
    })

    new Button(this, { x: 120, y: 512, w: 190, h: 40, label: '‹ Dev menu', color: PAL.panelHi, textColor: PAL.cream, onClick: () => this.scene.start(this.returnScene) }).setDepth(5)
    new Button(this, { x: GAME_W - 120, y: 512, w: 160, h: 40, label: '↻ Replay', color: PAL.good, textColor: PAL.ink, onClick: () => this.panel?.play() }).setDepth(5)

    const known = PANELS.find((p) => p.key === this.current) ?? PANELS[0]
    this.panel = new known.ctor(this, PX, PY, PW, PH)
    this.panel.play()
  }

  // Switch panels via a full restart so nothing leaks between them (each panel draws its own chrome).
  show(key: string): void {
    this.panel?.destroy()
    this.scene.restart({ panel: key, returnScene: this.returnScene })
  }
}
