import { useEffect, useState } from 'react'
import { isDesktopApp } from './lib/desktop'
import { Landing } from './components/Landing'

const isStudioRoute = () => window.location.hash === '#studio' || isDesktopApp()
type Scene = typeof import('./StudioScene').default

export default function App() {
  const [studio, setStudio] = useState(isStudioRoute)
  const [opening, setOpening] = useState(false)
  const [Scene, setScene] = useState<Scene | null>(null)
  const [failed, setFailed] = useState(false)
  const transitioning = opening && !!Scene
  const needsEditor = studio || opening

  useEffect(() => {
    const route = () => {
      setStudio(isStudioRoute())
      setOpening(false)
      setFailed(false)
    }
    window.addEventListener('hashchange', route)
    return () => window.removeEventListener('hashchange', route)
  }, [])

  useEffect(() => {
    if (!needsEditor || Scene) return
    let active = true
    import('./StudioScene').then(module => {
      if (active) setScene(() => module.default)
    }).catch(() => {
      if (active) setFailed(true)
    })
    return () => { active = false }
  }, [needsEditor, Scene])

  useEffect(() => {
    if (!transitioning) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(() => {
      window.location.hash = 'studio'
      setStudio(true)
      setOpening(false)
    }, reduced ? 0 : 980)
    return () => window.clearTimeout(timer)
  }, [transitioning])

  if (failed) {
    return (
      <main role="alert" className="grid h-full place-content-center justify-items-center gap-4 bg-ink-950 text-ink-100">
        <p>Studio couldn’t load. Check your connection and try again.</p>
        <button type="button" className="rounded bg-brand px-4 py-2 text-white" onClick={() => window.location.reload()}>Reload</button>
      </main>
    )
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-ink-950">
      {needsEditor && Scene && <Scene />}
      {studio && !Scene && <div role="status" className="grid h-full place-items-center text-ink-300">Opening Studio…</div>}
      {!studio && (
        <div className="absolute inset-0 z-20">
          <Landing onEnter={() => setOpening(true)} loading={opening && !Scene} leaving={transitioning} />
        </div>
      )}
      {transitioning && (
        <div data-testid="transition-wave" className="pointer-events-none absolute inset-y-0 left-0 z-30 w-[5vw] min-w-12 max-w-20 of-transition-wave" aria-hidden="true">
          <div className="absolute inset-0 bg-gradient-to-r from-[#090a10]/95 via-[#14161e]/95 to-brand shadow-[-14px_0_28px_rgba(0,0,0,.45)]" />
          <div className="absolute inset-y-0 right-0 w-1.5 bg-brand-400" />
        </div>
      )}
    </div>
  )
}
