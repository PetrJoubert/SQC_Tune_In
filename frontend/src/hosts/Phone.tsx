import { useSyncExternalStore, type PointerEvent, type ReactNode } from 'react'
import { BACKDROPS, type HostId } from './art'
import { Confetti } from './Confetti'
import type { Mood } from './mood'
import { speech } from './speech'
import { Stage } from './Stage'

/** The host's eyes follow a tap. */
const look = (e: PointerEvent<HTMLDivElement>) => {
  const face = e.currentTarget.querySelector('#host')
  if (!face) return
  const box = face.getBoundingClientRect()
  const limit = (value: number, most: number) => Math.max(-most, Math.min(most, value))
  const x = limit((e.clientX - box.x - box.width / 2) / 30, 4)
  const y = limit((e.clientY - box.y - box.height / 3) / 50, 3)
  face.querySelectorAll<SVGElement>('.pupils').forEach((p) => (p.style.transform = `translate(${x}px,${y}px)`))
}

interface Props {
  host: HostId
  screen: string
  size: 'big' | 'small' | 'jam'
  mood: Mood
  /** The host nods at this speed; 0 when no music plays. */
  bpm: number
  onPoke: () => void
  brand?: ReactNode
  children: ReactNode
}

/** The frame around every screen: backdrop, speech bubble, host and confetti. */
export function Phone({ host, screen, size, mood, bpm, onPoke, brand, children }: Props) {
  const talking = useSyncExternalStore(speech.subscribe, () => speech.talking)
  const classes = [`t-${host}`, `s-${screen}`, talking && 'talking', bpm ? 'playing' : mood.kind].filter(Boolean).join(' ')
  return (
    <div id="phone" className={classes} style={bpm ? { '--beat': `${60 / bpm}s` } : undefined} onPointerDown={look}>
      <div id="strip" aria-hidden="true" dangerouslySetInnerHTML={{ __html: BACKDROPS[host] }} />
      {brand}
      <Stage size={size} host={host} moodKey={mood.key} onPoke={onPoke} />
      {children}
      {mood.confetti && <Confetti key={mood.key} />}
    </div>
  )
}
