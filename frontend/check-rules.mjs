/**
 * Tries to break into the real Firebase project, to prove the published security rules hold.
 * Run after publishing firebase/database.rules.json:  npm run check:rules --prefix frontend
 * Uses throwaway players and one throwaway room, and deletes them afterwards.
 */
import { deleteApp, initializeApp } from 'firebase/app'
import { deleteUser, inMemoryPersistence, initializeAuth, signInAnonymously } from 'firebase/auth'
import { get, getDatabase, increment, ref, remove, serverTimestamp, set, update } from 'firebase/database'
import { firebaseConfig } from './src/online/firebaseConfig.ts'

const apps = []
const open = async (name, signIn = true) => {
  const app = initializeApp(firebaseConfig, name)
  apps.push(app)
  const user = signIn ? (await signInAnonymously(initializeAuth(app, { persistence: inMemoryPersistence }))).user : null
  const db = getDatabase(app)
  return { user, id: user?.uid, at: (path) => ref(db, path) }
}
let failed = 0
const LIMIT_MS = 10_000
const check = async (wanted, what, action) => {
  let timer
  const slow = new Promise((resolve) => { timer = setTimeout(() => resolve('no reply'), LIMIT_MS) })
  const result = await Promise.race([action().then(() => 'allowed', (e) => (/permission.denied/i.test(`${e.code} ${e.message}`) ? 'refused' : `error: ${e.message}`)), slow])
  clearTimeout(timer)
  if (result !== wanted) failed++
  console.log(`${result === wanted ? 'ok  ' : 'FAIL'} ${what}: ${result}`)
}
const ok = (what, action) => check('allowed', what, action)
const no = (what, action) => check('refused', what, action)

console.warn = () => {} // Firebase prints a warning for every refusal
const [owner, friend, stranger, nobody] = await Promise.all([open('owner'), open('friend'), open('stranger'), open('nobody', false)])
const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join('')
const room = `rooms/${code}`
const fresh = (who, more = {}) => ({
  owner: who.id, created: serverTimestamp(), deck: 'check', setup: '{}', step: 0,
  seats: { frog: who.id }, players: { [who.id]: 'frog' }, online: { [who.id]: true }, ...more,
})
const reply = (more = {}) => ({ answer: 'x', seconds: 1, fifty: false, at: serverTimestamp(), ...more })
const answer = (who, step, id = who.id, value = reply()) => set(who.at(`${room}/answers/s${step}/${id}`), value)

