import Phaser from 'phaser'
import { PAL, css, FONT } from '../config'

// Reusable patient panel - puts a face on the treatment so toxicity reads as human cost, not a bare
// meter (design direction: patient-centered toxicity). Each minigame drives it:
//   setDistress(0..1) flushes/sweats the face and bends the mouth toward a grimace,
//   setVital(label,value,tone) is the headline number (temp for CRS, ANC for myelosuppression, …),
//   setEffect(name,on) lights an adverse-effect chip (fever, nausea, hair loss, fatigue, …).
// The face is a deliberate placeholder for a real patient sprite later; the API is what's stable.

export type AdverseEffect = 'fever' | 'chills' | 'nausea' | 'hairloss' | 'fatigue' | 'rash'

const EFFECT_LABEL: Record<AdverseEffect, string> = {
  fever: 'Fever',
  chills: 'Chills',
  nausea: 'Nausea',
  hairloss: 'Hair loss',
  fatigue: 'Fatigue',
  rash: 'Rash',
}

const SKIN_CALM = 0xcaa07a
const SKIN_FLUSH = 0xd6534a

interface Chip {
  effect: AdverseEffect
  dot: Phaser.GameObjects.Arc
  txt: Phaser.GameObjects.Text
  on: boolean
}

export class PatientVitals {
  private scene: Phaser.Scene
  private x: number
  private y: number
  private w: number
  private h: number
  private cx: number // face centre
  private cy: number
  private head!: Phaser.GameObjects.Ellipse
  private browL!: Phaser.GameObjects.Rectangle
  private browR!: Phaser.GameObjects.Rectangle
  private mouth!: Phaser.GameObjects.Graphics
  private sweat!: Phaser.GameObjects.Graphics
  private vitalLabel!: Phaser.GameObjects.Text
  private vitalValue!: Phaser.GameObjects.Text
  private chips: Chip[] = []
  private distress = 0

  constructor(scene: Phaser.Scene, x: number, y: number, w: number, name: string, effects: AdverseEffect[]) {
    this.scene = scene
    this.x = x
    this.y = y
    this.w = w
    this.h = 132
    this.cx = x + 44
    this.cy = y + 60

    const s = scene
    s.add.rectangle(x, y, w, this.h, PAL.panel, 0.94).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(20)
    s.add.text(x + 12, y + 10, name, { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream) }).setDepth(21)
    s.add.text(x + 12, y + 28, 'PATIENT', { fontFamily: FONT, fontSize: '9px', color: css(PAL.antigen) }).setDepth(21)

    // face
    this.head = s.add.ellipse(this.cx, this.cy, 52, 60, SKIN_CALM).setDepth(21)
    s.add.ellipse(this.cx - 11, this.cy - 4, 6, 7, PAL.ink).setDepth(22) // eyes
    s.add.ellipse(this.cx + 11, this.cy - 4, 6, 7, PAL.ink).setDepth(22)
    this.browL = s.add.rectangle(this.cx - 11, this.cy - 15, 12, 3, PAL.ink).setDepth(22)
    this.browR = s.add.rectangle(this.cx + 11, this.cy - 15, 12, 3, PAL.ink).setDepth(22)
    this.mouth = s.add.graphics().setDepth(22)
    this.sweat = s.add.graphics().setDepth(23)

    // headline vital (right of the face)
    const vx = x + 84
    this.vitalLabel = s.add.text(vx, y + 44, '', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setDepth(21)
    this.vitalValue = s.add.text(vx, y + 56, '', { fontFamily: FONT, fontSize: '20px', color: css(PAL.good) }).setDepth(21)

    // adverse-effect chips along the bottom
    let cxp = x + 12
    const cyp = y + this.h - 20
    for (const e of effects) {
      const dot = s.add.circle(cxp + 5, cyp + 6, 4, PAL.line).setDepth(21)
      const txt = s.add.text(cxp + 14, cyp, EFFECT_LABEL[e], { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setDepth(21)
      this.chips.push({ effect: e, dot, txt, on: false })
      cxp += 14 + txt.width + 14
    }

    this.setDistress(0)
    this.redrawMouth()
  }

  // 0 = calm, 1 = critical. Flushes the face, furrows the brow, bends the mouth, adds sweat.
  setDistress(d: number): void {
    this.distress = Phaser.Math.Clamp(d, 0, 1)
    const col = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(SKIN_CALM),
      Phaser.Display.Color.ValueToColor(SKIN_FLUSH),
      100,
      Math.round(this.distress * 100),
    )
    this.head.setFillStyle(Phaser.Display.Color.GetColor(col.r, col.g, col.b))
    // brows tilt inward (worry) as distress climbs
    const tilt = this.distress * 0.5
    this.browL.setRotation(tilt)
    this.browR.setRotation(-tilt)
    this.redrawMouth()
    this.redrawSweat()
  }

  private redrawMouth(): void {
    const g = this.mouth
    g.clear()
    g.lineStyle(3, PAL.ink, 1)
    const my = this.cy + 16
    // curve flips from a slight smile (calm, mouth dips down) to a grimace (distress, peaks up)
    const curve = (0.5 - this.distress) * 10
    g.beginPath()
    g.moveTo(this.cx - 11, my)
    g.lineTo(this.cx, my + curve)
    g.lineTo(this.cx + 11, my)
    g.strokePath()
  }

  private redrawSweat(): void {
    const g = this.sweat
    g.clear()
    if (this.distress < 0.45) return
    g.fillStyle(PAL.scrub, 0.85)
    const n = this.distress > 0.75 ? 3 : 1
    for (let i = 0; i < n; i++) {
      const dx = this.cx + 20 + i * 5
      const dy = this.cy - 18 + i * 12
      g.fillCircle(dx, dy, 2.2)
    }
  }

  setVital(label: string, value: string, tone: 'good' | 'warn' | 'bad' = 'good'): void {
    this.vitalLabel.setText(label.toUpperCase())
    this.vitalValue.setText(value)
    this.vitalValue.setColor(css(tone === 'bad' ? PAL.bad : tone === 'warn' ? PAL.warn : PAL.good))
  }

  setEffect(effect: AdverseEffect, on: boolean, tone: 'warn' | 'bad' = 'warn'): void {
    const chip = this.chips.find((c) => c.effect === effect)
    if (!chip || chip.on === on) return
    chip.on = on
    const col = on ? (tone === 'bad' ? PAL.bad : PAL.warn) : PAL.line
    chip.dot.setFillStyle(col)
    chip.txt.setColor(css(on ? PAL.cream : PAL.muted))
    if (on) {
      this.scene.tweens.add({ targets: chip.dot, scale: { from: 1.8, to: 1 }, duration: 260, ease: 'Back.out' })
    }
  }
}
