import Phaser from 'phaser'
import { PAL } from '../config'

// Asteroids-style keyboard pilot, shared by the treatment minigames. You fly a small vessel —
// ◄ ► rotate, ▲ thrust (with inertia + drag + screen-wrap) — and Space fires an antibody
// projectile in the direction you're facing. A projectile that strikes a receptor calls back into
// the scene, which decides bind vs. bounce (specificity). The mouse still works in parallel.

export interface PilotTarget {
  x: number
  y: number
  pip: unknown
}

export interface PilotHooks {
  getTargets: () => PilotTarget[]
  onHit: (pip: unknown) => void
}

const ROT = 4.2 // rad/s
const ACC = 560 // px/s^2
const DRAG = 1.5 // velocity decay per second
const MAXV = 400
const FIRE_CD = 0.17
const PROJ_SPEED = 560
const PROJ_LIFE = 1.05
const HIT_R = 16

export class AsteroidsPilot {
  private scene: Phaser.Scene
  private bounds: { x: number; y: number; w: number; h: number }
  private color: number
  private hooks: PilotHooks
  ship: Phaser.GameObjects.Container
  private flame: Phaser.GameObjects.Graphics
  private x: number
  private y: number
  private angle = -Math.PI / 2 // start pointing up
  private vx = 0
  private vy = 0
  private cooldown = 0
  private projectiles: { s: Phaser.GameObjects.Image; vx: number; vy: number; life: number }[] = []
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys
  private wasd: Record<string, Phaser.Input.Keyboard.Key>
  private fireKey: Phaser.Input.Keyboard.Key
  enabled = true

  constructor(scene: Phaser.Scene, bounds: { x: number; y: number; w: number; h: number }, hooks: PilotHooks, color = PAL.antibody) {
    this.scene = scene
    this.bounds = bounds
    this.hooks = hooks
    this.color = color
    this.x = bounds.x + bounds.w / 2
    this.y = bounds.y + bounds.h / 2

    // ship: a triangle whose nose points along +x (angle 0)
    this.ship = scene.add.container(this.x, this.y).setDepth(38)
    const hull = scene.add.graphics()
    hull.fillStyle(color, 0.9).lineStyle(2, PAL.cream, 1)
    hull.beginPath()
    hull.moveTo(15, 0)
    hull.lineTo(-9, -9)
    hull.lineTo(-5, 0)
    hull.lineTo(-9, 9)
    hull.closePath()
    hull.fillPath()
    hull.strokePath()
    this.flame = scene.add.graphics()
    this.flame.fillStyle(PAL.warn, 1)
    this.flame.fillTriangle(-6, -5, -6, 5, -20, 0)
    this.flame.setVisible(false)
    this.ship.add([this.flame, hull])

    this.cursors = scene.input.keyboard!.createCursorKeys()
    this.wasd = scene.input.keyboard!.addKeys('W,A,S,D') as Record<string, Phaser.Input.Keyboard.Key>
    this.fireKey = scene.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE)
  }

  update(dtRaw: number): void {
    const dt = Math.min(dtRaw, 0.05) // guard against tab-stall jumps
    if (!this.enabled) {
      this.flame.setVisible(false)
      this.stepProjectiles(dt) // let in-flight shots finish even if control is locked
      return
    }

    const left = this.cursors.left.isDown || this.wasd.A.isDown
    const right = this.cursors.right.isDown || this.wasd.D.isDown
    const thrust = this.cursors.up.isDown || this.wasd.W.isDown
    if (left) this.angle -= ROT * dt
    if (right) this.angle += ROT * dt
    if (thrust) {
      this.vx += Math.cos(this.angle) * ACC * dt
      this.vy += Math.sin(this.angle) * ACC * dt
    }
    // drag + speed cap
    const decay = Math.max(0, 1 - DRAG * dt)
    this.vx *= decay
    this.vy *= decay
    const sp = Math.hypot(this.vx, this.vy)
    if (sp > MAXV) {
      this.vx = (this.vx / sp) * MAXV
      this.vy = (this.vy / sp) * MAXV
    }
    // integrate + wrap
    this.x += this.vx * dt
    this.y += this.vy * dt
    const b = this.bounds
    if (this.x < b.x - 12) this.x = b.x + b.w + 12
    if (this.x > b.x + b.w + 12) this.x = b.x - 12
    if (this.y < b.y - 12) this.y = b.y + b.h + 12
    if (this.y > b.y + b.h + 12) this.y = b.y - 12

    this.ship.setPosition(this.x, this.y).setRotation(this.angle)
    this.flame.setVisible(thrust && Phaser.Math.Between(0, 1) === 1)

    // fire
    this.cooldown -= dt
    if (this.fireKey.isDown && this.cooldown <= 0) {
      this.fire()
      this.cooldown = FIRE_CD
    }
    this.stepProjectiles(dt)
  }

  private fire(): void {
    const nx = Math.cos(this.angle)
    const ny = Math.sin(this.angle)
    const px = this.x + nx * 15
    const py = this.y + ny * 15
    const s = this.scene.add.image(px, py, 'antibody').setDisplaySize(18, 18).setTint(this.color).setDepth(37).setRotation(this.angle + Math.PI / 2)
    this.projectiles.push({ s, vx: nx * PROJ_SPEED + this.vx * 0.3, vy: ny * PROJ_SPEED + this.vy * 0.3, life: PROJ_LIFE })
  }

  private stepProjectiles(dt: number): void {
    const targets = this.hooks.getTargets()
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i]
      p.s.x += p.vx * dt
      p.s.y += p.vy * dt
      p.life -= dt
      // collision with nearest receptor
      let hit: PilotTarget | null = null
      let best = HIT_R
      for (const t of targets) {
        const d = Phaser.Math.Distance.Between(p.s.x, p.s.y, t.x, t.y)
        if (d < best) {
          best = d
          hit = t
        }
      }
      const b = this.bounds
      const out = p.s.x < b.x - 20 || p.s.x > b.x + b.w + 20 || p.s.y < b.y - 20 || p.s.y > b.y + b.h + 20
      if (hit) {
        this.hooks.onHit(hit.pip)
        p.s.destroy()
        this.projectiles.splice(i, 1)
      } else if (p.life <= 0 || out) {
        p.s.destroy()
        this.projectiles.splice(i, 1)
      }
    }
  }

  destroy(): void {
    this.ship.destroy()
    this.projectiles.forEach((p) => p.s.destroy())
    this.projectiles = []
  }
}
