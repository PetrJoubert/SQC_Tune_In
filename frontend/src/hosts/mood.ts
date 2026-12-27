export interface Mood {
  kind: 'happy' | 'sad' | ''
  /** Changes to restart the jump or droop. */
  key: number
  confetti: boolean
}
export const CALM: Mood = { kind: '', key: 0, confetti: false }
