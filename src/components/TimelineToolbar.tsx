import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import './TimelineToolbar.css'

/** Keep both rows in sync. At narrower dock sizes page by one full column,
 * leaving native touch scrolling and tab-to-focus available as well. */
export function TimelineToolbar({ children }: { children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null)
  const [atStart, setAtStart] = useState(true)
  const [atEnd, setAtEnd] = useState(false)

  useLayoutEffect(() => {
    const el = strip.current!
    const update = () => {
      setAtStart(el.scrollLeft < 1)
      setAtEnd(el.scrollWidth - el.clientWidth - el.scrollLeft < 1)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    el.addEventListener('scroll', update, { passive: true })
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', update)
    }
  }, [])

  function page(direction: -1 | 1) {
    const el = strip.current
    if (el?.firstElementChild) el.scrollBy({ left: direction * el.firstElementChild.clientWidth })
  }

  const arrow = 'of-timeline-arrow w-6 shrink-0 place-items-center text-ink-300 hover:bg-ink-750 hover:text-white disabled:opacity-30'
  return (
    <div data-testid="timeline-toolbar" role="group" aria-label="Timeline controls" className="of-timeline-toolbar flex shrink-0 border-b border-ink-700">
      <button type="button" aria-label="Previous timeline tools" title="Previous timeline tools" disabled={atStart}
        onClick={() => page(-1)} className={arrow + ' border-r border-ink-700'}>
        <ChevronLeft size={16} />
      </button>
      <div ref={strip} className="of-timeline-strip scrollbar-none grid min-w-0 flex-1 snap-x snap-mandatory grid-flow-col overflow-x-auto overscroll-x-contain">
        {children}
      </div>
      <button type="button" aria-label="Next timeline tools" title="Next timeline tools" disabled={atEnd}
        onClick={() => page(1)} className={arrow + ' border-l border-ink-700'}>
        <ChevronRight size={16} />
      </button>
    </div>
  )
}
