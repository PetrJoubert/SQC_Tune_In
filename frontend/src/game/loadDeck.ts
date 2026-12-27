import type { Song } from './types'

/** The real deck, or the made-up one when `?deck=sample` is in the address (works offline). */
export async function loadDeck(): Promise<Song[]> {
  if (new URLSearchParams(location.search).get('deck') === 'sample') {
    return (await import('../fixtures/deck.sample.json')).default
  }
  const reply = await fetch(`${import.meta.env.BASE_URL}deck.json`)
  if (!reply.ok) throw new Error(`deck.json: ${reply.status}`)
  return (await reply.json()) as Song[]
}
