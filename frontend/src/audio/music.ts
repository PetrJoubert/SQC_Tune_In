/**
 * Background music for the home and setup screens, and the lobby of a shared game. The phone plays `tune` itself, so there is no file to load.
 * Never essential, so failures are ignored.
 */
import { loadMusic, saveMusic } from '../game/storage'
import { audioContext } from './context'
import { RATE, renderLoop } from './synth'
import { TUNE_BPM } from './tune'

const VOLUME = 0.55

let sound: Float32Array<ArrayBuffer> | undefined

function build(context: AudioContext): AudioBuffer {
  sound ??= renderLoop()
  const buffer = context.createBuffer(1, sound.length, RATE)
  buffer.copyToChannel(sound, 0)
  return buffer
}

let allowed = false
let on = loadMusic()
/** A tap has happened, so the phone may let sound start. */
let tapped = false
let loop: AudioBuffer | undefined
let voice: { source: AudioBufferSourceNode; gain: GainNode; meter: AnalyserNode; from: number } | undefined
let run = 0
/** In a shared game: the seconds every phone agrees on, so phones in one room play in step. */
let clock: (() => number) | null = null
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((listener) => listener())

async function start(): Promise<void> {
  if (!allowed || !on || !tapped || voice || document.hidden) return
  const turn = ++run
  try {
    const context = audioContext()
    await context.resume()
    if (turn !== run || voice) return
    const source = context.createBufferSource()
    const gain = context.createGain()
    source.buffer = loop ??= build(context)
    source.loop = true
    gain.gain.setValueAtTime(0, context.currentTime)
    gain.gain.linearRampToValueAtTime(VOLUME, context.currentTime + 0.4)
    const meter = context.createAnalyser()
    meter.fftSize = 1024
    meter.smoothingTimeConstant = 0.7
    source.connect(gain).connect(meter).connect(context.destination)
    const into = clock ? clock() % source.buffer.duration : 0
    source.start(0, into)
    voice = { source, gain, meter, from: context.currentTime - into }
    changed()
  } catch {
    // no music on this phone
  }
}

function stop(): void {
  run++
  if (!voice) return
  const { source, gain } = voice
  const { currentTime } = gain.context
  gain.gain.cancelScheduledValues(currentTime)
  gain.gain.setTargetAtTime(0, currentTime, 0.08)
  source.stop(currentTime + 0.5)
  voice = undefined
  changed()
}

export const music = {
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  isPlaying: (): boolean => Boolean(voice),
  /** The player's choice. On, but not heard yet, until the first tap. */
  isOn: (): boolean => on,
  /** Fills in how strong each pitch is right now, low to high, 0 to 255. False when nothing plays. */
  hear: (into: Uint8Array<ArrayBuffer>): boolean => {
    voice?.meter.getByteFrequencyData(into)
    return Boolean(voice)
  },
  /** Seconds into the current bar, so dancers who come in later still land on the beat. */
  inBar: (): number => (voice ? (voice.gain.context.currentTime - voice.from) % (240 / TUNE_BPM) : 0),
  /** Which screens have music is decided by the app. */
  allow: (yes: boolean): void => {
    allowed = yes
    if (yes) void start()
    else stop()
  },
  /** Keeps time with the other phones, or stops doing so. */
  follow: (shared: (() => number) | null): void => {
    clock = shared
    if (!shared || !voice) return
    stop()
    void start()
  },
  /** Must run inside a tap. Switched on but not heard yet, the first tap starts it rather than switching it off. */
  toggle: (): void => {
    on = !on || !voice
    saveMusic(on)
    changed()
    tapped = true
    if (on) void start()
    else stop()
  },
}

// Made just after the page appears, so the first tap does not have to wait for it.
setTimeout(() => {
  if (!allowed || !on) return
  sound ??= renderLoop()
  // Some browsers let sound start without a tap, for a page the player visits often. Then it starts by itself.
  try {
    const context = audioContext()
    const go = () => {
      if (tapped || context.state !== 'running') return
      tapped = true
      void start()
    }
    context.addEventListener('statechange', go)
    go()
  } catch {
    // no music on this phone
  }
}, 700)
// iPhone allows sound only from a tap, so any first tap starts the music.
document.addEventListener('click', () => {
  tapped = true
  void start()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop()
  else void start()
})
