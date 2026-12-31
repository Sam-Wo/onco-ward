// Original in-engine audio. Everything here is SYNTHESISED at runtime from Web Audio oscillators and
// noise - there are no sound files, so there is nothing to license and no copyright to infringe. It
// covers UI/game SFX plus a small generative ambient music bed. Browsers block audio until a user
// gesture, so call Audio.unlock() from the first pointer/key event.

type Mood = 'calm' | 'focus' | 'melancholy' | 'urgent'
type Sfx =
  | 'click' | 'hover' | 'confirm' | 'back' | 'type' | 'step'
  | 'bind' | 'lyse' | 'pulse' | 'fire' | 'hit' | 'alarm'
  | 'win' | 'lose' | 'unlock'

// Music and SFX mute independently (testers asked to silence one without the other). Legacy single-mute
// key is honoured on first read so anyone who muted before the split stays muted.
const MUSIC_MUTE_KEY = 'onco-ward:music-muted'
const SFX_MUTE_KEY = 'onco-ward:sfx-muted'
const LEGACY_MUTE_KEY = 'onco-ward:muted'

// Generative music beds. Each mood = a root pitch + a loop of chords (semitone offsets from the root)
// + the beat interval (ms) + how often a bell note sparkles (every Nth step). 'calm'/'focus' are the
// warm ward/minigame beds; 'melancholy' is the reflective ending - a slow minor lament with a
// descending A-G-F-E bass and the harmonic-minor leading tone (E major), sparse lonely bells.
type MoodCfg = { root: number; chords: number[][]; beat: number; bellEvery: number; pulse?: boolean }
const MUSIC: Record<Mood, MoodCfg> = {
  calm: { root: 220, chords: [[0, 7, 12, 16], [-3, 4, 9, 12], [5, 12, 16, 19], [-5, 2, 7, 11]], beat: 3600, bellEvery: 2 },
  focus: { root: 196, chords: [[0, 3, 7, 12], [-2, 5, 10, 12], [3, 7, 10, 15], [-4, 3, 8, 12]], beat: 2600, bellEvery: 2 },
  melancholy: { root: 220, chords: [[0, 3, 7, 12], [-2, 2, 5, 10], [-4, 0, 3, 8], [-5, -1, 2, 7]], beat: 4200, bellEvery: 4 },
  // 'urgent' - the sepsis emergency: a fast, tense minor bed (half-diminished colours, a semitone grind)
  // over a driving double-thump HEARTBEAT on every beat. Short beat = pressure; pulse: true adds the heart.
  urgent: { root: 165, chords: [[0, 3, 6, 10], [0, 3, 7, 10], [-1, 2, 5, 8], [0, 3, 6, 11]], beat: 1250, bellEvery: 999, pulse: true },
}

