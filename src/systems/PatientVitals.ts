import Phaser from 'phaser'
import { PAL, css, FONT } from '../config'
import { t, type I18nKey } from '../i18n'

// Reusable patient panel - puts a face on the treatment so toxicity reads as human cost, not a bare
// meter (design direction: patient-centered toxicity). Each minigame drives it:
//   setDistress(0..1) reddens/strains the face (swapping to a flushed/strained portrait if supplied,
//     otherwise tinting the base portrait warm) and adds a sweat sheen,
//   setVital(label,value,tone) is the headline number (temp for CRS, ANC for myelosuppression, …),
//   setEffect(name,on) lights an adverse-effect chip (fever, nausea, hair loss, fatigue, …).
// Prefer a real patient portrait (every campaign patient has one); the drawn face is a fallback.

export type AdverseEffect = 'fever' | 'chills' | 'nausea' | 'hairloss' | 'fatigue' | 'rash'

// i18n keys per effect (resolved with t() at render time, so the current locale is honoured)
const EFFECT_KEY: Record<AdverseEffect, I18nKey> = {
  fever: 'vitals.fever',
  chills: 'vitals.chills',
  nausea: 'vitals.nausea',
  hairloss: 'vitals.hairloss',
  fatigue: 'vitals.fatigue',
  rash: 'vitals.rash',
}

const SKIN_CALM = 0xcaa07a
const SKIN_FLUSH = 0xd6534a

// Distress bands for swapping the portrait art (only when strained/flushed textures are supplied).
const STRAINED_AT = 0.4
const FLUSHED_AT = 0.7

