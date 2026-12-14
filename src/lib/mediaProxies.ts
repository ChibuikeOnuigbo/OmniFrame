import { create } from 'zustand'
import { useEditor } from '../store'
import type { MediaAsset } from '../types'
import { previewDimensions } from './previewPerformance'

type ProxyEntry = { source: string; url: string; bytes: number; width: number; height: number }
function readProxyPreference() {
  try { return localStorage.getItem('omniframe.useProxies') !== 'false' } catch { return true }
}

export function setProxyPreference(enabled: boolean) {
  try { localStorage.setItem('omniframe.useProxies', String(enabled)) } catch { /* session only */ }
  useMediaProxies.setState({ enabled })
}

export const useMediaProxies = create<{
  enabled: boolean; entries: Record<string, ProxyEntry>; active: string | null; progress: number; error: string
  batch: { current: number; total: number } | null
}>(() => ({ enabled: readProxyPreference(), entries: {}, active: null, progress: 0, error: '', batch: null }))
let controller: AbortController | null = null
export function cancelProxy() { controller?.abort() }
export function proxySource(asset: MediaAsset, fullQuality: boolean) {
  const state = useMediaProxies.getState(), entry = state.entries[asset.id]
  return !fullQuality && state.enabled && entry?.source === asset.url ? entry.url : asset.url
}
export function clearProxies() {
  cancelProxy()
  for (const entry of Object.values(useMediaProxies.getState().entries)) URL.revokeObjectURL(entry.url)
  useMediaProxies.setState({ entries: {}, error: '', progress: 0 })
}

useEditor.subscribe((state, previous) => {
  if (state.projectGeneration !== previous.projectGeneration) clearProxies()
})

export function generateProxy(asset: MediaAsset) {
  return generateProxies([asset])
}

// Both Cancel buttons, cache clearing and project replacement share one job.
// Keep the queue alive across dialog remounts, but never across projects.
export async function generateProxies(assets: MediaAsset[]) {
  if (controller || !assets.length) return
  const job = new AbortController()
  controller = job
  let failures = 0
  let firstFailure = ''
  try {
    useMediaProxies.setState({ error: '' })
    for (const [index, asset] of assets.entries()) {
      if (job.signal.aborted) break
      useMediaProxies.setState({
        active: asset.id,
        progress: 0,
        batch: assets.length > 1 ? { current: index + 1, total: assets.length } : null,
      })
      try {
        await encodeProxy(asset, job.signal)
      } catch (error) {
        if (job.signal.aborted) break
        const reason = error instanceof Error ? error.message : String(error)
        if (!failures) firstFailure = `${asset.name}: ${reason}`
        failures++
        useMediaProxies.setState({ error: failures === 1 ? firstFailure : `${failures} proxies failed. ${firstFailure}` })
      }
    }
  } finally {
    controller = null
    useMediaProxies.setState({ active: null, batch: null })
  }
}

