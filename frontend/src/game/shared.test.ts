import { describe, expect, it } from 'vitest'
import sample from '../fixtures/deck.sample.json'
import { inviteLink, isCode, newCode, packSetup, readCode, readRoom, whatsappLink } from '../online/room'
import type { Answer } from './rules'
import { canClose, deadline, deckMark, ownGame, playShared, type Room, type SharedGame } from './shared'
import { HOST_IDS } from './state'
import { DEFAULTS } from './storage'
import type { Question, Settings, Song } from './types'

const deck: Song[] = sample
const START = 1_000_000

const makeRoom = (count: number, settings: Partial<Settings> = {}, seed = 7): Room => ({
  owner: 'p0', created: START, deck: deckMark(deck), seed, skip: [], step: 1, answers: {}, cancelled: [],
  settings: { ...DEFAULTS, from: 1950, twists: [], ...settings },
  seats: HOST_IDS.slice(0, count).map((host, i) => ({ host, id: `p${i}`, online: true })),
})
const play = (room: Room): SharedGame => {
  const game = playShared(room, deck)
  if (!game) throw new Error('no game')
  return game
}
const asked = (game: SharedGame): Question => {
  if (!game.question) throw new Error('the game is over')
  return game.question
}
const right = ({ mode, song }: Question, timeline: number[] = []): Answer => {
  if (mode === 'title') return song.title
  if (mode === 'artist') return song.artist
  if (mode === 'year') return song.year
  const after = timeline.findIndex((year) => year >= song.year)
  return after < 0 ? timeline.length : after
}
type Say = 'right' | 'wrong' | 'nothing' | 'fifty'
/** Answers the current question and closes it. */
const step = (room: Room, says: Say[], seconds = 99): Room => {
  const game = play(room)
  const question = asked(game)
  const replies = says.flatMap((say, i) => say === 'nothing' ? [] : [[`p${i}`, {
    answer: say === 'wrong' ? (question.mode === 'timeline' ? -1 : 'nonsense') : right(question, game.timelines[i]), seconds, fifty: say === 'fifty', at: START,
  }] as const])
  return { ...room, step: room.step + 1, answers: { ...room.answers, [room.step]: Object.fromEntries(replies) } }
}
const steps = (room: Room, ...rounds: Say[][]) => rounds.reduce((r, says) => step(r, says), room)

