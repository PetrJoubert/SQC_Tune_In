import { describe, expect, it } from 'vitest'
import sample from '../fixtures/deck.sample.json'
import { playerName } from '../hosts/names'
import { draw, inGenre, makeChoices, matchingSongs, randomFrom } from './deck'
import { badConnection, canReplay, fiftyReady, gameOver, hostNow, playerNow, reduce, roundNow, type Action } from './state'
import { DEFAULTS, cleanSettings, playable } from './storage'
import { CLASSICAL, type Game, type Level, type Mode, type Settings, type Song, type State } from './types'

const deck: Song[] = sample
const everything: Partial<Settings> = { from: 1950, modes: ['title', 'artist', 'year', 'timeline'], twists: ['Steal', 'Speed bonus', 'Streaks', 'Double round', '50/50'] }

const run = (state: State, ...actions: Action[]) => actions.reduce(reduce, state)
const begin = (settings: Partial<Settings> = {}, seed = 1): State =>
  run({ screen: 'settings', settings: { ...DEFAULTS, from: 1950, ...settings }, hosts: ['frog', 'owl', 'cat', 'lion'], names: [], host: 'frog', game: null }, { type: 'start', deck, seed })
const gameOf = (state: State): Game => {
  if (!state.game) throw new Error('no game')
  return state.game
}
const rightAnswer = (game: Game): string | number => {
  const { mode, song } = game.question
  if (mode === 'title') return song.title
  if (mode === 'artist') return song.artist
  if (mode === 'year') return song.year
  const line = game.timelines[playerNow(game)] ?? []
  const after = line.findIndex((year) => year >= song.year)
  return after < 0 ? line.length : after
}
const wrongAnswer = (game: Game): string | number => {
  const { mode, song, choices } = game.question
  if (mode === 'year') return song.year + 10
  if (mode === 'timeline') {
    const line = game.timelines[playerNow(game)] ?? []
    return song.year > (line[0] ?? 0) ? 0 : line.length
  }
  return choices.find((c) => c !== (mode === 'title' ? song.title : song.artist)) ?? ''
}
const reply = (state: State, right: boolean, seconds = 99): State =>
  run(state, { type: 'ready' }, { type: 'answer', answer: (right ? rightAnswer : wrongAnswer)(gameOf(state)), seconds })

