/** The game's own background track, a techno house loop, as notes. Written for Tune In, so nobody else holds rights to it. */

export const TUNE_BPM = 126
/** Sixteenth notes per bar. */
export const STEPS = 16

export type Part = 'lead' | 'arp' | 'bass' | 'stab' | 'kick' | 'clap' | 'snare' | 'hat' | 'open'
export interface Note {
  part: Part
  /** Sixteenths from the start of the loop. */
  step: number
  /** MIDI number; 0 for drums. */
  pitch: number
}

/** The bass note, then the piano-style stab above it. */
const CHORDS = {
  Am: [33, 57, 60, 64, 67], F: [29, 57, 60, 64, 65], Dm: [38, 57, 60, 62, 65], Em: [28, 55, 59, 62, 64],
}

const HOOK: [keyof typeof CHORDS, string][] = [
  ['Am', 'A4 . . A4 . . C5 . A4 . . G4 . E4 . .'],
  ['F', 'A4 . . A4 . . C5 . D5 . . C5 . A4 . .'],
  ['Dm', 'A4 . . A4 . . C5 . A4 . . G4 . F4 . .'],
  ['Em', 'B4 . . B4 . . D5 . E5 . . D5 . B4 . .'],
]
const LIFT = 'B4 . B4 . D5 . E5 . G5 . E5 . D5 . B4 .'
const REST = ''

interface Bar {
  chord: keyof typeof CHORDS
  /** 16 steps. A dot lets the last note ring. */
  lead: string
  /** full: everything. break: the drums drop out. roll: a snare roll leads back in. peak: full, with the fast notes on top. */
  mood: 'full' | 'break' | 'roll' | 'peak'
}
const four = (mood: (i: number) => Bar['mood'], lead: (i: number, line: string) => string): Bar[] =>
  HOOK.map(([chord, line], i) => ({ chord, lead: lead(i, line), mood: mood(i) }))
const BARS: Bar[] = [
  ...four(() => 'full', (_, line) => line),
  ...four(() => 'full', (i, line) => (i === 3 ? LIFT : line)),
  ...four((i) => (i === 3 ? 'roll' : 'break'), () => REST),
  ...four(() => 'peak', (i, line) => (i === 3 ? LIFT : line)),
]
export const LOOP_STEPS = BARS.length * STEPS

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const midi = (name: string): number => NAMES.indexOf(name.slice(0, -1)) + 12 * (Number(name.slice(-1)) + 1)
const every = (gap: number, from = 0): number[] => Array.from({ length: Math.ceil((STEPS - from) / gap) }, (_, i) => from + i * gap)

export const tune = (): Note[] =>
  BARS.flatMap(({ chord, lead, mood }, bar) => {
    const [root = 0, ...voices] = CHORDS[chord]
    const at = (part: Part, steps: number[], pitch = 0) => steps.map((step) => ({ part, step: bar * STEPS + step, pitch }))
    const drums = mood === 'full' || mood === 'peak'
    return [
      ...lead.split(' ').flatMap((name, step) => (name === '.' || !name ? [] : at('lead', [step], midi(name)))),
      ...voices.flatMap((pitch) => at('stab', [0, 3, 6, 10, 13], pitch)),
      ...(mood === 'full' ? [] : every(1).flatMap((step) => at('arp', [step], (voices[step % voices.length] ?? 0) + 12))),
      ...(drums ? [...at('kick', every(4)), ...at('clap', [4, 12]), ...at('open', every(4, 2)), ...at('hat', every(1))] : at('hat', every(2, 1))),
      ...(drums ? [...at('bass', every(4, 2), root + 12), ...at('bass', [3, 7, 11, 15], root + 24)] : at('bass', [0], root + 12)),
      ...(mood === 'roll' ? at('snare', [0, 4, 8, 10, 12, 13, 14, 15]) : []),
    ]
  })
