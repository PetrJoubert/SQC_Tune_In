import { CHOICES } from './rules'
import type { Level, Random, Settings, Song } from './types'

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

export function matchingSongs(deck: Song[], settings: Pick<Settings, 'from' | 'to' | 'genres'>): Song[] {
  const { from, to, genres } = settings
  return deck.filter((s) => s.year >= from && s.year <= (to ?? Infinity) && (!genres.length || genres.includes(s.genre)))
}

/** The next unplayed song. Starts again only once every matching song has played. */
export function draw(queue: Song[], matching: Song[], random: Random, last?: Song): { song: Song; queue: Song[] } {
  let pile = queue
  if (!pile.length) {
    pile = shuffle(matching, random)
    if (pile.length > 1 && pile[0]?.id === last?.id) pile.push(pile.shift() as Song)
  }
  const [song, ...rest] = pile
  if (!song) throw new Error('There are no matching songs')
  return { song, queue: rest }
}

const decade = (song: Song) => Math.floor(song.year / 10)

/** The right answer plus wrong ones, in random order. Each pool is used up before widening to the next. */
export function makeChoices(
  field: 'title' | 'artist', song: Song, matching: Song[], deck: Song[], level: Level, random: Random,
): string[] {
  const sameGenre = (s: Song) => s.genre === song.genre
  const sameEra = (s: Song) => sameGenre(s) && decade(s) === decade(song)
  const pools: Record<Level, Song[][]> = {
    Easy: [deck],
    Medium: [matching.filter(sameGenre), deck.filter(sameGenre), deck],
    Hard: [deck.filter(sameEra), deck.filter(sameGenre), deck],
  }
  const choices = new Set([song[field]])
  for (const pool of pools[level]) {
    for (const other of shuffle(pool, random)) {
      if (choices.size >= CHOICES[level]) break
      choices.add(other[field])
    }
  }
  return shuffle([...choices], random)
}
