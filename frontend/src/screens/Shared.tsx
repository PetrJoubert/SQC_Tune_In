/** The screens only a shared game has (spec section 12). */
import { useState } from 'react'
import { ranking } from '../game/rules'
import { leader, MIN_SHARED, type Room, type Seat, type SharedGame } from '../game/shared'
import { Drawing } from '../hosts/Host'
import { HOST_NAMES } from '../hosts/voice'
import { isCode, readCode } from '../online/room'
import { Go, Quit } from './parts'

const Crew = ({ seats, me, done }: { seats: Seat[]; me: string; done?: (seat: Seat) => boolean }) => (
  <div className="crew">
    {seats.map((seat) => (
      <div key={seat.id} className={[!seat.online && 'away', done?.(seat) && 'done'].filter(Boolean).join(' ')}>
        <Drawing id={seat.host} />
        <span>{seat.id === me ? 'You' : HOST_NAMES[seat.host]}</span>
        <span className="sr">{[!seat.online && 'not connected', done?.(seat) && 'answered'].filter(Boolean).join(', ')}</span>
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
          : <p className="tag" role="status">Waiting for {starter ? HOST_NAMES[starter.host] : 'the host'} to start</p>}
        <div className="links"><button className="quit" onClick={onCopy}>Copy link</button><Quit onQuit={onQuit} ask /></div>
      </div>
    </>
  )
}

/** Before the first question, and after a question was cancelled. */
export const Ready = ({ game, seat, target, note, onReady, onQuit }: {
  game: SharedGame; seat: number; target: number; note: string; onReady: () => void; onQuit: () => void
}) => (
  <>
    <div id="content">
      <h2>{game.replaced ? 'New song' : 'Next song'}</h2>
      <p className="tag">
        {game.replaced && 'That clip did not work · '}Round {game.round + 1} · {game.scores[seat]} of {target}{game.isDouble && ' · DOUBLE POINTS'}
      </p>
      {note && <p className="note" role="status">{note}</p>}
    </div>
    <div id="foot"><Go onClick={onReady}>I'M READY</Go><Quit onQuit={onQuit} ask /></div>
  </>
)

export const Waiting = ({ room, me, note, onQuit }: { room: Room; me: string; note: string; onQuit: () => void }) => (
  <>
    <div id="content">
      <h2>Locked in</h2>
      <Crew seats={room.seats} me={me} done={(seat) => Boolean(room.answers[room.step]?.[seat.id])} />
      <p className="tag" role="status">{note || 'Waiting for the others'}</p>
    </div>
    <div id="foot"><Quit onQuit={onQuit} ask /></div>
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
          <span>{seat.id === me ? 'You' : HOST_NAMES[seat.host]}</span>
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
        <h2>{winner?.id === me ? 'You win!' : `${winner ? HOST_NAMES[winner.host] : 'Nobody'} wins!`}</h2>
        <Ranking game={game} seats={room.seats} me={me} />
      </div>
      <div id="foot"><Go onClick={onQuit}>DONE</Go></div>
    </>
  )
}
