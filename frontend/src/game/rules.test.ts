import { describe, expect, it } from 'vitest'
import { basePoints, canUseFifty, fitsSlot, isOver, isTie, modeForRound, progress, ranking, score } from './rules'
import { DEFAULTS } from './storage'
import type { Song, Twist } from './types'

const song: Song = { id: 1, title: 'T', artist: 'A', year: 1990, genre: 'Pop', bpm: 110, previewUrl: '', storeUrl: '' }

describe('base points', () => {
  it('scores song and artist', () => {
    expect(basePoints('title', song, 'T', [])).toBe(100)
    expect(basePoints('title', song, 'A', [])).toBe(0)
    expect(basePoints('artist', song, 'A', [])).toBe(100)
    expect(basePoints('artist', song, 'T', [])).toBe(0)
  })
  it.each([[0, 200], [1, 100], [2, 100], [3, 50], [5, 50], [6, 0]])('scores a year that is %i out as %i', (gap, points) => {
    expect(basePoints('year', song, 1990 + gap, [])).toBe(points)
    expect(basePoints('year', song, 1990 - gap, [])).toBe(points)
  })
  it('scores a timeline slot, with equal years right on either side', () => {
    expect([0, 1, 2].map((slot) => basePoints('timeline', song, slot, [1980, 2000]))).toEqual([0, 150, 0])
    expect([0, 1, 2].map((slot) => fitsSlot(1990, slot, [1990, 2000]))).toEqual([true, true, false])
    expect([0, 1].map((slot) => fitsSlot(1990, slot, [1990]))).toEqual([true, true])
  })
})

describe('twists', () => {
  const all: Twist[] = ['Steal', 'Speed bonus', 'Streaks', 'Double round', '50/50']
  const base = { base: 100, stealing: false, seconds: 5, clip: 10, streak: 0, twists: [] as Twist[], isDoubleRound: false }

  it('adds nothing when switched off', () => expect(score(base)).toEqual({ points: 100, streak: 1, notes: [] }))
  it.each([[0, 150], [5, 125], [9.9, 101], [10, 100], [60, 100]])('speed bonus after %d s gives %i', (seconds, points) => {
    expect(score({ ...base, seconds, twists: ['Speed bonus'] }).points).toBe(points)
  })
  it('pays a streak from the third right answer', () => {
    expect([0, 1, 2, 3].map((streak) => score({ ...base, streak, twists: ['Streaks'] }).points)).toEqual([100, 100, 150, 150])
  })
  it('applies speed, then streak with rounding, then double', () => {
    expect(score({ ...base, seconds: 4.9, streak: 2, twists: all, isDoubleRound: true })).toEqual({
      points: Math.round((100 + 26) * 1.5) * 2, streak: 3, notes: ['speed +26', 'streak x1.5', 'double'],
    })
  })
  it('resets the streak on a miss', () => expect(score({ ...base, base: 0, streak: 4 })).toMatchObject({ points: 0, streak: 0 }))
  it('pays a flat 50 for a steal, doubled in the double round', () => {
    const steal = { ...base, base: 200, stealing: true, seconds: 0, streak: 5, twists: all }
    expect(score(steal)).toMatchObject({ points: 50, streak: 5 })
    expect(score({ ...steal, isDoubleRound: true })).toMatchObject({ points: 100, streak: 5 })
  })
  it('leaves the streak alone when a steal misses', () => {
    expect(score({ ...base, base: 0, stealing: true, streak: 2 })).toMatchObject({ points: 0, streak: 2 })
  })
  it('limits 50/50', () => {
    const settings = { ...DEFAULTS, twists: all }
    expect(canUseFifty(settings, 'title', false, false)).toBe(true)
    expect(canUseFifty(settings, 'title', true, false)).toBe(false)
    expect(canUseFifty(settings, 'title', false, true)).toBe(false)
    expect(canUseFifty(settings, 'year', false, false)).toBe(false)
    expect(canUseFifty({ ...settings, level: 'Easy' }, 'artist', false, false)).toBe(false)
    expect(canUseFifty({ ...settings, twists: [] }, 'artist', false, false)).toBe(false)
  })
})

describe('rounds and winning', () => {
  const points = { endBy: 'points', target: 1000, questions: 5 } as const
  it('rotates modes in the order selected', () => {
    expect([0, 1, 2, 3].map((round) => modeForRound(['year', 'title', 'timeline'], round))).toEqual(['year', 'title', 'timeline', 'year'])
  })
  it('ends only after a full round', () => {
    expect(isOver(0, [1000, 0], points)).toBe(false)
    expect(isOver(1, [1000, 0], points)).toBe(true)
    expect(isOver(1, [900, 950], points)).toBe(false)
  })
  it('plays on after a tie at the top, but not lower down', () => {
    expect(isOver(1, [1000, 1000], points)).toBe(false)
    expect(isOver(2, [1200, 500, 500], points)).toBe(true)
  })
  it('ends a solo game on the turn that reaches the target', () => {
    expect(isOver(4, [900], points)).toBe(false)
    expect(isOver(5, [1000], points)).toBe(true)
  })
  it('ends after a fixed number of questions each, whatever the scores', () => {
    const five = { ...points, endBy: 'questions' } as const
    expect(isOver(7, [3000, 0], five)).toBe(false)
    expect(isOver(8, [3000, 0], five)).toBe(false) // the first player's fifth
    expect(isOver(9, [0, 0], five)).toBe(true)
    expect(isOver(4, [0], five)).toBe(true)
    expect([isTie([200, 200, 100]), isTie([200, 100, 100]), isTie([100])]).toEqual([true, false, false])
  })
  it('says where a player stands', () => {
    expect(progress({ ...DEFAULTS, ...points }, 2, 200)).toBe('Round 3 · 200 of 1000')
    expect(progress({ ...DEFAULTS, endBy: 'questions' }, 2, 200)).toBe('Question 3 of 10 · 200 points')
  })
  it('ranks best first', () => expect(ranking([100, 300, 200])).toEqual([1, 2, 0]))
})