describe('a shared game', () => {
  it('waits in the lobby, and needs enough songs', () => {
    expect(playShared({ ...makeRoom(2), step: 0 }, deck)).toBeNull()
    expect(playShared(makeRoom(2, { genres: ['Pop'] }), deck)).toBeNull()
  })
  it('gives everyone the same question and scores each player', () => {
    const game = play(steps(makeRoom(3), ['right', 'wrong', 'nothing'], ['right', 'right', 'wrong']))
    expect(game.scores).toEqual([200, 100, 0])
    expect(game.last?.outcomes.map((o) => o.answered)).toEqual([true, true, true])
    expect(game.round).toBe(2)
  })
  it('is the same on every phone, whatever order the data arrives in', () => {
    const room = steps(makeRoom(10, { modes: ['title', 'timeline', 'year', 'artist'], twists: ['Streaks', 'Double round', 'Speed bonus'], target: 2000 }),
      ...Array.from({ length: 6 }, (_, i) => HOST_IDS.map((_, p): Say => ((p + i) % 3 ? 'right' : 'wrong'))))
    const shuffled: Room = { ...room, answers: Object.fromEntries(Object.entries(room.answers).reverse().map(([k, v]) => [k, Object.fromEntries(Object.entries(v).reverse())])) }
    expect(play(shuffled)).toEqual(play(room))
  })
  it('does not change the question while answers come in', () => {
    const room = makeRoom(2)
    const answered: Room = { ...room, answers: { 1: { p0: { answer: 'x', seconds: 1, fifty: false, at: START } } } }
    expect(play(answered).question).toEqual(play(room).question)
  })
  it('counts nothing for a cancelled question, keeps the round and brings a new song', () => {
    const first = makeRoom(2, { modes: ['title', 'year'] })
    const next = play({ ...step(first, ['fifty', 'wrong']), cancelled: [1] })
    expect([next.scores, next.round, next.replaced, next.fiftyUsed]).toEqual([[0, 0], 0, true, [false, false]])
    expect(asked(next).mode).toBe('title')
    expect(asked(next).song.id).not.toBe(asked(play(first)).song.id)
  })
  it('repeats no song and leaves out reported ones', () => {
    let room: Room = { ...makeRoom(2, { target: 2000 }), skip: deck.slice(0, 5).map((s) => s.id) }
    const seen: number[] = []
    for (let i = 0; i < 35; i++) {
      seen.push(asked(play(room)).song.id)
      room = step(room, ['wrong', 'nothing'])
    }
    expect(new Set(seen).size).toBe(35)
    expect(seen.some((id) => room.skip.includes(id))).toBe(false)
  })
  it('applies speed, streak and one double round, for each player', () => {
    const fast = step(makeRoom(2, { twists: ['Speed bonus'], clip: 10 }), ['right', 'wrong'], 5)
    expect(play(fast).scores).toEqual([125, 0])
    expect(play(steps(makeRoom(2, { twists: ['Streaks'], target: 2000 }), ['right', 'right'], ['right', 'nothing'], ['right', 'right'])).scores).toEqual([350, 200])
    let room = makeRoom(2, { twists: ['Double round'], target: 2000 })
    const doubles: number[] = []
    for (let i = 0; i < 6; i++) {
      if (play(room).isDouble) doubles.push(i)
      room = step(room, ['right', 'wrong'])
    }
    expect(doubles).toHaveLength(1)
    expect([1, 2, 3]).toContain(doubles[0])
    expect(play(room).scores).toEqual([700, 0])
  })
  it('gives each player their own timeline, kept in order', () => {
    const game = play(steps(makeRoom(2, { modes: ['timeline'], target: 2000 }), ['right', 'wrong'], ['right', 'nothing'], ['right', 'right']))
    expect(game.timelines.map((t) => t.length)).toEqual([4, 2])
    game.timelines.forEach((t) => expect(t).toEqual(t.toSorted((a, b) => a - b)))
  })
  it('gives nothing for a timeline slot that does not exist', () => {
    const room = makeRoom(2, { modes: ['timeline'] })
    for (const answer of [99, -1, 0.5, 'x']) {
      const reply = { answer, seconds: 1, fifty: false, at: START }
      expect(play({ ...room, step: 2, answers: { 1: { p0: reply } } }).scores).toEqual([0, 0])
    }
  })
  it('uses up 50/50 once', () => {
    const room = step(makeRoom(2), ['fifty', 'right'])
    expect(play(room).fiftyUsed).toEqual([true, false])
  })
  it('ends at the target, and goes on when the top is tied', () => {
    const tied = steps(makeRoom(3, { target: 500 }), ...Array.from({ length: 5 }, (): Say[] => ['right', 'right', 'wrong']))
    expect(play(tied).scores).toEqual([500, 500, 0])
    expect(play(tied).question).not.toBeNull()
    const over = step(tied, ['right', 'wrong', 'wrong'])
    expect(play(over).question).toBeNull()
    expect(play({ ...over, step: over.step + 1 })).toEqual(play(over))
  })
  it('hands one player their own side of the question', () => {
    const room = steps(makeRoom(2, { modes: ['timeline'], target: 2000 }), ['wrong', 'right'])
    const game = play(room)
    const own = ownGame(game, asked(game), 1, 1)
    expect([own.scores, own.timelines, own.question.serial]).toEqual([[150], [game.timelines[1]], 2])
  })
})

