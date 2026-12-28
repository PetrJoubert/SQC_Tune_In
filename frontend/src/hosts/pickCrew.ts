import { HOSTS, type HostId } from './art'

export const CREW_SIZE = 5

/** The host in the middle, with other characters around them: a new crowd for each visit to the home screen. */
export function pickCrew(host: HostId, random: () => number): HostId[] {
  const others = (Object.keys(HOSTS) as HostId[]).filter((id) => id !== host)
  const crew = [host]
  while (crew.length < CREW_SIZE) crew.push(...others.splice(Math.floor(random() * others.length), 1))
  return crew
}