describe('songs', () => {
  it('filters by year and genre', () => {
    const some = matchingSongs(deck, { from: 1980, to: 1999, genres: ['Pop', 'Rock'], playlists: [] })
    expect(some.length).toBeGreaterThan(0)
    expect(some.every((s) => s.year >= 1980 && s.year <= 1999 && ['Pop', 'Rock'].includes(s.genre))).toBe(true)
    expect(matchingSongs(deck, { from: 1950, to: null, genres: [], playlists: [] })).toHaveLength(deck.length)
  })
  it('knows songs with several genres, and the 80s and 90s by year', () => {
    const pick = (genres: string[], from = 1950) => matchingSongs(deck, { from, to: null, genres, playlists: [] })
    expect(pick(['Disco']).map((s) => s.id)).toEqual(deck.filter((s) => s.also?.includes('Disco')).map((s) => s.id))
    expect(pick(['Disco']).length).toBeGreaterThan(0)
    expect(pick(['80s']).map((s) => s.year).every((y) => y >= 1980 && y <= 1989)).toBe(true)
    // A decade counts whatever the year slider says; the other genres still follow it.
    expect(pick(['90s'], 2010)).toEqual(pick(['90s']))
    const both = pick(['90s', 'Rock'], 2010)
    expect(both).toEqual(deck.filter((s) => inGenre(s, '90s') || (s.genre === 'Rock' && s.year >= 2010)))
  })
  it('plays a playlist exactly as it is, whatever the years and genres say', () => {
    const list = deck.filter((s) => s.lists?.includes('Golden Oldies'))
    expect(matchingSongs(deck, { from: 2015, to: null, genres: ['Dance'], playlists: ['Golden Oldies'] })).toEqual(list)
    let state = begin({ playlists: ['Golden Oldies'], from: 2015, twists: [], target: 2000 })
    const ids = new Set<number>()
    for (let turn = 0; turn < list.length; turn++) {
      ids.add(gameOf(state).question.song.id)
      state = run(reply(state, false), { type: 'next' })
    }
    expect(ids).toEqual(new Set(list.map((s) => s.id)))
  })
  it('plays several playlists together, each song once', () => {
    const [a, b, c] = deck as [Song, Song, Song]
    const lists = [{ ...a, lists: ['Afrikaans'] }, { ...b, lists: ['Afrikaans', 'Forever Hits'] }, { ...c, lists: ['Golden Oldies'] }, { ...c, id: 0, lists: undefined }]
    const pick = (...playlists: string[]) => matchingSongs(lists, { from: 2015, to: null, genres: [], playlists }).map((s) => s.id)
    expect(pick('Forever Hits', 'Afrikaans')).toEqual([a.id, b.id])
    expect(pick('Golden Oldies', 'Forever Hits')).toEqual([b.id, c.id])
  })
  it('plays every song before repeating, and never twice running', () => {
    const random = randomFrom(3)
    const played: Song[] = []
    let queue: Song[] = []
    for (let i = 0; i < deck.length * 3; i++) {
      const next = draw(queue, deck, random, 'title', played.at(-1))
      expect(next.song.id).not.toBe(played.at(-1)?.id)
      played.push(next.song)
      queue = next.queue
    }
    for (let lap = 0; lap < 3; lap++) expect(new Set(played.slice(lap * deck.length, (lap + 1) * deck.length).map((s) => s.id)).size).toBe(deck.length)
  })
  it.each<[Level, number]>([['Easy', 3], ['Medium', 4], ['Hard', 4]])('%s has %i different choices with the right one', (level, count) => {
    for (const song of deck) for (const field of ['title', 'artist'] as const) {
      const choices = makeChoices(field, song, deck, deck, level, randomFrom(song.id))
      expect(new Set(choices).size).toBe(count)
      expect(choices).toContain(song[field])
    }
  })
  it('draws wrong answers from the genre, and on Hard the decade first', () => {
    const find = (title: string) => deck.find((s) => s.title === title) as Song
    const make = (n: number, year: number, genre: string): Song => ({ ...(deck[0] as Song), id: n, title: `t${n}`, artist: `a${n}`, year, genre })
    for (const title of makeChoices('title', deck[0] as Song, deck, deck, 'Medium', randomFrom(1))) expect(find(title).genre).toBe('Pop')
    const era = [1, 2, 3, 4].map((n) => make(n, 1980 + n, 'Pop'))
    const rest = [5, 6, 7, 8].map((n) => make(n, 2010, 'Pop'))
    expect(makeChoices('title', era[0] as Song, [], [...rest, ...era], 'Hard', randomFrom(1)).toSorted()).toEqual(['t1', 't2', 't3', 't4'])
    expect(makeChoices('title', era[0] as Song, [], [...rest, ...era.slice(0, 2)], 'Hard', randomFrom(1))).toContain('t2')
  })
  it('never offers two answers that overlap', () => {
    const make = (id: number, title: string, artist: string): Song => ({ ...(deck[0] as Song), id, title, artist })
    const songs = [make(1, 'Snoekie', 'Bok & Robbie'), make(2, 'Snoekie (Live)', 'Bok'), make(3, 'snoekie!', 'Robbie'), make(4, 'B', 'Kurt'), make(5, 'C', 'Kurt & Bok'), make(6, 'D', 'Steve'), make(7, 'E', 'Laurika')]
    for (let seed = 0; seed < 20; seed++) {
      expect(makeChoices('artist', songs[0] as Song, songs, songs, 'Medium', randomFrom(seed)).toSorted()).toEqual(['Bok & Robbie', 'Kurt', 'Laurika', 'Steve'])
      expect(makeChoices('title', songs[0] as Song, songs, songs, 'Medium', randomFrom(seed)).filter((t) => /snoekie/i.test(t))).toEqual(['Snoekie'])
    }
  })
})

