import { useEffect, useState } from 'react'
import { MODE_NAMES } from '../game/types'
import { loadInsights, type Insights as Numbers } from '../online/insights'
import { Go } from './parts'

export const InsightsButton = ({ onOpen }: { onOpen: () => void }) => (
  <button id="insights" aria-label="Insights" onClick={onOpen}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 20v-7M12 20V4M19 20v-11" fill="none" stroke="currentColor" strokeWidth="4.4" strokeLinecap="round" />
    </svg>
  </button>
)

const plain = (n: number) => n.toLocaleString('en-ZA')
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0)

const Tile = ({ value, label }: { value: string; label: string }) => <div className="tile"><b>{value}</b><span>{label}</span></div>

/** Bars from the left, each with its name and number. `share` is the length, from 0 to 1. */
const Bars = ({ title, rows }: { title: string; rows: { label: string; value: string; share: number }[] }) => (
  <div className="panel">
    <h3 className="lab">{title}</h3>
    <ul className="bars">
      {rows.map(({ label, value, share }) => (
        <li key={label}><span>{label}</span><b>{value}</b><i aria-hidden="true"><i style={{ width: `${share * 100}%` }} /></i></li>
      ))}
    </ul>
  </div>
)

function Week({ days }: { days: Numbers['days'] }) {
  const most = Math.max(1, ...days.map((day) => day.count))
  return (
    <div className="panel">
      <h3 className="lab">Games in the last 7 days</h3>
      <ul className="week">
        {days.map(({ label, count }, i) => (
          <li key={label}><b>{count}</b><i aria-hidden="true" style={{ height: `${(count / most) * 64}px` }} /><span>{i === days.length - 1 ? 'Today' : label}</span></li>
        ))}
      </ul>
    </div>
  )
}

function Body({ numbers }: { numbers: Numbers }) {
  const { games, shared, phones, names, people, answers, right, days, music, modes } = numbers
  if (!games) return <p className="tag">No games counted yet. Play the first one!</p>
  return (
    <>
      <div className="tiles">
        <Tile value={plain(games)} label="games played" />
        <Tile value={plain(names)} label="unique players" />
        <Tile value={plain(answers)} label="questions answered" />
        <Tile value={`${percent(right, answers)}%`} label="answered right" />
      </div>
      <p className="tag">{plain(games - shared)} on one phone · {plain(shared)} together · {plain(phones)} {phones === 1 ? 'phone' : 'phones'}</p>
      <Week days={days} />
      {people.length > 0 && <Bars title="Shared games by player" rows={people.map(({ label, count }) => ({ label, value: plain(count), share: count / (people[0]?.count ?? 1) }))} />}
      {music.length > 0 && <Bars title="Most chosen music (games)" rows={music.map(({ label, count }) => ({ label, value: plain(count), share: count / (music[0]?.count ?? 1) }))} />}
      {modes.length > 0 && <Bars title="Answered right, by question" rows={modes.map((m) => ({ label: MODE_NAMES[m.mode], value: `${percent(m.right, m.asked)}%`, share: m.right / m.asked }))} />}
      <p className="small">Counted since 30 December 2026. Players are counted by the name they type for a shared game. The same name counts as one player.</p>
    </>
  )
}

export function Insights({ onBack }: { onBack: () => void }) {
  const [numbers, setNumbers] = useState<Numbers | 'failed' | null>(null)
  useEffect(() => {
    let open = true
    loadInsights().then((loaded) => { if (open) setNumbers(loaded) }, () => { if (open) setNumbers('failed') })
    return () => { open = false }
  }, [])
  return (
    <>
      <div id="content">
        <h2>Insights</h2>
        {numbers === null ? <p className="tag" role="status">Counting...</p>
          : numbers === 'failed' ? <p className="tag" role="status">The numbers did not load. Check your internet.</p>
            : <Body numbers={numbers} />}
      </div>
      <div id="foot"><Go onClick={onBack}>BACK</Go></div>
    </>
  )
}
