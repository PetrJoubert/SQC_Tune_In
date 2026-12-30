import { describe, expect, it } from 'vitest'
import rules from '../../../firebase/database.rules.json'
import { DEFAULTS } from '../game/storage'
import { MODES } from '../game/types'
import { MUSIC, dayKey, gameCounters, nameKey, readInsights } from './insights'

const NOW = Date.UTC(2026, 11, 30, 12)

describe('insights', () => {
  it('counts a game by how it was played and the music chosen', () => {
    expect(gameCounters('one', DEFAULTS)).toEqual(['games/one', 'music/All'])
    expect(gameCounters('shared', { genres: ['80s', 'Classical / Opera'], playlists: [] })).toEqual(['games/shared', 'music/80s', 'music/Classical-Opera'])
    expect(gameCounters('one', { genres: ['80s'], playlists: ['Golden Oldies'] })).toEqual(['games/one', 'music/list-Golden-Oldies'])
  })
  it('uses only counters that the security rules accept', () => {
    const listed = (rule: string) => /matches\(\/\^\((.*?)\)\$\/\)/.exec(rule)?.[1]?.split('|').toSorted()
    expect(listed(rules.rules.stats.music.$name['.write'])).toEqual([...MUSIC.keys()].toSorted())
    expect(listed(rules.rules.stats.modes.$mode.asked['.write'])).toEqual([...MODES].toSorted())
    expect(listed(rules.rules.stats.modes.$mode.right['.write'])).toEqual([...MODES].toSorted())
  })
  it('adds up the totals and puts the favourites first', () => {
    const read = readInsights({
      games: { one: 3, shared: 2 }, players: 4, days: { [dayKey(NOW)]: 2, [dayKey(NOW - 86_400_000)]: 1, d1: 9 },
      music: { 'R-B': 1, All: 3, junk: 99 }, modes: { title: { asked: 10, right: 6 }, year: { asked: 10, right: 2 } },
    }, NOW)
    expect(read).toMatchObject({ games: 5, shared: 2, phones: 4, answers: 20, right: 8 })
    expect(read.music).toEqual([{ label: 'All genres', count: 3 }, { label: 'R&B', count: 1 }])
    expect(read.days.map((day) => day.count)).toEqual([0, 0, 0, 0, 0, 1, 2])
    expect(read.days.at(-1)?.label).toBe('Wed')
    expect(read.modes.map(({ mode }) => mode)).toEqual(['title', 'year'])
  })
  it('counts games by name, whatever the capitals', () => {
    const read = readInsights({ names: { Anna: 5, anna: 2, 'Dr Joe': 6, Ben: 'x', ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`P${i}`, 1])) } }, NOW)
    expect(read.people.slice(0, 2)).toEqual([{ label: 'Anna', count: 7 }, { label: 'Dr Joe', count: 6 }])
    expect([read.names, read.people.length]).toEqual([14, 10])
  })
  it('turns a name into a key that Firebase accepts', () => {
    expect(['Dr. Joe', ' A/B#[1]$% ', '...', 'Zoë'].map(nameKey)).toEqual(['Dr Joe', 'AB1', '', 'Zoë'])
  })
  it('copes with nothing, or nonsense', () => {
    for (const bad of [null, 'x', { games: 'many', music: [], modes: { title: { asked: -4 } } }]) {
      expect(readInsights(bad, NOW)).toMatchObject({ games: 0, phones: 0, names: 0, answers: 0, music: [], modes: [] })
    }
  })
})
