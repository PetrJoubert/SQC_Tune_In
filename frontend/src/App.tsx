import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react'
import { clipPlayer } from './audio/clipPlayer'
import { cheer, groan, jingle } from './audio/sfx'
import { enoughSongs, matchingSongs } from './game/deck'
import { loadDeck } from './game/loadDeck'
import type { Answer } from './game/rules'
import { hostNow, playerNow, reduce, type Action } from './game/state'
import { loadLog, loadSettings, playable, saveLog, saveSettings, type ClipResult } from './game/storage'
import type { Song, State } from './game/types'
import { BACKDROPS } from './hosts/art'
import { Confetti } from './hosts/Confetti'
import { speech } from './hosts/speech'
import { Stage } from './hosts/Stage'
import { line, type Cue } from './hosts/voice'
import { Brand, Home } from './screens/Home'
import { Question } from './screens/Question'
import { Pick, Players, Settings } from './screens/Setup'
import { Songs } from './screens/Songs'
import { End, Pass, Reveal } from './screens/Turns'

const PREVIEW_BPM = 116
const PREVIEW_MS = 2500
const newSeed = () => Math.floor(Math.random() * 4294967296)
const firstState = (): State => ({ screen: 'home', settings: loadSettings(), hosts: [], host: 'frog', game: null })

