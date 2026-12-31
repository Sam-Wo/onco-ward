// Touch kit for phones/tablets (landscape). Desktop never sees any of it: everything here is gated on
// isTouch() or on the pointer itself being a finger (pointer.wasTouch), so keyboard + mouse play is
// byte-for-byte what it was. The pieces:
//   • isTouch() - is the device's PRIMARY pointer a finger? Drives touch-only layout + copy.
//   • onTap() - a clean "tap" (short, barely-moving touch) on empty canvas, for tap-to-walk.
//   • VirtualStick - a floating thumbstick that appears wherever the left thumb lands.
//   • HoldButton - a round on-screen action button with a held state (for "hold E" actions).
import Phaser from 'phaser'
import { PAL, css, FONT, GAME_W } from '../config'
import { Audio } from '../systems/audio'

// The CSS media query is the reliable signal: it reports the PRIMARY pointer, so a touchscreen laptop
// with a trackpad still reads as desktop (Phaser's device.input.touch is true there too, which would
// wrongly swap its copy). Re-evaluated per call; scenes read it at create().
export function isTouch(): boolean {
  try {
    return window.matchMedia('(pointer: coarse)').matches
  } catch {
    return false
  }
}

// A finger (not a mouse) on a touch-primary device, or any touch at all on a hybrid one.
const fingerish = (p: Phaser.Input.Pointer): boolean => p.wasTouch || isTouch()

export interface TapOpts {
  /** Gate checked at touch-down AND release: return false while a cutscene / dialog owns the screen. */
  canTap?: () => boolean
  /** Max travel (game px) between down and up for it to still count as a tap. */
  maxMove?: number
  /** Max press length (ms) for a tap. */
  maxMs?: number
}

// Fires `fn(x, y)` (game coords) on a clean tap on EMPTY canvas - a press that lands on an interactive
// object (a button, the dialog scrim, a tappable prompt) is that object's, not a floor tap. Checking the
// gate at touch-down too means the tap that dismisses a dialog never doubles as a walk order.
// The fading floor ring that acknowledges a tap-to-walk target (shared by every tap-walk scene).
export function tapMarker(scene: Phaser.Scene, x: number, y: number, depth = 7): void {
  const ring = scene.add.ellipse(x, y, 30, 14).setStrokeStyle(2, PAL.cream, 0.8).setDepth(depth)
  scene.tweens.add({ targets: ring, scaleX: 1.6, scaleY: 1.6, alpha: 0, duration: 480, ease: 'Sine.out', onComplete: () => ring.destroy() })
}

