import { useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { music } from '../audio/music'
import { TUNE_BPM } from '../audio/tune'
import type { HostId } from './art'
import { pickCrew } from './pickCrew'
import { Drawing } from './Host'
import { speech } from './speech'
import { Bubble } from './Stage'
import { HOST_NAMES, line } from './voice'

const BEAT = 60 / TUNE_BPM

/** The home screen's dance floor. Tap anyone: they jump and say something. */
export function Crew({ host }: { host: HostId }) {
  const [crew] = useState(() => pickCrew(host, Math.random))
  const [poked, setPoked] = useState({ id: host, times: 0 })
  const dancing = useSyncExternalStore(music.subscribe, music.isPlaying)
  // The dance may begin after the music did, for example when coming back here: join in at the right point of the bar.
  const late = useMemo(() => (dancing ? music.inBar() : 0), [dancing])
  const poke = (id: HostId) => {
    setPoked((p) => ({ id, times: p.times + 1 }))
    speech.say(line(id, 'poke'))
  }
  // Snooze the sloth dances at half speed.
  const pace = (id: HostId) => ({ '--beat': `${id === 'sloth' ? BEAT * 2 : BEAT}s`, '--late': `${-late}s` }) as CSSProperties
  return (
    <div id="stage" className="big">
      <Bubble />
      <div id="crew" className={dancing ? 'dancing' : ''}>
        {crew.map((id, i) => (
          <button key={id} className={`dancer d${i}${id === poked.id ? ' speaking' : ''}`} style={pace(id)} aria-label={`Poke ${HOST_NAMES[id]}`} onClick={() => poke(id)}>
            <span key={id === poked.id ? poked.times : 0} className={id === poked.id && poked.times ? 'leap' : ''}><Drawing id={id} /></span>
          </button>
        ))}
      </div>
    </div>
  )
}
