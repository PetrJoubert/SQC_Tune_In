import type { HostId } from '../hosts/art'
import { Drawing } from '../hosts/Host'
import { playerName } from '../hosts/names'
import { HOST_NAMES } from '../hosts/voice'
import { isTie, progress, ranking } from '../game/rules'
import { gameOver, isDoubleRound, playerNow, roundNow } from '../game/state'
import type { Game, Settings } from '../game/types'
import { Go, Quit } from './parts'

export function Pass({ names, game, settings, host, onReady, onQuit }: { names: string[]; game: Game; settings: Settings; host: HostId; onReady: () => void; onQuit: () => void }) {
  const player = playerNow(game)
  const name = playerName(names, player)
  return (
    <>
      <div id="content">
        <h2>{game.stealer !== null ? `Steal! Pass to ${name}` : settings.players > 1 ? `Pass to ${name}` : 'Next song'}</h2>
        <p className="tag">
          {HOST_NAMES[host]} · {progress(settings, roundNow(game), game.scores[player] ?? 0)}
          {isDoubleRound(game, settings) && ' · DOUBLE POINTS'}
        </p>
      </div>
      <div id="foot"><Go onClick={onReady}>I'M READY</Go><Quit onQuit={onQuit} ask /></div>
    </>
  )
}

export function Reveal({ names, game, settings, onNext, onQuit }: { names: string[]; game: Game; settings: Settings; onNext: () => void; onQuit: () => void }) {
  const { song } = game.question
  if (!game.outcome) return null
  const { player, points, notes } = game.outcome
  return (
    <>
      <div id="content">
        <div className="flip"><p className="yr">{song.year}</p><p className="sn">{song.title}</p><p>{song.artist}</p></div>
        <p className="big-n">+{points}</p>
        <p className="tag">{[playerName(names, player), ...notes].join(' · ')}</p>
        {song.storeUrl && <a className="store" href={song.storeUrl} target="_blank" rel="noopener noreferrer">Listen on Apple Music</a>}
      </div>
      <div id="foot">
        <Go onClick={onNext}>{gameOver(game, settings) ? 'FINAL SCORES' : settings.players > 1 ? 'NEXT PLAYER' : 'NEXT SONG'}</Go>
        <Quit onQuit={onQuit} ask />
      </div>
    </>
  )
}

export function End({ names, scores, hosts, onAgain, onQuit }: { names: string[]; scores: number[]; hosts: HostId[]; onAgain: () => void; onQuit: () => void }) {
  const order = ranking(scores)
  return (
    <>
      <div id="content">
        <h2>{scores.length === 1 ? 'Your score' : isTie(scores) ? "It's a tie!" : `${playerName(names, order[0] ?? 0)} wins!`}</h2>
        <div className="scores">
          {order.map((player) => (
            <div key={player}><i className="face"><Drawing id={hosts[player] ?? 'frog'} /></i><span className="who">{playerName(names, player)}</span><b>{scores[player]}</b></div>
          ))}
        </div>
      </div>
      <div id="foot"><Go onClick={onAgain}>PLAY AGAIN</Go><Quit onQuit={onQuit} /></div>
    </>
  )
}
