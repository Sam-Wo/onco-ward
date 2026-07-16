// Original in-engine audio. Everything here is SYNTHESISED at runtime from Web Audio oscillators and
// noise - there are no sound files, so there is nothing to license and no copyright to infringe. It
// covers UI/game SFX plus a small generative ambient music bed. Browsers block audio until a user
// gesture, so call Audio.unlock() from the first pointer/key event.

type Mood = 'calm' | 'focus' | 'melancholy'
type Sfx =
  | 'click' | 'hover' | 'confirm' | 'back' | 'type'
  | 'bind' | 'lyse' | 'pulse' | 'fire' | 'hit' | 'alarm'
  | 'win' | 'lose' | 'unlock'

const MUTE_KEY = 'onco-ward:muted'

// Generative music beds. Each mood = a root pitch + a loop of chords (semitone offsets from the root)
// + the beat interval (ms) + how often a bell note sparkles (every Nth step). 'calm'/'focus' are the
// warm ward/minigame beds; 'melancholy' is the reflective ending - a slow minor lament with a
// descending A-G-F-E bass and the harmonic-minor leading tone (E major), sparse lonely bells.
type MoodCfg = { root: number; chords: number[][]; beat: number; bellEvery: number }
const MUSIC: Record<Mood, MoodCfg> = {
  calm: { root: 220, chords: [[0, 7, 12, 16], [-3, 4, 9, 12], [5, 12, 16, 19], [-5, 2, 7, 11]], beat: 3600, bellEvery: 2 },
  focus: { root: 196, chords: [[0, 3, 7, 12], [-2, 5, 10, 12], [3, 7, 10, 15], [-4, 3, 8, 12]], beat: 2600, bellEvery: 2 },
  melancholy: { root: 220, chords: [[0, 3, 7, 12], [-2, 2, 5, 10], [-4, 0, 3, 8], [-5, -1, 2, 7]], beat: 4200, bellEvery: 4 },
}

class AudioEngine {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private musicGain!: GainNode
  private sfxGain!: GainNode
  private _muted = false
  private musicTimer: number | null = null
  private mood: Mood | null = null
  private step = 0

  constructor() {
    try {
      this._muted = localStorage.getItem(MUTE_KEY) === '1'
    } catch {
      /* private mode */
    }
  }

  get muted(): boolean {
    return this._muted
  }

  // Lazily create/resume the context. Must follow a user gesture the first time.
  private ensure(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return this.ctx
    }
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const c = new Ctor()
      this.master = c.createGain()
      this.master.gain.value = this._muted ? 0 : 0.85
      this.master.connect(c.destination)
      this.musicGain = c.createGain()
      this.musicGain.gain.value = 0.42
      this.musicGain.connect(this.master)
      this.sfxGain = c.createGain()
      this.sfxGain.gain.value = 1
      this.sfxGain.connect(this.master)
      this.ctx = c
      return c
    } catch {
      return null
    }
  }

  unlock(): void {
    this.ensure()
  }

  setMuted(m: boolean): void {
    this._muted = m
    try {
      localStorage.setItem(MUTE_KEY, m ? '1' : '0')
    } catch {
      /* ignore */
    }
    if (this.master) this.master.gain.value = m ? 0 : 0.85
  }

  toggleMute(): boolean {
    this.setMuted(!this._muted)
    return this._muted
  }

  // ---- low-level voices ----
  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number): void {
    const c = this.ensure()
    if (!c) return
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = type
    const t = c.currentTime
    o.frequency.setValueAtTime(freq, t)
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(vol, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g)
    g.connect(this.sfxGain)
    o.start(t)
    o.stop(t + dur + 0.03)
  }

  private noise(dur: number, vol: number, filter: number): void {
    const c = this.ensure()
    if (!c) return
    const n = c.createBufferSource()
    const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    n.buffer = buf
    const bp = c.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = filter
    bp.Q.value = 0.7
    const g = c.createGain()
    const t = c.currentTime
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    n.connect(bp)
    bp.connect(g)
    g.connect(this.sfxGain)
    n.start(t)
    n.stop(t + dur + 0.03)
  }

  // ---- SFX ----
  sfx(name: Sfx): void {
    switch (name) {
      case 'click':
        this.tone(430, 0.06, 'square', 0.16, 640)
        break
      case 'hover':
        this.tone(680, 0.028, 'sine', 0.05)
        break
      case 'confirm':
        this.tone(523, 0.09, 'triangle', 0.18)
        this.tone(784, 0.13, 'triangle', 0.13)
        break
      case 'back':
        this.tone(420, 0.08, 'sine', 0.14, 260)
        break
      case 'type': // faint per-character blip for the typewriter - deliberately tiny & short
        this.tone(1180 + Math.random() * 90, 0.012, 'square', 0.02)
        break
      case 'bind': // antibody / ligand docks onto its target
        this.tone(880, 0.09, 'sine', 0.18, 1320)
        break
      case 'lyse': // a cell bursts
        this.noise(0.18, 0.22, 850)
        this.tone(210, 0.18, 'sawtooth', 0.1, 80)
        break
      case 'pulse': // chemo cell-cycle pulse
        this.tone(300, 0.1, 'square', 0.16, 300)
        break
      case 'fire': // CAR-T / radioligand shot
        this.tone(720, 0.05, 'sawtooth', 0.13, 380)
        break
      case 'hit':
        this.noise(0.06, 0.14, 1600)
        break
      case 'alarm': // toxicity / CRS warning
        this.tone(450, 0.14, 'square', 0.18)
        this.tone(415, 0.16, 'square', 0.18)
        break
      case 'win':
        ;[523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.26, 'triangle', 0.18), i * 110))
        break
      case 'lose':
        ;[420, 340, 268].forEach((f, i) => setTimeout(() => this.tone(f, 0.32, 'sine', 0.18, f * 0.8), i * 150))
        break
      case 'unlock':
        this.tone(660, 0.1, 'triangle', 0.16)
        this.tone(990, 0.17, 'triangle', 0.12)
        break
    }
  }

  // ---- generative ambient music: a slow chord bed with occasional gentle bell notes ----
  music(mood: Mood): void {
    if (this.mood === mood && this.musicTimer !== null) return
    this.stopMusic()
    this.mood = mood
    this.ensure()
    const { root, chords, beat, bellEvery } = MUSIC[mood]
    const play = () => {
      const chord = chords[this.step % chords.length]
      for (const semi of chord) this.pad(root * Math.pow(2, semi / 12), beat / 1000 + 0.6)
      if (this.step % bellEvery === 0) {
        const semi = chord[Math.floor(Math.random() * chord.length)] + 12
        this.bell(root * Math.pow(2, semi / 12), 1.4)
      }
      this.step++
    }
    play()
    this.musicTimer = window.setInterval(play, beat)
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer)
      this.musicTimer = null
    }
    this.mood = null
  }

  private pad(freq: number, dur: number): void {
    const c = this.ensure()
    if (!c) return
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = 'sine'
    o.frequency.value = freq
    const t = c.currentTime
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(0.1, t + 0.9)
    g.gain.linearRampToValueAtTime(0.0001, t + dur)
    o.connect(g)
    g.connect(this.musicGain)
    o.start(t)
    o.stop(t + dur + 0.1)
  }

  private bell(freq: number, dur: number): void {
    const c = this.ensure()
    if (!c) return
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = 'triangle'
    o.frequency.value = freq
    const t = c.currentTime
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(0.09, t + 0.03)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g)
    g.connect(this.musicGain)
    o.start(t)
    o.stop(t + dur + 0.1)
  }
}

export const Audio = new AudioEngine()
