import { useSyncExternalStore } from 'react'
import type { HostId } from './art'
import { Drawing } from './Host'
import { speech } from './speech'
import { HOST_NAMES } from './voice'

export function Bubble() {
  const shown = useSyncExternalStore(speech.subscribe, () => speech.shown)
  const text = useSyncExternalStore(speech.subscribe, () => speech.text)
  return (
    <div id="bubble">
      <span className="sr" aria-live="polite">{text}</span>
      <span aria-hidden="true">{shown}</span>
    </div>
  )
}

interface Props {
  size: 'big' | 'small' | 'jam'
  host: HostId
  /** Changes to restart the jump or droop. */
  moodKey: number
  onPoke: () => void
}

export function Stage({ size, host, moodKey, onPoke }: Props) {
  return (
    <div id="stage" className={size}>
      <Bubble />
      <button id="host" key={`${host}${moodKey}`} aria-label={`Poke ${HOST_NAMES[host]}`} onClick={onPoke}>
        <Drawing id={host} />
      </button>
    </div>
  )
}
