/** The screens only a shared game has (spec section 12). */
import { useState } from 'react'
import { isTie, progress, ranking } from '../game/rules'
import type { Settings } from '../game/types'
import { leader, MIN_SHARED, type Room, type Seat, type SharedGame } from '../game/shared'
import { Drawing } from '../hosts/Host'
import { listNames, nameOf } from '../hosts/names'
import { cleanName, isCode, readCode } from '../online/room'
import { Go, Quit } from './parts'

export const NameInput = ({ name, onName }: { name: string; onName: (name: string) => void }) => (
  <div>
    <input
      className="name" aria-label="Your name" aria-describedby="name-note" placeholder="Your name" value={name} onChange={(e) => onName(cleanName(e.target.value))}
      autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
    />
    <p id="name-note" className="small">Also shown on Insights, which anyone can see</p>
  </div>
)

const Crew = ({ seats, me, done }: { seats: Seat[]; me: string; done?: (seat: Seat) => boolean }) => (
  <div className="crew">
    {seats.map((seat) => (
      <div key={seat.id} className={[seat.id === me && 'me', !seat.online && 'away', done?.(seat) && 'done'].filter(Boolean).join(' ')}>
        <Drawing id={seat.host} />
        <span className="who">{nameOf(seat)}</span>
        <span className="sr">{[!seat.online && 'not connected', done?.(seat) && 'done'].filter(Boolean).join(', ')}</span>
      </div>
    ))}
  </div>
)

export const Notice = ({ title, text, action, onAction, onQuit }: {
  title: string; text: string; action?: string; onAction?: () => void; onQuit: () => void
}) => (
  <>
    <div id="content"><h2>{title}</h2><p className="tag" role="status">{text}</p></div>
    <div id="foot">{action && onAction && <Go onClick={onAction}>{action}</Go>}<Quit onQuit={onQuit} /></div>
  </>
)

export function EnterCode({ problem, onJoin, onQuit }: { problem: string; onJoin: (code: string) => void; onQuit: () => void }) {
  const [code, setCode] = useState('')
  const ready = isCode(code)
  return (
    <form className="enter" onSubmit={(e) => { e.preventDefault(); if (ready) onJoin(code) }}>
      <div id="content">
        <h2>Enter the game code</h2>
        <input
          className="code" aria-label="Game code" placeholder="------" value={code} onChange={(e) => setCode(readCode(e.target.value))}
          autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go"
        />
        <p className="tag" role="status">
          {code.length === 6 && !ready ? 'Codes never use I, O, 0 or 1' : (!code && problem) || 'Ask the player who started the game'}
        </p>
        <button className="go" disabled={!ready}>JOIN</button>
        <div className="links"><Quit onQuit={onQuit} /></div>
      </div>
    </form>
  )
}

export function Lobby({ room, code, me, whatsapp, onCopy, onStart, onQuit }: {
  room: Room; code: string; me: string; whatsapp: string; onCopy: () => void; onStart: () => void; onQuit: () => void
}) {
  const owner = room.owner === me
  const alone = room.seats.length < MIN_SHARED
  const starter = room.seats.find((seat) => seat.id === room.owner)
  return (
    <>
      <div id="content">
        <h2>{alone ? 'Invite your friends' : `${room.seats.length} are in`}</h2>
        <div className="panel"><p className="lab">Game code</p><p className="code">{code}</p></div>
        <Crew seats={room.seats} me={me} />
      </div>
      <div id="foot">
        <a className="go alt" href={whatsapp} target="_blank" rel="noopener noreferrer">INVITE ON WHATSAPP</a>
        {owner
          ? <Go onClick={onStart} disabled={alone}>START</Go>
          : <p className="tag" role="status">Waiting for {starter ? nameOf(starter) : 'the host'} to start</p>}
        <div className="links"><button className="quit" onClick={onCopy}>Copy link</button><Quit onQuit={onQuit} ask /></div>
      </div>
    </>
  )
}

/** Before the first question, and after a question was cancelled. */
export const Ready = ({ game, seat, settings, note, onReady, onQuit }: {
  game: SharedGame; seat: number; settings: Settings; note: string; onReady: () => void; onQuit: () => void
}) => (
  <>
    <div id="content">
      <h2>{game.replaced ? 'New song' : 'Next song'}</h2>
      <p className="tag">
        {game.replaced && 'That clip did not load · '}{progress(settings, game.round, game.scores[seat] ?? 0)}{game.isDouble && ' · DOUBLE POINTS'}
      </p>
      {note && <p className="note" role="status">{note}</p>}
    </div>
    <div id="foot"><Go onClick={onReady}>I'M READY</Go><Quit onQuit={onQuit} ask /></div>
  </>
)

