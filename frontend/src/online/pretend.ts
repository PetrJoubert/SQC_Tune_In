/** Rooms kept in this browser's own database (IndexedDB, so tabs cannot overwrite each other), for trying a shared game between tabs offline. Refuses what the real rules refuse. */
import type { Backend } from './backend'
import { stepKey, type StoredRoom } from './room'
import type { Reply } from '../game/shared'

type Stored = StoredRoom & { answers?: Record<string, Record<string, Reply>>; ready?: Record<string, Record<string, number>>; starts?: Record<string, number>; cancelled?: Record<string, true> }
const STORE = 'rooms'

const openStore = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  const request = indexedDB.open('tunein.pretend', 1)
  request.onupgradeneeded = () => request.result.createObjectStore(STORE)
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(new Error('This browser cannot store a pretend room'))
})

export async function openPretend(): Promise<Backend> {
  const db = await openStore()
  const me = (sessionStorage.getItem('pretend.me') ?? crypto.randomUUID())
  sessionStorage.setItem('pretend.me', me)
  const listeners = new Set<() => void>()
  const tabs = new BroadcastChannel('tunein.pretend')
  const tell = () => listeners.forEach((listener) => listener())
  tabs.onmessage = tell

  const read = (code: string): Promise<unknown> => new Promise((resolve) => {
    const request = db.transaction(STORE).objectStore(STORE).get(code)
    request.onsuccess = () => resolve(request.result ?? null)
    request.onerror = () => resolve(null)
  })
  const change = (code: string, step: (room: Stored | null) => Stored | null): Promise<void> => new Promise((resolve, reject) => {
    const work = db.transaction(STORE, 'readwrite')
    const rooms = work.objectStore(STORE)
    const request = rooms.get(code)
    request.onsuccess = () => {
      try {
        const room = step((request.result as Stored | undefined) ?? null)
        if (room) rooms.put(room, code)
        else rooms.delete(code)
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)))
        work.abort()
      }
    }
    work.oncomplete = () => {
      tell()
      tabs.postMessage('')
      resolve()
    }
    work.onerror = () => reject(new Error('The pretend room could not be saved'))
  })
  const need = (room: Stored | null, ok: (room: Stored) => boolean): Stored => {
    if (!room || !ok(room)) throw new Error('PERMISSION_DENIED')
    return room
  }

  return {
    me,
    now: Date.now,
    watch: (code, onRoom, onConnected) => {
      let watching = true
      const listener = () => void read(code).then((room) => { if (watching) onRoom(room) })
      listeners.add(listener)
      onConnected(true)
      listener()
      return () => {
        watching = false
        listeners.delete(listener)
      }
    },
    create: (code, room) => change(code, (old) => {
      if (old) throw new Error('PERMISSION_DENIED')
      return { ...room, created: Date.now() }
    }),
    join: (code, host, name) => change(code, (old) => {
      const room = need(old, (r) => r.step === 0 && (!r.seats[host] || r.seats[host] === me))
      return { ...room, seats: { ...room.seats, [host]: me }, players: { ...room.players, [me]: host }, names: { ...room.names, [me]: name } }
    }),
    arrive: (code) => {
      const mark = (here: boolean) => change(code, (old) => {
        const room = need(old, (r) => Boolean(r.players[me]))
        const { [me]: _, ...others } = room.online
        return { ...room, online: here ? { ...others, [me]: true } : others }
      }).catch(() => undefined)
      const away = () => void mark(false)
      addEventListener('pagehide', away)
      void mark(true)
      return () => {
        removeEventListener('pagehide', away)
        away()
      }
    },
    leave: (code, host) => change(code, (old) => {
      const room = need(old, (r) => r.step === 0 && r.seats[host] === me)
      const without = <T,>(items: Record<string, T>, key: string) => Object.fromEntries(Object.entries(items).filter(([k]) => k !== key))
      return { ...room, seats: without(room.seats as Record<string, string>, host), players: without(room.players, me), online: without(room.online, me) as Record<string, true> }
    }),
    ready: (code, step) => change(code, (old) => {
      const key = stepKey(step)
      const room = need(old, (r) => r.step === step && Boolean(r.players[me]) && !r.ready?.[key]?.[me])
      return { ...room, ready: { ...room.ready, [key]: { ...room.ready?.[key], [me]: Date.now() } } }
    }),
    begin: (code, step) => change(code, (old) => {
      const room = need(old, (r) => r.step === step && Boolean(r.players[me]) && !r.starts?.[stepKey(step)])
      return { ...room, starts: { ...room.starts, [stepKey(step)]: Date.now() } }
    }),
    answer: (code, step, reply) => change(code, (old) => {
      const key = stepKey(step)
      const room = need(old, (r) => r.step === step && Boolean(r.players[me]) && !r.answers?.[key]?.[me])
      return { ...room, answers: { ...room.answers, [key]: { ...room.answers?.[key], [me]: { ...reply, at: Date.now() } } } }
    }),
    cancel: (code, step) => change(code, (old) => {
      const room = need(old, (r) => r.step === step && Boolean(r.players[me]))
      return { ...room, cancelled: { ...room.cancelled, [stepKey(step)]: true } }
    }),
    advance: (code, step) => change(code, (old) => ({
      ...need(old, (r) => step === r.step + 1 && Boolean(r.players[me]) && (r.step > 0 || r.owner === me)), step,
    })),
    remove: (code) => change(code, (old) => {
      need(old, (r) => r.owner === me)
      return null
    }),
  }
}
