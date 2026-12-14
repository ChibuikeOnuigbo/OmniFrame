import { useEffect, useRef, useState } from 'react'

const listeners = new WeakMap<Element, (visible: boolean) => void>()
const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
  for (const entry of entries) listeners.get(entry.target)?.(entry.isIntersecting)
})

/** Defer clip decorations outside the scroll viewport. */
export function useTimelineDecorationVisibility() {
  const container = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(!observer)

  useEffect(() => {
    const node = container.current
    if (!observer || !node) return
    listeners.set(node, setVisible)
    observer.observe(node)
    return () => {
      observer.unobserve(node)
      listeners.delete(node)
    }
  }, [])

  return { container, visible }
}