export function onTap(scene: Phaser.Scene, fn: (x: number, y: number) => void, opts: TapOpts = {}): void {
  const maxMove = opts.maxMove ?? 22
  const maxMs = opts.maxMs ?? 650
  let down: { id: number; x: number; y: number; t: number } | null = null
  const ok = (): boolean => !opts.canTap || opts.canTap()
  const onDown = (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void => {
    down = null
    // Accept both touch fingers AND desktop left-clicks on empty canvas so non-gamers can point-and-click everywhere.
    if ((!p.wasTouch && p.button !== 0) || over.length > 0 || !ok()) return
    down = { id: p.id, x: p.x, y: p.y, t: scene.time.now }
  }
  const onUp = (p: Phaser.Input.Pointer): void => {
    const d = down
    down = null
    if (!d || d.id !== p.id || !ok()) return
    if (Phaser.Math.Distance.Between(d.x, d.y, p.x, p.y) > maxMove || scene.time.now - d.t > maxMs) return
    fn(p.x, p.y)
  }
  scene.input.on('pointerdown', onDown)
  scene.input.on('pointerup', onUp)
  scene.events.once('shutdown', () => {
    scene.input.off('pointerdown', onDown)
    scene.input.off('pointerup', onUp)
  })
}

export interface StickOpts {
  /** Fraction of the canvas width (from the left) where a thumb-down spawns the stick. Default 0.4. */
  zone?: number
  /** Knob travel radius (game px). */
  radius?: number
  depth?: number
  /** Live gate: while false, new touches are ignored and the vector reads zero. */
  enabled?: () => boolean
  /** Where to show a faint resting ghost (teaches that a stick exists); omit for none. */
  ghost?: { x: number; y: number }
}

// A floating virtual thumbstick. Put a thumb down anywhere in the left zone and the stick appears under
// it; drag to steer. read() returns a vector of length 0..1 (a small deadzone at the centre), so callers
// can use it as an analog speed or just as a heading.
export class VirtualStick {
  private scene: Phaser.Scene
  private pid: number | null = null
  private ox = 0
  private oy = 0
  private vx = 0
  private vy = 0
  private readonly r: number
  private readonly zone: number
  private readonly enabled: () => boolean
  private base: Phaser.GameObjects.Arc
  private knob: Phaser.GameObjects.Arc
  private ghost?: Phaser.GameObjects.Container

  constructor(scene: Phaser.Scene, opts: StickOpts = {}) {
    this.scene = scene
    this.r = opts.radius ?? 58
    this.zone = opts.zone ?? 0.4
    this.enabled = opts.enabled ?? (() => true)
    const depth = opts.depth ?? 800
    this.base = scene.add.circle(0, 0, this.r, PAL.ink, 0.35).setStrokeStyle(2, PAL.cream, 0.45).setDepth(depth).setVisible(false)
    this.knob = scene.add.circle(0, 0, this.r * 0.44, PAL.cream, 0.55).setStrokeStyle(2, PAL.ink, 0.6).setDepth(depth + 1).setVisible(false)
    if (opts.ghost) {
      const g = opts.ghost
      const ring = scene.add.circle(0, 0, this.r, PAL.ink, 0.18).setStrokeStyle(2, PAL.cream, 0.22)
      const dot = scene.add.circle(0, 0, this.r * 0.44, PAL.cream, 0.18)
      this.ghost = scene.add.container(g.x, g.y, [ring, dot]).setDepth(depth - 1)
    }

    const onDown = (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void => {
      if (this.pid !== null || !this.enabled() || !fingerish(p) || over.length > 0) return
      if (p.x > GAME_W * this.zone) return
      this.pid = p.id
      this.ox = p.x
      this.oy = p.y
      this.vx = this.vy = 0
      this.base.setPosition(p.x, p.y).setVisible(true)
      this.knob.setPosition(p.x, p.y).setVisible(true)
      this.ghost?.setVisible(false)
    }
    const onMove = (p: Phaser.Input.Pointer): void => {
      if (p.id !== this.pid) return
      let dx = p.x - this.ox
      let dy = p.y - this.oy
      const len = Math.hypot(dx, dy)
      if (len > this.r) {
        dx *= this.r / len
        dy *= this.r / len
      }
      this.knob.setPosition(this.ox + dx, this.oy + dy)
      // Unit heading scaled by how far past the deadzone the knob sits (0 at the dead ring, 1 at the rim).
      const m = Math.min(1, len / this.r)
      const DEAD = 0.18
      if (m < DEAD) {
        this.vx = this.vy = 0
      } else {
        const s = (m - DEAD) / (1 - DEAD)
        const cl = Math.hypot(dx, dy)
        this.vx = (dx / cl) * s
        this.vy = (dy / cl) * s
      }
    }
    const onUp = (p: Phaser.Input.Pointer): void => {
      if (p.id === this.pid) this.release()
    }
    scene.input.on('pointerdown', onDown)
    scene.input.on('pointermove', onMove)
    scene.input.on('pointerup', onUp)
    scene.input.on('pointerupoutside', onUp)
    scene.events.once('shutdown', () => {
      scene.input.off('pointerdown', onDown)
      scene.input.off('pointermove', onMove)
      scene.input.off('pointerup', onUp)
      scene.input.off('pointerupoutside', onUp)
    })
  }

  /** The steer vector, length 0..1 (zero when idle or disabled). */
  read(): { x: number; y: number } {
    if (this.pid !== null && !this.enabled()) this.release()
    return { x: this.vx, y: this.vy }
  }

  get active(): boolean {
    return this.pid !== null
  }

  release(): void {
    this.pid = null
    this.vx = this.vy = 0
    this.base.setVisible(false)
    this.knob.setVisible(false)
    this.ghost?.setVisible(true)
  }

  setGhostVisible(v: boolean): void {
    if (this.pid === null) this.ghost?.setVisible(v)
  }
}

export interface HoldButtonOpts {
  x: number
  y: number
  r?: number
  label: string
  color?: number
  depth?: number
  onPress?: () => void
  onRelease?: () => void
}

// A round on-screen action button that knows it is being HELD (isDown) - the touch twin of holding a
// key. Tracks its own finger, so a second thumb on the stick never releases it, and a finger that slides
// off the button still counts as held until it lifts.
export class HoldButton extends Phaser.GameObjects.Container {
  private pid: number | null = null
  private disc: Phaser.GameObjects.Arc
  private txt: Phaser.GameObjects.Text
  private color: number
  private dim = false
  private readonly onRelease?: () => void

  constructor(scene: Phaser.Scene, opts: HoldButtonOpts) {
    super(scene, opts.x, opts.y)
    const r = opts.r ?? 44
    this.color = opts.color ?? PAL.scrub
    this.onRelease = opts.onRelease
    this.disc = scene.add.circle(0, 0, r, this.color, 0.32).setStrokeStyle(3, this.color, 0.9)
    this.txt = scene.add.text(0, 0, opts.label, { fontFamily: FONT, fontSize: '17px', color: css(PAL.cream), fontStyle: 'bold' }).setOrigin(0.5)
    this.add([this.disc, this.txt])
    this.setDepth(opts.depth ?? 800)
    scene.add.existing(this)

    // Hit area a touch larger than the drawn disc - thumbs land fuzzy.
    this.disc.setInteractive(new Phaser.Geom.Circle(r, r, r + 10), Phaser.Geom.Circle.Contains)
    this.disc.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.pid !== null) return
      this.pid = p.id
      Audio.unlock()
      this.render()
      opts.onPress?.()
    })
    const onUp = (p: Phaser.Input.Pointer): void => {
      if (p.id !== this.pid) return
      this.pid = null
      this.render()
      this.onRelease?.()
    }
    scene.input.on('pointerup', onUp)
    scene.input.on('pointerupoutside', onUp)
    scene.events.once('shutdown', () => {
      scene.input.off('pointerup', onUp)
      scene.input.off('pointerupoutside', onUp)
    })
  }

  get isDown(): boolean {
    return this.pid !== null
  }

  /** Visually mute the button (nothing in reach) without disabling it. */
  setDim(v: boolean): this {
    if (v !== this.dim) {
      this.dim = v
      this.render()
    }
    return this
  }

  private render(): void {
    const held = this.pid !== null
    this.disc.setFillStyle(this.color, held ? 0.75 : this.dim ? 0.14 : 0.32)
    this.disc.setStrokeStyle(3, this.color, this.dim && !held ? 0.4 : 0.9)
    this.txt.setAlpha(this.dim && !held ? 0.5 : 1)
    this.setScale(held ? 0.93 : 1)
  }
}
