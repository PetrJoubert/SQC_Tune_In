/** Plays one short clip at a time through a single audio element, which iPhone unlocks on a tap. */

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'stopped' | 'error'

export interface PlayerState {
  status: PlayerStatus
  /** Seconds into the preview where the clip starts. */
  offset: number
  /** Seconds the clip will really play for. */
  length: number
  error: string
  /** Different for every play, so the time bar can restart. */
  run: number
}

/** The parts of HTMLAudioElement used here, so tests can supply a fake. */
export type AudioLike = Pick<
  HTMLAudioElement,
  'src' | 'preload' | 'muted' | 'loop' | 'paused' | 'currentTime' | 'duration' | 'readyState' | 'error' | 'load' | 'play' | 'pause' | 'addEventListener' | 'removeEventListener'
>

const LOAD_TIMEOUT_MS = 12_000
const HAVE_METADATA = 1
const IDLE: PlayerState = { status: 'idle', offset: 0, length: 0, error: '', run: 0 }

/** A random start that leaves room for the whole clip; 0 when the preview is no longer than the clip. */
export function pickOffset(duration: number, clip: number, random: () => number): number {
  return Math.max(0, duration - clip) * random()
}

export class ClipPlayer {
  private state = IDLE
  private listeners = new Set<() => void>()
  private url = ''
  private offset: number | null = null
  private at: number | undefined
  private held: Promise<void> | null = null
  private run = 0
  private stopTimer: ReturnType<typeof setTimeout> | undefined
  private readonly audio: AudioLike
  private readonly random: () => number

  constructor(audio: AudioLike, random: () => number = Math.random) {
    this.audio = audio
    this.random = random
    audio.preload = 'auto'
  }

  getState = (): PlayerState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Choose the clip before the tap, so it is ready when the player is. An empty url is a silent clip.
   *  `at` (0 to 1) fixes where it starts, so several phones hear the same part. */
  load(url: string, at?: number): void {
    this.stop()
    this.url = url
    this.at = at
    this.offset = null
    this.set(IDLE)
    if (url) {
      this.audio.src = url
      this.audio.load()
    }
  }

  /**
   * Starts the clip silently, from a tap, and keeps it running until `play` makes it heard. iPhone allows sound only from
   * a tap, so this is how several phones can start together later. Fails if the clip does not load.
   */
  async hold(): Promise<void> {
    this.stop()
    if (!this.url) return
    if (this.audio.error) this.audio.load()
    this.audio.muted = true
    this.audio.loop = true
    const held = this.audio.play()
    this.held = held
    await withTimeout(held)
  }

  /** Must be called directly from a tap, or after `hold`. Calling it again replays from the same place. */
  async play(clipSeconds: number): Promise<void> {
    const held = this.audio.paused ? null : this.held
    if (!held) this.stop()
    this.held = null
    this.audio.loop = false
    const run = ++this.run
    const current = () => run === this.run
    if (!this.url) {
      this.started(clipSeconds, 0)
      return
    }
    if (this.audio.error) this.audio.load() // it failed before, perhaps while loading ahead offline: start afresh
    this.set({ ...IDLE, status: 'loading' })
    try {
      // Muted until it is at the right place, so the wrong part is never heard.
      this.audio.muted = true
      const playing = held ?? this.audio.play()
      const metadata = this.metadata() // listen at once, so an early error is not missed
      metadata.catch(() => undefined) // whichever fails first is reported; the other is ignored
      await Promise.race([metadata, playing.then(() => metadata)])
      if (!current()) return
      this.offset ??= pickOffset(this.audio.duration, clipSeconds, () => this.at ?? this.random())
      await this.seek(this.offset)
      if (!current()) return
      await withTimeout(playing)
      if (!current()) return
      this.audio.muted = false
      this.started(Math.min(clipSeconds, this.audio.duration - this.offset), this.offset)
    } catch (error) {
      if (!current()) return
      this.audio.pause()
      this.set({ ...IDLE, status: 'error', error: error instanceof Error ? error.message : String(error) })
    }
  }

  stop = (): void => {
    this.run++
    this.held = null
    this.audio.loop = false
    clearTimeout(this.stopTimer)
    this.audio.pause()
    if (this.state.status === 'playing' || this.state.status === 'loading') {
      this.set({ ...this.state, status: 'stopped' })
    }
  }

  private started(length: number, offset: number): void {
    this.set({ status: 'playing', offset, length, error: '', run: this.run })
    this.stopTimer = setTimeout(this.stop, length * 1000)
  }

  private metadata(): Promise<void> {
    return this.audio.readyState >= HAVE_METADATA ? Promise.resolve() : this.once('loadedmetadata')
  }

  private seek(offset: number): Promise<void> {
    if (Math.abs(this.audio.currentTime - offset) < 0.05) return Promise.resolve()
    const done = this.once('seeked')
    this.audio.currentTime = offset
    return done
  }

  private once(event: 'loadedmetadata' | 'seeked'): Promise<void> {
    return withTimeout(
      new Promise((resolve, reject) => {
        const finish = (settle: () => void) => () => {
          this.audio.removeEventListener(event, ok)
          this.audio.removeEventListener('error', failed)
          settle()
        }
        const ok = finish(resolve)
        const failed = finish(() => reject(new Error('The clip could not be loaded')))
        this.audio.addEventListener(event, ok)
        this.audio.addEventListener('error', failed)
      }),
    )
  }

  private set(state: PlayerState): void {
    this.state = state
    this.listeners.forEach((listener) => listener())
  }
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The clip took too long to load')), LOAD_TIMEOUT_MS)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}
