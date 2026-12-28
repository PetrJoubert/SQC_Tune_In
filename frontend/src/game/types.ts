import type { HostId } from '../hosts/art'

export interface Song {
  id: number
  title: string
  artist: string
  year: number
  genre: string
  bpm: number
  /** Empty in the made-up sample deck: the clip is then silent. */
  previewUrl: string
  storeUrl: string
}

export const GENRES = [
  'Pop', 'Rock', 'Indie', 'Metal', 'Hip-hop', 'R&B', 'Soul & Funk', 'Disco', 'Dance', 'House', 'Country',
  'Jazz', 'Blues', 'Reggae', 'Latin', 'K-pop', 'Afrobeats', 'Amapiano', 'Kwaito', 'Afrikaans', 'Gospel', 'Classical / Opera',
]
/** Its music from before FIRST_YEAR names the composer as the artist, and is dated by when it was written. */
export const CLASSICAL = 'Classical / Opera'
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
