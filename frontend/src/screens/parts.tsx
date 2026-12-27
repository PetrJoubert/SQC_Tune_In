import { useState } from 'react'

export const Go = ({ children, onClick, disabled }: { children: string; onClick: () => void; disabled?: boolean }) => (
  <button className="go" onClick={onClick} disabled={disabled}>{children}</button>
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