describe('closing a question', () => {
  const reply = (at: number) => ({ answer: 'x', seconds: 1, fifty: false, at })
  const room = makeRoom(3, { clip: 10 })
  it('waits for a first answer, however long it takes', () => {
    expect([deadline(room), canClose(room, START * 9)]).toEqual([null, false])
  })
  it('closes when everyone connected has answered', () => {
    const two: Room = { ...room, answers: { 1: { p0: reply(START), p1: reply(START) } } }
    expect(canClose(two, START)).toBe(false)
    expect(canClose({ ...two, seats: two.seats.map((s) => ({ ...s, online: s.id !== 'p2' })) }, START)).toBe(true)
    expect(canClose({ ...two, answers: { 1: { ...two.answers[1], p2: reply(START) } } }, START)).toBe(true)
  })
  it('closes the clip length plus 20 seconds after the first answer', () => {
    const one: Room = { ...room, answers: { 1: { p1: reply(START + 500), p0: reply(START) } } }
    expect([deadline(one), canClose(one, START + 29_999), canClose(one, START + 30_000)]).toEqual([START + 30_000, false, true])
  })
  it('closes at once when cancelled, and never in the lobby', () => {
    expect(canClose({ ...room, cancelled: [1] }, START)).toBe(true)
    expect(canClose({ ...room, step: 0, cancelled: [0] }, START)).toBe(false)
  })
})

describe('a stored room', () => {
  const stored = {
    owner: 'a', created: START, deck: 'x', setup: packSetup({ ...DEFAULTS, genres: [], twists: [], level: 'Hard' }, 42, [5]), step: 2,
    seats: { owl: 'b', frog: 'a' }, players: { a: 'frog', b: 'owl' }, online: { a: true },
    answers: { s1: { a: { answer: 'T', seconds: 2, fifty: false, at: 9 } } }, cancelled: { s2: true },
  }
  it('is read back as it was written, with players in a fixed order', () => {
    const room = readRoom(stored)
    expect(room).toMatchObject({ seed: 42, skip: [5], step: 2, cancelled: [2], settings: { level: 'Hard', twists: [], genres: [] } })
    expect(room?.seats).toEqual([{ host: 'frog', id: 'a', online: true }, { host: 'owl', id: 'b', online: false }])
    expect(room?.answers[1]?.a?.answer).toBe('T')
  })
  it('ignores anything damaged or invented', () => {
    for (const bad of [null, 'x', 5, {}, { ...stored, step: -1 }, { ...stored, step: 1.5 }, { ...stored, setup: '{' }, { ...stored, setup: '{}' }]) expect(readRoom(bad)).toBeNull()
    const odd = readRoom({ ...stored, seats: { ...stored.seats, dragon: 'c', lion: 'a' }, answers: { s1: { a: { answer: {}, seconds: 1, at: 1 }, b: 7 }, evil: { a: 1 } } })
    expect(odd?.seats).toHaveLength(2)
    expect(odd?.answers).toEqual({ 1: {} })
  })
  it('makes room codes and links that carry nothing personal', () => {
    for (let i = 0; i < 200; i++) expect(isCode(newCode())).toBe(true)
    expect(['abc234', 'ABC23', 'ABC230', 'ABC23/'].some(isCode)).toBe(false)
    const link = inviteLink('ABC234', 'https://example.org/SQC_Tune_In/?together&deck=sample&x=1#y')
    expect(link).toBe('https://example.org/SQC_Tune_In/?room=ABC234&deck=sample')
    const message = decodeURIComponent(whatsappLink(link, 'ABC234').replace('https://wa.me/?text=', ''))
    expect(message).toBe(`Join my Tune In game: ${link}\n\nOr tap Join Game and enter the code ABC234`)
    expect(readCode(message)).toBe('ABC234')
  })
  it('reads a typed code however it is written', () => {
    expect(['abc234', ' ABC 234 ', 'abc-234', 'ABC2349'].map(readCode)).toEqual(['ABC234', 'ABC234', 'ABC234', 'ABC234'])
    expect(isCode(readCode('ABC10'))).toBe(false)
  })
})

it('marks a changed song list', () => {
  expect(deckMark(deck)).toBe(deckMark([...deck]))
  expect(deckMark(deck.slice(1))).not.toBe(deckMark(deck))
  expect(deckMark(deck.with(0, { ...(deck[0] as Song), year: 1951 }))).not.toBe(deckMark(deck))
})
