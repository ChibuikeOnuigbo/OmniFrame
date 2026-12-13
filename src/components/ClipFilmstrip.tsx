/**
 * ClipFilmstrip — the thumbnail strip inside a timeline clip.
 *
 * Each tile shows the frame the project will actually show at that point in
 * the clip: real decoded video frames for plain clips, the rendered nested
 * composite for compound clips (see lib/clipFilmstrip). While tiles are
 * still rendering, the old lightweight fallback (single poster frame /
 * compound wireframe bars) stays visible so clips never flash empty.
 */

import { useEffect, useRef, useState } from 'react'
import { useEditor } from '../store'
import { usePerformanceSettings } from '../lib/performanceSettings'
import {
  compoundContentKey,
  renderClipFilmstrip,
  type FilmstripTile,
} from '../lib/clipFilmstrip'
import type { Clip } from '../types'

const MAX_RETRIES = 3
const visibility = new WeakMap<Element, (visible: boolean) => void>()
const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
  for (const entry of entries) visibility.get(entry.target)?.(entry.isIntersecting)
})

interface FilmstripProps {
  clip: Clip
  widthPx: number
  /** Legacy single-frame poster (asset.thumbnail or an image URL). */
  posterUrl?: string
  isCompound?: boolean
}

export function ClipFilmstrip(props: FilmstripProps) {
  const enabled = usePerformanceSettings(s => s.showFilmstrips)
  if (!enabled) return <Poster {...props} state="poster" />
  return <ObservedFilmstrip {...props} />
}

function ObservedFilmstrip(props: FilmstripProps) {
  const container = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(!observer)
  useEffect(() => {
    const node = container.current
    if (!observer || !node) return
    visibility.set(node, setVisible)
    observer.observe(node)
    return () => {
      observer.unobserve(node)
      visibility.delete(node)
    }
  }, [])

  // Keep the clip and its handles available for lasso, drag and keyboard
  // actions. Only materialize the image elements and decoding jobs in view.
  return (
    <div ref={container} className="pointer-events-none absolute inset-0" aria-hidden="true">
      {visible ? <VisibleFilmstrip {...props} /> : <div data-testid="clip-filmstrip" data-state="deferred" />}
    </div>
  )
}

function VisibleFilmstrip({ clip, widthPx, posterUrl, isCompound }: FilmstripProps) {
  const [tiles, setTiles] = useState<FilmstripTile[] | null>(null)
  // The parent ClipView receives the sequence list for compound clips, so
  // nested edits invalidate the strip without hashing on every playhead tick.
  const contentKey = clip.kind === 'compound' ? compoundContentKey(clip) : ''

  useEffect(() => {
    const controller = new AbortController()
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    const load = async (attempt: number) => {
      const out = await renderClipFilmstrip(clip, widthPx, controller.signal).catch(() => [])
      if (controller.signal.aborted) return
      if (out.length > 0 && out.every(tile => tile.dataUrl)) setTiles(out)
      else if (attempt < MAX_RETRIES) retryTimer = setTimeout(() => load(attempt + 1), 700)
      else setTiles(out.filter(tile => tile.dataUrl))
    }
    const start = () => {
      setTiles(null)
      void load(0)
    }
    // Keep the previous tiles during a trim. Queue only the final span,
    // otherwise every pointermove can leave a full set of video seeks behind.
    let unsubscribe: (() => void) | undefined
    if (useEditor.getState().inInteraction) {
      unsubscribe = useEditor.subscribe(state => {
        if (state.inInteraction) return
        unsubscribe?.()
        start()
      })
    } else start()
    return () => {
      controller.abort()
      unsubscribe?.()
      if (retryTimer !== null) clearTimeout(retryTimer)
    }
  }, [
    clip,
    widthPx > 8 ? Math.round(widthPx / 8) : 0,
    contentKey,
  ])

  if (tiles && tiles.length > 0) {
    return (
      <div
        data-testid="clip-filmstrip"
        data-tiles={tiles.length}
        data-state="rendered"
        className="pointer-events-none absolute inset-0 overflow-hidden"
        aria-hidden="true"
      >
        {tiles.map((tile, i) => (
          <img
            key={i}
            data-testid="clip-filmstrip-tile"
            data-frame-time={tile.t.toFixed(3)}
            data-tile-index={i}
            src={tile.dataUrl}
            alt=""
            draggable={false}
            className="absolute top-0 bottom-0 h-full w-full object-cover opacity-60"
            style={{ left: `${tile.leftPct}%`, width: `${tile.widthPct}%` }}
          />
        ))}
        <div className="absolute inset-0 bg-ink-950/15" />
      </div>
    )
  }

  return <Poster posterUrl={posterUrl} isCompound={isCompound} state="loading" />
}

function Poster({ posterUrl, isCompound, state }: Pick<FilmstripProps, 'posterUrl' | 'isCompound'> & { state: 'loading' | 'poster' }) {
  return (
    <div
      data-testid="clip-filmstrip"
      data-state={state}
      className="pointer-events-none absolute inset-0"
      aria-hidden="true"
    >
      {isCompound ? (
        <div className="absolute inset-0 flex flex-col justify-around py-1 px-1 opacity-15">
          <div className="h-1.5 w-3/4 rounded bg-ink-500" />
          <div className="h-1.5 w-1/2 rounded bg-ink-600 ml-4" />
          <div className="h-1.5 w-2/3 rounded bg-ink-500" />
        </div>
      ) : posterUrl ? (
        <div
          className="absolute inset-0 opacity-55"
          style={{
            backgroundImage: `linear-gradient(90deg,rgba(8,9,13,.15),rgba(8,9,13,.15)),url(${posterUrl})`,
            backgroundRepeat: 'repeat-x',
            backgroundPosition: 'center',
            backgroundSize: 'auto 100%',
          }}
        />
      ) : null}
    </div>
  )
}
