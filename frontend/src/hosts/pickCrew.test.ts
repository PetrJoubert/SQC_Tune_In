import { expect, it } from 'vitest'
import { CREW_SIZE, pickCrew } from './pickCrew'

it('puts the host first, and never shows anyone twice', () => {
  for (const r of [0, 0.31, 0.62, 0.999]) {
    const crew = pickCrew('owl', () => r)
    expect(crew[0]).toBe('owl')
    expect([crew.length, new Set(crew).size]).toEqual([CREW_SIZE, CREW_SIZE])
  }
})
