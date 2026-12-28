import { initializeApp } from 'firebase/app'
import { browserLocalPersistence, indexedDBLocalPersistence, initializeAuth, inMemoryPersistence, signInAnonymously } from 'firebase/auth'
import { getDatabase, goOffline, goOnline, onDisconnect, onValue, ref, remove, serverTimestamp, set, update } from 'firebase/database'
import type { Backend } from './backend'
import { firebaseConfig } from './firebaseConfig'
import { stepKey } from './room'

const AWAY_MS = 5000

let opened: Promise<Backend> | undefined
/** One connection for the whole visit. A failed attempt can be tried again. */
export const openFirebase = (): Promise<Backend> => (opened ??= connect().catch((error: unknown) => {
  opened = undefined
  throw error
}))

let app: ReturnType<typeof initializeApp> | undefined
let auth: ReturnType<typeof initializeAuth> | undefined

async function connect(): Promise<Backend> {
  if (!firebaseConfig) throw new Error('Shared games are not set up yet.')
  app ??= initializeApp(firebaseConfig)
  auth ??= initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence] })
  await auth.authStateReady()
  const me = (auth.currentUser ?? (await signInAnonymously(auth)).user).uid
  const db = getDatabase(app)
  const at = (code: string, path = '') => ref(db, `rooms/${code}${path}`)

  let offset = 0
  onValue(ref(db, '.info/serverTimeOffset'), (snapshot) => { offset = Number(snapshot.val()) || 0 })

  // A phone that was locked may hold a dead connection for a while, so open a fresh one.
  let hiddenAt = 0
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now()
    else if (Date.now() - hiddenAt > AWAY_MS) {
      goOffline(db)
      goOnline(db)
    }
  })

  return {
    me,
    now: () => Date.now() + offset,
    watch: (code, onRoom, onConnected) => {
      const stops = [
        onValue(at(code), (snapshot) => onRoom(snapshot.val()), () => onRoom(null)),
        onValue(ref(db, '.info/connected'), (snapshot) => onConnected(snapshot.val() === true)),
      ]
      return () => stops.forEach((stop) => stop())
    },
    create: (code, room) => set(at(code), { ...room, created: serverTimestamp() }),
    join: (code, host, name) => update(at(code), { [`seats/${host}`]: me, [`players/${me}`]: host, [`names/${me}`]: name || null }),
    arrive: (code) => {
      const mine = at(code, `/online/${me}`)
      const stop = onValue(ref(db, '.info/connected'), (snapshot) => {
        if (snapshot.val() !== true) return
        // The server is told what to do on a lost connection before it is told we are here.
        onDisconnect(mine).remove().then(() => set(mine, true)).catch(() => undefined)
      })
      return () => {
        stop()
        onDisconnect(mine).cancel().catch(() => undefined)
        remove(mine).catch(() => undefined)
      }
    },
    leave: (code, host) => update(at(code), { [`seats/${host}`]: null, [`players/${me}`]: null, [`names/${me}`]: null, [`online/${me}`]: null }),
    ready: (code, step) => set(at(code, `/ready/${stepKey(step)}/${me}`), serverTimestamp()),
    begin: (code, step) => set(at(code, `/starts/${stepKey(step)}`), serverTimestamp()),
    answer: (code, step, reply) => set(at(code, `/answers/${stepKey(step)}/${me}`), { ...reply, at: serverTimestamp() }),
    cancel: (code, step) => set(at(code, `/cancelled/${stepKey(step)}`), true),
    advance: (code, step) => set(at(code, '/step'), step),
    remove: (code) => remove(at(code)),
  }
}
