import { CHOICES } from './rules'
import { CLASSICAL, DECADES, FIRST_YEAR, MIN_SONGS, type Level, type Mode, type Random, type Settings, type Song } from './types'

/** A small repeatable random source (mulberry32), so a game can be replayed from its seed. */
export function randomFrom(seed: number): Random {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffle<T>(items: readonly T[], random: Random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const held = out[i] as T
    out[i] = out[j] as T
    out[j] = held
  }
  return out
}

/** Older classical music and opera: the "artist" is the composer. Newer pieces name the performer, like any other song. */
export const isComposed = (song: Song): boolean => song.genre === CLASSICAL && song.year < FIRST_YEAR

/** A song can belong to several genres, and also to a decade. */
export function inGenre(song: Song, genre: string): boolean {
  const start = DECADES[genre]
  if (start) return song.year >= start && song.year < start + 10
  return song.genre === genre || Boolean(song.also?.includes(genre))
}

export function matchingSongs(deck: Song[], settings: Pick<Settings, 'from' | 'to' | 'genres' | 'playlists'>): Song[] {
  const { from, to, genres, playlists } = settings
  if (playlists.length) return deck.filter((s) => s.lists?.some((list) => playlists.includes(list)))
  // The earliest setting means "or earlier". A decade, or Classical / Opera for its old pieces, counts whatever the years.
  const inYears = (s: Song) => (s.year >= from || from === FIRST_YEAR) && s.year <= (to ?? Infinity)
  return deck.filter((s) => (genres.length ? genres.some((g) => inGenre(s, g) && (DECADES[g] || isComposed(s) || inYears(s))) : inYears(s)))
}

/** Year and Timeline cannot use music from before the year slider starts. */
export const fitsMode = (song: Song, mode: Mode): boolean => (mode !== 'year' && mode !== 'timeline') || song.year >= FIRST_YEAR

/** Every chosen mode needs enough songs of its own. */
export const enoughSongs = (matching: Song[], modes: Mode[]): boolean =>
  modes.every((mode) => matching.filter((song) => fitsMode(song, mode)).length >= MIN_SONGS)

/** The next unplayed song that suits the mode. Songs repeat only once every suitable one has played. */
export function draw(queue: Song[], matching: Song[], random: Random, mode: Mode, last?: Song): { song: Song; queue: Song[] } {
  const suits = (song: Song) => fitsMode(song, mode)
  let pile = queue
  if (!pile.some(suits)) {
    const fresh = shuffle(matching.filter(suits), random)
    if (fresh.length > 1 && fresh[0]?.id === last?.id) fresh.push(fresh.shift() as Song)
    pile = [...fresh, ...queue]
  }
  const at = pile.findIndex(suits)
  const song = pile[at]
  if (!song) throw new Error('There are no matching songs')
  return { song, queue: pile.toSpliced(at, 1) }
}

const decade = (song: Song) => Math.floor(song.year / 10)

/** What an answer says, for comparing: "Snoekie (Live)" is "snoekie"; "A & B" is both "a" and "b". */
function says(field: 'title' | 'artist', text: string): string[] {
  const parts = field === 'artist' ? text.split(/\s*(?:,|&)\s*/) : [text]
  return parts.map((part) => {
    const plain = part.replace(/[([].*?[)\]]/g, '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
    return plain || part
  })
}

/** The right answer plus wrong ones, in random order. No two answers may overlap, such as an artist and their duet. Each pool is used up before widening to the next. */
export function makeChoices(
  field: 'title' | 'artist', song: Song, matching: Song[], deck: Song[], level: Level, random: Random,
): string[] {
  const sameGenre = (s: Song) => s.genre === song.genre && isComposed(s) === isComposed(song)
  const sameEra = (s: Song) => sameGenre(s) && decade(s) === decade(song)
  const pools: Record<Level, Song[][]> = {
    Easy: [deck],
    Medium: [matching.filter(sameGenre), deck.filter(sameGenre), deck],
    Hard: [deck.filter(sameEra), deck.filter(sameGenre), deck],
  }
  const choices = [song[field]]
  const said = new Set(says(field, song[field]))
  for (const pool of pools[level]) {
    for (const other of shuffle(pool, random)) {
      if (choices.length >= CHOICES[level]) break
      const meaning = says(field, other[field])
      if (meaning.some((part) => said.has(part))) continue
      choices.push(other[field])
      for (const part of meaning) said.add(part)
    }
  }
  return shuffle(choices, random)
}
