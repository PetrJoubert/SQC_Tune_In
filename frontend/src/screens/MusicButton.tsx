import { useSyncExternalStore } from 'react'
import { music } from '../audio/music'

/** Crossed out until the music can really be heard: iPhone keeps it silent before the first tap. */
export function MusicButton() {
  const playing = useSyncExternalStore(music.subscribe, music.isPlaying)
  return (
    <button id="music" aria-label="Music" aria-pressed={playing} onClick={music.toggle}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 18V6l10-2v12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
        <ellipse cx="6.6" cy="18" rx="3" ry="2.4" fill="currentColor" />
        <ellipse cx="16.6" cy="16" rx="3" ry="2.4" fill="currentColor" />
        {!playing && <path d="M3 3l18 18" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />}
      </svg>
    </button>
  )
}