describe('classical music', () => {
  const old: Song[] = Array.from({ length: 25 }, (_, i) => ({ ...(deck[0] as Song), id: 900 + i, title: `Op. ${i}`, artist: `Composer ${i % 9}`, year: 1700 + i, genre: CLASSICAL }))
  const mixed = [...deck, ...old]
  const count = (from: number, genres: string[], to: number | null = null) => matchingSongs(mixed, { from, to, genres, playlists: [] }).filter((s) => s.genre === CLASSICAL).length
  const play = (settings: Partial<Settings>, seed = 1) =>
    run({ screen: 'settings', settings: { ...DEFAULTS, from: 1950, ...settings }, hosts: ['frog', 'owl'], names: [], host: 'frog', game: null }, { type: 'start', deck: mixed, seed })

  it('joins when picked by name, or with all genres from the earliest year', () => {
    expect([count(1980, [CLASSICAL], 1990), count(1950, []), count(1970, []), count(1950, ['Pop'])]).toEqual([25, 25, 0, 0])
  })
  it('can be played alone, but not in Year or Timeline', () => {
    expect(play({ genres: [CLASSICAL], modes: ['title', 'artist'] }).screen).toBe('pass')
    expect(play({ genres: [CLASSICAL], modes: ['title', 'year'] }).game).toBeNull()
    expect(play({ genres: [CLASSICAL], modes: ['timeline'] }).game).toBeNull()
  })
  it('treats newer pieces like any other song', () => {
    const modern: Song[] = Array.from({ length: 6 }, (_, i) => ({ ...(old[0] as Song), id: 950 + i, title: `Film ${i}`, artist: `Pianist ${i}`, year: 2000 + i }))
    const all = [...mixed, ...modern]
    expect(matchingSongs(all, { from: 2003, to: null, genres: [CLASSICAL], playlists: [] })).toHaveLength(old.length + 3)
    // Wrong answers never mix composers with today's performers.
    for (const choice of makeChoices('artist', modern[0] as Song, all, all, 'Medium', randomFrom(1))) expect(choice).toContain('Pianist')
    for (const choice of makeChoices('artist', old[0] as Song, all, all, 'Hard', randomFrom(1))) expect(choice).toContain('Composer')
  })
  it('never turns up in Year or Timeline, and repeats nothing early', () => {
    for (let seed = 0; seed < 15; seed++) {
      let state = play({ modes: ['title', 'year', 'timeline'], twists: [], target: 2000 }, seed)
      expect(gameOf(state).timelines.flat().every((year) => year >= 1950)).toBe(true)
      const seen = new Set<number>()
      for (let turn = 0; turn < 40; turn++) {
        const { mode, song } = gameOf(state).question
        if (mode !== 'title') expect(song.year).toBeGreaterThanOrEqual(1950)
        expect(seen.has(song.id)).toBe(false)
        seen.add(song.id)
        state = run(reply(state, false), { type: 'next' })
      }
    }
  })
})

