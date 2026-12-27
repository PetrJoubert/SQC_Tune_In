/** Short beeps for right, wrong and choosing a host. Never essential, so failures are ignored. */
let context: AudioContext | undefined

function sfx(notes: number[], gap: number): void {
  try {
    context ??= new AudioContext()
    void context.resume()
    notes.forEach((frequency, i) => {
      if (!context) return
      const at = context.currentTime + (i * gap) / 1000
      const tone = context.createOscillator()
      const volume = context.createGain()
      tone.type = 'triangle'
      tone.frequency.value = frequency
      volume.gain.setValueAtTime(0.14, at)
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.22)
      tone.connect(volume).connect(context.destination)
      tone.start(at)
      tone.stop(at + 0.22)
    })
  } catch {
    // no sound effects on this phone
  }
}

export const cheer = () => sfx([523, 659, 784, 1047], 90)
export const groan = () => sfx([220, 185, 147], 200)
export const jingle = () => sfx([262, 330, 392, 330, 440, 392, 330, 294], 259)
