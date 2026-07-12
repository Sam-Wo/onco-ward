import Phaser from 'phaser'
import { PAL } from '../config'

// Asteroids-style keyboard pilot, shared by the treatment minigames. You fly a small vessel —
// ◄ ► rotate, ▲ thrust (with inertia + drag + screen-wrap). Two modes:
//   'shoot' — Space fires an antibody projectile in the facing direction (a projectile that strikes
//             a receptor calls back to the scene, which decides bind vs. bounce).
//   'dock'  — no projectiles; you nose the antibody GENTLY onto a receptor to bind it (lunar-lander
//             docking). Approach too fast and you bounce off — an antibody binds, it doesn't ram.
// Either way the scene's onHit(pip) decides bind vs. no-fit (specificity). The mouse works in parallel.

export interface PilotTarget {
  x: number
  y: number
  pip: unknown
}

export interface PilotHooks {
  getTargets: () => PilotTarget[]
  onHit: (pip: unknown) => boolean // returns true if it bound (dock mode then respawns a fresh antibody)
}

export type PilotMode = 'shoot' | 'dock'

const ROT = 4.2 // rad/s
const ACC = 560 // px/s^2
const DRAG = 1.5 // velocity decay per second
const MAXV = 400
const FIRE_CD = 0.17
const PROJ_SPEED = 560
const PROJ_LIFE = 1.05
const HIT_R = 16
// docking
const DOCK_R = 24 // nose-to-receptor distance that counts as contact
const DOCK_MAXV = 150 // must be slower than this to bind; faster = bounce
const DOCK_CD = 0.35 // s between docking attempts

export class AsteroidsPilot {
  private scene: Phaser.Scene
  private bounds: { x: number; y: number; w: number; h: number }
  private color: number
  private hooks: PilotHooks
  ship: Phaser.GameObjects.Container
  private x: number
  private y: number
  private angle = -Math.PI / 2 // start pointing up
  private vx = 0
  private vy = 0
  private cooldown = 0
  private wakeCd = 0
  private projectiles: { s: Phaser.GameObjects.Image; vx: number; vy: number; life: number }[] = []
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys
  private wasd: Record<string, Phaser.Input.Keyboard.Key>
  private fireKey: Phaser.Input.Keyboard.Key
  private mode: PilotMode
  private dockCd = 0
  enabled = true

  constructor(scene: Phaser.Scene, bounds: { x: number; y: number; w: number; h: number }, hooks: PilotHooks, color = PAL.antibody, mode: PilotMode = 'shoot') {
    this.scene = scene
    this.bounds = bounds
    this.hooks = hooks
    this.color = color
    this.mode = mode
    this.x = bounds.x + bounds.w / 2
    this.y = bounds.y + bounds.h / 2

    // ship: the antibody itself — a Y whose two Fab paratopes lead (+x), Fc stem trailing
    this.ship = scene.add.container(this.x, this.y).setDepth(38)
    const hull = scene.add.graphics()
    hull.lineStyle(4, color, 1)
    hull.beginPath()
    hull.moveTo(-13, 0)
    hull.lineTo(-1, 0) // Fc stem
    hull.moveTo(-1, 0)
    hull.lineTo(13, -9) // Fab arm (upper)
    hull.moveTo(-1, 0)
    hull.lineTo(13, 9) // Fab arm (lower)
    hull.strokePath()
    hull.fillStyle(PAL.cream, 1).fillCircle(13, -9, 3).fillCircle(13, 9, 3) // paratope tips
    hull.fillStyle(color, 1).fillCircle(-13, 0, 3.5) // Fc base
    this.ship.add([hull])

    this.cursors = scene.input.keyboard!.createCursorKeys()
    this.wasd = scene.input.keyboard!.addKeys('W,A,S,D') as Record<string, Phaser.Input.Keyboard.Key>
    this.fireKey = scene.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE)
  }

  update(dtRaw: number): void {
    const dt = Math.min(dtRaw, 0.05) // guard against tab-stall jumps
    if (!this.enabled) {
      if (this.mode === 'shoot') this.stepProjectiles(dt) // let in-flight shots finish even if control is locked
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
    this.emitWake(dt, sp)

    if (this.mode === 'shoot') {
      this.cooldown -= dt
      if (this.fireKey.isDown && this.cooldown <= 0) {
        this.fire()
        this.cooldown = FIRE_CD
      }
      this.stepProjectiles(dt)
    } else {
      this.tryDock(dt)
    }
  }

  // Dock: nose the antibody gently onto a receptor. Slow enough → bind (scene decides fit); too fast → bounce.
  private tryDock(dt: number): void {
    this.dockCd -= dt
    if (this.dockCd > 0) return
    const nx = this.x + Math.cos(this.angle) * 15
    const ny = this.y + Math.sin(this.angle) * 15
    let hit: PilotTarget | null = null
    let best = DOCK_R
    for (const t of this.hooks.getTargets()) {
      const d = Phaser.Math.Distance.Between(nx, ny, t.x, t.y)
      if (d < best) {
        best = d
        hit = t
      }
    }
    if (!hit) return
    const speed = Math.hypot(this.vx, this.vy)
    this.dockCd = DOCK_CD
    if (speed <= DOCK_MAXV) {
      const bound = this.hooks.onHit(hit.pip) // gentle contact → scene binds (fit) or reports no-fit (decoy)
      if (bound) {
        this.dockFlash(nx, ny, PAL.good)
        this.respawn() // this antibody is deposited on the cell → a fresh one appears to pilot
      } else {
        this.vx *= -0.4 // no fit — soft recoil, keep piloting the same antibody
        this.vy *= -0.4
        this.dockFlash(nx, ny, PAL.warn)
      }
    } else {
      // rammed too hard — bounce away, no bind
      const a = Phaser.Math.Angle.Between(hit.x, hit.y, this.x, this.y)
      this.vx = Math.cos(a) * speed * 0.6
      this.vy = Math.sin(a) * speed * 0.6
      this.dockFlash(nx, ny, PAL.bad)
    }
  }

  // A bound antibody stays on the cell; a fresh one materialises in the middle for the player to fly.
  private respawn(): void {
    this.x = this.bounds.x + this.bounds.w / 2
    this.y = this.bounds.y + this.bounds.h / 2
    this.vx = 0
    this.vy = 0
    this.angle = -Math.PI / 2
    this.ship.setPosition(this.x, this.y).setRotation(this.angle)
    this.scene.tweens.add({ targets: this.ship, scale: { from: 0.3, to: 1 }, duration: 240, ease: 'Back.out' })
  }

  // A soft fluid wake behind the antibody to read movement (no jet).
  private emitWake(dt: number, sp: number): void {
    this.wakeCd -= dt
    if (sp < 40 || this.wakeCd > 0) return
    this.wakeCd = 0.07
    const tx = this.x - Math.cos(this.angle) * 12
    const ty = this.y - Math.sin(this.angle) * 12
    const w = this.scene.add.circle(tx, ty, 3, this.color, 0.4).setDepth(37)
    this.scene.tweens.add({ targets: w, scale: 2.2, alpha: 0, duration: 420, onComplete: () => w.destroy() })
  }

  private dockFlash(x: number, y: number, color: number): void {
    const ring = this.scene.add.circle(x, y, 6).setStrokeStyle(2, color, 0.9).setDepth(39)
    this.scene.tweens.add({ targets: ring, radius: 20, alpha: 0, duration: 260, onComplete: () => ring.destroy() })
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
