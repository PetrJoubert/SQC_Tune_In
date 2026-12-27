import { ClipPlayer } from './player'

/** The one player the whole app shares. */
export const clipPlayer = new ClipPlayer(new Audio())

// Locking the phone or switching apps ends the clip, rather than playing on in a pocket.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clipPlayer.stop()
})

// The lock screen must never show anything about the song.
if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: 'Tune In' })
