import type { Seat } from '../game/shared'
import { HOST_NAMES } from './voice'

export const nameOf = (seat: Seat): string => seat.name || HOST_NAMES[seat.host]

/** In a one-phone game. Players count from 0. */
export const playerName = (names: string[], player: number): string => names[player] || `Player ${player + 1}`

/** "Anna", "Anna and Ben", "Anna, Ben and 3 more". */
export function listNames(seats: Seat[]): string {
  const names = seats.map(nameOf)
  if (names.length > 3) return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '')
}