/** Session-only silent video proxies. Playback keeps audio on the original asset. */
async function encodeProxy(asset: MediaAsset, signal: AbortSignal) {
  signal.throwIfAborted()
  // Reject oversized recordings as chunks arrive, including the last chunk.
  // Re-encoding a clip replaces its old entry in the cache.
  const cachedBytes = Object.entries(useMediaProxies.getState().entries).reduce(
    (sum, [id, entry]) => id === asset.id ? sum : sum + entry.bytes, 0,
  )
  const remainingBytes = 256 * 1024 * 1024 - cachedBytes
  const cacheFull = 'Session proxies exceed 256 MB. Clear proxies before preparing more.'
  if (remainingBytes <= 0) throw Error(cacheFull)
  const video = document.createElement('video')
  video.crossOrigin = 'anonymous'; video.muted = true; video.playsInline = true; video.preload = 'auto'
  let timer: ReturnType<typeof setInterval> | undefined
  let recorder: MediaRecorder | undefined
  let stream: MediaStream | undefined
  try {
    if (asset.kind !== 'video') throw Error('Choose a video to prepare a proxy.')
    const mime = ['video/webm;codecs=vp8', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type))
    if (!mime) throw Error('This browser cannot encode WebM proxies.')
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => finish(Error('Video metadata timed out.')), 15000)
      const finish = (error?: Error) => {
        clearTimeout(timeout); video.onloadeddata = null; video.onerror = null
        signal.removeEventListener('abort', cancel)
        error ? reject(error) : resolve()
      }
      const cancel = () => finish(Error('Proxy preparation cancelled.'))
      video.onloadeddata = () => finish()
      video.onerror = () => finish(Error('Could not decode the original video.'))
      signal.addEventListener('abort', cancel, { once: true })
      video.src = asset.url
    })
    signal.throwIfAborted()
    if (!Number.isFinite(video.duration) || video.duration <= 0 || video.duration > 300) throw Error('Browser proxies currently support videos up to five minutes.')
    const { width, height } = previewDimensions(video.videoWidth, video.videoHeight, 'medium')
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('Could not allocate the proxy canvas.')
    ctx.drawImage(video, 0, 0, width, height)
    stream = canvas.captureStream(30)
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1_500_000 })
    const chunks: Blob[] = []; let bytes = 0
    await new Promise<void>((resolve, reject) => {
      let settled = false
      const finish = (error?: Error) => {
        if (settled) return
        settled = true
        clearInterval(timer)
        video.pause()
        clearTimeout(timeout); signal.removeEventListener('abort', cancel)
        video.onended = null; video.onerror = null
        if (recorder!.state !== 'inactive') recorder!.stop()
        error ? reject(error) : resolve()
      }
      const cancel = () => finish(Error('Proxy preparation cancelled.'))
      const timeout = setTimeout(() => finish(Error('Proxy preparation stalled. Keep the editor tab visible and retry.')), video.duration * 1500 + 15000)
      recorder!.ondataavailable = event => {
        if (settled || !event.data.size) return
        bytes += event.data.size
        if (bytes > remainingBytes) return finish(Error(cacheFull))
        if (bytes > 128 * 1024 * 1024) return finish(Error('Proxy exceeded the 128 MB memory limit.'))
        chunks.push(event.data)
      }
      recorder!.onerror = () => finish(Error('Proxy encoder failed.'))
      recorder!.onstop = () => finish()
      video.onerror = () => finish(Error('Source decoding failed during proxy preparation.'))
      video.onended = () => recorder!.stop()
      signal.addEventListener('abort', cancel, { once: true })
      let lastPercent = 0
      timer = setInterval(() => {
        try {
          ctx.drawImage(video, 0, 0, width, height)
          const percent = Math.min(100, Math.floor(100 * video.currentTime / video.duration))
          if (percent !== lastPercent) {
            lastPercent = percent
            useMediaProxies.setState({ progress: percent / 100 })
          }
        } catch { finish(Error('Could not draw the source frame. Proxy preparation stopped.')) }
      }, 1000 / 30)
      recorder!.start(500)
      void video.play().catch(() => finish(Error('Browser blocked proxy playback. Try again from the Prepare button.')))
    })
    signal.throwIfAborted()
    const blob = new Blob(chunks, { type: mime })
    if (!blob.size) throw Error('Proxy encoder produced no video.')
    const state = useMediaProxies.getState()
    const previous = state.entries[asset.id]
    const entry = { source: asset.url, url: URL.createObjectURL(blob), bytes: blob.size, width, height }
    useMediaProxies.setState({ entries: { ...state.entries, [asset.id]: entry }, progress: 1 })
    if (previous) URL.revokeObjectURL(previous.url)
  } finally {
    clearInterval(timer)
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    stream?.getTracks().forEach(track => track.stop())
    video.pause(); video.removeAttribute('src'); video.load()
  }
}
