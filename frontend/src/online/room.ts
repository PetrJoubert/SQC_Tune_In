/** How a room is stored and shared. Anything read from a room may have been written by someone else's phone, so it is checked. */
import type { HostId } from '../hosts/art'
import type { Reply, Room } from '../game/shared'
import { HOST_IDS } from '../game/state'
import { cleanSettings } from '../game/storage'
import { THIS_YEAR, type Settings } from '../game/types'

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // 32, without I, O, 0 and 1
export const ROOM_HOURS = 24
export const MAX_SKIP = 200
export const NAME_LENGTH = 12

/** One line, no odd characters, at most 12 letters. */
export const cleanName = (typed: string): string =>
  Array.from(typed.replace(/[\p{C}\s]+/gu, ' ').trimStart()).slice(0, NAME_LENGTH).join('')

export const isCode = (text: string): boolean => /^[A-HJ-NP-Z2-9]{6}$/.test(text)
export const newCode = (): string => Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => LETTERS[n % 32]).join('')

/** What a player typed or pasted: capitals, spaces and dashes do not matter, and a whole invite works too. */
export function readCode(typed: string): string {
  const link = /[?&]room=([a-z0-9]{6})/i.exec(typed)
  return (link?.[1] ?? typed.replace(/[^a-z0-9]/gi, '').slice(0, 6)).toUpperCase()
}

/** The stored form. Settings are one text value, because Firebase drops empty lists. */
export interface StoredRoom {
  owner: string
  created: unknown
  deck: string
  setup: string
  step: number
  seats: Partial<Record<HostId, string>>
  players: Record<string, HostId>
  names: Record<string, string>
  online: Record<string, true>
}

export const packSetup = (settings: Settings, seed: number, skip: number[]): string =>
  JSON.stringify({ settings, seed, skip: skip.slice(0, MAX_SKIP) })

const asObject = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {})
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** Steps are stored as s1, s2...: Firebase would turn plain numbers into a list. */
export const stepKey = (step: number): string => `s${step}`
const stepOf = (key: string): number => (/^s\d{1,4}$/.test(key) ? Number(key.slice(1)) : 0)

function readReply(value: unknown): Reply | null {
  const { answer, seconds, fifty, at } = asObject(value)
  if ((typeof answer !== 'string' && !isNumber(answer)) || !isNumber(seconds) || !isNumber(at)) return null
  return { answer, seconds: Math.max(0, seconds), fifty: fifty === true, at }
}

export function readRoom(raw: unknown): Room | null {
  const { owner, created, deck, setup, step, seats, players, names, online, answers, ready, starts, cancelled } = asObject(raw)
  if (typeof owner !== 'string' || typeof deck !== 'string' || typeof setup !== 'string' || !isNumber(created)) return null
  if (!Number.isInteger(step) || Number(step) < 0) return null
  let plan: Record<string, unknown>
  try {
    plan = asObject(JSON.parse(setup))
  } catch {
    return null
  }
  if (!isNumber(plan.seed)) return null
  const byStep = Object.entries(asObject(answers)).filter(([key]) => stepOf(key)).map(([key, replies]) => {
    const read = Object.entries(asObject(replies)).map(([id, reply]) => [id, readReply(reply)] as const)
    return [stepOf(key), Object.fromEntries(read.filter((entry): entry is readonly [string, Reply] => entry[1] !== null))]
  })
  const readyByStep = Object.entries(asObject(ready)).filter(([key]) => stepOf(key)).map(([key, times]) =>
    [stepOf(key), Object.fromEntries(Object.entries(asObject(times)).filter((entry): entry is [string, number] => isNumber(entry[1])))])
  const startTimes = Object.entries(asObject(starts)).filter(([key, time]) => stepOf(key) && isNumber(time)).map(([key, time]) => [stepOf(key), time])
  return {
    owner, created, deck, seed: plan.seed, step: Number(step),
    settings: cleanSettings(plan.settings, THIS_YEAR),
    skip: Array.isArray(plan.skip) ? plan.skip.filter(isNumber) : [],
    seats: HOST_IDS.flatMap((host) => {
      const id = asObject(seats)[host]
      if (typeof id !== 'string' || asObject(players)[id] !== host) return []
      const name = asObject(names)[id]
      return [{ host, id, name: typeof name === 'string' ? cleanName(name).trim() : '', online: asObject(online)[id] === true }]
    }),
    answers: Object.fromEntries(byStep),
    ready: Object.fromEntries(readyByStep),
    starts: Object.fromEntries(startTimes),
    cancelled: Object.keys(asObject(cancelled)).map(stepOf).filter(Boolean),
  }
}

export const isTooOld = (room: Room, now: number): boolean => now - room.created > ROOM_HOURS * 3_600_000

/** Keeps `deck=sample` and `together=pretend`, so testing works through an invite too. */
export function inviteLink(code: string, here: string): string {
  const from = new URL(here)
  const link = new URL(from.pathname, from.origin)
  link.searchParams.set('room', code)
  if (from.searchParams.get('deck') === 'sample') link.searchParams.set('deck', 'sample')
  if (from.searchParams.get('together') === 'pretend') link.searchParams.set('together', 'pretend')
  return link.href
}

export const whatsappLink = (invite: string, code: string): string =>
  `https://wa.me/?text=${encodeURIComponent(`Join my Tune In game: ${invite}\n\nOr tap Join Game and enter the code ${code}`)}`
