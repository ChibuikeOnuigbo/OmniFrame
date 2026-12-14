import { useEffect, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { useEditor } from '../store'
import type { ClipEffect } from '../types'
import { applyPixelGrade } from '../lib/pixelGrade'
import { effectFilterString } from '../lib/effectFilter'
import { pfxMotionBlurSamples } from '../lib/proceduralFx'
import { drawMotionTransition, type MotionTransition } from '../lib/motionTransitions'
import { previewMetrics } from '../lib/performanceSettings'

// Large catalogs can contain hundreds of 160px canvases. Decode and grade
// the photo only as its tile approaches the scroll viewport.
const pending = new WeakMap<Element, () => void>()
const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue
    observer?.unobserve(entry.target)
    pending.get(entry.target)?.()
    pending.delete(entry.target)
  }
}, { rootMargin: '150px' })

/** Only the active square copies the program monitor. Idle cards draw once. */
export function PreviewSquare({ id, name, image, effect, motion, preview, add, dragId }: {
  id: string; name: string; image: string; effect?: ClipEffect; motion?: MotionTransition
  preview: () => void; add: () => void; dragId?: string
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const progress = useRef<HTMLDivElement>(null)
  const owner = useRef<string | null>(null)
  const [active, setActive] = useState(false)
  const dragging = useRef(false)
  const resume = useRef(false)
  useEffect(() => {
    const tile = canvas.current
    if (active || !tile) return
    let disposed = false
    const img = new Image()
    img.onload = () => {
      if (disposed || !canvas.current) return
      const c = canvas.current, ctx = c.getContext('2d')!
      const size = Math.min(img.naturalWidth, img.naturalHeight)
      ctx.clearRect(0, 0, c.width, c.height)
      ctx.save()
      ctx.filter = effectFilterString(effect) || 'none'
      ctx.drawImage(img, (img.naturalWidth-size)/2, (img.naturalHeight-size)/2, size, size, 0, 0, c.width, c.height)
      // A staged horizontal pan makes temporal blur legible in an idle photograph.
      // Use the same temporal sample weights as project rendering; never alter the preset.
      for (const sample of pfxMotionBlurSamples(effect, 1, 30)) {
        ctx.globalAlpha = sample.alpha
        ctx.drawImage(img, (img.naturalWidth-size)/2, (img.naturalHeight-size)/2, size, size,
          (sample.time - 1) * 240, 0, c.width, c.height)
      }
      ctx.restore()
      if (effect) applyPixelGrade(c, effect, 17)
      if (motion) {
        const next = new Image()
        next.onload = () => {
          if (disposed) return
          const from = c.cloneNode() as HTMLCanvasElement, to = c.cloneNode() as HTMLCanvasElement
          from.getContext('2d')!.drawImage(c, 0, 0)
          const side = Math.min(next.naturalWidth, next.naturalHeight)
          to.getContext('2d')!.drawImage(next, (next.naturalWidth - side) / 2, (next.naturalHeight - side) / 2, side, side, 0, 0, c.width, c.height)
          drawMotionTransition(ctx, motion, 0.5, from, to)
        }
        next.src = '/assets/effect-subjects/night.jpg'
      }
    }
    if (observer) {
      pending.set(tile, () => { img.src = image })
      observer.observe(tile)
    } else img.src = image
    return () => {
      disposed = true
      pending.delete(tile)
      observer?.unobserve(tile)
    }
  }, [image, effect, motion, active])
  useEffect(() => {
    let raf = 0
    let lastFrame = -1
    const paint = () => {
      const s = useEditor.getState(), p = s.visualPreview
      if (!p || p.id !== owner.current) { owner.current = null; setActive(false); return }
      const source = document.querySelector<HTMLCanvasElement>('[data-testid="program-preview-canvas"]')
      const c = canvas.current
      if (source && c && previewMetrics.presented !== lastFrame) {
        lastFrame = previewMetrics.presented
        const ctx = c.getContext('2d')!
        ctx.fillStyle = '#090d14'; ctx.fillRect(0, 0, c.width, c.height)
        const scale = Math.min(c.width / source.width, c.height / source.height)
        ctx.drawImage(source, (c.width-source.width*scale)/2, (c.height-source.height*scale)/2, source.width*scale, source.height*scale)
      }
      if (progress.current) {
        const duration = p.endTime - p.startTime
        const elapsed = Math.min(duration, Math.max(0, s.playhead - p.startTime))
        const value = duration > 0 ? elapsed / duration * 100 : 0
        progress.current.style.left = `${value}%`
        progress.current.parentElement?.setAttribute('aria-valuenow', String(Math.round(value)))
        progress.current.parentElement?.setAttribute('aria-valuetext', `${elapsed.toFixed(2)} of ${duration.toFixed(2)} seconds`)
      }
      raf = requestAnimationFrame(paint)
    }
    if (active) raf = requestAnimationFrame(paint)
    return () => { cancelAnimationFrame(raf); if (dragging.current) { useEditor.getState().setScrubbing(false); dragging.current = false } }
  }, [active])
  useEffect(() => () => {
    const s = useEditor.getState()
    if (owner.current && s.visualPreview?.id === owner.current) s.stopVisualPreview()
  }, [])
  const audition = () => {
    preview()
    owner.current = useEditor.getState().visualPreview?.id ?? null
    setActive(!!owner.current)
  }
  const commit = () => {
    const s = useEditor.getState(), time = s.playhead
    s.stopVisualPreview()
    // A transition audition moves the playhead. Resolve Add from the
    // original cut even when a nearby track has a closer cut mid-preview.
    if (s.visualPreview?.kind !== 'transition') s.setPlayhead(time)
    owner.current = null; setActive(false); add()
  }
  const seek = (event: React.PointerEvent<HTMLDivElement>) => {
    const p = useEditor.getState().visualPreview
    if (!p || p.id !== owner.current) return
    const box = event.currentTarget.getBoundingClientRect()
    useEditor.getState().setPlayhead(p.startTime + Math.max(0,Math.min(1,(event.clientX-box.left)/box.width))*(p.endTime-p.startTime))
  }
  const end = () => {
    dragging.current = false
    const s = useEditor.getState(); s.setScrubbing(false)
    if (resume.current) s.play()
  }
  return <div className="relative min-w-0" data-testid={`preview-card-${id}`}>
    <div className="relative">
      <button type="button" data-testid={id} aria-label={`Preview ${name}`} title={`${name} — click to preview; double-click to add`}
        draggable={!!dragId} onDragStart={e => { if(dragId) e.dataTransfer.setData('application/x-omniframe-fx',dragId) }}
        onClick={e => { if(e.detail < 2) audition() }} onDoubleClick={commit}
        className={`block aspect-square w-full overflow-hidden rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${active ? 'border-cyan-300' : 'border-ink-800 hover:border-ink-500'}`}>
        <canvas ref={canvas} width={160} height={160} className="h-full w-full bg-ink-950" />
      </button>
      <button type="button" data-testid={`add-${id}`} aria-label={`Add ${name}`} title={`Add ${name}`} onClick={commit}
        className="absolute top-1.5 right-1.5 grid h-6 w-6 place-items-center rounded bg-black/70 text-white hover:bg-brand focus-visible:bg-brand focus-visible:ring-2 focus-visible:ring-cyan-300"><Plus size={15} aria-hidden="true" /></button>
      {active && <div role="slider" aria-label={`Scrub ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={0} tabIndex={0}
        data-testid={`scrub-${id}`} className="absolute inset-x-1 bottom-1 h-6 cursor-ew-resize touch-none bg-black/50 focus-visible:ring-2 focus-visible:ring-cyan-300"
        onKeyDown={e => {
          const s = useEditor.getState(), p = s.visualPreview
          if (!p || p.id !== owner.current) return
          let target: number
          switch (e.key) {
            case 'Home': target = p.startTime; break
            case 'End': target = p.endTime; break
            case 'ArrowLeft': case 'ArrowDown': target = s.playhead - 1 / s.projectFps; break
            case 'ArrowRight': case 'ArrowUp': target = s.playhead + 1 / s.projectFps; break
            default: return
          }
          e.preventDefault()
          e.stopPropagation()
          s.pause()
          s.setPlayhead(Math.max(p.startTime, Math.min(p.endTime, target)))
        }}
        onPointerDown={e => {e.stopPropagation(); resume.current=useEditor.getState().playing; dragging.current=true; useEditor.getState().setScrubbing(true); e.currentTarget.setPointerCapture(e.pointerId); seek(e)}}
        onPointerMove={e => {if(dragging.current) seek(e)}} onPointerUp={end} onPointerCancel={end}>
        <div className="absolute inset-x-0 bottom-1 h-px bg-white/50"/>
        <div ref={progress} className="absolute bottom-0 h-6 w-[3px] bg-cyan-300"><span className="absolute bottom-0 -left-1 h-2.5 w-2.5 rounded-full bg-white"/></div>
      </div>}
    </div>
    <span className="line-clamp-2 h-9 break-words px-1 pt-1 text-xs leading-[15px] text-ink-100" title={name}>{name}</span>
  </div>
}
