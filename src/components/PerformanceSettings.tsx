import { PreviewCacheSettings } from './PreviewCacheControls'
import { useEffect, useState } from 'react'
import { Film, Gauge, Laptop, Layers3, Monitor, Scale, Zap } from 'lucide-react'
import { useEditor } from '../store'
import { useMediaProxies, generateProxy, generateProxies, cancelProxy, clearProxies, setProxyPreference } from '../lib/mediaProxies'
import { previewMetrics, usePerformanceSettings, type PreviewFps } from '../lib/performanceSettings'
import { previewDimensions } from '../lib/previewPerformance'

const profiles = [
  { id: 'fast', label: 'Fast', icon: Zap, quality: 'low', fps: 30, proxies: true, filmstrips: false },
  { id: 'laptop', label: 'Laptop', icon: Laptop, quality: 'medium', fps: 30, proxies: true, filmstrips: false },
  { id: 'balanced', label: 'Balanced', icon: Scale, quality: 'high', fps: 30, proxies: true, filmstrips: true },
  { id: 'quality', label: 'Full Quality', icon: Monitor, quality: 'full', fps: 60, proxies: false, filmstrips: true },
] as const

const controlStyle = 'rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand'
const choiceStyle = (selected: boolean) => selected
  ? 'border-brand bg-brand/15 text-brand-100'
  : 'border-ink-700 bg-ink-800 text-ink-200 hover:border-ink-500 hover:bg-ink-700'

function RenderMetrics() {
  const playing = useEditor(s => s.playing)
  const [metrics, setMetrics] = useState({ ...previewMetrics, fps: 0 })
  useEffect(() => {
    let lastTime = performance.now()
    let lastFrame = previewMetrics.presented
    const id = setInterval(() => {
      const now = performance.now()
      const fps = (previewMetrics.presented - lastFrame) * 1000 / (now - lastTime)
      setMetrics({ ...previewMetrics, fps })
      lastTime = now
      lastFrame = previewMetrics.presented
    }, 750)
    return () => clearInterval(id)
  }, [playing])
  return (
    <output aria-live="off" data-testid="render-metrics" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg bg-ink-950/60 px-3 py-2 text-[11px] tabular-nums text-ink-300">
      <span>{metrics.width} × {metrics.height}</span>
      <span>{metrics.renderMs.toFixed(1)} ms/frame</span>
      <span>{playing ? `${metrics.fps.toFixed(1)} fps shown` : 'Paused'}</span>
    </output>
  )
}

export function PerformanceSettings() {
  const { previewFps, setPreviewFps, showFilmstrips, setShowFilmstrips, exporting, draft3D, setDraft3D } = usePerformanceSettings()
  const previewQuality = useEditor(s => s.previewQuality)
  const setPreviewQuality = useEditor(s => s.setPreviewQuality)
  const { width, height } = useEditor(s => s.sequenceSettings)
  const proxiesEnabled = useMediaProxies(s => s.enabled)
  const active = profiles.find(p => p.quality === previewQuality && p.fps === previewFps
    && p.proxies === proxiesEnabled && p.filmstrips === showFilmstrips
    && draft3D === (p.id === 'fast' || p.id === 'laptop'))
  const applyProfile = (profile: typeof profiles[number]) => {
    setPreviewQuality(profile.quality)
    setPreviewFps(profile.fps)
    setProxyPreference(profile.proxies)
    setShowFilmstrips(profile.filmstrips)
    setDraft3D(profile.id === 'fast' || profile.id === 'laptop')
  }

  return (
    <div className="space-y-4" data-testid="performance-settings">
      {exporting && <p role="status" className="text-amber-200">Preview settings are locked during export.</p>}
      <fieldset className="min-w-0 space-y-4 disabled:opacity-60" disabled={exporting}>
        <section aria-labelledby="performance-profile-heading">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h4 id="performance-profile-heading" className="font-semibold text-ink-100">Performance profile</h4>
            {!active && <span className="text-[11px] text-ink-400">Custom</span>}
          </div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {profiles.map(profile => {
              const Icon = profile.icon
              return (
                <button key={profile.id} type="button" data-testid={`performance-profile-${profile.id}`}
                  aria-pressed={active === profile} onClick={() => applyProfile(profile)}
                  title={`${profile.quality} preview, ${profile.fps} fps, proxies ${profile.proxies ? 'on' : 'off'}, filmstrips ${profile.filmstrips ? 'on' : 'off'}`}
                  className={`${controlStyle} ${choiceStyle(active === profile)} flex min-h-10 items-center justify-center gap-1.5 px-1.5 py-1 text-xs font-medium`}>
                  <Icon size={15} aria-hidden className="shrink-0" />
                  {profile.label}
                </button>
              )
            })}
          </div>
        </section>

        <section className="space-y-3 border-t border-ink-700 pt-3">
          <div>
            <h4 className="mb-2 font-semibold text-ink-100">Preview resolution</h4>
            <div role="radiogroup" aria-label="Preview quality" data-testid="setting-preview-quality" className="grid grid-cols-2 gap-2 min-[380px]:max-sm:grid-cols-4 md:grid-cols-4">
              {(['low', 'medium', 'high', 'full'] as const).map(quality => {
                const size = previewDimensions(width, height, quality)
                return (
                  <button key={quality} type="button" role="radio" aria-checked={previewQuality === quality}
                    onClick={() => setPreviewQuality(quality)} className={`${controlStyle} ${choiceStyle(previewQuality === quality)} py-1.5`}>
                    <span className="block font-medium capitalize">{quality}</span>
                    <span className="block text-[11px] tabular-nums text-ink-300">{size.width} × {size.height}</span>
                  </button>
                )
              })}
            </div>
          </div>
          <label className="flex items-center justify-between gap-3 text-ink-100">
            <span className="flex items-center gap-2"><Gauge size={14} className="shrink-0 text-brand-300" />Playback render limit</span>
            <select aria-label="Playback render limit" data-testid="setting-preview-fps" value={previewFps}
              onChange={e => setPreviewFps(Number(e.target.value) as PreviewFps)}
              className="h-8 rounded-lg border border-ink-600 bg-ink-800 px-2 text-[11px]">
              {[15, 30, 60].map(fps => <option key={fps} value={fps}>{fps} fps</option>)}
            </select>
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-3 text-ink-100">
            <span className="flex items-center gap-2"><Film size={14} className="shrink-0 text-brand-300" />Timeline filmstrips</span>
            <input type="checkbox" data-testid="setting-filmstrips" checked={showFilmstrips}
              onChange={e => setShowFilmstrips(e.target.checked)} className="h-4 w-4 accent-brand" />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 text-ink-100"
            title="Use Low while playing in 3D. Pausing restores your resolution. Full quality and export always use the original size.">
            <span className="flex items-center gap-2"><Layers3 size={14} className="shrink-0 text-brand-300" />Lower resolution during 3D playback</span>
            <input type="checkbox" data-testid="setting-draft-3d" checked={draft3D}
              onChange={e => setDraft3D(e.target.checked)} className="h-4 w-4 accent-brand" />
          </label>
          <RenderMetrics />
          <PreviewCacheSettings />
        </section>
      </fieldset>
      <ProxySettings full={previewQuality === 'full'} exporting={exporting} />
    </div>
  )
}

