import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W, GAME_H, VERSION } from '../config'
import { State } from '../state/GameState'
import { CAMPAIGN } from '../data/campaign'
import { Button, label } from '../ui/widgets'

// Dev-only scene launcher. Jump straight into any minigame/room without playing the campaign, and
// poke the save. Reached with the backtick key (`) from anywhere, or by loading with #dev in the URL
// - both wired only when import.meta.env.DEV (dev server), so it never appears in the shipped build.
// Minigames launch in PRACTICE mode (returnScene: 'DevMenu') so testing never mutates the real save.

// Minigames grouped by kind so the launcher reads at a glance (was one flat list that outgrew its row).
const TREATMENT: [string, string][] = [
  ['mAb (ADCC)', 'MabRoom'],
  ['ADC', 'AdcRoom'],
  ['CAR-T', 'CarTRoom'],
  ['BiTE', 'BiteRoom'],
  ['Checkpoint', 'CheckpointRoom'],
  ['mRNA Vaccine', 'VaccineRoom'],
  ['Chemo', 'ChemoRoom'],
  ['RLT', 'RltRoom'],
  ['Surgery', 'SurgeryRoom'],
  ['Radiation', 'RadiationRoom'],
  ['Brachytherapy', 'BrachyRoom'],
  ['TKI', 'TkiRoom'],
  ['Kinase fit', 'KinaseRoom'],
  ['Sepsis (ER)', 'SepsisRoom'],
]
const DIAGNOSTICS: [string, string][] = [
  ['Flow · CD19', 'FlowRoom'],
  ['qPCR · BCR-ABL', 'PcrRoom'],
  ['IHC · HER2', 'IHCRoom'],
  ['FISH · HER2', 'FishRoom'],
  ['PD-L1 · TPS', 'PdlRoom'],
  ['NGS · read→treat', 'NgsRoom'],
  ['RECIST · response', 'RecistRoom'],
]
const STORY: [string, string][] = [
  ['Bike commute', 'Commute'],
  ['Ride home', 'CommuteHome'],
  ['Terrace (night)', 'TerraceScene'],
  ['Cafeteria', 'CantinaScene'],
  ['Ward round', 'WardRound'],
]
const ROOMS: [string, string][] = [
  ['Tumor Board', 'TumorBoard'],
  ['Diagnostics Lab', 'lab'],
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

  // running vertical cursor so sections stack without hardcoded (and drift-prone) y offsets
  private cursorY = 0

  create(): void {
    this.add.rectangle(0, 0, GAME_W, GAME_H, PAL.bg).setOrigin(0)
    this.add.rectangle(0, 0, GAME_W, 60, PAL.ink).setOrigin(0)
    label(this, GAME_W / 2, 20, '⚙  DEV MENU', 20, PAL.warn)
    label(this, GAME_W / 2, 43, 'jump into any scene · minigames run in practice (save untouched) · press  `  anytime to return here', 11, PAL.muted)
    this.add.text(GAME_W - 10, 6, `dev · ${VERSION}`, { fontFamily: FONT, fontSize: '11px', color: css(PAL.muted) }).setOrigin(1, 0)

    this.cursorY = 70
    this.layout('TREATMENT', TREATMENT, (k) => this.launchScene(k))
    this.layout('DIAGNOSTICS', DIAGNOSTICS, (k) => this.launchScene(k))
    this.layout('STORY & SCENES', STORY, (k) => this.launchScene(k))
    this.layout('ROOMS (point & click)', ROOMS, (k) => (k === 'lab' ? this.ward('lab') : this.launchScene(k)))
    this.layout('WARD (walkable hub)', WARD, (k) => this.ward(k))
    this.layout('SAVE', UTILS, (k) => this.util(k))
  }

  // Draw a labelled section then its button grid, advancing cursorY past both. Fixed 6-column width so
  // every button is the same size; short sections just leave the trailing cells empty.
  private layout(title: string, items: [string, string][], onClick: (key: string) => void): void {
    const cols = 6
    const gap = 8
    const bh = 30
    const bw = (GAME_W - 80 - (cols - 1) * gap) / cols

    label(this, 40, this.cursorY, title, 12, PAL.antigen, 0)
    this.add.rectangle(40, this.cursorY + 13, GAME_W - 80, 1, PAL.line).setOrigin(0)
    const gridTop = this.cursorY + 18

    items.forEach(([lbl, key], i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      new Button(this, {
        x: 40 + bw / 2 + col * (bw + gap),
        y: gridTop + bh / 2 + row * (bh + gap),
        w: bw,
        h: bh,
        fontSize: 13,
        label: lbl,
        color: PAL.panelHi,
        textColor: PAL.cream,
        onClick: () => onClick(key),
      })
    })

    const rows = Math.ceil(items.length / cols)
    this.cursorY = gridTop + rows * (bh + gap) + 8
  }

  private launchScene(key: string): void {
    if (key === 'CommuteHome') {
      this.scene.start('Commute', { practice: true, returnScene: 'DevMenu', mode: 'home' })
      return
    }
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
