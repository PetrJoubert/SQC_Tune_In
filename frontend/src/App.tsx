import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { clipPlayer } from './audio/clipPlayer'
import { music } from './audio/music'
import { cheer, groan, jingle } from './audio/sfx'
import { TUNE_BPM } from './audio/tune'
import { enoughSongs, matchingSongs } from './game/deck'
import { loadDeck } from './game/loadDeck'
import type { Answer } from './game/rules'
import { badConnection, hostNow, playerNow, reduce, type Action } from './game/state'
import { loadLog, loadNames, loadSettings, playable, saveLog, saveNames, saveSettings, type ClipResult } from './game/storage'
import type { Song, State } from './game/types'
import { CALM } from './hosts/mood'
import { Crew } from './hosts/Crew'
import { playerName } from './hosts/names'
import { Phone } from './hosts/Phone'
import { speech } from './hosts/speech'
import { line, type Cue } from './hosts/voice'
import { Waves } from './hosts/Waves'
import { countAnswer, countGame, countName } from './online/insights'
import { Brand, Home, type Together } from './screens/Home'
import { Insights, InsightsButton } from './screens/Insights'
import { MusicButton } from './screens/MusicButton'
import { NameInput } from './screens/parts'
import { Question } from './screens/Question'
import { Pick, Players, Settings } from './screens/Setup'
import { Songs } from './screens/Songs'
import { End, Pass, Reveal } from './screens/Turns'

const PREVIEW_BPM = 116
const PREVIEW_MS = 2500
/** The screens before a game. The music stops when the game starts, so it never covers a clip. */
const WITH_MUSIC = new Set<State['screen']>(['home', 'songs', 'insights', 'players', 'pick', 'settings'])
const newSeed = () => Math.floor(Math.random() * 4294967296)
const firstState = (): State => ({ screen: 'home', settings: loadSettings(), hosts: [], names: [], host: 'frog', game: null })

