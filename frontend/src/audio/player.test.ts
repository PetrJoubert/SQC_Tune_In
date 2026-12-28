import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ClipPlayer, pickOffset, type AudioLike } from './player'

class FakeAudio extends EventTarget {
  src = ''
  preload = ''
  muted = false
  loop = false
  duration = NaN
  readyState = 0
  error: object | null = null
  paused = true
  playResult: Promise<void> = Promise.resolve()
  private time = 0
  get currentTime() {
    return this.time
  }
  set currentTime(value: number) {
    this.time = value
    queueMicrotask(() => this.dispatchEvent(new Event('seeked')))
  }
  load() {
    this.time = 0
    this.readyState = 0
    this.error = null
  }
  play() {
    this.paused = false
    return this.playResult
  }
  pause() {
    this.paused = true
  }
  fail() {
    this.error = {}
    this.dispatchEvent(new Event('error'))
  }
  ready(duration = 30) {
    this.duration = duration
    this.readyState = 1
    this.dispatchEvent(new Event('loadedmetadata'))
  }
}

const setup = (random = 0.5) => {
  const audio = new FakeAudio()
  const player = new ClipPlayer(audio as unknown as AudioLike, () => random)
  return { audio, player }
}
const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('pickOffset', () => {
  it('leaves room for the clip', () => {
    expect(pickOffset(30, 10, () => 0)).toBe(0)
    expect(pickOffset(30, 10, () => 0.999)).toBeLessThan(20)
  })
  it('starts at 0 when the clip fills the preview', () => {
    expect(pickOffset(29.9, 30, () => 0.7)).toBe(0)
  })
})

describe('ClipPlayer', () => {
  it('plays from the offset, then stops after the clip length', async () => {
    const { audio, player } = setup()
    player.load('a')
    void player.play(10)
    expect(player.getState().status).toBe('loading')
    expect(audio.muted).toBe(true)
    audio.ready()
    await settle()
    expect(player.getState()).toMatchObject({ status: 'playing', offset: 10, length: 10 })
    expect(audio.muted).toBe(false)
    await vi.advanceTimersByTimeAsync(9_900)
    expect(audio.paused).toBe(false)
    await vi.advanceTimersByTimeAsync(200)
    expect(player.getState().status).toBe('stopped')
    expect(audio.paused).toBe(true)
  })

  it('starts at a fixed place when told to, as in a shared game', async () => {
    const { audio, player } = setup()
    player.load('a', 0.25)
    void player.play(10)
    audio.ready()
    await settle()
    expect(player.getState().offset).toBe(5)
  })

  it('replays from the same place', async () => {
    const audio = new FakeAudio()
    const random = vi.fn().mockReturnValueOnce(0.25).mockReturnValue(0.9)
    const player = new ClipPlayer(audio as unknown as AudioLike, random)
    player.load('a')
    audio.ready()
    await Promise.all([player.play(10), settle()])
    audio.currentTime = 15
    await Promise.all([player.play(10), settle()])
    expect(player.getState()).toMatchObject({ status: 'playing', offset: 5 })
    expect(audio.currentTime).toBe(5)
  })

  it('shortens a clip that is longer than the preview', async () => {
    const { audio, player } = setup()
    player.load('a')
    audio.ready(20)
    await Promise.all([player.play(30), settle()])
    expect(player.getState()).toMatchObject({ offset: 0, length: 20 })
  })

  it('reports a clip that fails, and one that never loads', async () => {
    const { audio, player } = setup()
    player.load('a')
    void player.play(10)
    audio.fail()
    await settle()
    expect(player.getState().status).toBe('error')

    player.load('b')
    void player.play(10)
    await vi.advanceTimersByTimeAsync(13_000)
    expect(player.getState()).toMatchObject({ status: 'error', error: 'The clip took too long to load' })
  })

  it('reports a play that the phone blocks', async () => {
    const { audio, player } = setup()
    audio.playResult = Promise.reject(new Error('blocked'))
    player.load('a')
    audio.ready()
    await Promise.all([player.play(10), settle()])
    expect(player.getState()).toMatchObject({ status: 'error', error: 'blocked' })
  })

  it('loads again when a failed clip is retried', async () => {
    const { audio, player } = setup()
    player.load('a')
    void player.play(10)
    audio.fail()
    await settle()
    const load = vi.spyOn(audio, 'load')
    void player.play(10)
    expect(load).toHaveBeenCalledOnce()
    audio.ready()
    await settle()
    expect(player.getState().status).toBe('playing')
  })

  it('loads again when the clip failed before the tap', async () => {
    const { audio, player } = setup()
    player.load('a')
    audio.fail()
    const load = vi.spyOn(audio, 'load')
    void player.play(10)
    expect(load).toHaveBeenCalledOnce()
    audio.ready()
    await settle()
    expect(player.getState().status).toBe('playing')
  })

  it('ignores a slow clip once another is chosen', async () => {
    const { audio, player } = setup()
    player.load('slow')
    void player.play(10)
    player.load('next')
    audio.ready()
    await settle()
    expect(player.getState().status).toBe('idle')
    expect(audio.paused).toBe(true)
  })

  it('times a silent clip when there is no preview', async () => {
    const { player } = setup()
    player.load('')
    void player.play(5)
    expect(player.getState()).toMatchObject({ status: 'playing', length: 5 })
    await vi.advanceTimersByTimeAsync(5_000)
    expect(player.getState().status).toBe('stopped')
  })

  it('holds a clip silently until it is time, then plays it from the right place without a new tap', async () => {
    const { audio, player } = setup()
    const started = vi.spyOn(audio, 'play')
    player.load('a', 0.5)
    audio.ready()
    await player.hold()
    expect([audio.muted, audio.loop, audio.paused, player.getState().status]).toEqual([true, true, false, 'idle'])
    await vi.advanceTimersByTimeAsync(60_000) // waiting for the others
    await Promise.all([player.play(10), settle()])
    expect(started).toHaveBeenCalledOnce()
    expect([audio.muted, audio.loop, audio.currentTime, player.getState().status]).toEqual([false, false, 10, 'playing'])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(audio.paused).toBe(true)
  })

  it('starts again if the phone paused a held clip', async () => {
    const { audio, player } = setup()
    player.load('a')
    audio.ready()
    await player.hold()
    audio.pause()
    const started = vi.spyOn(audio, 'play')
    await Promise.all([player.play(10), settle()])
    expect(started).toHaveBeenCalledOnce()
    expect(player.getState().status).toBe('playing')
  })

  it('says when a held clip does not load, and holds nothing for a silent clip', async () => {
    const { audio, player } = setup()
    audio.playResult = new Promise(() => undefined)
    player.load('a')
    const held = expect(player.hold()).rejects.toThrow('The clip took too long to load')
    await vi.advanceTimersByTimeAsync(13_000)
    await held
    player.load('')
    await player.hold()
    expect(audio.paused).toBe(true)
  })
})