interface TogetherProps {
  room: Room
  me: string
  /** Who the game is waiting for. */
  waiting: Seat[]
  note: string
  /** Offered after a fair wait. */
  onCarryOn: (() => void) | null
  onQuit: () => void
}
const Together = ({ waiting, note, onCarryOn, onQuit }: Omit<TogetherProps, 'room' | 'me'>) => (
  <div id="foot">
    <p className="tag" role="status">{note || (waiting.length ? `Waiting for ${listNames(waiting)}` : 'Here we go')}</p>
    {onCarryOn && <button className="go alt" onClick={onCarryOn}>DON'T WAIT</button>}
    <Quit onQuit={onQuit} ask />
  </div>
)

/** After I'm ready: waits until everyone is, then counts down. */
export const GetReady = ({ count, clip, onRetry, onNewSong, ...rest }: TogetherProps & {
  count: number | null; clip: 'loading' | 'loaded' | 'failed'; onRetry: () => void; onNewSong: () => void
}) => (
  <>
    <div id="content">
      {count === null ? <h2>Get ready</h2> : <p className="big-n" role="status">{count}</p>}
      <Crew seats={rest.room.seats} me={rest.me} done={(seat) => Boolean(rest.room.ready[rest.room.step]?.[seat.id])} />
      {clip === 'failed' && <Go onClick={onRetry}>TRY AGAIN</Go>}
      {clip === 'failed' && navigator.onLine && <button className="go alt" onClick={onNewSong}>NEW SONG FOR EVERYONE</button>}
    </div>
    <Together {...rest} note={clip === 'failed' ? 'The clip did not load on this phone' : clip === 'loading' ? 'Loading the clip...' : rest.note} />
  </>
)

export const Waiting = (props: TogetherProps) => (
  <>
    <div id="content">
      <h2>Locked in</h2>
      <Crew seats={props.room.seats} me={props.me} done={(seat) => Boolean(props.room.answers[props.room.step]?.[seat.id])} />
    </div>
    <Together {...props} />
  </>
)

const Ranking = ({ game, seats, me, plus }: { game: SharedGame; seats: Seat[]; me: string; plus?: boolean }) => (
  <div className="scores">
    {ranking(game.scores).map((i) => {
      const seat = seats[i]
      if (!seat) return null
      const outcome = game.last?.outcomes[i]
      return (
        <div key={seat.id} className={seat.id === me ? 'me' : ''}>
          <i className="face"><Drawing id={seat.host} /></i>
          <span className="who">{nameOf(seat)}</span>
          {plus && outcome && <i className="plus">{outcome.answered ? `+${outcome.points}` : 'no answer'}</i>}
          <b>{game.scores[i]}</b>
        </div>
      )
    })}
  </div>
)

export function Results({ room, game, me, seat, note, onNext, onQuit }: {
  room: Room; game: SharedGame; me: string; seat: number; note: string; onNext: () => void; onQuit: () => void
}) {
  if (!game.last) return null
  const { song, outcomes } = game.last
  const mine = outcomes[seat]
  return (
    <>
      <div id="content">
        <div className="flip short"><p className="yr">{song.year}</p><p className="sn">{song.title}</p><p>{song.artist}</p></div>
        <p className="tag">{[mine?.answered ? `+${mine.points}` : 'No answer', ...(mine?.notes ?? [])].join(' · ')}</p>
        <Ranking game={game} seats={room.seats} me={me} plus />
        {song.storeUrl && <a className="store" href={song.storeUrl} target="_blank" rel="noopener noreferrer">Listen on Apple Music</a>}
      </div>
      <div id="foot">
        {(note || game.isDouble) && <p className="note" role="status">{[game.isDouble && game.question && 'Next: double points', note].filter(Boolean).join(' · ')}</p>}
        <Go onClick={onNext}>{game.question ? "I'M READY" : 'FINAL SCORES'}</Go>
        <Quit onQuit={onQuit} ask />
      </div>
    </>
  )
}

export const Final = ({ room, game, me, onQuit }: { room: Room; game: SharedGame; me: string; onQuit: () => void }) => {
  const winner = leader(room, game)
  return (
    <>
      <div id="content">
        <h2>{isTie(game.scores) ? "It's a tie!" : winner?.id === me ? 'You win!' : `${winner ? nameOf(winner) : 'Nobody'} wins!`}</h2>
        <Ranking game={game} seats={room.seats} me={me} />
      </div>
      <div id="foot"><Go onClick={onQuit}>DONE</Go></div>
    </>
  )
}
