/** One game on several phones. The room holds the facts; `playShared` turns them into the game on every phone. */
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { clipPlayer } from '../audio/clipPlayer'
import { music } from '../audio/music'
import { cheer, groan, jingle } from '../audio/sfx'
import { TUNE_BPM } from '../audio/tune'
import { enoughSongs, matchingSongs } from '../game/deck'
import { loadDeck } from '../game/loadDeck'
import { basePoints, type Answer } from '../game/rules'
import { clipStart, deckMark, leader, mayCarryOn, nextMove, ownGame, playShared, waitingFor, type Room } from '../game/shared'
import { HOST_IDS, reduce, type Action } from '../game/state'
import { loadCountedRoom, loadLog, loadName, loadRoomCode, loadSharedSettings, playable, saveCountedRoom, saveLog, saveName, saveRoomCode, saveSharedSettings } from '../game/storage'
import type { Game, Song } from '../game/types'
import type { HostId } from '../hosts/art'
import { CALM, type Mood } from '../hosts/mood'
import { Phone } from '../hosts/Phone'
import { speech } from '../hosts/speech'
import { line } from '../hosts/voice'
import { Waves } from '../hosts/Waves'
import { countAnswer, countGame, countName } from '../online/insights'
import { openBackend, type Backend } from '../online/backend'
import { inviteLink, isCode, isTooOld, newCode, packSetup, readRoom, whatsappLink } from '../online/room'
import { MusicButton } from './MusicButton'
import { Question } from './Question'
import { NameInput } from './parts'
import { Pick, Settings } from './Setup'
import { EnterCode, Final, GetReady, Lobby, Notice, Ready, Results, Waiting } from './Shared'

const PREVIEW_BPM = 116
const PREVIEW_MS = 2500
const TICK_MS = 250
const LOST_AFTER_MS = 3000
const newSeed = () => Math.floor(Math.random() * 4294967296)

