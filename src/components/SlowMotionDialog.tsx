import { useEffect, useRef, useState } from 'react'
import { Gauge, X } from 'lucide-react'
import type { Clip, MediaAsset } from '../types'
import { useEditor } from '../store'
import { usePerformanceSettings } from '../lib/performanceSettings'
import { uid } from '../lib/time'
import {
  markedSource, replacementConflict, slowMotionPlan, slowMotionSize,
  type SlowMotionMessage, type SlowMotionOptions, type SlowMotionRequest, type SlowMotionResult,
} from '../lib/slowMotion'

function processVideo(request: SlowMotionRequest, signal: AbortSignal, progress: (value: number) => void) {
  return new Promise<SlowMotionResult>((resolve, reject) => {
    const worker = new Worker(new URL('../lib/slowMotion.worker.ts', import.meta.url), { type: 'module' })
    const abort = () => {
      worker.terminate()
      reject(new DOMException('Render canceled', 'AbortError'))
    }
    signal.addEventListener('abort', abort, { once: true })
    const stop = () => {
      signal.removeEventListener('abort', abort)
      worker.terminate()
    }
    worker.onmessage = ({ data }: MessageEvent<SlowMotionMessage>) => {
      if (data.type === 'progress') return progress(data.value)
      stop()
      if (data.type === 'error') reject(new Error(data.message))
      else resolve(data.result)
    }
    worker.onerror = e => {
      stop()
      reject(new Error(e.message || 'Could not start the video processor.'))
    }
    try { worker.postMessage(request) } catch (e) { stop(); reject(e) }
  })
}

