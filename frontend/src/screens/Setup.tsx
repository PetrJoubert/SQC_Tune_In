import type { ReactNode } from 'react'
import type { HostId } from '../hosts/art'
import { Drawing } from '../hosts/Host'
import { HOST_NAMES, PLAYER_LINES, SAY } from '../hosts/voice'
import { inGenre } from '../game/deck'
import { HOST_IDS } from '../game/state'
import {
  CLIPS, FIRST_YEAR, GENRES, LEVELS, MIN_SONGS, MODES, MODE_NAMES, PLAYLISTS, QUESTIONS, TARGET, THIS_YEAR, TWISTS, type Settings as Values, type Song,
} from '../game/types'
import { Chips, Go, Quit } from './parts'

type Say = (text: string) => void
type Set = (settings: Partial<Values>) => void

export const Players = ({ count, onSet, onSay, onNext, onQuit }: { count: number; onSet: Set; onSay: Say; onNext: () => void; onQuit: () => void }) => (
  <>
    <div id="content">
      <h2>Who's playing?</h2>
      <div className="count">
        {[1, 2, 3, 4].map((n) => (
          <button key={n} aria-pressed={n === count} onClick={() => { onSet({ players: n }); onSay(PLAYER_LINES[n - 1] ?? '') }}>{n}</button>
        ))}
      </div>
    </div>
    <div id="foot"><Go onClick={onNext}>NEXT</Go><Quit onQuit={onQuit} /></div>
  </>
)

export const Pick = ({ players, taken, host, extra, onPreview, onChoose, onQuit }: {
  extra?: ReactNode; players: number; taken: HostId[]; host: HostId; onPreview: (id: HostId) => void; onChoose: () => void; onQuit: () => void
}) => (
  <>
    <div id="content">
      <h2>{players > 1 ? `Player ${taken.length + 1}, choose` : 'Choose one'}</h2>
      {extra}
      <div className="pick">
        {HOST_IDS.map((id) => (
          <button key={id} aria-pressed={id === host} disabled={taken.includes(id)} onClick={() => onPreview(id)}>
            <Drawing id={id} /><span>{HOST_NAMES[id]}</span>
          </button>
        ))}
      </div>
    </div>
    <div id="foot"><Go onClick={onChoose}>{`PLAY AS ${HOST_NAMES[host].toUpperCase()}`}</Go><Quit onQuit={onQuit} /></div>
  </>
)

/** Switches one option on or off. */
const toggle = <T,>(list: T[], item: T): T[] => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item])

interface SettingsProps {
  values: Values
  deck: Song[]
  matching: number
  ready: boolean
  problem: string
  /** A shared game has no Steal. */
  shared?: boolean
  onSet: Set
  onSay: Say
  onReload: () => void
  onPlay: () => void
  onQuit: () => void
}