// Optional richer portrait states - a strained (pale/exhausted) and a flushed (feverish) variant that the
// face swaps to as distress climbs. Where these aren't supplied, the base portrait is tinted warm instead.
export interface PortraitStates {
  strained?: string
  flushed?: string
}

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
  // face slot (left column, below the header) - shared by the portrait image and the drawn fallback
  private fx: number
  private fy: number
  private fw: number
  private fh: number
  private cx: number // face center (drawn fallback)
  private cy: number
  private portrait?: Phaser.GameObjects.Image
  private baseKey?: string
  private states?: PortraitStates
  private curKey?: string
  // drawn fallback parts (only created when no portrait is supplied)
  private head?: Phaser.GameObjects.Ellipse
  private browL?: Phaser.GameObjects.Rectangle
  private browR?: Phaser.GameObjects.Rectangle
  private mouth?: Phaser.GameObjects.Graphics
  private sweat!: Phaser.GameObjects.Graphics
  private vitalLabel!: Phaser.GameObjects.Text
  private vitalValue!: Phaser.GameObjects.Text
  private chips: Chip[] = []
  private distress = 0

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    w: number,
    name: string,
    effects: AdverseEffect[],
    portrait?: string,
    states?: PortraitStates,
  ) {
    this.scene = scene
    this.x = x
    this.y = y
    this.w = w
    this.h = 132

    const s = scene
    s.add.rectangle(x, y, w, this.h, PAL.panel, 0.94).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(20)
    // header row (kept clear of the face below)
    s.add.text(x + 12, y + 10, name, { fontFamily: FONT, fontSize: '14px', color: css(PAL.cream) }).setDepth(21)
    s.add.text(x + 12, y + 27, t('vitals.patient'), { fontFamily: FONT, fontSize: '9px', color: css(PAL.antigen) }).setDepth(21)

    // face slot: a framed photo in the lower-left, well below the header
    this.fw = 58
    this.fh = 64
    this.fx = x + 12
    this.fy = y + 42
    this.cx = this.fx + this.fw / 2
    this.cy = this.fy + this.fh / 2
    s.add.rectangle(this.fx, this.fy, this.fw, this.fh, PAL.ink, 0.28).setOrigin(0).setStrokeStyle(1, PAL.line).setDepth(21)

    if (portrait && s.textures.exists(portrait)) {
      this.baseKey = portrait
      this.curKey = portrait
      this.states = states
      const img = s.add.image(this.cx, this.cy, portrait).setDepth(22)
      // fit the bust inside the frame (portraits are ~64x68 busts on transparency)
      const sc = Math.min((this.fw - 6) / img.width, (this.fh - 4) / img.height)
      img.setScale(sc)
      this.portrait = img
    } else {
      // drawn fallback face, centered in the same slot
      this.head = s.add.ellipse(this.cx, this.cy, 46, 54, SKIN_CALM).setDepth(21)
      s.add.ellipse(this.cx - 10, this.cy - 3, 5, 6, PAL.ink).setDepth(22) // eyes
      s.add.ellipse(this.cx + 10, this.cy - 3, 5, 6, PAL.ink).setDepth(22)
      this.browL = s.add.rectangle(this.cx - 10, this.cy - 13, 11, 3, PAL.ink).setDepth(22)
      this.browR = s.add.rectangle(this.cx + 10, this.cy - 13, 11, 3, PAL.ink).setDepth(22)
      this.mouth = s.add.graphics().setDepth(22)
    }
    this.sweat = s.add.graphics().setDepth(23)

    // headline vital (right of the face)
    const vx = x + 80
    this.vitalLabel = s.add.text(vx, y + 50, '', { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setDepth(21)
    this.vitalValue = s.add.text(vx, y + 63, '', { fontFamily: FONT, fontSize: '20px', color: css(PAL.good) }).setDepth(21)

    // adverse-effect chips along the bottom
    let cxp = x + 12
    const cyp = y + this.h - 18
    for (const e of effects) {
      const dot = s.add.circle(cxp + 5, cyp + 6, 4, PAL.line).setDepth(21)
      const txt = s.add.text(cxp + 14, cyp, t(EFFECT_KEY[e]), { fontFamily: FONT, fontSize: '10px', color: css(PAL.muted) }).setDepth(21)
      this.chips.push({ effect: e, dot, txt, on: false })
      cxp += 14 + txt.width + 12
    }

    this.setDistress(0)
  }

  // 0 = calm, 1 = critical. Reddens/strains the face and adds a sweat sheen.
  setDistress(d: number): void {
    this.distress = Phaser.Math.Clamp(d, 0, 1)
    if (this.portrait) {
      // swap to a strained/flushed portrait if one was supplied for this band; else tint the base warm
      const want =
        this.distress >= FLUSHED_AT ? this.states?.flushed :
        this.distress >= STRAINED_AT ? this.states?.strained : undefined
      const key = want && this.scene.textures.exists(want) ? want : this.baseKey!
      if (key !== this.curKey) {
        this.curKey = key
        this.portrait.setTexture(key)
      }
      // if we're not on a dedicated distress texture, redden the base portrait as a fallback cue
      const onStateArt = key !== this.baseKey
      const t = onStateArt ? 0 : this.distress
      const col = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(0xffffff),
        Phaser.Display.Color.ValueToColor(0xff9a86),
        100,
        Math.round(t * 100),
      )
      this.portrait.setTint(Phaser.Display.Color.GetColor(col.r, col.g, col.b))
    } else if (this.head) {
      const col = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(SKIN_CALM),
        Phaser.Display.Color.ValueToColor(SKIN_FLUSH),
        100,
        Math.round(this.distress * 100),
      )
      this.head.setFillStyle(Phaser.Display.Color.GetColor(col.r, col.g, col.b))
      const tilt = this.distress * 0.5
      this.browL!.setRotation(tilt)
      this.browR!.setRotation(-tilt)
      this.redrawMouth()
    }
    this.redrawSweat()
  }

  private redrawMouth(): void {
    const g = this.mouth
    if (!g) return
    g.clear()
    g.lineStyle(3, PAL.ink, 1)
    const my = this.cy + 15
    const curve = (0.5 - this.distress) * 9
    g.beginPath()
    g.moveTo(this.cx - 10, my)
    g.lineTo(this.cx, my + curve)
    g.lineTo(this.cx + 10, my)
    g.strokePath()
  }

  private redrawSweat(): void {
    const g = this.sweat
    g.clear()
    if (this.distress < 0.45) return
    g.fillStyle(PAL.scrub, 0.85)
    const n = this.distress > 0.75 ? 3 : 1
    for (let i = 0; i < n; i++) {
      const dx = this.fx + this.fw - 6 + i * 4
      const dy = this.fy + 8 + i * 12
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
