import type { HostId } from '../hosts/art'

export interface Song {
  id: number
  title: string
  artist: string
  year: number
  /** The main one; wrong answers come from it. */
  genre: string
  /** Other genres it also belongs to. */
  also?: string[]
  /** Playlists it is on. */
  lists?: string[]
  bpm: number
  /** Empty in the made-up sample deck: the clip is then silent. */
  previewUrl: string
  storeUrl: string
}

/** Chosen like a genre, but worked out from the year. The number is the first year. */
export const DECADES: Partial<Record<string, number>> = { '80s': 1980, '90s': 1990 }
export const GENRES = [
  '80s', '90s',
  'Pop', 'Rock', 'Indie', 'Metal', 'Hip-hop', 'R&B', 'Soul & Funk', 'Disco', 'Dance', 'House', 'Country',
  'Jazz', 'Blues', 'Reggae', 'Latin', 'K-pop', 'Afrobeats', 'Amapiano', 'Kwaito', 'Afrikaans', 'Gospel', 'Classical / Opera',
]
/** Its music from before FIRST_YEAR names the composer as the artist, and is dated by when it was written. */
export const CLASSICAL = 'Classical / Opera'
/** Petr's own lists, in tools/songs.csv. Each is played on its own and exactly as it is. */
export const PLAYLISTS = ['Forever Hits', 'Golden Oldies', 'Opera and War', 'Afrikaans']
export const MODES = ['title', 'artist', 'year', 'timeline'] as const
export const MODE_NAMES = { title: 'Song', artist: 'Artist', year: 'Year', timeline: 'Timeline' }
export const TARGETS = [500, 1000, 1500, 2000]
export const LEVELS = ['Easy', 'Medium', 'Hard'] as const
export const CLIPS = [5, 10, 20, 30]
export const TWISTS = ['Steal', 'Speed bonus', 'Streaks', 'Double round', '50/50'] as const
export const FIRST_YEAR = 1950
export const THIS_YEAR = new Date().getFullYear()
export const MIN_SONGS = 20

export type Mode = (typeof MODES)[number]
export type Level = (typeof LEVELS)[number]
export type Twist = (typeof TWISTS)[number]
export type Random = () => number

export interface Settings {
  players: number
  from: number
  /** null means the current year, so saved settings do not go stale in January. */
  to: number | null
  /** Empty means all. */
  genres: string[]
  /** Plays this list instead of the years and genres; null means no playlist. */
  playlist: string | null
  modes: Mode[]
  target: number
  level: Level
  clip: number
  twists: Twist[]
}

export interface Question {
  /** Goes up by one for every new question, including replacements. */
  serial: number
  mode: Mode
  song: Song
  /** Titles or artists; empty for Year and Timeline. */
  choices: string[]
}

export interface Outcome {
  player: number
  points: number
  notes: string[]
}

export interface Game {
  seed: number
  deck: Song[]
  matching: Song[]
  /** Matching songs not played yet. */
  queue: Song[]
  turn: number
  doubleRound: number
  scores: number[]
  streaks: number[]
  timelines: number[][]
  fiftyUsed: boolean[]
  question: Question
  /** The player trying to steal, or null on a normal turn. */
  stealer: number | null
  /** Choices no longer available: the first player's miss, or removed by 50/50. */
  crossed: string[]
  cut: string[]
  replays: number
  heard: boolean
  /** Clips in a row that failed to load. */
  failures: number
  outcome: Outcome | null
}

export type Screen = 'home' | 'players' | 'pick' | 'settings' | 'pass' | 'question' | 'reveal' | 'end' | 'songs'

export interface State {
  screen: Screen
  settings: Settings
  /** Hosts chosen so far, by player. */
  hosts: HostId[]
  /** The host on screen outside a game. */
  host: HostId
  game: Game | null
}
