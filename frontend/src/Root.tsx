import { lazy, Suspense, useState } from 'react'
import { App } from './App'

/** Loaded only for a shared game, so the one-phone game never touches Firebase. */
const SharedApp = lazy(() => import('./screens/SharedApp'))

export function Root() {
  const [shared, setShared] = useState<{ code: string | null; joining?: boolean } | null>(() => {
    const code = new URLSearchParams(location.search).get('room')
    return code ? { code: code.toUpperCase() } : null
  })
  if (!shared) {
    const together = { onOpen: () => setShared({ code: null }), onJoin: () => setShared({ code: null, joining: true }) }
    return <App together={together} />
  }
  return (
    <Suspense fallback={<div id="phone" />}>
      <SharedApp invited={shared.code} joining={shared.joining ?? false} onExit={() => setShared(null)} />
    </Suspense>
  )
}
