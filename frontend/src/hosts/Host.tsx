import { memo } from 'react'
import { HOSTS, type HostId } from './art'

/** `art.ts` is built from constants, so this HTML never holds outside text. */
export const Drawing = memo(function Drawing({ id }: { id: HostId }) {
  return <span style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: HOSTS[id]() }} />
})