export function Settings({ values, deck, matching, ready, problem, shared = false, onSet, onSay, onReload, onPlay, onQuit }: SettingsProps) {
  const to = values.to ?? THIS_YEAR
  const available = GENRES.filter((genre) => deck.some((song) => inGenre(song, genre)))
  const listed = (playlist: string) => deck.filter((song) => song.lists?.includes(playlist)).length
  const byList = values.playlists.length > 0
  const playlists = PLAYLISTS.filter(listed)
  const say = (key: string | number, on = true, name = String(key)) => onSay(on ? (SAY[key] ?? '') : (SAY.off ?? '').replace('{v}', name))

  const setYear = (end: 'from' | 'to', year: number) => {
    const from = end === 'from' ? year : Math.min(values.from, year)
    const last = end === 'to' ? year : Math.max(to, year)
    onSet({ from, to: last >= THIS_YEAR ? null : last })
  }
  const sayYears = () => onSay(to < 1990 ? 'Vintage! I approve.' : values.from >= 2010 ? 'Only new stuff? My knees feel old.' : 'A good spread of years.')
  const byQuestions = values.endBy === 'questions'
  const each = !shared && values.players > 1 ? ' each' : ''
  const sayTarget = () => onSay(values.target <= 700 ? `First to ${values.target}. A quick one.` : values.target <= 2000 ? `${values.target} points. A proper game.` : `${values.target}? I'll order food.`)
  const sayQuestions = () => onSay(`${values.questions} questions${each}. Then we count the points.`)
  const setGenre = (genre: string) => {
    const genres = toggle(values.genres, genre)
    const all = !genres.length || genres.length === available.length
    onSet({ genres: all ? [] : genres })
    if (all) say('All')
    else say(genre, genres.includes(genre))
  }
  const setPlaylist = (playlist: string) => {
    const chosen = toggle(values.playlists, playlist)
    if (!chosen.length) return onSay('Keep at least one playlist, or tap Genres.')
    onSet({ playlists: chosen })
    say(playlist === 'Afrikaans' ? 'list Afrikaans' : playlist, chosen.includes(playlist), playlist)
  }
  const slider = (end: 'from' | 'to', label: string, value: number) => (
    <input
      type="range" aria-label={label} min={FIRST_YEAR} max={THIS_YEAR} value={value}
      onChange={(e) => setYear(end, Number(e.target.value))} onPointerUp={sayYears} onKeyUp={sayYears}
    />
  )

  return (
    <>
      <div id="content">
        {playlists.length > 0 && (
          <div className="panel">
            <p className="lab">Choose the music by</p>
            <div className="pair">
              <button className="chip" aria-pressed={!byList} onClick={() => { onSet({ playlists: [] }); say('Genres') }}>Genres</button>
              <button className="chip" aria-pressed={byList} onClick={() => { if (!byList) onSet({ playlists: playlists.slice(0, 1) }); say('Playlists') }}>Playlists</button>
            </div>
          </div>
        )}
        {byList ? (
        <div className="panel">
          <p className="lab">Playlists (pick one or more)</p>
          <div className="lists">
            {playlists.map((playlist) => (
              <button key={playlist} className="chip" aria-pressed={values.playlists.includes(playlist)} onClick={() => setPlaylist(playlist)}>
                {playlist}<small>{listed(playlist)} songs</small>
              </button>
            ))}
          </div>
        </div>
        ) : (<>
        <div className="panel">
          <p className="lab">Music from {values.from}{values.from === FIRST_YEAR && ' or earlier'} to {to}</p>
          {slider('from', 'Earliest year', values.from)}
          {slider('to', 'Latest year', to)}
        </div>
        <div className="panel">
          <p className="lab">Genres: {values.genres.length ? `${values.genres.length} picked` : 'all'}</p>
          <button className="chip all" aria-pressed={!values.genres.length} onClick={() => { onSet({ genres: [] }); say('All') }}>All genres</button>
          <Chips options={available} chosen={(g) => values.genres.includes(g)} onTap={setGenre} />
        </div>
        </>)}
        <div className="panel">
          <p className="lab">Game modes (pick one or more)</p>
          <Chips
            options={MODES} name={(m) => MODE_NAMES[m]} chosen={(m) => values.modes.includes(m)}
            onTap={(m) => {
              const modes = toggle(values.modes, m)
              if (!modes.length) return onSay('Keep at least one mode. Even I need a job.')
              onSet({ modes })
              say(m, modes.includes(m), MODE_NAMES[m])
            }}
          />
        </div>
        <div className="panel">
          <p className="lab">The game ends {byQuestions ? `after ${values.questions} questions${each}` : `at ${values.target} points`}</p>
          <div className="pair">
            <button className="chip" aria-pressed={!byQuestions} onClick={() => { onSet({ endBy: 'points' }); sayTarget() }}>Points</button>
            <button className="chip" aria-pressed={byQuestions} onClick={() => { onSet({ endBy: 'questions' }); sayQuestions() }}>Questions</button>
          </div>
          {byQuestions ? (
            <input key="questions" type="range" aria-label="Number of questions" {...QUESTIONS} value={values.questions}
              onChange={(e) => onSet({ questions: Number(e.target.value) })} onPointerUp={sayQuestions} onKeyUp={sayQuestions} />
          ) : (
            <input key="target" type="range" aria-label="Points to win" {...TARGET} value={values.target}
              onChange={(e) => onSet({ target: Number(e.target.value) })} onPointerUp={sayTarget} onKeyUp={sayTarget} />
          )}
        </div>
        <div className="panel">
          <p className="lab">Difficulty</p>
          <Chips options={LEVELS} chosen={(l) => l === values.level} onTap={(level) => { onSet({ level }); say(level) }} />
        </div>
        <div className="panel">
          <p className="lab">Clip length</p>
          <Chips options={CLIPS} name={(c) => `${c} s`} chosen={(c) => c === values.clip} onTap={(clip) => { onSet({ clip }); say(clip) }} />
        </div>
        <div className="panel">
          <p className="lab">Party twists (tap to hear the rule)</p>
          <Chips
            options={shared ? TWISTS.filter((t) => t !== 'Steal') : TWISTS} chosen={(t) => values.twists.includes(t)}
            onTap={(t) => { const twists = toggle(values.twists, t); onSet({ twists }); say(t, twists.includes(t)) }}
          />
        </div>
      </div>
      <div id="foot">
        {problem ? (
          <><p className="note" role="alert">{problem}</p><Go onClick={onReload}>TRY AGAIN</Go></>
        ) : (
          <>
            <p className="note" aria-live="polite">
              {!deck.length ? 'Loading songs...' : matching < MIN_SONGS ? `${matching} songs match. You need ${MIN_SONGS}.`
                : ready ? `${matching} songs match` : 'Year and Timeline need newer music. Add a genre.'}
            </p>
            <Go onClick={onPlay} disabled={!ready}>{shared ? 'NEXT' : 'PLAY'}</Go>
          </>
        )}
        <Quit onQuit={onQuit} />
      </div>
    </>
  )
}
