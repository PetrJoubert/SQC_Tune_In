import { useState } from 'react'
import { cleanName } from '../online/room'

export const Go = ({ children, onClick, disabled }: { children: string; onClick: () => void; disabled?: boolean }) => (
  <button className="go" onClick={onClick} disabled={disabled}>{children}</button>
)

export const NameInput = ({ name, onName }: { name: string; onName: (name: string) => void }) => (
  <div>
    <input
      className="name" aria-label="Your name" aria-describedby="name-note" placeholder="Your name" value={name} onChange={(e) => onName(cleanName(e.target.value))}
      autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
    />
    <p id="name-note" className="small">Also shown on Insights, which anyone can see</p>
  </div>
)

/** Asks first when a game would be lost, because the phone is being passed around. */
export function Quit({ onQuit, ask }: { onQuit: () => void; ask?: boolean }) {
  const [asking, setAsking] = useState(false)
  if (!asking) return <button className="quit" onClick={() => (ask ? setAsking(true) : onQuit())}>Back to start</button>
  return (
    <div className="links" role="group" aria-label="Leave this game?">
      <button className="mini" onClick={onQuit}>Leave game</button>
      <button className="mini" onClick={() => setAsking(false)}>Keep playing</button>
    </div>
  )
}

interface ChipsProps<T> {
  options: readonly T[]
  chosen: (option: T) => boolean
  onTap: (option: T) => void
  name?: (option: T) => string
}

export const Chips = <T extends string | number>({ options, chosen, onTap, name = String }: ChipsProps<T>) => (
  <div className="row">
    {options.map((option) => (
      <button key={option} className="chip" aria-pressed={chosen(option)} onClick={() => onTap(option)}>{name(option)}</button>
    ))}
  </div>
)