describe('a game', () => {
  it('needs 20 matching songs', () => {
    expect(begin({ genres: ['Pop'] }).game).toBeNull()
    expect(begin({ genres: ['Pop', 'Rock'] }).screen).toBe('pass')
  })
  it('gives each player a timeline with one matching year', () => {
    const game = gameOf(begin({ players: 4, from: 1985 }))
    expect(game.timelines).toHaveLength(4)
    expect(game.timelines.every((line) => line.length === 1 && (line[0] ?? 0) >= 1985)).toBe(true)
  })
  it('keeps one mode for a whole round', () => {
    let state = begin({ players: 3, modes: ['year', 'title'], twists: [], target: 2000 })
    const modes: Mode[] = []
    for (let i = 0; i < 9; i++) {
      modes.push(gameOf(state).question.mode)
      state = run(reply(state, false), { type: 'next' })
    }
    expect(modes).toEqual(['year', 'year', 'year', 'title', 'title', 'title', 'year', 'year', 'year'])
  })
  it('passes a miss to the next player to steal, then carries on in order', () => {
    const missed = reply(begin({ players: 3 }), false)
    const game = gameOf(missed)
    expect(missed.screen).toBe('pass')
    expect(playerNow(game)).toBe(1)
    expect(hostNow(missed)).toBe('owl')
    expect(game.crossed).toHaveLength(1)
    expect(game.question.choices).toContain(game.crossed[0])
    expect(fiftyReady(game, missed.settings)).toBe(false)
    const stolen = reply(missed, true, 0)
    expect(gameOf(stolen).scores).toEqual([0, 50, 0])
    expect(gameOf(stolen).streaks).toEqual([0, 0, 0])
    const next = run(stolen, { type: 'next' })
    expect(playerNow(gameOf(next))).toBe(1)
    expect(gameOf(next).crossed).toEqual([])
  })
  it('ends the turn when the steal misses too', () => {
    const state = reply(reply(begin(), false), false)
    expect(state.screen).toBe('reveal')
    expect(gameOf(state).outcome).toEqual({ player: 1, points: 0, notes: [] })
  })
  it('does not offer a steal when playing alone or with Steal off', () => {
    expect(reply(begin({ players: 1 }), false).screen).toBe('reveal')
    expect(reply(begin({ twists: [] }), false).screen).toBe('reveal')
  })
  it('adds a right year to the timeline of whoever placed it', () => {
    const first = reply(begin({ modes: ['timeline'], twists: [] }), true)
    expect(gameOf(first).timelines.map((line) => line.length)).toEqual([2, 1])
    for (let seed = 1; seed < 30; seed++) {
      const start = begin({ modes: ['timeline'] }, seed)
      const game = gameOf(start)
      if (game.question.song.year === game.timelines[0]?.[0]) continue // cannot miss
      const stolen = gameOf(reply(reply(start, false), true))
      expect(stolen.timelines.map((line) => line.length)).toEqual([1, 2])
      expect(stolen.timelines[1]).toEqual(stolen.timelines[1]?.toSorted((a, b) => a - b))
    }
  })
  it('limits replays by difficulty and resets them for a steal', () => {
    const left = (level: Level) => {
      let state = run(begin({ level }), { type: 'ready' })
      for (let i = 0; i < 5; i++) state = run(state, { type: 'replay' })
      return gameOf(state).replays
    }
    expect([left('Easy'), left('Medium'), left('Hard')]).toEqual([5, 1, 0])
    const steal = reply(run(begin(), { type: 'replay' }), false)
    expect(canReplay(gameOf(steal), steal.settings)).toBe(true)
  })
  it('50/50 removes two wrong choices, once per game', () => {
    const state = run(begin({ twists: ['50/50'] }), { type: 'ready' }, { type: 'fifty' })
    const game = gameOf(state)
    expect(new Set(game.cut).size).toBe(2)
    expect(game.cut).not.toContain(game.question.song.title)
    expect(run(state, { type: 'fifty' })).toBe(state)
    expect(game.fiftyUsed).toEqual([true, false])
  })
  it('picks a double round from 2 to 4', () => {
    const rounds = new Set(Array.from({ length: 60 }, (_, seed) => gameOf(begin({}, seed)).doubleRound + 1))
    expect([...rounds].toSorted()).toEqual([2, 3, 4])
  })
})

describe('a clip that does not work', () => {
  it('brings a new song for the same player and mode, with no penalty and 50/50 returned', () => {
    const before = run(begin(), { type: 'ready' }, { type: 'fifty' }, { type: 'replay' })
    const after = run(before, { type: 'skip' })
    const [a, b] = [gameOf(before), gameOf(after)]
    expect(after.screen).toBe('question')
    expect(b.question.song.id).not.toBe(a.question.song.id)
    expect(b.question.serial).toBe(a.question.serial + 1)
    expect(b).toMatchObject({ turn: a.turn, scores: a.scores, streaks: a.streaks, fiftyUsed: [false, false], cut: [], replays: 0, heard: false })
    expect(b.question.mode).toBe(a.question.mode)
  })
  it('blames the connection after two in a row, until a clip plays', () => {
    const failed = run(begin(), { type: 'ready' }, ...Array.from({ length: 3 }, (): Action => ({ type: 'skip' })))
    expect(badConnection(gameOf(failed))).toBe(true)
    expect(badConnection(gameOf(run(failed, { type: 'heard' })))).toBe(false)
    expect(badConnection(gameOf(run(begin(), { type: 'ready' }, { type: 'skip' })))).toBe(false)
  })
  it('ends the turn if it happens on a steal', () => {
    const state = run(reply(begin(), false), { type: 'ready' }, { type: 'skip' })
    expect(state.screen).toBe('reveal')
    expect(gameOf(state).scores).toEqual([0, 0])
  })
})

