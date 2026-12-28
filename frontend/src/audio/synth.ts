/** Turns the track into sound, once. Plain arithmetic: far quicker than the browser's own sound parts. */
import { LOOP_STEPS, STEPS, TUNE_BPM, tune, type Part } from './tune'

/** Half the usual rate: plenty for a phone's speaker, and half the work. */
export const RATE = 22_050
const STEP = 60 / TUNE_BPM / 4
const ATTACK = 0.003

type Wave = (cycles: number) => number
const sine: Wave = (c) => Math.sin(2 * Math.PI * c)
const saw: Wave = (c) => 2 * (c % 1) - 1
const square: Wave = (c) => (c % 1 < 0.5 ? 1 : -1)
/** Two saws slightly out of tune: the wide club synth. */
const wide: Wave = (c) => (saw(c) + saw(c * 1.008)) / 2
const hiss: Wave = () => Math.random() * 2 - 1

interface Voice {
  wave: Wave
  volume: number
  seconds: number
  /** Cut everything above this many hertz. `opens` adds more at the start of the note, which gives the techno "wow". */
  below?: number
  opens?: number
  /** Cut everything below this many hertz. */
  above?: number
  /** Repeat it twice, three sixteenths apart, quieter each time. */
  echo?: number
}
const VOICES: Record<Part, Voice> = {
  lead: { wave: wide, volume: 0.42, seconds: 0.32, below: 700, opens: 4200, echo: 0.38 },
  arp: { wave: square, volume: 0.15, seconds: 0.13, below: 1500, opens: 2500, echo: 0.3 },
  stab: { wave: wide, volume: 0.13, seconds: 0.24, below: 900, opens: 2600 },
  bass: { wave: saw, volume: 0.5, seconds: 0.17, below: 380, opens: 900 },
  kick: { wave: sine, volume: 0.95, seconds: 0.26 },
  clap: { wave: hiss, volume: 0.42, seconds: 0.16, above: 900, below: 3200 },
  snare: { wave: hiss, volume: 0.26, seconds: 0.11, above: 500, below: 4500 },
  hat: { wave: hiss, volume: 0.05, seconds: 0.035, above: 7500 },
  open: { wave: hiss, volume: 0.13, seconds: 0.14, above: 6500 },
}
const DRUMS = new Set<Part>(['kick', 'clap', 'snare', 'hat', 'open'])

/** How far a simple filter moves towards each new sample. */
const pull = (hertz: number) => 1 - Math.exp((-2 * Math.PI * hertz) / RATE)

function draw(part: Part, pitch: number): Float32Array {
  const { wave, volume, seconds, below, opens = 0, above } = VOICES[part]
  const sound = new Float32Array(Math.round(seconds * RATE))
  const frequency = 440 * 2 ** ((pitch - 69) / 12)
  const high = above ? pull(above) : 0
  let cycles = 0
  let smooth = 0
  let slow = 0
  for (let i = 0; i < sound.length; i++) {
    const t = i / RATE
    // The kick drum falls quickly from high to low.
    cycles += (part === 'kick' ? 50 + 190 * Math.exp(-t * 32) : frequency) / RATE
    smooth += (below ? pull(below + opens * Math.exp(-t * 22)) : 1) * (wave(cycles) - smooth)
    slow += high * (smooth - slow)
    sound[i] = (smooth - slow) * volume * Math.min(1, t / ATTACK) * Math.exp((-4 * t) / seconds) * (1 - i / sound.length)
  }
  return sound
}

export function renderLoop(): Float32Array<ArrayBuffer> {
  const length = Math.round(LOOP_STEPS * STEP * RATE)
  const loop = new Float32Array(length)
  const drums = new Float32Array(length)
  // A sound that rings past the end carries on at the start, so the loop has no seam.
  const add = (to: Float32Array, sound: Float32Array, step: number, volume: number) => {
    let at = Math.round(step * STEP * RATE) % length
    for (let i = 0; i < sound.length; i++) {
      to[at] = (to[at] ?? 0) + (sound[i] ?? 0) * volume
      if (++at === length) at = 0
    }
  }
  const notes = tune()
  /** Bars where the kick drum rests: the rest plays louder there, so the track does not sag. */
  const kicks = new Set(notes.filter((n) => n.part === 'kick').map((n) => Math.floor(n.step / STEPS)))
  const drawn = new Map<string, Float32Array>() // the same few sounds come back many times
  for (const { part, step, pitch } of notes) {
    const sound = drawn.get(part + pitch) ?? draw(part, pitch)
    drawn.set(part + pitch, sound)
    const { echo } = VOICES[part]
    const volume = kicks.has(Math.floor(step / STEPS)) ? 1 : 2
    add(DRUMS.has(part) ? drums : loop, sound, step, volume)
    if (echo) [1, 2].forEach((times) => add(loop, sound, step + 3 * times, volume * echo ** times))
  }
  // Everything ducks under each kick and swells back: the pumping sound of house music.
  const pump = Float32Array.from({ length: Math.round(3 * STEP * RATE) }, (_, i) => 0.3 + 0.7 * (i / (3 * STEP * RATE)) ** 0.7)
  for (const { part, step } of notes) {
    if (part !== 'kick') continue
    const start = Math.round(step * STEP * RATE)
    for (let i = 0; i < pump.length; i++) loop[start + i] = (loop[start + i] ?? 0) * (pump[i] ?? 1) // a kick is never this close to the end
  }
  return loop.map((value, i) => 0.8 * Math.tanh(value + (drums[i] ?? 0))) // the curve softens peaks instead of clipping them
}
