/** Every scoring rule in spec section 3. Pure functions: no clock, no randomness, no screen. */
import type { Level, Mode, Settings, Song, Twist } from './types'

export const POINTS = { choice: 100, yearExact: 200, yearWithin2: 100, yearWithin5: 50, timeline: 150, steal: 50 }
export const SPEED_BONUS = 50
export const STREAK_FROM = 3
export const STREAK_FACTOR = 1.5

/** The answer: a chosen title or artist, a year, or a slot number in the player's timeline. */
export type Answer = string | number

export const REPLAYS: Record<Level, number> = { Easy: Infinity, Medium: 1, Hard: 0 }
export const CHOICES: Record<Level, number> = { Easy: 3, Medium: 4, Hard: 4 }

/** Slot 0 is before the first card. A year equal to a neighbour fits on either side. */
export function fitsSlot(year: number, slot: number, timeline: number[]): boolean {
  return year >= (timeline[slot - 1] ?? -Infinity) && year <= (timeline[slot] ?? Infinity)
}

export function basePoints(mode: Mode, song: Song, answer: Answer, timeline: number[]): number {
  switch (mode) {
    case 'title':
      return answer === song.title ? POINTS.choice : 0
    case 'artist':
      return answer === song.artist ? POINTS.choice : 0
    case 'year': {
      const gap = Math.abs(Number(answer) - song.year)
      return gap === 0 ? POINTS.yearExact : gap <= 2 ? POINTS.yearWithin2 : gap <= 5 ? POINTS.yearWithin5 : 0
    }
    case 'timeline':
      return fitsSlot(song.year, Number(answer), timeline) ? POINTS.timeline : 0
  }
}

interface Attempt {
  base: number
  stealing: boolean
  seconds: number
  clip: number
  /** Correct answers in a row before this one. */
  streak: number
  twists: Twist[]
  isDoubleRound: boolean
}

/** Applies the twists in the spec's order: steal, speed, streak, double. */
export function score(a: Attempt): { points: number; streak: number; notes: string[] } {
  const notes: string[] = []
  if (!a.base) return { points: 0, streak: a.stealing ? a.streak : 0, notes }
  let points = a.base
  let streak = a.streak
  if (a.stealing) {
    points = POINTS.steal
    notes.push('stolen')
  } else {
    streak++
    if (a.twists.includes('Speed bonus')) {
      const bonus = Math.max(0, Math.round(SPEED_BONUS * (1 - a.seconds / a.clip)))
      points += bonus
      if (bonus) notes.push(`speed +${bonus}`)
    }
    if (a.twists.includes('Streaks') && streak >= STREAK_FROM) {
      points = Math.round(points * STREAK_FACTOR)
      notes.push('streak x1.5')
    }
  }
  if (a.isDoubleRound) {
    points *= 2
    notes.push('double')
  }
  return { points, streak, notes }
}

/** Rounds count from 0. Everyone in a round gets the same mode. */
export const roundOf = (turn: number, players: number): number => Math.floor(turn / players)
export const modeForRound = (modes: Mode[], round: number): Mode => modes[round % modes.length] ?? 'title'

/** Player numbers, best first. */
export const ranking = (scores: number[]): number[] =>
  scores.map((_, player) => player).sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0))

/** Only a game with a fixed number of questions can end like this. */
export const isTie = (scores: number[]): boolean => scores.length > 1 && scores.filter((score) => score === Math.max(...scores)).length > 1

/** Only after a full round: once the questions are used up, or with the target reached and no tie at the top. */
export function isOver(turn: number, scores: number[], { endBy, target, questions }: Pick<Settings, 'endBy' | 'target' | 'questions'>): boolean {
  if (turn % scores.length !== scores.length - 1) return false
  if (endBy === 'questions') return roundOf(turn, scores.length) + 1 >= questions
  const [top = 0, second = -1] = ranking(scores).map((player) => scores[player] ?? 0)
  return top >= target && top > second
}

/** Where a player stands, such as "Round 3 · 200 of 1000". `round` counts from 0. */
export const progress = ({ endBy, target, questions }: Settings, round: number, points: number): string =>
  endBy === 'questions' ? `Question ${round + 1} of ${questions} · ${points} points` : `Round ${round + 1} · ${points} of ${target}`

export const canUseFifty = (settings: Settings, mode: Mode, used: boolean, stealing: boolean): boolean =>
  settings.twists.includes('50/50') && settings.level !== 'Easy' && !used && !stealing && (mode === 'title' || mode === 'artist')
