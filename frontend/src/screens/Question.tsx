import { useState } from 'react'
import type { PlayerState } from '../audio/player'
import type { Answer } from '../game/rules'
import { isComposed } from '../game/deck'
import { badConnection, canReplay, fiftyReady, playerNow } from '../game/state'
import { CLASSICAL, FIRST_YEAR, THIS_YEAR, type Game, type Settings } from '../game/types'
import { Go, Quit } from './parts'

const ASK = { title: 'Name that song', artist: 'Who sings it?', year: 'Which year?', timeline: 'Where does it fit?' }

function YearGuess({ disabled, onAnswer }: { disabled: boolean; onAnswer: (year: number) => void }) {
  const [year, setYear] = useState(2000)
  const move = (to: number) => setYear(Math.min(THIS_YEAR, Math.max(FIRST_YEAR, to)))
  return (
    <>
      <div className="year">
        <div>
          <button className="mini" aria-label="One year earlier" onClick={() => move(year - 1)}>-</button>
          <p className="big-n">{year}</p>
          <button className="mini" aria-label="One year later" onClick={() => move(year + 1)}>+</button>
        </div>
        <input type="range" aria-label="Your year guess" min={FIRST_YEAR} max={THIS_YEAR} value={year} onChange={(e) => move(Number(e.target.value))} />
      </div>
      <Go onClick={() => onAnswer(year)} disabled={disabled}>LOCK IT IN</Go>
    </>
  )
}

function Timeline({ years, disabled, onAnswer }: { years: number[]; disabled: boolean; onAnswer: (slot: number) => void }) {
  const label = (slot: number) =>
    slot === 0 ? `Before ${years[0]}` : slot === years.length ? `After ${years.at(-1)}` : `Between ${years[slot - 1]} and ${years[slot]}`
  return (
    <div className="tl">
      {years.flatMap((year, i) => [
        <button key={`slot${i}`} disabled={disabled} onClick={() => onAnswer(i)}>{label(i)}</button>,
        <div key={`card${i}`}>{year}</div>,
      ])}
      <button disabled={disabled} onClick={() => onAnswer(years.length)}>{label(years.length)}</button>
    </div>
  )
}

interface Props {
  game: Game
  settings: Settings
  player: PlayerState
  /** Shown under the answers, such as who is waiting. In a shared game its place is always kept, so the answers never move. */
  note?: string
  /** In a shared game a new song is for everyone. */
  shared?: boolean
  onPlay: () => void
  onReplay: () => void
  onFifty: () => void
  /** Offered only when the clip did not load. */
  onNewSong: () => void
  onAnswer: (answer: Answer) => void
  onQuit: () => void
}

/** Nothing here may show or name the song, in the page or on the lock screen. */
export function Question({ game, settings, player, note, shared = false, onPlay, onReplay, onFifty, onNewSong, onAnswer, onQuit }: Props) {
  const { question, crossed, cut, heard } = game
  const busy = player.status === 'loading'
  const waiting = !heard && !busy && player.status !== 'playing'
  const failed = player.status === 'error'
  const offline = !navigator.onLine // no other song would load either, so none is offered
  // Many classical pieces have no singer.
  const ask = question.mode !== 'artist' || question.song.genre !== CLASSICAL ? ASK[question.mode] : isComposed(question.song) ? 'Who composed it?' : 'Who is it by?'
  const gone = (choice: string) => crossed.includes(choice) || cut.includes(choice)
  return (
    <>
      <div id="content">
        <h2>{waiting && failed ? (offline ? 'No connection' : 'The clip did not load') : ask}</h2>
        <div className="play">
          <div className="disc" />
          <div className="bar"><i key={player.run} className={player.run ? 'run' : ''} style={{ '--clip': `${player.length}s` }} /></div>
          {settings.level !== 'Hard' && <button className="mini" onClick={failed ? onPlay : onReplay} disabled={!heard || busy || (!failed && !canReplay(game, settings))}>Replay</button>}
          {fiftyReady(game, settings) && <button className="mini" onClick={onFifty} disabled={!heard}>50/50</button>}
        </div>
        {waiting ? (
          <>
            {failed && badConnection(game) && !offline && <p className="note" role="status">Several clips did not load. Check your internet.</p>}
            <Go onClick={onPlay}>{failed ? 'TRY AGAIN' : 'PLAY'}</Go>
            {failed && !offline && <button className="go alt" onClick={onNewSong}>{shared ? 'NEW SONG FOR EVERYONE' : game.stealer === null ? 'NEW SONG' : 'SKIP THE STEAL'}</button>}
          </>
        ) : question.mode === 'year' ? (
          <YearGuess key={question.serial} disabled={!heard} onAnswer={onAnswer} />
        ) : question.mode === 'timeline' ? (
          <Timeline years={game.timelines[playerNow(game)] ?? []} disabled={!heard} onAnswer={onAnswer} />
        ) : (
          <div className="ans">
            {question.choices.map((choice) => (
              <button key={choice} className={gone(choice) ? 'gone' : ''} disabled={!heard || gone(choice)} onClick={() => onAnswer(choice)}>{choice}</button>
            ))}
          </div>
        )}
      </div>
      <div id="foot">
        {(shared || note) && <p className={note ? 'note' : 'note unseen'} role="status">{note || '\u00a0'}</p>}
        <Quit onQuit={onQuit} ask />
      </div>
    </>
  )
}
