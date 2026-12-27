import { lazy, Suspense, useState } from 'react'
import { App } from './App'

/** Loaded only for a shared game, so the one-phone game never touches Firebase. */
const SharedApp = lazy(() => import('./screens/SharedApp'))

export function Root() {
  const address = new URLSearchParams(location.search)
  const [shared, setShared] = useState<{ code: string | null; joining?: boolean } | null>(() => {
    const code = address.get('room')
    return code ? { code: code.toUpperCase() } : null
  })
  if (!shared) {
    const together = { onOpen: () => setShared({ code: null }), onJoin: () => setShared({ code: null, joining: true }) }
    return <App together={address.has('together') ? together : undefined} />
  }
  return (
    <Suspense fallback={<div id="phone" />}>
      <SharedApp invited={shared.code} joining={shared.joining ?? false} onExit={() => setShared(null)} />
    </Suspense>
  )
}
