import { describe, expect, it } from 'vitest'
import { renderLoop } from './synth'
import { LOOP_STEPS, STEPS, tune } from './tune'

describe('tune', () => {
  const notes = tune()
  it('keeps every note inside the loop and in range', () => {
    for (const { part, step, pitch } of notes) {
      expect(Number.isInteger(step) && step >= 0 && step < LOOP_STEPS).toBe(true)
      if (part === 'lead') expect(pitch >= 64 && pitch <= 79, `${step}: ${pitch}`).toBe(true)
    }
  })
  it('has a tune on top in every bar, also when the drums drop out', () => {
    const bars = new Set(notes.filter((n) => n.part === 'lead' || n.part === 'arp').map((n) => Math.floor(n.step / STEPS)))
    expect(bars.size).toBe(LOOP_STEPS / STEPS)
  })
  it('starts each bar on a note from the chord under it', () => {
    for (let bar = 0; bar < LOOP_STEPS / STEPS; bar++) {
      const here = (part: string) => notes.filter((n) => n.part === part && Math.floor(n.step / STEPS) === bar)
      const first = here('lead')[0]
      if (!first) continue
      const chord = new Set(here('stab').map((n) => n.pitch % 12))
      expect(chord.has(first.pitch % 12), `bar ${bar + 1}`).toBe(true)
    }
  })
})

describe('renderLoop', () => {
  it('is never silent, never distorts, and joins up without a click', () => {
    const loop = renderLoop()
    const peak = loop.reduce((most, x) => Math.max(most, Math.abs(x)), 0)
    expect(peak).toBeGreaterThan(0.3)
    expect(peak).toBeLessThan(1)
    expect(Math.abs((loop[0] ?? 1) - (loop.at(-1) ?? 0))).toBeLessThan(0.05)
  })
})
