/**
 * A game shared by several phones (spec section 12). Pure: every phone runs this over the same room and gets the
 * same questions and scores, so no phone is in charge.
 */
import type { HostId } from '../hosts/art'
import { draw, enoughSongs, fitsMode, makeChoices, matchingSongs, randomFrom } from './deck'
import { basePoints, isOver, modeForRound, ranking, score, type Answer } from './rules'
import type { Game, Question, Settings, Song } from './types'

export const MIN_SHARED = 2
/** Added to the clip length: how long the others have after the first answer. */
export const GRACE_SECONDS = 20
/** Raise this when a change to the rules or the drawing of songs would make old and new versions disagree. */
const RULES_VERSION = 1

export interface Reply {
  answer: Answer
  /** Seconds from when the sound started on that phone. */
  seconds: number
  fifty: boolean
  /** Server time in milliseconds. */
  at: number
}

export interface Seat {
  host: HostId
  id: string
  online: boolean
}

export interface Room {
  owner: string
  created: number
  /** See `deckMark`. */
  deck: string
  settings: Settings
  seed: number
  /** Songs reported on the owner's phone. */
  skip: number[]
  /** 0 in the lobby, then the number of the current question. */
  step: number
  /** In a fixed order, the same on every phone. */
  seats: Seat[]
  /** By step, then by player id. */
  answers: Record<number, Record<string, Reply>>
  cancelled: number[]
}

export interface Result {
  step: number
  song: Song
  /** By seat. */
  outcomes: { points: number; notes: string[]; answered: boolean }[]
}

export interface SharedGame {
  round: number
  isDouble: boolean
  /** null once the game is over. */
  question: Question | null
  /** Where the clip starts, from 0 to 1, so everyone hears the same part. */
  clipAt: number
  scores: number[]
  streaks: number[]
  timelines: number[][]
  fiftyUsed: boolean[]
  /** The last question that counted. */
  last: Result | null
  /** The question just before this one was cancelled with Not working? */
  replaced: boolean
}

/** Phones with a different song list, or different rules, would see different questions. */
export function deckMark(deck: Song[]): string {
  let hash = 0x811c9dc5
  for (const char of JSON.stringify(deck.map((s) => [s.id, s.title, s.artist, s.year, s.genre]))) {
    hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01000193)
  }
  return `${RULES_VERSION}-${deck.length}-${(hash >>> 0).toString(36)}`
}

/** Replays the room from the start. null in the lobby, or when there are too few songs. */
export function playShared(room: Room, everySong: Song[]): SharedGame | null {
  const { settings, seats } = room
  const deck = everySong.filter((song) => !room.skip.includes(song.id))
  const matching = matchingSongs(deck, settings)
  if (!room.step || !seats.length || !enoughSongs(matching, settings.modes)) return null

  const random = randomFrom(room.seed)
  const dated = matching.filter((song) => fitsMode(song, 'timeline'))
  const doubleRound = settings.twists.includes('Double round') ? 1 + Math.floor(random() * 3) : -1
  const game: SharedGame = {
    round: 0, isDouble: false, question: null, clipAt: 0, last: null, replaced: false,
    scores: seats.map(() => 0), streaks: seats.map(() => 0), fiftyUsed: seats.map(() => false),
    timelines: seats.map(() => (dated.length ? [(dated[Math.floor(random() * dated.length)] as Song).year] : [])),
  }
  let queue: Song[] = []
  let previous: Song | undefined

  for (let step = 1; step <= room.step; step++) {
    const mode = modeForRound(settings.modes, game.round)
    const drawn = draw(queue, matching, random, mode, previous)
    const { song } = drawn
    queue = drawn.queue
    previous = song
    const choices = mode === 'title' || mode === 'artist' ? makeChoices(mode, song, matching, deck, settings.level, random) : []
    game.clipAt = random()
    game.isDouble = game.round === doubleRound
    if (step === room.step) {
      game.question = { serial: step, mode, song, choices }
      break
    }
    game.replaced = room.cancelled.includes(step)
    if (game.replaced) continue

    const outcomes = seats.map((seat, i) => {
      const reply = room.answers[step]?.[seat.id]
      const timeline = game.timelines[i] ?? []
      const slotExists = mode !== 'timeline' || (Number.isInteger(reply?.answer) && Number(reply?.answer) >= 0 && Number(reply?.answer) <= timeline.length)
      const base = reply && slotExists ? basePoints(mode, song, reply.answer, timeline) : 0
      const { points, streak, notes } = score({
        base, stealing: false, seconds: reply?.seconds ?? Infinity, clip: settings.clip,
        streak: game.streaks[i] ?? 0, twists: settings.twists, isDoubleRound: game.isDouble,
      })
      game.scores[i] = (game.scores[i] ?? 0) + points
      game.streaks[i] = streak
      if (reply?.fifty) game.fiftyUsed[i] = true
      if (base && mode === 'timeline') game.timelines[i] = timeline.toSpliced(Number(reply?.answer), 0, song.year)
      return { points, notes, answered: Boolean(reply) }
    })
    game.last = { step, song, outcomes }
    // One question is a full round, so the end is checked after each.
    if (isOver(seats.length - 1, game.scores, settings.target)) break
    game.round++
  }
  return game
}

export const leader = (room: Room, game: SharedGame): Seat | undefined => room.seats[ranking(game.scores)[0] ?? 0]

/** When the current question closes, in server time; null until someone has answered. */
export function deadline(room: Room): number | null {
  const times = Object.values(room.answers[room.step] ?? {}).map((reply) => reply.at)
  return times.length ? Math.min(...times) + (room.settings.clip + GRACE_SECONDS) * 1000 : null
}

/** True when the question can close: cancelled, out of time, or answered by everyone still connected. */
export function canClose(room: Room, now: number): boolean {
  if (!room.step) return false
  if (room.cancelled.includes(room.step)) return true
  const end = deadline(room)
  if (end === null) return false
  const answers = room.answers[room.step] ?? {}
  return now >= end || room.seats.every((seat) => !seat.online || answers[seat.id])
}

/** One player's side of the current question, in the form the one-phone question screen and reducer use. */
export function ownGame(shared: SharedGame, question: Question, seat: number, seed: number): Game {
  return {
    seed, deck: [], matching: [], queue: [], turn: 0, doubleRound: -1, question, stealer: null, crossed: [], cut: [],
    replays: 0, heard: false, failures: 0, outcome: null,
    scores: [shared.scores[seat] ?? 0], streaks: [shared.streaks[seat] ?? 0],
    timelines: [shared.timelines[seat] ?? []], fiftyUsed: [shared.fiftyUsed[seat] ?? false],
  }
}
