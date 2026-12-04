// Meme-style sound effects, synthesized with the Web Audio API: no audio files, no licences.
// Every sound is a few oscillators or a noise burst with an envelope.

export type SoundName = 'boom' | 'ding' | 'dun' | 'faaah' | 'scratch' | 'siren' | 'trombone' | 'airhorn' | 'alarm' | 'rewind'

let ctx: AudioContext | null = null
let master: GainNode | null = null

/** Call from a click or key handler: browsers only allow audio after a user gesture. */
export function unlockAudio() {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    ctx = new Ctor()
    master = ctx.createGain()
    master.gain.value = 0.35
    master.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') void ctx.resume()
}

function tone(type: OscillatorType, from: number, to: number, start: number, length: number, peak = 0.6, target: AudioNode = master!) {
  const c = ctx!, o = c.createOscillator(), g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(from, start)
  if (to !== from) o.frequency.exponentialRampToValueAtTime(to, start + length)
  g.gain.setValueAtTime(0.0001, start)
  g.gain.exponentialRampToValueAtTime(peak, start + 0.015)
  g.gain.exponentialRampToValueAtTime(0.0001, start + length)
  o.connect(g).connect(target)
  o.start(start); o.stop(start + length + 0.05)
  return o
}

function noise(start: number, length: number) {
  const c = ctx!, buffer = c.createBuffer(1, Math.ceil(c.sampleRate * length), c.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const src = c.createBufferSource()
  src.buffer = buffer
  src.start(start)
  return src
}

function filter(type: BiquadFilterType, frequency: number, q = 1) {
  const f = ctx!.createBiquadFilter()
  f.type = type; f.frequency.value = frequency; f.Q.value = q
  f.connect(master!)
  return f
}

/** Adds a wobble to an oscillator, like a voice or a trombone. */
function vibrato(o: OscillatorNode, start: number, rate: number, depth: number) {
  const lfo = ctx!.createOscillator(), amount = ctx!.createGain()
  lfo.frequency.value = rate; amount.gain.value = depth
  lfo.connect(amount).connect(o.frequency)
  lfo.start(start); lfo.stop(start + 2)
}

const SOUNDS: Record<SoundName, (t: number) => void> = {
  // Deep bass hit with a click on top.
  boom: t => {
    tone('sine', 120, 38, t, 1.1, 1)
    tone('triangle', 240, 60, t, 0.25, 0.4)
    const n = noise(t, 0.08), g = ctx!.createGain()
    g.gain.value = 0.3; n.connect(g).connect(filter('lowpass', 900))
  },
  // Two bright partials: "correct answer".
  ding: t => { tone('sine', 1318, 1318, t, 0.9, 0.5); tone('sine', 1976, 1976, t, 0.6, 0.25) },
  // Dramatic "dun dun duuun".
  dun: t => {
    const f = filter('lowpass', 1400)
    tone('sawtooth', 294, 294, t, 0.2, 0.45, f)
    tone('sawtooth', 294, 294, t + 0.25, 0.2, 0.45, f)
    tone('sawtooth', 233, 220, t + 0.5, 1.3, 0.5, f)
    tone('sawtooth', 117, 110, t + 0.5, 1.3, 0.35, f)
  },
  // A falling, wobbly, vocal-ish wail.
  faaah: t => {
    const f = filter('bandpass', 900, 1.2)
    const o = tone('sawtooth', 560, 170, t, 1.25, 0.9, f)
    vibrato(o, t, 6, 14)
    tone('sawtooth', 280, 85, t, 1.25, 0.3, f)
  },
  // Record scratch: filtered noise swept back and forth.
  scratch: t => {
    const f = ctx!.createBiquadFilter(), g = ctx!.createGain()
    f.type = 'bandpass'; f.Q.value = 4
    f.frequency.setValueAtTime(3200, t)
    f.frequency.exponentialRampToValueAtTime(500, t + 0.14)
    f.frequency.exponentialRampToValueAtTime(2600, t + 0.32)
    g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.38)
    noise(t, 0.4).connect(f).connect(g).connect(master!)
  },
  // Short "wee-woo".
  siren: t => { for (let i = 0; i < 2; i++) { tone('triangle', 720, 1050, t + i * 0.4, 0.2, 0.35); tone('triangle', 1050, 720, t + i * 0.4 + 0.2, 0.2, 0.35) } },
  // "Wah wah wah waaah".
  trombone: t => {
    const f = filter('lowpass', 1100)
    ;[392, 370, 349].forEach((hz, i) => tone('sawtooth', hz, hz * 0.98, t + i * 0.38, 0.34, 0.45, f))
    vibrato(tone('sawtooth', 330, 318, t + 1.14, 1.1, 0.45, f), t + 1.14, 5, 9)
  },
  // Three air-horn blasts: short, short, long.
  airhorn: t => {
    ;[[0, 0.16], [0.22, 0.16], [0.44, 0.7]].forEach(([at, len]) => {
      const f = filter('lowpass', 2600)
      for (const hz of [466, 470, 462]) tone('sawtooth', hz, hz, t + at, len, 0.25, f)
      tone('square', 233, 233, t + at, len, 0.12, f)
    })
  },
  // Alarm sting: dissonant stab then a siren.
  alarm: t => {
    const f = filter('lowpass', 2200)
    for (const hz of [220, 233, 330]) tone('sawtooth', hz, hz, t, 0.7, 0.3, f)
    SOUNDS.siren(t + 0.55)
  },
  // Tape rewind: "here we go again".
  rewind: t => {
    const f = filter('bandpass', 1200, 0.8)
    const o = tone('sawtooth', 140, 1800, t, 0.6, 0.5, f)
    vibrato(o, t, 22, 60)
  },
}

export function play(name: SoundName) {
  if (!ctx || !master || ctx.state !== 'running') return
  SOUNDS[name](ctx.currentTime + 0.02)
}