export function App() {
  const [state, setState] = useState(firstState)
  const latest = useRef(state)
  const [deck, setDeck] = useState<Song[]>([])
  const [problem, setProblem] = useState('')
  const [log, setLog] = useState(loadLog)
  const [mood, setMood] = useState<{ kind: 'happy' | 'sad' | ''; key: number; confetti: boolean }>({ kind: '', key: 0, confetti: false })
  const [nodding, setNodding] = useState(false)
  const nodTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** When sound first started for this attempt, for the speed bonus. */
  const startedAt = useRef<number | null>(null)
  const player = useSyncExternalStore(clipPlayer.subscribe, clipPlayer.getState)
  const talking = useSyncExternalStore(speech.subscribe, () => speech.talking)

  const { screen, settings, game } = state
  const host = hostNow(state)
  const songs = useMemo(() => playable(deck, log), [deck, log])
  const matching = useMemo(() => matchingSongs(songs, settings), [songs, settings])

  const fetchDeck = useCallback(() => {
    loadDeck().then(setDeck, () => setProblem('The songs did not load.'))
  }, [])
  useEffect(fetchDeck, [fetchDeck])
  useEffect(() => speech.say(line('frog', 'home')), [])
  useEffect(() => saveSettings(settings), [settings])
  useEffect(() => saveLog(log), [log])

  const feel = (kind: 'happy' | 'sad' | '', confetti = false) => setMood((m) => ({ kind, confetti, key: m.key + 1 }))
  const nod = (on: boolean) => {
    clearTimeout(nodTimer.current)
    setNodding(on)
    if (on) nodTimer.current = setTimeout(() => setNodding(false), PREVIEW_MS)
  }

  /** Runs one step of the game at once, inside the tap, because iPhone only allows sound from a tap. */
  const act = (action: Action, cue?: Cue): State => {
    const before = latest.current
    const after = reduce(before, action)
    latest.current = after
    setState(after)
    const song = after.game?.question
    if (song?.serial !== before.game?.question.serial || !song) clipPlayer.load(song?.song.previewUrl ?? '')
    else if (after.screen !== before.screen) clipPlayer.stop()
    if (after.screen !== before.screen) {
      feel('')
      nod(false)
    }
    if (cue) speech.say(line(hostNow(after), cue, after.game ? `Player ${playerNow(after.game) + 1}` : ''))
    return after
  }
  const record = (song: Song, result: ClipResult) =>
    setLog((all) => (all[song.id] === 'reported' || all[song.id] === result ? all : { ...all, [song.id]: result }))

  const play = async () => {
    const question = latest.current.game?.question
    if (!question) return
    await clipPlayer.play(latest.current.settings.clip)
    if (latest.current.game?.question.serial !== question.serial || latest.current.screen !== 'question') return
    const { status } = clipPlayer.getState()
    if (status === 'playing') {
      startedAt.current ??= performance.now()
      if (question.song.previewUrl) record(question.song, 'ok')
      act({ type: 'heard' })
    } else if (status === 'error') {
      if (navigator.onLine) record(question.song, 'failed')
      const after = act({ type: 'skip', failed: true })
      if (after.screen === 'question') speech.say('That clip broke. Tap play for another song.')
    }
  }

  const ready = () => {
    startedAt.current = null
    act({ type: 'ready' }, 'listen')
    void play()
  }
  const broken = () => {
    const song = latest.current.game?.question.song
    if (!song) return
    record(song, 'reported')
    startedAt.current = null
    const after = act({ type: 'skip', failed: false })
    if (after.screen !== 'question') return
    speech.say("Noted. Here's another one.")
    void play()
  }
  const answer = (given: Answer) => {
    const seconds = startedAt.current === null ? Infinity : (performance.now() - startedAt.current) / 1000
    const after = act({ type: 'answer', answer: given, seconds })
    if (!after.game) return
    if (after.screen === 'pass') {
      feel('sad')
      groan()
      speech.say(`Missed it! Player ${playerNow(after.game) + 1}, steal it for 50!`)
      return
    }
    const won = (after.game.outcome?.points ?? 0) > 0
    feel(won ? 'happy' : 'sad', won)
    if (won) cheer()
    else groan()
    speech.say(line(hostNow(after), won ? 'right' : 'wrong'))
  }
  const next = () => {
    const after = act({ type: 'next' })
    if (after.screen === 'end') feel('happy', true)
    speech.say(line(hostNow(after), after.screen === 'end' ? 'end' : 'ready', after.game ? `Player ${playerNow(after.game) + 1}` : ''))
  }
  const choose = () => {
    const after = act({ type: 'choose' })
    nod(false)
    if (after.screen === 'pick') speech.say(`Player ${after.hosts.length + 1}, your turn to pick.`)
    else speech.say(line(hostNow(after), 'settings'))
  }
  const poke = () => {
    feel('happy')
    speech.say(line(host, 'poke'))
  }
  const quit = () => act({ type: 'show', screen: 'home' }, 'home')
  const set = (values: Partial<State['settings']>) => act({ type: 'set', settings: values })

  /** The host's eyes follow a tap. */
  const look = (e: PointerEvent<HTMLDivElement>) => {
    const face = e.currentTarget.querySelector('#host')
    if (!face) return
    const box = face.getBoundingClientRect()
    const limit = (value: number, most: number) => Math.max(-most, Math.min(most, value))
    const x = limit((e.clientX - box.x - box.width / 2) / 30, 4)
    const y = limit((e.clientY - box.y - box.height / 3) / 50, 3)
    face.querySelectorAll<SVGElement>('.pupils').forEach((p) => (p.style.transform = `translate(${x}px,${y}px)`))
  }

  const view = () => {
    switch (screen) {
      case 'home': {
        const results = deck.map((song) => log[song.id]).filter(Boolean)
        return (
          <Home
            host={host} checked={results.length} problems={results.filter((r) => r !== 'ok').length}
            onStart={() => act({ type: 'show', screen: 'players' }, 'players')} onSongs={() => act({ type: 'show', screen: 'songs' })}
          />
        )
      }
      case 'songs':
        return <Songs deck={deck} log={log} onClear={() => setLog({})} onBack={quit} />
      case 'players':
        return <Players count={settings.players} onSet={set} onSay={speech.say} onNext={() => act({ type: 'pick' }, 'home')} onQuit={quit} />
      case 'pick':
        return (
          <Pick
            players={settings.players} taken={state.hosts} host={state.host} onChoose={choose} onQuit={quit}
            onPreview={(id) => { act({ type: 'preview', host: id }, 'home'); nod(true); jingle() }}
          />
        )
      case 'settings':
        return (
          <Settings
            values={settings} deck={songs} matching={matching.length} ready={enoughSongs(matching, settings.modes)} problem={problem} onSet={set} onSay={speech.say} onReload={() => { setProblem(''); fetchDeck() }}
            onPlay={() => act({ type: 'start', deck: songs, seed: newSeed() }, 'ready')} onQuit={quit}
          />
        )
    }
    if (!game) return null
    switch (screen) {
      case 'pass':
        return <Pass game={game} settings={settings} host={host} onReady={ready} onQuit={quit} />
      case 'question':
        return (
          <Question
            game={game} settings={settings} player={player} onPlay={() => void play()} onBroken={broken} onAnswer={answer} onQuit={quit}
            onReplay={() => { act({ type: 'replay' }); void play() }}
            onFifty={() => { act({ type: 'fifty' }); speech.say('Two gone. No excuses now.') }}
          />
        )
      case 'reveal':
        return <Reveal game={game} settings={settings} onNext={next} onQuit={quit} />
      case 'end':
        return <End scores={game.scores} hosts={state.hosts} onAgain={() => act({ type: 'again' }, 'settings')} onQuit={quit} />
    }
  }

  const playing = nodding || (screen === 'question' && player.status === 'playing')
  const bpm = nodding || !game ? PREVIEW_BPM : game.question.song.bpm
  const classes = [`t-${host}`, `s-${screen}`, talking && 'talking', playing && 'playing', !playing && mood.kind].filter(Boolean).join(' ')
  return (
    <div id="phone" className={classes} style={{ '--beat': `${60 / bpm}s` }} onPointerDown={look}>
      <div id="strip" aria-hidden="true" dangerouslySetInnerHTML={{ __html: BACKDROPS[host] }} />
      {screen === 'home' && <Brand />}
      <Stage size={screen === 'settings' || screen === 'songs' ? 'small' : screen === 'question' ? 'jam' : 'big'} host={host} moodKey={mood.key} onPoke={poke} />
      {view()}
      {mood.confetti && <Confetti key={mood.key} />}
    </div>
  )
}