/** A weak signal often fails once and works a second later. */
async function patiently<T>(attempt: () => Promise<T>): Promise<T> {
  for (const wait of [800, 2500]) {
    try {
      return await attempt()
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Shared games')) throw error
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
  return attempt()
}

/** Keeps the room in the address, so a reload comes back to the same game. */
function showInAddress(code: string | null): void {
  const url = new URL(location.href)
  if (code) url.searchParams.set('room', code)
  else url.searchParams.delete('room')
  history.replaceState(null, '', url)
}

export default function SharedApp({ invited, joining, onExit }: { invited: string | null; joining: boolean; onExit: () => void }) {
  const [backend, setBackend] = useState<Backend | null>(null)
  const [deck, setDeck] = useState<Song[]>([])
  const [problem, setProblem] = useState('')
  const [code, setCode] = useState(invited)
  const [room, setRoom] = useState<Room | null>(null)
  const [missing, setMissing] = useState(false)
  const [connected, setConnected] = useState(true)
  /** Disconnected for long enough to say so. */
  const [lost, setLost] = useState(false)
  const [name, setName] = useState(loadName)
  const [picked, setPicked] = useState<HostId>('frog')
  const [stage, setStage] = useState<'pick' | 'settings'>('pick')
  const [settings, setSettings] = useState(loadSharedSettings)
  const [busy, setBusy] = useState(false)
  /** This player's own side of the question they tapped I'm ready for. */
  const [own, setOwn] = useState<Game | null>(null)
  const ownNow = useRef(own)
  const [clip, setClip] = useState<'loading' | 'loaded' | 'failed'>('loading')
  /** The step this phone has answered, before the room confirms it. */
  const [sent, setSent] = useState(0)
  /** The step whose answer was refused, so the player knows to tap again. */
  const [refused, setRefused] = useState(0)
  const [atFinal, setAtFinal] = useState(false)
  const [now, setNow] = useState(0)
  /** The host's mood, and the result it came after. A newer result replaces it. */
  const [felt, setFelt] = useState({ after: 0, mood: CALM })
  const [nodding, setNodding] = useState(false)
  const nodTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const startedAt = useRef<number | null>(null)
  const player = useSyncExternalStore(clipPlayer.subscribe, clipPlayer.getState)

  const me = backend?.me ?? ''
  const mark = useMemo(() => deckMark(deck), [deck])
  const game = useMemo(() => (room && room.deck === mark ? playShared(room, deck) : null), [room, deck, mark])
  const seat = room?.seats.findIndex((s) => s.id === me) ?? -1
  const seated = seat >= 0
  const question = game?.question ?? null
  const songs = useMemo(() => playable(deck, loadLog()), [deck])
  const matching = useMemo(() => matchingSongs(songs, settings), [songs, settings])

  const badLink = invited !== null && !isCode(invited)
  const connect = useCallback(() => {
    if (badLink) return
    Promise.all([patiently(openBackend), patiently(loadDeck)]).then(
      ([opened, loaded]) => { setBackend(opened); setDeck(loaded) },
      (error: unknown) => setProblem(error instanceof Error && error.message.startsWith('Shared games') ? error.message : 'Could not connect. Check your internet.'),
    )
  }, [badLink])
  useEffect(connect, [connect])
  const retry = () => {
    setProblem('')
    connect()
  }
  useEffect(() => {
    speech.say(invited ? "You're invited! Pick a character." : joining ? 'Got a code? Type it in.' : 'More phones, more noise. Pick a character.')
  }, [invited, joining])
  useEffect(() => saveSharedSettings(settings), [settings])
  useEffect(() => () => clipPlayer.load(''), [])
  // Background music until the game starts, never during it: it would cover the clips.
  // An invite may lead back into a running game, so then it waits until the room is known.
  const withMusic = room ? !room.step : invited === null
  const musicOn = useSyncExternalStore(music.subscribe, music.isPlaying)
  useEffect(() => music.allow(withMusic), [withMusic])
  // In the lobby every phone plays the same moment of the track.
  const inLobby = seated && withMusic
  useEffect(() => {
    if (!backend || !inLobby) return
    music.follow(() => backend.now() / 1000)
    return () => music.follow(null)
  }, [backend, inLobby])

  useEffect(() => {
    if (!backend || !code || !isCode(code)) return
    return backend.watch(code, (raw) => {
      const next = readRoom(raw)
      // A finished game is deleted by its owner; keep showing the last we saw of it.
      if (next) setRoom(next)
      setMissing(!next)
    }, setConnected)
  }, [backend, code])

  useEffect(() => (backend && code && seated ? backend.arrive(code) : undefined), [backend, code, seated])

  useEffect(() => {
    const timer = setTimeout(() => setLost(!connected), connected ? 0 : LOST_AFTER_MS)
    return () => clearTimeout(timer)
  }, [connected])

  // Any phone may start or close the question. The first one does it; the rest are refused, which is harmless.
  const live = Boolean(question) && connected && !missing
  useEffect(() => {
    if (!backend || !code || !room || !seated || !live) return
    const tick = () => {
      const time = backend.now()
      setNow(time)
      const move = nextMove(room)
      if (move === 'start') backend.begin(code, room.step).catch(() => undefined)
      if (move === 'close') backend.advance(code, room.step + 1).catch(() => undefined)
    }
    tick()
    const timer = setInterval(tick, TICK_MS)
    return () => clearInterval(timer)
  }, [backend, code, room, seated, live])

  // Load the next clip as soon as it is known, so it is ready for the tap.
  const serial = question?.serial ?? 0
  const url = question?.song.previewUrl ?? ''
  const clipAt = game?.clipAt ?? 0
  useEffect(() => {
    if (serial) clipPlayer.load(url, clipAt)
    else clipPlayer.stop()
  }, [serial, url, clipAt])

  const lastStep = game?.last?.step ?? 0
  const lastPoints = game?.last?.outcomes[seat]?.points ?? 0
  const myHost = room?.seats[seat]?.host
  useEffect(() => {
    if (!lastStep || !myHost) return
    if (lastPoints > 0) cheer()
    else groan()
    speech.say(line(myHost, lastPoints > 0 ? 'right' : 'wrong'))
  }, [lastStep, lastPoints, myHost])
  const mood: Mood = felt.after === lastStep ? felt.mood : { kind: lastPoints > 0 ? 'happy' : 'sad', confetti: lastPoints > 0, key: lastStep * 1000 }
  const feel = (kind: Mood['kind'], confetti = false) => setFelt({ after: lastStep, mood: { kind, confetti, key: mood.key + 1 } })

  const setOwnNow = (next: Game | null) => {
    ownNow.current = next
    setOwn(next)
  }
  /** Replay, 50/50 and "heard" work as in the one-phone game. */
  const actOwn = (action: Action) => {
    if (!room || !ownNow.current) return
    setOwnNow(reduce({ screen: 'question', settings: room.settings, hosts: [], names: [], host: 'frog', game: ownNow.current }, action).game)
  }

  const quit = () => {
    if (backend && code && room && !missing) {
      if (room.step === 0) {
        const left = room.owner === me ? backend.remove(code) : myHost ? backend.leave(code, myHost) : undefined
        left?.catch(() => undefined)
      } else if (room.owner === me && game && !game.question) backend.remove(code).catch(() => undefined)
    }
    clipPlayer.stop()
    showInAddress(null)
    onExit()
  }

  const joinAs = async (host: HostId) => {
    if (!backend || busy) return
    if (!code) {
      setStage('settings')
      speech.say(line(host, 'settings'))
      return
    }
    setBusy(true)
    try {
      await backend.join(code, host, name.trim())
      speech.say(line(host, 'home'))
    } catch {
      speech.say('That did not work. Try another character.')
    }
    setBusy(false)
  }

  /** The code is checked by looking for the room, so a wrong one leads back here. */
  const [wrongCode, setWrongCode] = useState('')
  const enter = (typed: string) => {
    setMissing(false)
    setRoom(null)
    setWrongCode('')
    setCode(typed)
    showInAddress(typed)
    speech.say('Pick a character.')
  }
  const enterAgain = () => {
    setWrongCode('No game has that code. Check it and try again.')
    setCode(null)
    setMissing(false)
    showInAddress(null)
  }

  const open = async () => {
    if (!backend || busy) return
    setBusy(true)
    const old = loadRoomCode()
    if (typeof old === 'string' && isCode(old)) await backend.remove(old).catch(() => undefined)
    const fresh = newCode()
    const reported = Object.entries(loadLog()).filter(([, result]) => result === 'reported').map(([id]) => Number(id))
    try {
      await backend.create(fresh, {
        owner: me, deck: mark, setup: packSetup(settings, newSeed(), reported), step: 0,
        seats: { [picked]: me }, players: { [me]: picked }, names: name.trim() ? { [me]: name.trim() } : {}, online: { [me]: true },
      })
      saveRoomCode(fresh)
      showInAddress(fresh)
      setCode(fresh)
      speech.say('Now send the invite. I will wait here.')
    } catch {
      setProblem('Could not open a game. Check your internet.')
    }
    setBusy(false)
  }

  const play = async () => {
    const playing = ownNow.current?.question.serial
    if (!room || !playing) return
    await clipPlayer.play(room.settings.clip)
    if (ownNow.current?.question.serial !== playing) return
    const { status } = clipPlayer.getState()
    if (status === 'playing') {
      startedAt.current ??= performance.now()
      actOwn({ type: 'heard' })
    }
  }

  const startAt = room ? clipStart(room) : null
  const holding = own !== null && own.question.serial === serial && clip === 'loaded'
  const startClip = useEffectEvent(() => { if (!ownNow.current?.heard) void play() })
  // Every phone un-mutes its clip at the same moment.
  useEffect(() => {
    if (!backend || startAt === null || !holding) return
    const timer = setTimeout(startClip, Math.max(0, startAt - backend.now()))
    return () => clearTimeout(timer)
  }, [backend, startAt, holding, serial])

  /** Must run inside the tap, because iPhone only allows sound from a tap. The clip runs silently until everyone is ready. */
  const holdClip = () => {
    if (!backend || !code || !question) return
    const step = question.serial
    const still = () => ownNow.current?.question.serial === step
    setClip('loading')
    clipPlayer.hold().then(() => {
      if (!still()) return
      setClip('loaded')
      backend.ready(code, step).catch(() => undefined) // refused after a reload, when it is already there
    }, () => { if (still()) setClip('failed') })
  }
  const ready = () => {
    if (!game || !question || !myHost) return
    startedAt.current = null
    setOwnNow(ownGame(game, question, seat, newSeed()))
    feel('')
    speech.say(line(myHost, 'listen'))
    holdClip()
  }
  const answer = (given: Answer) => {
    const mine = ownNow.current
    if (!backend || !code || !mine || sent === mine.question.serial) return
    const seconds = startedAt.current === null ? 0 : (performance.now() - startedAt.current) / 1000
    clipPlayer.stop()
    setSent(mine.question.serial)
    // Normally refused only when the question has just closed, and the results are then on their way. Otherwise let them try again.
    backend.answer(code, mine.question.serial, { answer: given, seconds: Math.min(seconds, 3600), fifty: mine.cut.length > 0 }).then(() => {
      const { mode, song } = mine.question
      countAnswer(mode, basePoints(mode, song, given, mine.timelines[0] ?? []) > 0)
      if (!room || loadCountedRoom() === code) return
      saveCountedRoom(code)
      countName(room.seats[seat]?.name ?? '')
      if (room.owner === me) countGame('shared', room.settings) // one phone counts the game: the one that opened it
    }, () => { setSent(0); setRefused(mine.question.serial) })
  }
  /** Offered only when the clip did not load on this phone. */
  const newSong = () => {
    if (!backend || !code || !question || !room) return
    // After two in a row it is more likely the connection than the songs.
    const nothingLoads = [1, 2].every((back) => room.cancelled.includes(question.serial - back))
    if (!nothingLoads) saveLog({ ...loadLog(), [question.song.id]: 'reported' })
    clipPlayer.stop()
    speech.say('Noted. New song for everyone.')
    backend.cancel(code, question.serial).catch(() => undefined)
  }
  const preview = (id: HostId) => {
    setPicked(id)
    speech.say(line(id, 'home'))
    if (!musicOn) jingle()
    clearTimeout(nodTimer.current)
    setNodding(true)
    nodTimer.current = setTimeout(() => setNodding(false), PREVIEW_MS)
  }
  const copy = () => {
    if (!code) return
    // The clipboard needs https, so this fails on a plain Wi-Fi address.
    const written = navigator.clipboard?.writeText(inviteLink(code, location.href)) ?? Promise.reject(new Error('no clipboard'))
    written.then(() => speech.say('Link copied.'), () => speech.say('Copying is blocked here. Use WhatsApp.'))
  }

  const note = lost ? 'Reconnecting...' : ''
  const waiting = room ? waitingFor(room) : []
  const onlyMe = Boolean(startAt) && waiting.length === 1 && waiting[0]?.id === me && (room?.seats.length ?? 0) > 1
  const carryOn = room && mayCarryOn(room, now) && backend && code
    ? () => void (startAt === null ? backend.begin(code, room.step) : backend.advance(code, room.step + 1)).catch(() => undefined)
    : null

  const view = (): { screen: string; size: 'big' | 'small' | 'jam'; host: HostId; body: React.ReactNode } => {
    const notice = (title: string, text: string, action?: string, onAction?: () => void) =>
      ({ screen: 'notice', size: 'big' as const, host: picked, body: <Notice title={title} text={text} action={action} onAction={onAction} onQuit={quit} /> })
    if (badLink) return notice('No game here', 'This invite is not complete. Ask for a new one.')
    if (problem) return notice('Oh no', problem, 'TRY AGAIN', retry)
    if (!backend || !deck.length || (code && !room && !missing)) return notice('One moment', 'Connecting...')

    if (code) {
      if (!room) return joining ? notice('No game found', `No open game has the code ${code}.`, 'TRY AGAIN', enterAgain) : notice('No game here', 'This invite is old. Ask for a new one.')
      if (missing && !(game && !game.question)) return notice('Game closed', 'The player who started it has closed it.')
      if (room.deck !== mark) return notice('Refresh needed', 'This phone has a different song list. Refresh the page, or ask for a new invite.', 'REFRESH', () => location.reload())
    }
    if (joining && !code) return { screen: 'join', size: 'small', host: picked, body: <EnterCode problem={wrongCode} onJoin={enter} onQuit={quit} /> }
    if (!room || !seated) {
      if (room && isTooOld(room, backend.now())) return notice('Too late', 'This invite is more than a day old. Ask for a new one.')
      if (room?.step) return notice('Already started', 'Nobody new can join during a game. Ask for an invite to the next one.')
      if (room && room.seats.length >= HOST_IDS.length) return notice('Full house', 'All ten characters are taken.')
      if (room || stage === 'pick') {
        const taken = room?.seats.map((s) => s.host) ?? []
        const host = taken.includes(picked) ? (HOST_IDS.find((id) => !taken.includes(id)) ?? picked) : picked
        return {
          screen: 'pick', size: 'big', host,
          body: <Pick extra={<NameInput name={name} onName={(typed) => { setName(typed); saveName(typed) }} />} players={1} taken={taken} host={host} onPreview={preview} onChoose={() => { setPicked(host); void joinAs(host) }} onQuit={quit} />,
        }
      }
      return {
        screen: 'settings', size: 'small', host: picked,
        body: (
          <Settings
            shared values={settings} deck={songs} matching={matching.length} ready={!busy && enoughSongs(matching, settings.modes)} problem=""
            onSet={(values) => setSettings((s) => ({ ...s, ...values }))} onSay={speech.say} onReload={retry} onPlay={() => void open()} onQuit={quit}
          />
        ),
      }
    }

    const host = myHost ?? picked
    if (!room.step) {
      const start = () => { if (code) backend.advance(code, 1).catch(() => speech.say('Could not start. Try again.')) }
      return { screen: 'lobby', size: 'small', host, body: <Lobby room={room} code={code ?? ''} me={me} whatsapp={whatsappLink(inviteLink(code ?? '', location.href), code ?? '')} onCopy={copy} onStart={start} onQuit={quit} /> }
    }
    if (!game) return notice('Not enough songs', 'Start a new game with more genres or years.')
    if (!question && atFinal) return { screen: 'end', size: room.seats.length > 4 ? 'small' : 'big', host: leader(room, game)?.host ?? host, body: <Final room={room} game={game} me={me} onQuit={quit} /> }
    if (question && (sent === question.serial || room.answers[question.serial]?.[me])) {
      return { screen: 'waiting', size: 'big', host, body: <Waiting room={room} me={me} waiting={waiting} note={note} onCarryOn={carryOn} onQuit={quit} /> }
    }
    if (question && own?.question.serial === question.serial && (startAt === null || now < startAt || (clip !== 'loaded' && !own.heard))) {
      const count = startAt === null || clip === 'failed' ? null : Math.min(3, Math.max(1, Math.ceil((startAt - now) / 1000)))
      return {
        screen: 'getready', size: 'big', host,
        body: <GetReady room={room} me={me} waiting={waiting} note={note} count={count} clip={clip} onRetry={holdClip} onNewSong={newSong} onCarryOn={startAt === null ? carryOn : null} onQuit={quit} />,
      }
    }
    if (question && own?.question.serial === question.serial) {
      return {
        screen: 'question', size: 'jam', host,
        body: (
          <Question
            shared game={own} settings={room.settings} player={player} note={note || (refused === question.serial ? 'Your answer did not arrive. Try again.' : onlyMe ? 'Everyone is waiting for you' : '')} onPlay={() => void play()} onNewSong={newSong} onAnswer={answer} onQuit={quit}
            onReplay={() => { actOwn({ type: 'replay' }); void play() }}
            onFifty={() => { actOwn({ type: 'fifty' }); speech.say('Two gone. No excuses now.') }}
          />
        ),
      }
    }
    if (game.last && !game.replaced) {
      const next = question ? ready : () => { setAtFinal(true); feel('happy', true); speech.say(line(leader(room, game)?.host ?? host, 'end')) }
      return { screen: 'results', size: 'small', host, body: <Results room={room} game={game} me={me} seat={seat} note={note} onNext={next} onQuit={quit} /> }
    }
    return { screen: 'ready', size: 'big', host, body: <Ready game={game} seat={seat} settings={room.settings} note={note} onReady={ready} onQuit={quit} /> }
  }

  const { screen, size, host, body } = view()
  const bpm = nodding ? (musicOn ? TUNE_BPM : PREVIEW_BPM) : screen === 'question' && player.status === 'playing' ? (question?.song.bpm ?? PREVIEW_BPM) : 0
  return (
    <Phone host={host} screen={screen} size={size} mood={mood} bpm={bpm} bop={musicOn ? TUNE_BPM : 0} onPoke={() => { feel('happy'); speech.say(line(host, 'poke')) }}
      brand={withMusic && <><Waves /><MusicButton /></>}
    >
      {body}
    </Phone>
  )
}
