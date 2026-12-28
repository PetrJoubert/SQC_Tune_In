import { useState } from 'react'
import type { PlayerState } from '../audio/player'
import type { Answer } from '../game/rules'
import { isComposed } from '../game/deck'
import { canReplay, fiftyReady, playerNow } from '../game/state'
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
  /** Shown under the answers, such as who is waiting in a shared game. */
  note?: string
  onPlay: () => void
  onReplay: () => void
  onFifty: () => void
  onBroken: () => void
  onAnswer: (answer: Answer) => void
  onQuit: () => void
}

/** Nothing here may show or name the song, in the page or on the lock screen. */
export function Question({ game, settings, player, note, onPlay, onReplay, onFifty, onBroken, onAnswer, onQuit }: Props) {
  const { question, crossed, cut, heard, failures } = game
  const busy = player.status === 'loading'
  const waiting = !heard && !busy && player.status !== 'playing'
  const offline = failures >= 3
  // Many classical pieces have no singer.
  const ask = question.mode !== 'artist' || question.song.genre !== CLASSICAL ? ASK[question.mode] : isComposed(question.song) ? 'Who composed it?' : 'Who is it by?'
  const gone = (choice: string) => crossed.includes(choice) || cut.includes(choice)
  return (
    <>
      <div id="content">
        <h2>{offline ? (navigator.onLine ? 'Clip not loading' : 'No connection') : ask}</h2>
        <div className="play">
          <div className="disc" />
          <div className="bar"><i key={player.run} className={player.run ? 'run' : ''} style={{ '--clip': `${player.length}s` }} /></div>
          {settings.level !== 'Hard' && <button className="mini" onClick={onReplay} disabled={!heard || busy || !canReplay(game, settings)}>Replay</button>}
          {fiftyReady(game, settings) && <button className="mini" onClick={onFifty} disabled={!heard}>50/50</button>}
        </div>
        {waiting ? (
          <Go onClick={onPlay}>{offline ? 'TRY AGAIN' : 'PLAY'}</Go>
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
        {note && <p className="note" role="status">{note}</p>}
        <div className="links">
          <button className="quit" onClick={onBroken}>Not working?</button>
          <Quit onQuit={onQuit} ask />
        </div>
      </div>
    </>
  )
}
