import { useEffect, useRef, useSyncExternalStore } from 'react'
import { music } from '../audio/music'

/** Each wave follows its own part of the sound: drums and bass, then the tune, then the hi-hats. */
const WAVES = [
  { from: 1, to: 5, y: 0.3, reach: 0.15, turns: 1.4, speed: 0.9, boost: 1, width: 14, colour: '255,255,255', alpha: 0.6 },
  { from: 6, to: 40, y: 0.46, reach: 0.13, turns: 2.3, speed: -1.4, boost: 1.2, width: 8, colour: '20,20,20', alpha: 0.16 },
  { from: 60, to: 220, y: 0.62, reach: 0.16, turns: 3.6, speed: 2.1, boost: 2.4, width: 5, colour: '255,255,255', alpha: 0.75 },
]
const BARS = 15

/** Soundwaves behind the screen, drawn from what is really playing. Nothing is drawn, or runs, without music. */
export function Waves() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const playing = useSyncExternalStore(music.subscribe, music.isPlaying)
  useEffect(() => {
    const page = canvas.current
    const pen = page?.getContext('2d')
    if (!page || !pen || !playing || matchMedia('(prefers-reduced-motion:reduce)').matches) return
    const heard = new Uint8Array(512)
    const level = WAVES.map(() => 0)
    const heights = Array.from({ length: BARS }, () => 0)
    let frame = 0
    const loudness = (from: number, to: number) => heard.subarray(from, to).reduce((sum, x) => sum + x, 0) / (to - from) / 255
    const paint = (now: number) => {
      frame = requestAnimationFrame(paint)
      const scale = Math.min(devicePixelRatio, 2)
      const [w, h] = [page.clientWidth, page.clientHeight]
      if (page.width !== Math.round(w * scale) || page.height !== Math.round(h * scale)) {
        page.width = Math.round(w * scale)
        page.height = Math.round(h * scale)
      }
      pen.setTransform(scale, 0, 0, scale, 0, 0)
      pen.clearRect(0, 0, w, h)
      music.hear(heard)
      // Bars along the bottom, like the display on a stereo.
      const wide = w / BARS
      pen.fillStyle = 'rgba(20,20,20,.09)'
      heights.forEach((height, i) => {
        const from = Math.round(1.5 * 1.38 ** i)
        const next = loudness(from, Math.max(from + 1, Math.round(1.5 * 1.38 ** (i + 1)))) * (0.8 + i * 0.06) // high notes are quieter, so lift them
        heights[i] = Math.max(next, height * 0.9)
        const tall = (heights[i] ?? 0) * h * 0.42
        pen.fillRect(i * wide + 3, h - tall, wide - 6, tall)
      })
      WAVES.forEach((wave, i) => {
        const next = Math.min(1, loudness(wave.from, wave.to) * wave.boost)
        level[i] = Math.max(next, (level[i] ?? 0) * 0.93)
        const strength = level[i] ?? 0
        pen.beginPath()
        for (let x = -10; x <= w + 10; x += 6) {
          const along = (x / w) * Math.PI * 2 * wave.turns + (now / 1000) * wave.speed * 2
          const swell = 0.65 + 0.35 * Math.sin((x / w) * Math.PI * 2 - now / 900)
          pen.lineTo(x, wave.y * h + Math.sin(along) * swell * strength * wave.reach * h)
        }
        pen.lineWidth = wave.width
        pen.lineJoin = 'round'
        pen.strokeStyle = `rgba(${wave.colour},${wave.alpha * Math.min(1, strength * 1.6)})`
        pen.stroke()
      })
    }
    frame = requestAnimationFrame(paint)
    return () => {
      cancelAnimationFrame(frame)
      pen.clearRect(0, 0, page.width, page.height)
    }
  }, [playing])
  return <canvas id="waves" ref={canvas} aria-hidden="true" />
}
