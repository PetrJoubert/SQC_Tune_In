/** One sound engine for effects and music, because iPhone allows only a few. Throws where there is none. */
let context: AudioContext | undefined
export const audioContext = (): AudioContext => (context ??= new AudioContext())
