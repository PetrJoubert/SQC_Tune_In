import { useState } from 'react'
import type { ClipResult, SongLog } from '../game/storage'
import type { Song } from '../game/types'
import { Go } from './parts'

const WORDS: Record<ClipResult, string> = { ok: 'fine', failed: 'failed to load', reported: 'not working' }

/** Copying needs a secure page, which the Wi-Fi address is not, so fall back to the old way. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const box = document.createElement('textarea')
    box.value = text
    box.readOnly = true
    document.body.append(box)
    box.select()
    box.setSelectionRange(0, text.length)
    const copied = document.execCommand('copy')
    box.remove()
    return copied
  }
}

/** The log kept while playing: which clips worked on this phone and which need fixing in songs.csv. */
export function Songs({ deck, log, onClear, onBack }: { deck: Song[]; log: SongLog; onClear: () => void; onBack: () => void }) {
  const [message, setMessage] = useState('')
  const problems = deck.filter((song) => log[song.id] === 'failed' || log[song.id] === 'reported')
  const fine = deck.filter((song) => log[song.id] === 'ok').length
  const lines = problems.map((song) => `${song.artist} - ${song.title}: ${WORDS[log[song.id] ?? 'ok']}`)
  return (
    <>
      <div id="content">
        <h2>Song check</h2>
        <p className="tag">{fine} fine · {problems.length} to fix · {deck.length - fine - problems.length} not heard yet</p>
        {lines.length > 0 && <ul className="log">{lines.map((text) => <li key={text}>{text}</li>)}</ul>}
        <p className="note">Songs marked not working stay out of your games until you clear this list.</p>
      </div>
      <div id="foot">
        {lines.length > 0 && (
          <Go onClick={() => void copy(lines.join('\n')).then((done) => setMessage(done ? 'Copied' : 'Could not copy'))}>{message || 'COPY LIST'}</Go>
        )}
        <div className="links">
          <button className="quit" onClick={onClear}>Clear list</button>
          <button className="quit" onClick={onBack}>Back to start</button>
        </div>
      </div>
    </>
  )
}
