import type { HostId } from '../hosts/art'
import { Go } from './parts'

/** Shared games on several phones. */
export interface Together {
  onOpen: () => void
  onJoin: () => void
}

export const Brand = () => <img id="brand" src={`${import.meta.env.BASE_URL}logo/logo.svg`} alt="SQC" />

const Title = ({ host }: { host: HostId }) =>
  host === 'elephant' ? (
    <h1 className="arc" aria-label="Tune In">
      <svg viewBox="0 0 390 112" aria-hidden="true">
        <path id="arc" d="M14 100Q195 34 376 100" fill="none" />
        <text textAnchor="middle"><textPath href="#arc" startOffset="50%">TUNE IN</textPath></text>
      </svg>
    </h1>
  ) : (
    <h1 aria-label="Tune In">TUNE <br />IN</h1>
  )

export const Home = ({ host, checked, problems, onStart, onSongs, together }: {
  host: HostId; checked: number; problems: number; onStart: () => void; onSongs: () => void; together: Together
}) => (
  <>
    <div id="content">
      <Title host={host} />
      <p className="sub">the music party game</p>
    </div>
    <div id="foot">
      <Go onClick={onStart}>START</Go>
      <div className="pair">
        <button className="go alt" onClick={together.onOpen}>PLAY TOGETHER</button>
        <button className="go alt" onClick={together.onJoin}>JOIN GAME</button>
      </div>
      {checked > 0 && <button className="quit" onClick={onSongs}>Song check: {problems ? `${problems} to fix` : 'all good'}</button>}
      <p className="credit">Developed by Petr Joubert</p>
    </div>
  </>
)
