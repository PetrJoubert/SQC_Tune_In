/** The speech bubble's text, typed out a couple of letters at a time. */
class Speech {
  text = ''
  shown = ''
  talking = false
  private listeners = new Set<() => void>()
  private typing: ReturnType<typeof setInterval> | undefined
  private hush: ReturnType<typeof setTimeout> | undefined

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  say = (text: string): void => {
    clearInterval(this.typing)
    clearTimeout(this.hush)
    this.text = text
    this.shown = ''
    this.talking = true
    this.typing = setInterval(() => {
      this.shown = text.slice(0, this.shown.length + 2)
      if (this.shown.length >= text.length) {
        clearInterval(this.typing)
        this.hush = setTimeout(() => {
          this.talking = false
          this.changed()
        }, 250)
      }
      this.changed()
    }, 28)
    this.changed()
  }

  private changed(): void {
    this.listeners.forEach((listener) => listener())
  }
}

export const speech = new Speech()