describe('players', () => {
  it('keeps names in the order of the players, and starts afresh for a new pick', () => {
    const home: State = { screen: 'home', settings: { ...DEFAULTS, players: 2 }, hosts: [], names: [], host: 'frog', game: null }
    const picked = run(home, { type: 'pick' }, { type: 'choose', name: 'Ann ' }, { type: 'choose', name: '' })
    expect([picked.screen, picked.names, picked.hosts.length]).toEqual(['settings', ['Ann', ''], 2])
    expect(picked.names.map((_, i) => playerName(picked.names, i))).toEqual(['Ann', 'Player 2'])
    expect(run(picked, { type: 'pick' }).names).toEqual([])
  })
})

describe('whole games', () => {
  it.each([1, 2, 3, 4])('finishes with %i players, equal turns and one winner', (players) => {
    for (let seed = 0; seed < 40; seed++) {
      const luck = randomFrom(seed + 1000)
      const level = (['Easy', 'Medium', 'Hard'] as const)[seed % 3]
      let state = begin({ ...everything, players, level }, seed)
      let steps = 0
      while (state.screen !== 'end') {
        if (++steps > 3000) throw new Error('the game never ends')
        if (state.screen === 'reveal') state = run(state, { type: 'next' })
        else if (luck() < 0.1) state = run(state, { type: 'ready' }, { type: 'skip' })
        else if (state.screen === 'question') state = reply(state, luck() < 0.6, luck() * 12)
        else state = reply(state, luck() < 0.6, luck() * 12)
      }
      const game = gameOf(state)
      expect((game.turn + 1) % players).toBe(0)
      expect(gameOver(game, state.settings)).toBe(true)
      expect(Math.max(...game.scores)).toBeGreaterThanOrEqual(1000)
      expect(roundNow(game)).toBeGreaterThan(0)
      for (const line of game.timelines) expect(line).toEqual(line.toSorted((a, b) => a - b))
    }
  })
  it.each([1, 3])('gives each of %i players the chosen number of questions', (players) => {
    let state = begin({ players, endBy: 'questions', questions: 5, target: 500, twists: [] })
    let asked = 0
    for (; state.screen !== 'end'; asked++) state = run(reply(state, true), { type: 'next' })
    expect(asked).toBe(5 * players)
    expect(gameOf(state).scores).toEqual(Array(players).fill(500))
  })
  it('is the same again from the same seed', () => expect(begin(everything, 7)).toEqual(begin(everything, 7)))
})

describe('saved settings', () => {
  it('falls back to the defaults', () => {
    for (const bad of [null, 'x', 3, [], { modes: [], clip: 7, players: 9, to: 'x' }]) expect(cleanSettings(bad, 2026)).toEqual(DEFAULTS)
  })
  it('keeps good values and drops unknown ones', () => {
    expect(cleanSettings({ playlists: ['Afrikaans', 'Nope', 'Forever Hits'], genres: ['90s'] }, 2027)).toMatchObject({ playlists: ['Afrikaans', 'Forever Hits'], genres: ['90s'] })
    // Saved before several could be chosen.
    expect(cleanSettings({ playlist: 'Afrikaans' }, 2027).playlists).toEqual(['Afrikaans'])
    expect(cleanSettings({ playlist: null }, 2027).playlists).toEqual([])
    expect(cleanSettings({ genres: ['Pop', 'Polka'], modes: ['year', 'nope'], to: 2026, from: 1960 }, 2027)).toMatchObject({ genres: ['Pop'], modes: ['year'], to: 2026, from: 1960 })
  })
  it('keeps the sliders within their range and steps', () => {
    expect(cleanSettings({ endBy: 'questions', target: 5000, questions: 25 }, 2027)).toMatchObject({ endBy: 'questions', target: 5000, questions: 25 })
    for (const bad of [{ target: 5100, questions: 55 }, { target: 0, questions: 0 }, { target: 1050, questions: 7 }, { target: '900', questions: null }]) {
      expect(cleanSettings(bad, 2027)).toMatchObject({ endBy: 'points', target: 1000, questions: 10 })
    }
  })
  it('leaves out reported songs only', () => {
    const [a, b] = deck as [Song, Song]
    const left = playable(deck, { [a.id]: 'reported', [b.id]: 'failed' })
    expect(left).toHaveLength(deck.length - 1)
    expect(left).toContain(b)
  })
})
