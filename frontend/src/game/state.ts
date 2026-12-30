/** The whole game as one pure reducer. Randomness comes from the seed kept in the game. */
import { HOSTS, type HostId } from '../hosts/art'
import { draw, enoughSongs, fitsMode, makeChoices, matchingSongs, randomFrom } from './deck'
import { REPLAYS, basePoints, canUseFifty, isOver, modeForRound, ranking, roundOf, score, type Answer } from './rules'
import type { Game, Mode, Random, Settings, Song, State } from './types'

export const HOST_IDS = ['frog', 'elephant', 'owl', 'radio', 'cat', 'squid', 'giraffe', 'lion', 'panda', 'sloth'] as const satisfies readonly (keyof typeof HOSTS)[]

export type Action =
  | { type: 'show'; screen: 'home' | 'players' | 'songs' | 'insights' }
  | { type: 'pick' }
  | { type: 'preview'; host: HostId }
  | { type: 'choose'; name: string }
  | { type: 'set'; settings: Partial<Settings> }
  | { type: 'start'; deck: Song[]; seed: number }
  | { type: 'ready' }
  | { type: 'heard' }
  | { type: 'replay' }
  | { type: 'fifty' }
  | { type: 'answer'; answer: Answer; seconds: number }
  /** The clip did not load and the player asked for a new song: no penalty. */
  | { type: 'skip' }
  | { type: 'next' }
  | { type: 'again' }

export const playerNow = (game: Game): number => game.stealer ?? game.turn % game.scores.length
export const roundNow = (game: Game): number => roundOf(game.turn, game.scores.length)
export const isDoubleRound = (game: Game, settings: Settings): boolean =>
  settings.twists.includes('Double round') && roundNow(game) === game.doubleRound
export const gameOver = (game: Game, settings: Settings): boolean => isOver(game.turn, game.scores, settings)
export const canReplay = (game: Game, settings: Settings): boolean => game.replays < REPLAYS[settings.level]
/** Several clips in a row point to the connection, not to the songs. */
export const badConnection = (game: Game): boolean => game.failures >= 2
export const fiftyReady = (game: Game, settings: Settings): boolean =>
  canUseFifty(settings, game.question.mode, game.fiftyUsed[playerNow(game)] ?? true, game.stealer !== null)

/** The host on screen: the player's own during a game, the winner's at the end. */
export function hostNow({ screen, game, hosts, host }: State): HostId {
  if (!game) return host
  if (screen === 'reveal' && game.outcome) return hosts[game.outcome.player] ?? host
  if (screen === 'end') return hosts[ranking(game.scores)[0] ?? 0] ?? host
  return screen === 'pass' || screen === 'question' ? (hosts[playerNow(game)] ?? host) : host
}

const replaceAt = <T>(items: T[], index: number, value: T): T[] => items.map((item, i) => (i === index ? value : item))

/** Runs a step with the game's random source and stores the seed for the next one. */
function withRandom<T extends { seed: number }>(seed: number, step: (random: Random) => Omit<T, 'seed'>): T {
  const random = randomFrom(seed)
  const result = step(random)
  return { ...result, seed: Math.floor(random() * 4294967296) } as T
}

type QuestionParts = Pick<Game, 'question' | 'queue' | 'stealer' | 'crossed' | 'cut' | 'replays' | 'heard' | 'outcome'>

function ask(
  from: Pick<Game, 'deck' | 'matching' | 'queue'> & { last?: Song }, mode: Mode, serial: number, settings: Settings, random: Random,
): QuestionParts {
  const { song, queue } = draw(from.queue, from.matching, random, mode, from.last)
  const choices = mode === 'title' || mode === 'artist' ? makeChoices(mode, song, from.matching, from.deck, settings.level, random) : []
  return { question: { serial, mode, song, choices }, queue, stealer: null, crossed: [], cut: [], replays: 0, heard: false, outcome: null }
}

function start(settings: Settings, deck: Song[], seed: number): Game | null {
  const matching = matchingSongs(deck, settings)
  if (!enoughSongs(matching, settings.modes)) return null
  const dated = matching.filter((song) => fitsMode(song, 'timeline'))
  const each = <T>(value: () => T): T[] => Array.from({ length: settings.players }, value)
  return withRandom<Game>(seed, (random) => ({
    deck, matching, turn: 0, failures: 0,
    doubleRound: 1 + Math.floor(random() * 3), // rounds 2 to 4, counting from 0
    scores: each(() => 0), streaks: each(() => 0), fiftyUsed: each(() => false),
    timelines: each(() => dated.length ? [(dated[Math.floor(random() * dated.length)] as Song).year] : []),
    ...ask({ deck, matching, queue: [] }, modeForRound(settings.modes, 0), 1, settings, random),
  }))
}