function ProxySettings({ full, exporting }: { full: boolean; exporting: boolean }) {
  const assets = useEditor(s => s.assets)
  const proxies = useMediaProxies()
  const [selected, setSelected] = useState('')
  const videos = assets.filter(a => a.kind === 'video')
  const asset = videos.find(a => a.id === selected) ?? videos[0]
  const { batch } = proxies
  const pending = videos.filter(video => proxies.entries[video.id]?.source !== video.url)
  const cacheBytes = Object.values(proxies.entries).reduce((sum, entry) => sum + entry.bytes, 0)
  const cacheLabel = cacheBytes >= 1024 * 1024 ? `${(cacheBytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(cacheBytes / 1024)} KB`

  return (
    <section className="space-y-2.5 border-t border-ink-700 pt-3" aria-label="Media proxies">
      <label className="flex cursor-pointer items-center justify-between gap-3 font-semibold text-ink-100">
        <span className="flex items-center gap-2"><Layers3 size={14} className="text-brand-300" />Use prepared proxies</span>
        <input data-testid="setting-use-proxies" type="checkbox" disabled={exporting} checked={proxies.enabled}
          onChange={e => setProxyPreference(e.target.checked)} className="h-4 w-4 accent-brand" />
      </label>
      <p className="text-[11px] leading-relaxed text-ink-400">Full previews and exports use originals.</p>
      {(videos.length > 0 || cacheBytes > 0) && <div className="flex flex-wrap justify-between gap-1 text-xs tabular-nums text-ink-300">
        {videos.length > 0 && <span>{videos.length - pending.length}/{videos.length} prepared</span>}
        <span>{cacheLabel} of 256 MB</span>
      </div>}
      <select aria-label="Proxy source video" disabled={exporting} value={asset?.id ?? ''} onChange={e => setSelected(e.target.value)}
        className="h-9 w-full min-w-0 rounded-lg border border-ink-700 bg-ink-800 px-2 text-[11px] outline-none focus:border-brand">
        {!videos.length && <option value="">Import a video to prepare proxies</option>}
        {videos.map(video => <option value={video.id} key={video.id}>{video.name}{proxies.entries[video.id]?.source === video.url ? ' · ready' : ''}</option>)}
      </select>
      <fieldset disabled={exporting} className="grid min-w-0 grid-cols-2 gap-2 text-[11px] md:grid-cols-3">
        <button type="button" disabled={!asset || !!proxies.active} onClick={() => asset && void generateProxy(asset)}
          className="col-span-2 h-9 rounded-lg border border-ink-600 text-ink-200 hover:bg-ink-800 disabled:opacity-40 md:col-span-1">Prepare selected</button>
        <button type="button" data-testid="prepare-all-proxies" disabled={!pending.length || !!proxies.active} onClick={() => void generateProxies(pending)}
          className="h-9 rounded-lg border border-brand/40 bg-brand/10 font-medium text-brand-200 hover:bg-brand/20 disabled:opacity-40">Prepare all</button>
        <button type="button" disabled={!Object.keys(proxies.entries).length && !proxies.active} onClick={clearProxies}
          className="h-9 rounded-lg border border-ink-700 text-ink-300 hover:bg-ink-800 disabled:opacity-40">Clear cache</button>
      </fieldset>
      {proxies.active && <div role="status" className="rounded-lg border border-brand/20 bg-brand/5 p-2 text-[11px] text-ink-300">
        <div className="mb-1 flex justify-between">
          <span>{batch ? `Preparing ${batch.current} of ${batch.total}` : 'Preparing selected proxy'}</span>
          <button type="button" onClick={cancelProxy} className="text-amber-300">Cancel</button>
        </div>
        <progress className="h-1.5 w-full accent-brand" value={proxies.progress} max={1} />
      </div>}
      {proxies.error && <p role="alert" className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-2 text-[11px] text-amber-200">{proxies.error}</p>}
      <p className="text-[11px] leading-relaxed text-ink-400">
        {full && proxies.enabled && <span className="block text-amber-200">Switch below Full resolution to preview proxies.</span>}
        {videos.length > 0 && (proxies.active ? 'Keep this tab visible while preparing proxies.' : 'Maximum clip length is five minutes.')}
      </p>
    </section>
  )
}