// ---- "The theme": an original solo-piano leitmotif for the peak emotional beats (finale roster, the
// relapse reveal, the family cutscene). Not ambient wallpaper - an actual 8-bar melody in A minor that
// rises to a single reach (F5, bar 6) and settles home to A4 (bar 8), so it reads as a THEME the player
// recognises when it recurs. Played on the felt-piano voice below, over a soft broken-chord accompaniment.
// All synthesised, like everything here - nothing sampled, nothing to license. See Audio.theme().
// melody entries: [beatFromStart, midi, durationInBeats, velocity]. 8 bars x 4 beats = 32 beats.
const THEME_MEL: Array<[number, number, number, number]> = [
  [1, 64, 1, 0.5], [2, 69, 1, 0.5], [3, 72, 1, 0.5], // bar1 Am: E4 A4 C5 (rise)
  [4, 74, 2, 0.52], [6, 72, 2, 0.46], // bar2 F : D5(susp) -> C5
  [8, 76, 1, 0.5], [9, 74, 1, 0.48], [10, 72, 2, 0.48], // bar3 C : E5 D5 C5 (fall)
  [12, 71, 1, 0.46], [13, 74, 1, 0.48], [14, 71, 2, 0.44], // bar4 G : B4 D5 B4
  [16, 72, 1, 0.48], [17, 71, 1, 0.46], [18, 69, 2, 0.46], // bar5 Am: C5 B4 A4
  [20, 69, 1, 0.48], [21, 72, 1, 0.5], [22, 77, 2, 0.56], // bar6 F : A4 C5 F5 (climax)
  [24, 76, 2, 0.5], [26, 74, 2, 0.48], // bar7 C->G: E5 D5
  [28, 72, 2, 0.46], [30, 69, 3, 0.44], // bar8 Am: C5 -> A4 (home)
]
// one chord per bar: [rootMidi, [triadMidi...]]. bar 7 (index 6) is split C then G in scheduleTheme,
// so THEME_BARS[6] is a placeholder and never read.
const THEME_BARS: Array<[number, number[]]> = [
  [45, [57, 60, 64]], [41, [53, 57, 60]], [48, [60, 64, 67]], [43, [55, 59, 62]],
  [45, [57, 60, 64]], [41, [53, 57, 60]], [48, [60, 64, 67]], [45, [57, 60, 64]],
]

class AudioEngine {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private musicBus!: GainNode // mute-only gate for all music (generative bed + piano); nothing else touches it
  private sfxBus!: GainNode // mute-only gate for all SFX
  private musicGain!: GainNode
  private sfxGain!: GainNode
  private _musicMuted = false
  private _sfxMuted = false
  private musicTimer: number | null = null
  private mood: Mood | null = null
  private step = 0
  // theme (leitmotif) voices + a small reverb send used only by the piano
  private themeGain!: GainNode
  private reverb!: ConvolverNode
  private reverbGain!: GainNode
  private themeTimer: number | null = null
  private themeRearm: (() => void) | null = null // re-arms a looping theme after the page comes back
  private themeToken = 0
  private pageHidden = false // tab/app backgrounded: the context is suspended and nothing new is scheduled

  constructor() {
    try {
      const legacy = localStorage.getItem(LEGACY_MUTE_KEY) === '1'
      const music = localStorage.getItem(MUSIC_MUTE_KEY)
      const sfx = localStorage.getItem(SFX_MUTE_KEY)
      this._musicMuted = music === '1' || (music === null && legacy)
      this._sfxMuted = sfx === '1' || (sfx === null && legacy)
    } catch {
      /* private mode */
    }
    if (typeof document !== 'undefined') this.hookPage()
  }

  // Page-level hooks. (1) Older iOS Safari only unlocks Web Audio inside a touchend/click handler AND
  // only once a sound has actually started there, so the first such gesture anywhere on the page creates
  // the context and plays one silent sample; the listeners drop off once it's running. (2) Backgrounding
  // the tab/app suspends the context (no music bleeding from a pocketed phone) and resumes it on return.
  private hookPage(): void {
    const kick = (): void => {
      const c = this.ensure()
      if (!c) return
      try {
        const src = c.createBufferSource()
        src.buffer = c.createBuffer(1, 1, 22050)
        src.connect(c.destination)
        src.start(0)
      } catch {
        /* ignore */
      }
      if (c.state === 'running') {
        document.removeEventListener('touchend', kick)
        document.removeEventListener('click', kick)
      }
    }
    document.addEventListener('touchend', kick, { passive: true })
    document.addEventListener('click', kick)
    document.addEventListener('visibilitychange', () => {
      this.pageHidden = document.hidden
      if (!this.ctx) return
      if (this.pageHidden) {
        // the audio clock freezes while suspended, so a wall-clock loop timer would drift - park it
        if (this.themeTimer !== null) clearTimeout(this.themeTimer)
        this.themeTimer = null
        void this.ctx.suspend()
      } else {
        void this.ctx.resume()
        this.themeRearm?.()
      }
    })
  }

