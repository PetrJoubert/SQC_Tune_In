/** What this phone remembers. Private browsing can block storage, so every access may fail quietly. */
import { CLIPS, ENDINGS, FIRST_YEAR, GENRES, LEVELS, MODES, PLAYLISTS, QUESTIONS, TARGET, THIS_YEAR, TWISTS, type Settings, type Song } from './types'

export const DEFAULTS: Settings = {
  players: 2, from: 1970, to: null, genres: [], playlists: [], modes: ['title'], endBy: 'points', target: 1000, questions: 10, level: 'Medium', clip: 10, twists: ['Steal', '50/50'],
}

const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
const write = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Playing without saved settings is fine.
  }
}

/** Keeps only values this version understands. */
export function cleanSettings(saved: unknown, thisYear: number): Settings {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>
  const oneOf = <T>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback)
  const someOf = <T>(value: unknown, allowed: readonly T[], fallback: T[]): T[] =>
    Array.isArray(value) ? [...new Set(value.filter((v) => allowed.includes(v as T)))] : fallback
  const onSlider = (value: unknown, { min, max, step }: typeof TARGET, fallback: number): number =>
    Number.isInteger(value) && Number(value) >= min && Number(value) <= max && Number(value) % step === 0 ? Number(value) : fallback
  const year = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= FIRST_YEAR && Number(value) <= thisYear
  const to = year(s.to) && s.to < thisYear ? s.to : null
  const from = year(s.from) ? s.from : DEFAULTS.from
  const modes = someOf(s.modes, MODES, DEFAULTS.modes)
  return {
    players: oneOf(s.players, [1, 2, 3, 4], DEFAULTS.players),
    from: Math.min(from, to ?? thisYear), to,
    genres: someOf(s.genres, GENRES, DEFAULTS.genres),
    playlists: someOf(s.playlists ?? [s.playlist], PLAYLISTS, DEFAULTS.playlists), // `playlist` was a single one before
    modes: modes.length ? modes : DEFAULTS.modes,
    endBy: oneOf(s.endBy, ENDINGS, DEFAULTS.endBy),
    target: onSlider(s.target, TARGET, DEFAULTS.target),
    questions: onSlider(s.questions, QUESTIONS, DEFAULTS.questions),
    level: oneOf(s.level, LEVELS, DEFAULTS.level),
    clip: oneOf(s.clip, CLIPS, DEFAULTS.clip),
    twists: someOf(s.twists, TWISTS, DEFAULTS.twists),
  }
}

export const loadSettings = (): Settings => cleanSettings(read('tunein.settings'), THIS_YEAR)
/** Shared games remember their own settings: Steal is not offered, and the speed bonus starts switched on. */
const SHARED_DEFAULTS: Settings = { ...DEFAULTS, twists: ['Speed bonus', '50/50'] }
export function loadSharedSettings(): Settings {
  const settings = cleanSettings(read('tunein.shared') ?? SHARED_DEFAULTS, THIS_YEAR)
  return { ...settings, twists: settings.twists.filter((twist) => twist !== 'Steal') }
}
export const saveSharedSettings = (settings: Settings): void => write('tunein.shared', settings)

/** The player's own name, kept on this phone for the next shared game. */
export const loadName = (): string => {
  const name = read('tunein.name')
  return typeof name === 'string' ? name : ''
}
export const saveName = (name: string): void => write('tunein.name', name)

/** The names last typed for a game on this phone, by player. The first one falls back to the name from shared games. */
export const loadNames = (): string[] => {
  const names = read('tunein.names')
  return Array.from({ length: 4 }, (_, i) => {
    const name: unknown = Array.isArray(names) ? names[i] : null
    return typeof name === 'string' ? name : i ? '' : loadName()
  })
}
export const saveNames = (names: string[]): void => write('tunein.names', names)

/** Background music stays on unless this phone switched it off. */
export const loadMusic = (): boolean => read('tunein.music') !== false
export const saveMusic = (on: boolean): void => write('tunein.music', on)

/** Whether this phone has been counted as a player. */
export const wasCounted = (): boolean => read('tunein.counted') === true
export const saveCounted = (): void => write('tunein.counted', true)
/** The last shared game this phone counted, so a reload does not count it twice. */
export const loadCountedRoom = (): unknown => read('tunein.countedroom')
export const saveCountedRoom = (code: string): void => write('tunein.countedroom', code)

/** The last room this phone opened, so it can be deleted when the next one opens. */
export const loadRoomCode = (): unknown => read('tunein.room')
export const saveRoomCode = (code: string | null): void => write('tunein.room', code)

export const saveSettings = (settings: Settings): void => write('tunein.settings', settings)

/** How each clip behaved on this phone. "reported" is flagged as not working: it did not load, and the player asked for a new song. */
export type ClipResult = 'ok' | 'failed' | 'reported'
export type SongLog = Record<string, ClipResult>

export function loadLog(): SongLog {
  const saved = read('tunein.songlog')
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
  return Object.fromEntries(Object.entries(saved).filter(([, v]) => v === 'ok' || v === 'failed' || v === 'reported'))
}
export const saveLog = (log: SongLog): void => write('tunein.songlog', log)

/** Flagged songs stay out of later games until the log is cleared. A failure alone may only be a weak signal, so it does not count. */
export const playable = (deck: Song[], log: SongLog): Song[] => deck.filter((song) => log[song.id] !== 'reported')