try {
  await no('someone not signed in opens a room', () => set(nobody.at(room), fresh(owner)))
  await no('a room with a badly formed code', () => set(owner.at('rooms/short'), fresh(owner)))
  await no('a room in someone else\'s name', () => set(stranger.at(room), fresh(owner)))
  await no('a room that has already started', () => set(owner.at(room), fresh(owner, { step: 1 })))
  await no('a room with extra data', () => set(owner.at(room), fresh(owner, { junk: 'x' })))
  await ok('the owner opens a room', () => set(owner.at(room), fresh(owner)))
  await no('listing all rooms', () => get(stranger.at('rooms')))
  await no('reading a room without signing in', () => get(nobody.at(room)))
  await no('overwriting someone else\'s room', () => set(stranger.at(room), fresh(stranger)))

  const join = (who, host, id = who.id) => update(who.at(room), { [`seats/${host}`]: id, [`players/${id}`]: host })
  await no('taking a character that is taken', () => join(friend, 'frog'))
  await no('an invented character', () => join(friend, 'dragon'))
  await no('joining as someone else', () => join(friend, 'owl', owner.id))
  await ok('a friend joins', () => join(friend, 'owl'))
  await no('one player holding two characters', () => set(friend.at(`${room}/seats/cat`), friend.id))
  await no('a stranger marked as present', () => set(stranger.at(`${room}/online/${stranger.id}`), true))
  const call = (who, name, id = who.id) => set(who.at(`${room}/names/${id}`), name)
  await ok('the friend gives a name', () => call(friend, 'Ann'))
  await no('naming someone else', () => call(friend, 'Ann', owner.id))
  await no('a name that is too long', () => call(friend, 'x'.repeat(25)))
  await no('a stranger giving a name', () => call(stranger, 'Ann'))
  await ok('the friend is present', () => set(friend.at(`${room}/online/${friend.id}`), true))
  await no('answering in the lobby', () => answer(friend, 0))
  await no('a guest starting the game', () => set(friend.at(`${room}/step`), 1))
  await no('a guest changing the settings', () => set(friend.at(`${room}/setup`), '{"x":1}'))
  await no('a guest deleting the room', () => remove(friend.at(room)))
  await ok('the owner starts', () => set(owner.at(`${room}/step`), 1))

  const ready = (who, step, id = who.id, value = serverTimestamp()) => set(who.at(`${room}/ready/s${step}/${id}`), value)
  const begin = (who, step, value = serverTimestamp()) => set(who.at(`${room}/starts/s${step}`), value)
  await no('changing a name after the start', () => call(friend, 'Bob'))
  await no('a stranger being ready', () => ready(stranger, 1))
  await no('being ready for someone else', () => ready(friend, 1, owner.id))
  await no('being ready for a later question', () => ready(friend, 2))
  await no('being ready at a made-up time', () => ready(friend, 1, friend.id, 5))
  await ok('the friend is ready', () => ready(friend, 1))
  await no('a stranger starting the clip', () => begin(stranger, 1))
  await no('starting a later clip', () => begin(friend, 2))
  await no('starting the clip at a made-up time', () => begin(friend, 1, 5))
  await ok('the friend starts the clip', () => begin(friend, 1))
  await no('starting the clip twice', () => begin(owner, 1))

  await no('joining after the start', () => join(stranger, 'cat'))
  await no('a stranger answering', () => answer(stranger, 1))
  await no('answering for someone else', () => answer(friend, 1, owner.id))
  await no('answering a later question', () => answer(friend, 2))
  await no('an answer with a made-up time', () => answer(friend, 1, friend.id, reply({ at: 5 })))
  await no('an oversized answer', () => answer(friend, 1, friend.id, reply({ answer: 'x'.repeat(201) })))
  await no('an answer with extra data', () => answer(friend, 1, friend.id, reply({ junk: 1 })))
  await ok('the friend answers', () => answer(friend, 1))
  await no('answering twice', () => answer(friend, 1))
  await no('skipping ahead two questions', () => set(friend.at(`${room}/step`), 3))
  await no('a stranger moving the game on', () => set(stranger.at(`${room}/step`), 2))
  await no('a stranger cancelling the question', () => set(stranger.at(`${room}/cancelled/s1`), true))
  await ok('the friend moves the game on', () => set(friend.at(`${room}/step`), 2))
  await no('a second phone moving it on again', () => set(owner.at(`${room}/step`), 2))
  await no('answering a closed question', () => answer(owner, 1))
  await no('going back a question', () => set(owner.at(`${room}/step`), 1))
  await ok('the friend cancels the question', () => set(friend.at(`${room}/cancelled/s2`), true))
  await no('writing outside a room', () => set(owner.at('junk'), 1))

  // Insights: anyone may read the totals and add 1 to them, nothing else. "checks" is a spare counter, so this never changes the real ones.
  const today = Math.floor(Date.now() / 86_400_000)
  const add = (path, by = 1) => set(nobody.at(`stats/${path}`), increment(by))
  await ok('reading the totals without signing in', () => get(nobody.at('stats')))
  await ok('adding 1 to today', () => add(`checks/d${today}`))
  await no('adding 2', () => add(`checks/d${today}`, 2))
  await no('taking 1 away', () => add(`checks/d${today}`, -1))
  await no('adding to another day', () => add(`checks/d${today - 1}`))
  for (const path of ['games/one', 'games/shared', 'players', 'names/Ann', 'music/All', 'modes/title/asked', 'modes/title/right', `days/d${today}`]) await no(`adding 2 to ${path}`, () => add(path, 2))
  await no('wiping the totals', () => remove(owner.at('stats')))
  await no('wiping one total', () => remove(owner.at(`stats/checks/d${today}`)))
  await no('an invented kind of music', () => add('music/junk'))
  await no('an invented kind of question', () => add('modes/junk/asked'))
  await no('a name that is too long for the totals', () => add(`names/${'x'.repeat(25)}`))
  await no('an invented total', () => add('junk'))
} finally {
  await ok('the owner deletes the room', () => remove(owner.at(room)))
  await Promise.allSettled([owner, friend, stranger].map((who) => deleteUser(who.user)))
  await Promise.allSettled(apps.map(deleteApp))
}
console.log(failed ? `\n${failed} checks FAILED: publish firebase/database.rules.json again` : '\nAll security checks passed')
process.exit(failed ? 1 : 0)