export default function SlowMotionDialog({ clip, close }: { clip: Clip; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const job = useRef<AbortController | null>(null)
  const source = useEditor(s => s.assets.find(a => a.id === clip.assetId))
  const valid = useEditor(s => s.clips.includes(clip))
  const fps = useEditor(s => s.projectFps)
  const exporting = usePerformanceSettings(s => s.exporting)
  const [options, setOptions] = useState<SlowMotionOptions>(() => ({
    factor: 2, method: 'motion', longEdge: useEditor.getState().previewQuality === 'low' ? 640 : 960,
    audio: !!clip.volume,
  }))
  const marked = markedSource(clip, useEditor(s => s.exportRange))
  const [useRange, setUseRange] = useState(!!marked && !slowMotionPlan(clip.duration, 2, fps).valid)
  const range = useRange && marked ? marked : null
  const duration = range?.duration ?? clip.duration
  const plan = slowMotionPlan(duration, options.factor, fps)
  const conflict = useEditor(s => range ? 'Partial range' : replacementConflict(s, clip, plan.seconds))
  const [replace, setReplace] = useState(true)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const busy = progress !== null
  const apply = replace && !conflict

  useEffect(() => {
    const modal = dialog.current!
    useEditor.getState().pause()
    modal.showModal()
    return () => {
      job.current?.abort()
      modal.close()
    }
  }, [])
  useEffect(() => {
    if (!valid || !source) close()
  }, [valid, source, close])

  const render = async (asset: MediaAsset) => {
    if (job.current || !plan.valid || !valid || exporting) return
    const controller = new AbortController()
    job.current = controller
    const { signal } = controller
    setProgress(0)
    setError('')
    let url: string | undefined
    try {
      const response = await fetch(asset.url, { signal })
      if (!response.ok) throw new Error('Could not open the original video.')
      const blob = await response.blob()
      signal.throwIfAborted()
      const result = await processVideo({
        ...options, source: blob, start: range?.start ?? clip.inPoint, duration, fps,
      }, signal, setProgress)
      signal.throwIfAborted()
      const state = useEditor.getState()
      if (state.projectFps !== fps || usePerformanceSettings.getState().exporting) {
        throw new Error('Export or frame rate changed. Render again.')
      }
      url = URL.createObjectURL(result.blob)
      state.commitSlowMotion(clip, asset, {
        id: uid('slow'), name: asset.name.replace(/\.[^.]+$/, '') + ' · ' + 100 / options.factor + '%.webm',
        url, width: result.width, height: result.height, size: result.blob.size, duration: result.duration,
        kind: 'video', sourceUrl: asset.sourceUrl, attribution: asset.attribution, thumbnail: result.thumbnail,
      }, apply)
      url = undefined
      close()
    } catch (e) {
      if (url) URL.revokeObjectURL(url)
      if (!signal.aborted) setError(e instanceof Error ? e.message : 'Could not render the clip.')
    } finally {
      job.current = null
      if (!signal.aborted) setProgress(null)
    }
  }
  const dismiss = () => { job.current?.abort(); close() }
  const size = slowMotionSize(source?.width || 2, source?.height || 2, options.longEdge)
  const select = 'h-9 min-w-0 w-full rounded-md border border-ink-600 bg-ink-850 px-2 text-xs text-white'
  return (
    <dialog ref={dialog} aria-labelledby="slow-title" data-testid="slow-motion-dialog"
      onCancel={e => { e.preventDefault(); dismiss() }} onKeyDown={e => e.stopPropagation()}
      className="m-auto w-[370px] max-w-[94vw] max-h-[90vh] overflow-auto rounded-xl border border-ink-600 bg-ink-900 text-xs text-ink-200 shadow-xl backdrop:bg-black/60">
      <header className="flex items-center gap-2 border-b border-ink-700 px-4 py-3">
        <Gauge size={16} className="text-brand-300" />
        <h2 id="slow-title" className="text-sm font-semibold text-white">Slow motion</h2>
        <button type="button" className="ml-auto p-1" aria-label="Close slow motion" onClick={dismiss}><X size={16} /></button>
      </header>
      <div className="space-y-4 p-4">
        <div className="truncate text-ink-300" title={clip.name}>{clip.name}</div>
        <fieldset disabled={busy} className="grid grid-cols-2 gap-3 disabled:opacity-70">
          <label className="space-y-1"><span>Speed</span>
            <select className={select} value={options.factor}
              onChange={e => setOptions({ ...options, factor: Number(e.target.value) as 2 | 4 })}>
              <option value="2">50%</option>
              <option value="4">25%</option>
            </select>
          </label>
          <label className="space-y-1"><span>Interpolation</span>
            <select className={select} value={options.method}
              onChange={e => setOptions({ ...options, method: e.target.value as SlowMotionOptions['method'] })}>
              <option value="motion">Motion estimation</option>
              <option value="blend">Frame blending</option>
            </select>
          </label>
          <label className="col-span-2 space-y-1"><span>Maximum size</span>
            <select className={select} value={options.longEdge}
              onChange={e => setOptions({ ...options, longEdge: Number(e.target.value) as SlowMotionOptions['longEdge'] })}>
              <option value="640">640 px · Fast</option>
              <option value="960">960 px</option>
              <option value="1280">1280 px</option>
              <option value="1920">1920 px</option>
            </select>
          </label>
          {marked && <label className="col-span-2 flex items-center gap-2">
            <input type="checkbox" checked={useRange} onChange={e => setUseRange(e.target.checked)} />
            Use In/Out range ({marked.duration.toFixed(2)} s)
          </label>}
          <label className="col-span-2 flex items-center gap-2">
            <input type="checkbox" checked={options.audio} onChange={e => setOptions({ ...options, audio: e.target.checked })} />
            Slow audio and lower pitch
          </label>
          <label className="col-span-2 flex items-center gap-2">
            <input type="checkbox" checked={apply} disabled={!!conflict} onChange={e => setReplace(e.target.checked)} />
            Replace timeline clip
          </label>
        </fieldset>
        {conflict && <p className="text-amber-300">{conflict}. The source trim will be saved to Media.</p>}
        {!plan.valid ? <p role="alert" className="text-amber-300">Trim or mark up to {Math.floor(plan.maxInput * 10) / 10} seconds.</p>
          : <div className="flex justify-between tabular-nums text-ink-300">
            <span>{size.width} × {size.height} · {fps} fps</span>
            <span>{duration.toFixed(2)} s → {plan.seconds.toFixed(2)} s</span>
          </div>}
        {busy && <progress className="w-full accent-brand" aria-label="Rendering slow motion" max={1} value={progress} />}
        {error && <p role="alert" className="text-red-300 break-words">{error}</p>}
        <footer className="flex justify-end gap-2">
          <button type="button" className="rounded-md border border-ink-600 px-3 py-2" onClick={dismiss}>Cancel</button>
          <button type="button" data-testid="slow-render" disabled={busy || !plan.valid || !source || exporting}
            onClick={() => source && void render(source)}
            className="rounded-md bg-brand px-3 py-2 font-semibold text-white disabled:opacity-50">
            {busy ? Math.floor(progress * 100) + '%' : apply ? 'Render & replace' : 'Render to Media'}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
