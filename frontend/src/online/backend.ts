import type { HostId } from '../hosts/art'
import type { Reply } from '../game/shared'
import type { StoredRoom } from './room'

/** Everything a shared game needs from outside. Each call fails if the security rules refuse it. */
export interface Backend {
  /** This phone's id: the same after a reload. */
  me: string
  /** Server time, so phones with a wrong clock still agree. */
  now: () => number
  watch: (code: string, onRoom: (raw: unknown) => void, onConnected: (connected: boolean) => void) => () => void
  create: (code: string, room: Omit<StoredRoom, 'created'>) => Promise<void>
  join: (code: string, host: HostId, name: string) => Promise<void>
  /** Marks this phone as present until it disconnects. Players only. */
  arrive: (code: string) => () => void
  /** Lobby only: gives the character back. */
  leave: (code: string, host: HostId) => Promise<void>
  /** This phone has the clip loaded and its player is waiting for it. */
  ready: (code: string, step: number) => Promise<void>
  /** Starts the clip on every phone. The first phone to ask sets the time. */
  begin: (code: string, step: number) => Promise<void>
  answer: (code: string, step: number, reply: Omit<Reply, 'at'>) => Promise<void>
  cancel: (code: string, step: number) => Promise<void>
  /** Opens a step. Only the one straight after the current step is accepted, so several phones may ask at once. */
  advance: (code: string, step: number) => Promise<void>
  remove: (code: string) => Promise<void>
}

/** `?together=pretend` plays between tabs of one browser, without Firebase. */
export async function openBackend(): Promise<Backend> {
  if (new URLSearchParams(location.search).get('together') === 'pretend') return (await import('./pretend')).openPretend()
  return (await import('./firebase')).openFirebase()
}
