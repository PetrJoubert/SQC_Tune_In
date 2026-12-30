/**
 * Totals over all games, for the Insights page. A phone only ever adds 1 to a few shared counters. The only thing kept about a
 * player is the name they typed for a shared game, with its number of games. Anyone can read it. Plain web requests, so the one-phone game still never loads the Firebase library.
 */
import { GENRES, MODES, PLAYLISTS, type Mode, type Settings } from '../game/types'
import { saveCounted, wasCounted } from '../game/storage'
import { firebaseConfig } from './firebaseConfig'
import { cleanName } from './room'

export type GameKind = 'one' | 'shared'
export interface Bar { label: string; count: number }
export interface Insights {
  games: number
  shared: number
  /** Phones that have played, with or without a name. */
  phones: number
  /** Different names used in shared games. */
  names: number
  /** Shared games by name, most first. */
  people: Bar[]
  answers: number
  right: number
  /** The last seven days, oldest first. */
  days: Bar[]
  /** What was chosen most, best first. */
  music: Bar[]
  /** Kinds of question that have been answered. */
  modes: { mode: Mode; asked: number; right: number }[]
}

const DAY_MS = 86_400_000
const TOP = 5
const TOP_NAMES = 10
const EVERYTHING = 'All genres'

/** Firebase keys may not contain a slash or a dot. */
const key = (name: string) => name.replace(/[^A-Za-z0-9]+/g, '-')
/** Every counter for music, by its key. The security rules list the same keys. */
export const MUSIC = new Map([
  ['All', EVERYTHING],
  ...GENRES.map((genre): [string, string] => [key(genre), genre]),
  ...PLAYLISTS.map((list): [string, string] => [`list-${key(list)}`, `${list} playlist`]),
])
/** The counter for a player's name, without what Firebase refuses in a key; empty when nothing is left. */
export const nameKey = (name: string): string => cleanName(name.normalize('NFC').replace(/[.#$[\]/%]/g, '')).trim()

/** "anna" and "Anna" are one player, shown the way it was typed most. */
function byName(raw: unknown): Bar[] {
  const people = new Map<string, { label: string; count: number; most: number }>()
  for (const [typed, value] of Object.entries(asObject(raw))) {
    const label = nameKey(typed)
    const games = count(value)
    if (!label || !games) continue
    const id = label.toLowerCase()
    const known = people.get(id)
    people.set(id, { label: known && known.most >= games ? known.label : label, count: (known?.count ?? 0) + games, most: Math.max(known?.most ?? 0, games) })
  }
  return [...people.values()].map(({ label, count: games }) => ({ label, count: games })).toSorted((a, b) => b.count - a.count || a.label.localeCompare(b.label))
}
const dayOf = (now: number) => Math.floor(now / DAY_MS)
export const dayKey = (now: number): string => `d${dayOf(now)}`

/** The counters that go up by 1 when a game counts. */
export function gameCounters(kind: GameKind, { genres, playlists }: Pick<Settings, 'genres' | 'playlists'>): string[] {
  const music = playlists.length ? playlists.map((list) => `list-${key(list)}`) : genres.length ? genres.map(key) : ['All']
  return [`games/${kind}`, ...music.map((name) => `music/${name}`)]
}

const asObject = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {})
const count = (value: unknown): number => (Number.isInteger(value) && Number(value) > 0 ? Number(value) : 0)

export function readInsights(raw: unknown, now: number): Insights {
  const { games, players, names, days, music, modes } = asObject(raw)
  const one = count(asObject(games).one)
  const shared = count(asObject(games).shared)
  const kinds = MODES.map((mode) => {
    const asked = count(asObject(asObject(modes)[mode]).asked)
    return { mode, asked, right: Math.min(asked, count(asObject(asObject(modes)[mode]).right)) }
  }).filter(({ asked }) => asked)
  const people = byName(names)
  const sum = (field: 'asked' | 'right') => kinds.reduce((total, kind) => total + kind[field], 0)
  return {
    games: one + shared, shared, phones: count(players), names: people.length, people: people.slice(0, TOP_NAMES), answers: sum('asked'), right: sum('right'), modes: kinds,
    days: Array.from({ length: 7 }, (_, i) => {
      const time = now - (6 - i) * DAY_MS
      return { label: new Date(time).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }), count: count(asObject(days)[dayKey(time)]) }
    }),
    music: [...MUSIC].map(([name, label]) => ({ label, count: count(asObject(music)[name]) }))
      .filter((bar) => bar.count).toSorted((a, b) => b.count - a.count).slice(0, TOP),
  }
}

const asks = (name: string) => new URLSearchParams(location.search).get(name)
/** Only the published game counts, so testing never changes the numbers. */
const counts = () => location.hostname.endsWith('.github.io') && asks('deck') !== 'sample' && asks('together') !== 'pretend'
const address = () => `${firebaseConfig?.databaseURL}/stats.json`

/** Resolves to whether it was counted. A lost count is harmless, so nobody is told and nothing is tried again. */
async function add(counters: string[]): Promise<boolean> {
  if (!firebaseConfig || !counts()) return false
  try {
    const body = JSON.stringify(Object.fromEntries(counters.map((path) => [path, { '.sv': { increment: 1 } }])))
    return (await fetch(`${address()}?print=silent`, { method: 'PATCH', body })).ok
  } catch {
    return false
  }
}

export const countGame = (kind: GameKind, settings: Settings): void => {
  void add(gameCounters(kind, settings))
  void add([`days/${dayKey(Date.now())}`]) // by itself, because it is refused when the phone's date is wrong
}
export const countName = (name: string): void => {
  const key = nameKey(name)
  if (key) void add([`names/${key}`])
}
let countingPlayer = false
/** The first answer ever on this phone also counts the phone. */
export const countAnswer = (mode: Mode, right: boolean): void => {
  if (!countingPlayer && !wasCounted()) {
    countingPlayer = true
    void add(['players']).then((done) => {
      countingPlayer = false
      if (done) saveCounted()
    })
  }
  void add([`modes/${mode}/asked`, ...(right ? [`modes/${mode}/right`] : [])])
}

export async function loadInsights(): Promise<Insights> {
  if (asks('deck') === 'sample') {
    const { default: sample } = await import('../fixtures/insights.sample.json')
    return readInsights({ ...sample, days: Object.fromEntries(sample.days.map((games, i) => [dayKey(Date.now() - i * DAY_MS), games])) }, Date.now())
  }
  const reply = await fetch(address(), { cache: 'no-store' })
  if (!reply.ok) throw new Error(`insights: ${reply.status}`)
  return readInsights(await reply.json(), Date.now())
}
