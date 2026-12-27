import { useState } from 'react'

const COLOURS = ['#141414', '#ffffff', '#ffffff', '#f08a24']

export function Confetti() {
  const [pieces] = useState(() =>
    Array.from({ length: 28 }, (_, id) => ({
      id, left: `${Math.random() * 100}%`, background: COLOURS[id % COLOURS.length], animationDelay: `${Math.random() * 0.4}s`,
    })),
  )
  return pieces.map(({ id, ...style }) => <i key={id} className="confetti" style={style} />)
}