  get musicMuted(): boolean {
    return this._musicMuted
  }

  get sfxMuted(): boolean {
    return this._sfxMuted
  }

  // Lazily create/resume the context. Must follow a user gesture the first time.
  private ensure(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.pageHidden) void this.ctx.resume()
      return this.ctx
    }
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const c = new Ctor()
      this.master = c.createGain()
      this.master.gain.value = 0.85
      this.master.connect(c.destination)
      // Two mute-only buses between the content gains and master. Music mute and SFX mute flip these
      // (and only these), so they never fight the dynamic level ramps on musicGain / themeGain.
      this.musicBus = c.createGain()
      this.musicBus.gain.value = this._musicMuted ? 0 : 1
      this.musicBus.connect(this.master)
      this.sfxBus = c.createGain()
      this.sfxBus.gain.value = this._sfxMuted ? 0 : 1
      this.sfxBus.connect(this.master)
      this.musicGain = c.createGain()
      this.musicGain.gain.value = 0.42
      this.musicGain.connect(this.musicBus)
      this.sfxGain = c.createGain()
      this.sfxGain.gain.value = 1
      this.sfxGain.connect(this.sfxBus)
      // Piano theme: one choke gain (mutes dry AND its reverb tail together) → music bus, plus a wet
      // send through a synthetic hall impulse for intimacy. Piano notes feed themeGain only.
      this.themeGain = c.createGain()
      this.themeGain.gain.value = 0.7
      this.themeGain.connect(this.musicBus)
      this.reverb = c.createConvolver()
      this.reverb.buffer = this.makeIR(c, 2.8, 2.6)
      this.reverbGain = c.createGain()
      this.reverbGain.gain.value = 0.32
      this.themeGain.connect(this.reverb)
      this.reverb.connect(this.reverbGain)
      this.reverbGain.connect(this.musicBus)
      this.ctx = c
      return c
    } catch {
      return null
    }
  }

  unlock(): void {
    this.ensure()
  }

  setMusicMuted(m: boolean): void {
    this._musicMuted = m
    try {
      localStorage.setItem(MUSIC_MUTE_KEY, m ? '1' : '0')
    } catch {
      /* ignore */
    }
    if (this.musicBus) this.musicBus.gain.value = m ? 0 : 1
  }

  setSfxMuted(m: boolean): void {
    this._sfxMuted = m
    try {
      localStorage.setItem(SFX_MUTE_KEY, m ? '1' : '0')
    } catch {
      /* ignore */
    }
    if (this.sfxBus) this.sfxBus.gain.value = m ? 0 : 1
  }

  toggleMusic(): boolean {
    this.setMusicMuted(!this._musicMuted)
    return this._musicMuted
  }

  toggleSfx(): boolean {
    this.setSfxMuted(!this._sfxMuted)
    return this._sfxMuted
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
      case 'step': // soft cushioned footfall on hospital vinyl/wood - low, warm, unobtrusive
        this.tone(135 + Math.random() * 18, 0.035, 'sine', 0.038, 78)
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
    this.stopTheme() // any scene that sets an ambient mood also releases a lingering leitmotif
    if (this.mood === mood && this.musicTimer !== null) return
    this.stopMusic()
    this.mood = mood
    this.ensure()
    const { root, chords, beat, bellEvery, pulse } = MUSIC[mood]
    const play = () => {
      if (this.pageHidden) return // backgrounded: don't pile notes up against a frozen clock
      const chord = chords[this.step % chords.length]
      // urgent pads are short, tense stabs (fast attack, no long swell); the rest keep the slow swell
      for (const semi of chord) this.pad(root * Math.pow(2, semi / 12), beat / 1000 + 0.6, pulse)
      if (pulse) this.heartbeat()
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

  private pad(freq: number, dur: number, stab = false): void {
    const c = this.ensure()
    if (!c) return
    const o = c.createOscillator()
    const g = c.createGain()
    // urgent 'stab' voice = a tense sawtooth with a fast attack + quick decay (pressure); else a soft sine swell
    o.type = stab ? 'sawtooth' : 'sine'
    o.frequency.value = freq
    const t = c.currentTime
    g.gain.setValueAtTime(0.0001, t)
    if (stab) {
      g.gain.linearRampToValueAtTime(0.075, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(dur, 0.9))
    } else {
      g.gain.linearRampToValueAtTime(0.1, t + 0.9)
      g.gain.linearRampToValueAtTime(0.0001, t + dur)
    }
    o.connect(g)
    g.connect(this.musicGain)
    o.start(t)
    o.stop(t + dur + 0.1)
  }

  // A driving double-thump heartbeat (lub-dub) on the urgent bed - low sine thumps into musicGain.
  private heartbeat(): void {
    const c = this.ctx
    if (!c) return
    const thump = (at: number, f: number, v: number): void => {
      const o = c.createOscillator()
      const g = c.createGain()
      o.type = 'sine'
      o.frequency.setValueAtTime(f, at)
      o.frequency.exponentialRampToValueAtTime(f * 0.6, at + 0.14)
      g.gain.setValueAtTime(0.0001, at)
      g.gain.linearRampToValueAtTime(v, at + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.18)
      o.connect(g)
      g.connect(this.musicGain)
      o.start(at)
      o.stop(at + 0.22)
    }
    const t = c.currentTime
    thump(t, 92, 0.22) // lub
    thump(t + 0.2, 74, 0.15) // dub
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

  // ---- the piano leitmotif (see THEME_MEL / Audio.theme) ----
  private mtof(m: number): number {
    return 440 * Math.pow(2, (m - 69) / 12)
  }

  // exponentially-decaying noise = a cheap, warm synthetic hall impulse for the piano's reverb send
  private makeIR(c: AudioContext, sec: number, decay: number): AudioBuffer {
    const len = Math.max(1, Math.floor(c.sampleRate * sec))
    const b = c.createBuffer(2, len, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch)
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay)
    }
    return b
  }

  // a single felt-piano note: struck partials (higher ones decay faster) + a soft hammer transient +
  // a long lowpass-closing ring. Feeds themeGain only, so stopTheme() can choke dry + reverb together.
  private pianoNote(freq: number, t: number, dur: number, vel: number): void {
    const c = this.ctx
    if (!c) return
    const ng = c.createGain()
    ng.gain.value = 1
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(4300, t)
    lp.frequency.exponentialRampToValueAtTime(1300, t + Math.min(dur, 1.6))
    ng.connect(lp)
    lp.connect(this.themeGain)
    const parts: Array<[number, number, number]> = [
      [1, 1, dur], [2, 0.5, dur * 0.55], [3, 0.28, dur * 0.4], [4, 0.12, dur * 0.28], [6, 0.05, dur * 0.18],
    ]
    for (const [h, g, dec] of parts) {
      const o = c.createOscillator()
      o.type = 'sine'
      o.frequency.value = freq * h * (1 + h * h * 0.00022) // slight inharmonicity = real-string shimmer
      const eg = c.createGain()
      const d = Math.max(0.08, dec)
      eg.gain.setValueAtTime(0.0001, t)
      eg.gain.linearRampToValueAtTime(vel * g, t + 0.005)
      eg.gain.exponentialRampToValueAtTime(0.0001, t + d)
      o.connect(eg)
      eg.connect(ng)
      o.start(t)
      o.stop(t + d + 0.06)
    }
    // hammer transient
    const nlen = Math.max(1, Math.floor(c.sampleRate * 0.03))
    const nbuf = c.createBuffer(1, nlen, c.sampleRate)
    const nd = nbuf.getChannelData(0)
    for (let i = 0; i < nlen; i++) nd[i] = (Math.random() * 2 - 1) * (1 - i / nlen)
    const nb = c.createBufferSource()
    nb.buffer = nbuf
    const hp = c.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 1900
    const hg = c.createGain()
    hg.gain.value = vel * 0.05
    nb.connect(hp)
    hp.connect(hg)
    hg.connect(this.themeGain)
    nb.start(t)
    nb.stop(t + 0.05)
  }

  private themeChord(start: number, beat: number, b: number, root: number, triad: number[], durB: number): void {
    this.pianoNote(this.mtof(root), start + b * beat, durB * beat, 0.22)
    for (const n of triad) this.pianoNote(this.mtof(n), start + b * beat, durB * beat, 0.1)
    this.pianoNote(this.mtof(triad[2]), start + (b + 2) * beat, beat, 0.12) // gentle mid pulse on beat 3
  }

  private scheduleTheme(start: number, beat: number): void {
    for (const [b, m, d, v] of THEME_MEL) this.pianoNote(this.mtof(m), start + b * beat, d * beat * 0.98, v)
    for (let i = 0; i < 8; i++) {
      if (i === 6) {
        this.themeChord(start, beat, 24, 48, [60, 64, 67], 2) // C
        this.themeChord(start, beat, 26, 43, [55, 59, 62], 2) // G
      } else {
        const [root, triad] = THEME_BARS[i]
        this.themeChord(start, beat, i * 4, root, triad, 4)
      }
    }
  }

  // Play the leitmotif. Ducks the ambient bed to silence underneath it (that restraint is the point).
  // Loops by default; call stopTheme() when the beat ends (or just start a mood - music() releases it).
  theme(opts?: { loop?: boolean; bpm?: number }): void {
    const c = this.ensure()
    if (!c) return
    this.stopMusic()
    if (this.themeTimer !== null) {
      clearTimeout(this.themeTimer)
      this.themeTimer = null
    }
    const tok = ++this.themeToken
    const bpm = opts?.bpm ?? 66
    const loop = opts?.loop ?? true
    const beat = 60 / bpm
    this.themeGain.gain.cancelScheduledValues(c.currentTime)
    this.themeGain.gain.setValueAtTime(0.7, c.currentTime)
    this.scheduleTheme(c.currentTime + 0.12, beat)
    this.themeRearm = null
    if (loop) {
      const period = 32 * beat + 2.4
      let next = c.currentTime + 0.12 + period // audio-clock start of the next loop
      // Wake ~1 s before the next loop is due, measured on the AUDIO clock (it stops while the page is
      // hidden), so a hide/return can never put two loops out of step or leave a long silence.
      const arm = (): void => {
        if (!this.ctx) return
        this.themeTimer = window.setTimeout(rearm, Math.max(0, (next - this.ctx.currentTime - 1) * 1000))
      }
      const rearm = (): void => {
        this.themeTimer = null
        if (tok !== this.themeToken || !this.ctx || this.pageHidden) return // hidden: themeRearm resumes it
        this.scheduleTheme(Math.max(next, this.ctx.currentTime + 0.05), beat)
        next += period
        arm()
      }
      this.themeRearm = () => {
        if (tok === this.themeToken && this.themeTimer === null) arm()
      }
      arm()
    }
  }

  // Choke the theme (and its reverb tail) to silence and stop looping. Already-scheduled notes play out
  // into the muted gain, so it fades cleanly; the next theme()/music() resets the level.
  stopTheme(): void {
    this.themeToken++
    this.themeRearm = null
    if (this.themeTimer !== null) {
      clearTimeout(this.themeTimer)
      this.themeTimer = null
    }
    if (this.themeGain && this.ctx) {
      const now = this.ctx.currentTime
      this.themeGain.gain.cancelScheduledValues(now)
      this.themeGain.gain.setValueAtTime(this.themeGain.gain.value, now)
      this.themeGain.gain.linearRampToValueAtTime(0.0001, now + 0.28)
    }
  }
}

export const Audio = new AudioEngine()
