// Sonidos sintetizados con Web Audio: no hay archivos de audio, todo se genera en el momento.

export type Sfx = 'click' | 'tick' | 'correct' | 'wrong' | 'whoosh' | 'streak' | 'open' | 'page' | 'finish' | 'hint' | 'drop'

let ctx: AudioContext | null = null
let master: GainNode | null = null
let enabled = true
let ambient: { stop: () => void } | null = null

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = 0.55
    master.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

export function setSfxEnabled(on: boolean) {
  enabled = on
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.2, glideTo?: number) {
  const a = audio()
  if (!a || !master) return
  const t = a.currentTime + start
  const osc = a.createOscillator()
  const g = a.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(g).connect(master)
  osc.start(t)
  osc.stop(t + dur + 0.05)
}

function noise(start: number, dur: number, from: number, to: number, vol = 0.12, q = 1.2) {
  const a = audio()
  if (!a || !master) return
  const t = a.currentTime + start
  const len = Math.floor(a.sampleRate * dur)
  const buf = a.createBuffer(1, len, a.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
  const src = a.createBufferSource()
  src.buffer = buf
  const filter = a.createBiquadFilter()
  filter.type = 'bandpass'
  filter.Q.value = q
  filter.frequency.setValueAtTime(from, t)
  filter.frequency.exponentialRampToValueAtTime(to, t + dur)
  const g = a.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.35)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(filter).connect(g).connect(master)
  src.start(t)
  src.stop(t + dur + 0.05)
}

// Notas (Hz)
const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, D5 = 587.33, A4 = 440, F5 = 698.46, B5 = 987.77

export function play(name: Sfx) {
  if (!enabled) return
  switch (name) {
    case 'click':
      tone(880, 0, 0.06, 'sine', 0.09)
      break
    case 'tick':
      tone(1400, 0, 0.03, 'triangle', 0.04)
      break
    case 'open':
      tone(520, 0, 0.09, 'sine', 0.1, 780)
      break
    case 'drop':
      tone(420, 0, 0.12, 'sine', 0.12, 220)
      break
    case 'correct':
      tone(C5, 0, 0.14, 'triangle', 0.18)
      tone(E5, 0.08, 0.14, 'triangle', 0.18)
      tone(G5, 0.16, 0.26, 'triangle', 0.2)
      break
    case 'wrong':
      tone(220, 0, 0.18, 'sawtooth', 0.07, 150)
      tone(165, 0.12, 0.26, 'sawtooth', 0.07, 110)
      break
    case 'hint':
      tone(D5, 0, 0.1, 'sine', 0.1)
      tone(A4, 0.09, 0.16, 'sine', 0.1)
      break
    case 'whoosh':
      noise(0, 0.55, 300, 2400, 0.08, 0.9)
      break
    case 'page':
      noise(0, 0.18, 2500, 5000, 0.05, 0.7)
      break
    case 'streak':
      ;[C5, E5, G5, C6].forEach((f, i) => tone(f, i * 0.07, 0.18, 'square', 0.06))
      tone(C6, 0.3, 0.4, 'triangle', 0.16)
      break
    case 'finish':
      ;[C5, E5, G5].forEach((f) => tone(f, 0, 0.9, 'triangle', 0.1))
      ;[F5, A4 * 2, C6].forEach((f) => tone(f, 0.45, 0.9, 'triangle', 0.08))
      tone(B5, 0.9, 0.2, 'sine', 0.06)
      tone(C6, 1.05, 0.8, 'sine', 0.1)
      break
  }
}

/** Ambiente de olas: ruido rosado filtrado con un vaivén lento. */
export function startOceanAmbient(): void {
  const a = audio()
  if (!a || !master || ambient) return
  const len = a.sampleRate * 4
  const buf = a.createBuffer(2, len, a.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let b0 = 0, b1 = 0, b2 = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      b0 = 0.99765 * b0 + w * 0.099046
      b1 = 0.963 * b1 + w * 0.2965164
      b2 = 0.57 * b2 + w * 1.0526913
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.11
    }
  }
  const src = a.createBufferSource()
  src.buffer = buf
  src.loop = true
  const lp = a.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 700
  const swell = a.createGain()
  swell.gain.value = 0.0
  const lfo = a.createOscillator()
  lfo.frequency.value = 0.11
  const lfoGain = a.createGain()
  lfoGain.gain.value = 0.09
  const base = a.createConstantSource()
  base.offset.value = 0.12
  lfo.connect(lfoGain).connect(swell.gain)
  base.connect(swell.gain)
  const out = a.createGain()
  out.gain.setValueAtTime(0.0001, a.currentTime)
  out.gain.exponentialRampToValueAtTime(1, a.currentTime + 2)
  src.connect(lp).connect(swell).connect(out).connect(master)
  src.start()
  lfo.start()
  base.start()
  ambient = {
    stop: () => {
      const now = a.currentTime
      out.gain.cancelScheduledValues(now)
      out.gain.setValueAtTime(out.gain.value, now)
      out.gain.exponentialRampToValueAtTime(0.0001, now + 1.2)
      setTimeout(() => {
        src.stop()
        lfo.stop()
        base.stop()
      }, 1400)
    },
  }
}

export function stopAmbient(): void {
  ambient?.stop()
  ambient = null
}
