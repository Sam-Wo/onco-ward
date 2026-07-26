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
import FishProtocol from '../systems/viz/FishProtocol'
import IhcMethod from '../systems/viz/IhcMethod'
import NgsSequencing from '../systems/viz/NgsSequencing'
import FlowCytometry from '../systems/viz/FlowCytometry'
import Qpcr from '../systems/viz/Qpcr'

const PANELS: { key: string; label: string; ctor: MechPanelCtor }[] = [
  { key: 'theranostics', label: 'Theranostics (RLT)', ctor: Theranostics },
  { key: 'cellcycle', label: 'Cell cycle (Chemo)', ctor: CellCycle },
  { key: 'beams', label: 'Beam cross-fire (RT)', ctor: BeamConvergence },
  { key: 'cart', label: 'CAR-T construct', ctor: CarTConstruct },
  // lab-method explainers
  { key: 'fishprotocol', label: 'FISH method', ctor: FishProtocol },
  { key: 'ihcmethod', label: 'IHC method', ctor: IhcMethod },
  { key: 'ngsmethod', label: 'NGS method', ctor: NgsSequencing },
  { key: 'flowcyto', label: 'Flow cytometry', ctor: FlowCytometry },
  { key: 'qpcr', label: 'qPCR method', ctor: Qpcr },
]

const PX = 130
const PY = 116
const PW = 700
const PH = 372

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

    // switch buttons (wrap so the list can grow past one row)
    const cols = 5
    const bw = 176
    const gap = 8
    const bh = 28
    const rowY = 54
    PANELS.forEach((p, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const active = p.key === this.current
      new Button(this, {
        x: (GAME_W - (cols * bw + (cols - 1) * gap)) / 2 + bw / 2 + col * (bw + gap),
        y: rowY + row * (bh + 8),
        w: bw,
        h: bh,
        fontSize: 13,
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