export function App({ together }: { together: Together }) {
  const [state, setState] = useState(firstState)
  const latest = useRef(state)
  const [deck, setDeck] = useState<Song[]>([])
  const [problem, setProblem] = useState('')
  const [log, setLog] = useState(loadLog)
  const [mood, setMood] = useState(CALM)
  const [nodding, setNodding] = useState(false)
  const nodTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** When sound first started for this attempt, for the speed bonus. */
  const startedAt = useRef<number | null>(null)
  /** Who has answered in this game, for the insights: the game and each name count from their first answer. */
  const answered = useRef(new Set<number>())
  /** The name boxes, by player. */
  const [typed, setTyped] = useState(loadNames)
  const player = useSyncExternalStore(clipPlayer.subscribe, clipPlayer.getState)

  const { screen, settings, game } = state
  const host = hostNow(state)
  const songs = useMemo(() => playable(deck, log), [deck, log])
  const matching = useMemo(() => matchingSongs(songs, settings), [songs, settings])

  const fetchDeck = useCallback(() => {
    loadDeck().then(setDeck, () => setProblem('The songs did not load.'))
  }, [])
  useEffect(fetchDeck, [fetchDeck])
  useEffect(() => speech.say(line('frog', 'home')), [])
  const withMusic = WITH_MUSIC.has(screen)
  const musicOn = useSyncExternalStore(music.subscribe, music.isPlaying)
  useEffect(() => music.allow(withMusic), [withMusic]) // on the way to a shared game it plays on, and SharedApp takes over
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
    if (cue) speech.say(line(hostNow(after), cue, after.game ? playerName(after.names, playerNow(after.game)) : ''))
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
      speech.say('That clip did not load.')
    }
  }

  const ready = () => {
    startedAt.current = null
    act({ type: 'ready' }, 'listen')
    void play()
  }
  /** Offered only when the clip did not load. The song is flagged, unless it just played for the first player or nothing loads. */
  const newSong = () => {
    const { game: now } = latest.current
    if (!now) return
    if (now.stealer === null && !badConnection(now)) record(now.question.song, 'reported')
    startedAt.current = null
    const after = act({ type: 'skip' })
    if (after.screen !== 'question') return
    speech.say("Noted. Here's another one.")
    void play()
  }
  const answer = (given: Answer) => {
    const seconds = startedAt.current === null ? Infinity : (performance.now() - startedAt.current) / 1000
    const before = latest.current.game
    const after = act({ type: 'answer', answer: given, seconds })
    if (!after.game || !before) return
    if (!answered.current.size) countGame('one', after.settings)
    if (!answered.current.has(playerNow(before))) countName(after.names[playerNow(before)] ?? '')
    answered.current.add(playerNow(before))
    countAnswer(before.question.mode, (after.game.outcome?.points ?? 0) > 0)
    if (after.screen === 'pass') {
      feel('sad')
      groan()
      speech.say(`Missed it! ${playerName(after.names, playerNow(after.game))}, steal it for 50!`)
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
    speech.say(line(hostNow(after), after.screen === 'end' ? 'end' : 'ready', after.game ? playerName(after.names, playerNow(after.game)) : ''))
  }
  const choose = () => {
    const after = act({ type: 'choose', name: typed[state.hosts.length] ?? '' })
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

  const view = () => {
    switch (screen) {
      case 'home': {
        const results = deck.map((song) => log[song.id]).filter(Boolean)
        return (
          <Home
            host={host} checked={results.length} problems={results.filter((r) => r !== 'ok').length}
            onStart={() => act({ type: 'show', screen: 'players' }, 'players')} onSongs={() => act({ type: 'show', screen: 'songs' })} together={together}
          />
        )
      }
      case 'songs':
        return <Songs deck={deck} log={log} onClear={() => setLog({})} onBack={quit} />
      case 'insights':
        return <Insights onBack={quit} />
      case 'players':
        return <Players count={settings.players} onSet={set} onSay={speech.say} onNext={() => act({ type: 'pick' }, 'home')} onQuit={quit} />
      case 'pick':
        return (
          <Pick
            extra={<NameInput name={typed[state.hosts.length] ?? ''} onName={(name) => {
              const names = typed.with(state.hosts.length, name)
              setTyped(names)
              saveNames(names)
            }} />}
            players={settings.players} taken={state.hosts} host={state.host} onChoose={choose} onQuit={quit}
            onPreview={(id) => { act({ type: 'preview', host: id }, 'home'); nod(true); if (!musicOn) jingle() }}
          />
        )
      case 'settings':
        return (
          <Settings
            values={settings} deck={songs} matching={matching.length} ready={enoughSongs(matching, settings.modes)} problem={problem} onSet={set} onSay={speech.say} onReload={() => { setProblem(''); fetchDeck() }}
            onPlay={() => { answered.current = new Set(); act({ type: 'start', deck: songs, seed: newSeed() }, 'ready') }} onQuit={quit}
          />
        )
    }
    if (!game) return null
    switch (screen) {
      case 'pass':
        return <Pass names={state.names} game={game} settings={settings} host={host} onReady={ready} onQuit={quit} />
      case 'question':
        return (
          <Question
            game={game} settings={settings} player={player} onPlay={() => void play()} onNewSong={newSong} onAnswer={answer} onQuit={quit}
            onReplay={() => { act({ type: 'replay' }); void play() }}
            onFifty={() => { act({ type: 'fifty' }); speech.say('Two gone. No excuses now.') }}
          />
        )
      case 'reveal':
        return <Reveal names={state.names} game={game} settings={settings} onNext={next} onQuit={quit} />
      case 'end':
        return <End names={state.names} scores={game.scores} hosts={state.hosts} onAgain={() => act({ type: 'again' }, 'settings')} onQuit={quit} />
    }
  }

  const playing = nodding || (screen === 'question' && player.status === 'playing')
  const bpm = nodding && musicOn ? TUNE_BPM : nodding || !game ? PREVIEW_BPM : game.question.song.bpm
  return (
    <Phone
      host={host} screen={screen} mood={mood} bpm={playing ? bpm : 0} bop={musicOn ? TUNE_BPM : 0} onPoke={poke}
      crew={screen === 'home' && <Crew host={host} />}
      brand={<>{withMusic && <Waves />}{screen === 'home' && <Brand />}{withMusic && <MusicButton />}{screen === 'home' && <InsightsButton onOpen={() => act({ type: 'show', screen: 'insights' })} />}</>}
      size={screen === 'settings' || screen === 'songs' || screen === 'insights' ? 'small' : screen === 'question' ? 'jam' : 'big'}
    >
      {view()}
    </Phone>
  )
}