function answer(game: Game, settings: Settings, given: Answer, seconds: number): Pick<State, 'game' | 'screen'> {
  const player = playerNow(game)
  const stealing = game.stealer !== null
  const { mode, song } = game.question
  const timeline = game.timelines[player] ?? []
  const base = basePoints(mode, song, given, timeline)
  const { points, streak, notes } = score({
    base, stealing, seconds, clip: settings.clip, streak: game.streaks[player] ?? 0,
    twists: settings.twists, isDoubleRound: isDoubleRound(game, settings),
  })
  const scored: Game = {
    ...game,
    scores: replaceAt(game.scores, player, (game.scores[player] ?? 0) + points),
    streaks: replaceAt(game.streaks, player, streak),
    timelines: base && mode === 'timeline'
      ? replaceAt(game.timelines, player, timeline.toSpliced(Number(given), 0, song.year))
      : game.timelines,
  }
  if (!base && !stealing && settings.twists.includes('Steal') && game.scores.length > 1) {
    const crossed = typeof given === 'string' ? [given] : []
    return { screen: 'pass', game: { ...scored, stealer: (player + 1) % game.scores.length, crossed, cut: [], replays: 0, heard: false } }
  }
  return { screen: 'reveal', game: { ...scored, outcome: { player, points, notes } } }
}

function skip(game: Game, settings: Settings): Pick<State, 'game' | 'screen'> {
  // The first player has already had a fair go, so a broken steal just ends the turn.
  if (game.stealer !== null) {
    return { screen: 'reveal', game: { ...game, outcome: { player: game.stealer, points: 0, notes: ['clip did not play'] } } }
  }
  const player = playerNow(game)
  const next = withRandom<Game>(game.seed, (random) => ({
    ...game,
    ...ask({ ...game, last: game.question.song }, game.question.mode, game.question.serial + 1, settings, random),
    fiftyUsed: game.cut.length ? replaceAt(game.fiftyUsed, player, false) : game.fiftyUsed,
    failures: game.failures + 1,
  }))
  return { screen: 'question', game: next }
}

export function reduce(state: State, action: Action): State {
  const { settings, game } = state
  switch (action.type) {
    case 'show':
      return { ...state, screen: action.screen, host: hostNow(state), game: null }
    case 'pick':
      return { ...state, screen: 'pick', hosts: [], names: [] }
    case 'preview':
      return state.hosts.includes(action.host) ? state : { ...state, host: action.host }
    case 'choose': {
      if (state.hosts.includes(state.host)) return state
      const hosts = [...state.hosts, state.host]
      const names = [...state.names, action.name.trim()]
      if (hosts.length >= settings.players) return { ...state, hosts, names, screen: 'settings' }
      return { ...state, hosts, names, host: HOST_IDS.find((id) => !hosts.includes(id)) ?? state.host }
    }
    case 'set':
      return { ...state, settings: { ...settings, ...action.settings } }
    case 'start': {
      const started = start(settings, action.deck, action.seed)
      return started ? { ...state, screen: 'pass', game: started } : state
    }
    case 'again':
      return { ...state, screen: 'settings', host: hostNow(state), game: null }
  }
  if (!game) return state
  switch (action.type) {
    case 'ready':
      return { ...state, screen: 'question' }
    case 'heard':
      return { ...state, game: { ...game, heard: true, failures: 0 } }
    case 'replay':
      return canReplay(game, settings) ? { ...state, game: { ...game, replays: game.replays + 1 } } : state
    case 'fifty': {
      if (!fiftyReady(game, settings)) return state
      const { mode, song, choices } = game.question
      const right = mode === 'title' ? song.title : song.artist
      const cut = withRandom<{ seed: number; wrong: string[] }>(game.seed, (random) => {
        const wrong = choices.filter((choice) => choice !== right)
        while (wrong.length > 2) wrong.splice(Math.floor(random() * wrong.length), 1)
        return { wrong }
      })
      return { ...state, game: { ...game, seed: cut.seed, cut: cut.wrong, fiftyUsed: replaceAt(game.fiftyUsed, playerNow(game), true) } }
    }
    case 'answer':
      return state.screen === 'question' ? { ...state, ...answer(game, settings, action.answer, action.seconds) } : state
    case 'skip':
      return state.screen === 'question' ? { ...state, ...skip(game, settings) } : state
    case 'next': {
      if (state.screen !== 'reveal') return state
      if (gameOver(game, settings)) return { ...state, screen: 'end' }
      const turn = game.turn + 1
      const mode = modeForRound(settings.modes, roundOf(turn, game.scores.length))
      const next = withRandom<Game>(game.seed, (random) => ({
        ...game, turn, ...ask({ ...game, last: game.question.song }, mode, game.question.serial + 1, settings, random),
      }))
      return { ...state, screen: 'pass', game: next }
    }
  }
}
