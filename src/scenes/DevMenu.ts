import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H, VERSION } from '../config'
import { State } from '../state/GameState'
import { CAMPAIGN } from '../data/campaign'
import { Button, label } from '../ui/widgets'

// Dev-only scene launcher. Jump straight into any minigame/room without playing the campaign, and
// poke the save. Reached with the backtick key (`) from anywhere, or by loading with #dev in the URL
// - both wired only when import.meta.env.DEV (dev server), so it never appears in the shipped build.
// Minigames launch in PRACTICE mode (returnScene: 'DevMenu') so testing never mutates the real save.

const MINIGAMES: [string, string][] = [
  ['Case 1 · mAb (ADCC)', 'MabRoom'],
  ['Case 1 · ADC', 'AdcRoom'],
  ['Case 2 · CAR-T', 'CarTRoom'],
  ['Case 2 · BiTE', 'BiteRoom'],
  ['Case 3 · Checkpoint', 'CheckpointRoom'],
  ['Case 4 · Chemo', 'ChemoRoom'],
  ['Case 5 · RLT', 'RltRoom'],
  ['Case 6 · Surgery', 'SurgeryRoom'],
  ['Case 7 · Radiation', 'RadiationRoom'],
  ['RT2 · Brachytherapy', 'BrachyRoom'],
  ['Case 8 · TKI', 'TkiRoom'],
  ['TKI · Kinase fit (new)', 'KinaseRoom'],
  ['Lab · Flow (CD19)', 'FlowRoom'],
  ['Lab · qPCR (BCR-ABL)', 'PcrRoom'],
  ['Lab · IHC (HER2)', 'IHCRoom'],
  ['Lab · FISH (HER2)', 'FishRoom'],
  ['Lab · PD-L1 (TPS)', 'PdlRoom'],
  ['Lab · NGS (driver→drug)', 'NgsRoom'],
  ['Emergency · Sepsis', 'SepsisRoom'],
  ['Nightshift · Terrace', 'TerraceScene'],
  ['Colleague · Cafeteria', 'CantinaScene'],
  ['Finale · Ward round', 'WardRound'],
]
const ROOMS: [string, string][] = [
  ['Tumor Board', 'TumorBoard'],
  ['Library', 'LibraryRoom'],
  ['Pharmacy', 'PharmacyRoom'],
]
const WARD: [string, string][] = [
  ['Lobby', 'lobby'],
  ['Corridor', 'corridor'],
  ['Ward A · 1–4', 'wardA'],
  ['Ward B · 5–8', 'wardB'],
]
const UTILS: [string, string][] = [
  ['Reset save', 'reset'],
  ['Unlock all beds', 'unlock'],
  ['Complete all cases', 'complete'],
  ['Advance day →', 'advday'],
  ['▶ Title screen', 'intro'],
]

// The last ward day any case is admitted on - used to fast-forward the day when unlocking/completing,
// so day-gated beds (nen/sarcoma/panc admit Day 3, cml Day 4) aren't left computing as 'locked'.
const MAX_ADMIT_DAY = Math.max(...CAMPAIGN.map((c) => c.admitDay))

export default class DevMenu extends Phaser.Scene {
  constructor() {
    super('DevMenu')
  }

  create(): void {
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, 66, PAL.ink).setOrigin(0)
    label(this, GAME_W / 2, 26, '⚙  DEV MENU', 22, PAL.warn)
    label(this, GAME_W / 2, 50, 'jump into any scene · minigames run in practice (save untouched) · press  `  anytime to return here', 12, PAL.muted)
    this.add.text(GAME_W - 10, 8, `dev · ${VERSION}`, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setOrigin(1, 0)

    this.section('MINIGAMES', 90)
    this.grid(MINIGAMES, 104, 5, 168, 42, (k) => this.launchScene(k))

    this.section('ROOMS', 300)
    this.grid(ROOMS, 316, 3, 180, 42, (k) => this.launchScene(k))

    this.section('WARD (walkable hub)', 356)
    this.grid(WARD, 372, 4, 180, 42, (k) => this.ward(k))

    this.section('SAVE', 412)
    this.grid(UTILS, 428, 4, 180, 42, (k) => this.util(k))
  }

  private section(title: string, y: number): void {
    label(this, 40, y, title, 12, PAL.antigen, 0)
    this.add.rectangle(40, y + 14, GAME_W - 80, 1, PAL.line).setOrigin(0)
  }

  private grid(items: [string, string][], y0: number, cols: number, bw: number, bh: number, onClick: (key: string) => void): void {
    const gap = 10
    items.forEach(([lbl, key], i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      new Button(this, {
        x: 40 + bw / 2 + col * (bw + gap),
        y: y0 + bh / 2 + row * (bh + gap),
        w: bw,
        h: bh,
        label: lbl,
        color: PAL.panelHi,
        textColor: PAL.cream,
        onClick: () => onClick(key),
      })
    })
  }

  private launchScene(key: string): void {
    this.scene.start(key, { practice: true, returnScene: 'DevMenu' })
  }

  private ward(mode: string): void {
    this.registry.set('hubMode', mode)
    this.scene.start('Hub', { mode })
  }

  private util(key: string): void {
    if (key === 'reset') {
      State.reset()
      this.flash('save reset')
    } else if (key === 'unlock') {
      for (const c of CAMPAIGN) State.case(c.id).briefingDone = true
      State.data.day = MAX_ADMIT_DAY // otherwise later-day beds still read as 'locked'
      State.save()
      this.flash(`all beds unlocked (briefed) · day ${MAX_ADMIT_DAY}`)
    } else if (key === 'complete') {
      for (const c of CAMPAIGN) {
        const p = State.case(c.id)
        p.briefingDone = true
        p.complete = true
      }
      State.data.day = MAX_ADMIT_DAY
      State.save()
      this.flash('all cases marked complete')
    } else if (key === 'advday') {
      this.flash(`day → ${State.advanceDay()}`)
    } else if (key === 'intro') {
      this.scene.start('Intro')
    }
  }

  private flash(text: string): void {
    const t = this.add.text(GAME_W / 2, GAME_H - 24, text, { fontFamily: FONT, fontSize: '14px', color: css(PAL.good) }).setOrigin(0.5).setDepth(50)
    this.tweens.add({ targets: t, alpha: 0, y: t.y - 18, duration: 1400, onComplete: () => t.destroy() })
  }
}
