/**
 * Omniframe extract slice: the REAL omniframe skills the rest of the app does
 * not duplicate — transparent selection, mind-main-element, cut-out extract to
 * a clip on the track above, and patch-under. The headless MCP tools
 * (tools/mcp/tools.mjs) run the identical maths from src/lib/selectionMattes.
 */
import { transparentMatte, mainElementMatte, type MatteRect, type MatteResult } from '../lib/selectionMattes'
import { uid } from '../lib/time'
import { PW, PH } from '../lib/previewSpace'
import { DEFAULT_CLIP_MASK, type Clip, type MediaAsset, type Track } from '../types'

export interface OmniSelectionStats {
  clipId: string
  pixels: number
  bbox: { x0: number; y0: number; x1: number; y1: number } | null
}
export interface OmniExtractState {
  omniSelection: OmniSelectionStats | null
}
export interface OmniExtractSlice {
  omniTransparentSelect: (opts?: {
    ignore?: string; ignoreTol?: number; target?: 'dark' | 'light' | [number, number, number]; targetTol?: number
    rect?: [number, number, number, number]
  }) => Promise<{ pixels: number; bbox: [number, number, number, number] | null }>
  omniSelectMainElement: (rect?: [number, number, number, number], tol?: number) => Promise<{ pixels: number; bbox: [number, number, number, number] | null }>
  omniExtractCutout: () => { clipId: string; trackId: string } | null
  omniSetPatchUnder: (on: boolean) => void
}

interface Deps { pushSnapshot: () => void }
type Set = (p: Record<string, unknown>) => void
type Get = () => OmniExtractState & {
  selectedClipId: string | null
  projectGeneration: number
  clips: Clip[]
  tracks: Track[]
  assets: MediaAsset[]
  sequenceSettings: { width: number; height: number }
}

type Source = Clip & {
  omniCutoutId?: string
  omniBeforePatch?: Pick<Clip, 'mask' | 'patch'>
}

export function omniPatchSource(clips: Source[], selectedId: string | null) {
  if (!selectedId) return undefined
  return clips.find(c => c.id === selectedId && c.omniHole)
    ?? clips.find(c => c.omniCutoutId === selectedId && c.omniHole)
}

function patchRegion({ x0, y0, x1, y1 }: MatteRect, { width, height }: { width: number; height: number }): Pick<Clip, 'mask' | 'patch'> {
  return {
    mask: {
      ...DEFAULT_CLIP_MASK, kind: 'shape', shape: 'rectangle', inverted: true, feather: 0,
      centerX: (x0 + x1) / 2 / width, centerY: (y0 + y1) / 2 / height,
      width: (x1 - x0) / width, height: (y1 - y0) / height,
    },
    patch: { strategy: 'smart', x0, y0, x1, y1, feather: 0 },
  }
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image()
    im.onload = () => res(im)
    im.onerror = rej
    im.src = url
  })
}
const hex = (v: string): [number, number, number] =>
  v[0] === '#' ? [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)] : [255, 255, 255]

export function createOmniExtractSlice(set: Set, get: Get, { pushSnapshot }: Deps): OmniExtractSlice {
  // Only a compressed crop survives selection. Clearing the selection (including
  // on project replacement) releases the crop without retaining decoded media.
  const crops = new WeakMap<OmniSelectionStats, {
    source: Clip; asset: MediaAsset; url: string; mw: number; mh: number
  }>()
  let request = 0
  const select = async (
    rect: [number, number, number, number] | undefined,
    matte: (data: Uint8ClampedArray, w: number, h: number, r: MatteRect) => MatteResult,
  ) => {
    const token = ++request
    set({ omniSelection: null })
    const state = get()
    const source = state.clips.find(c => c.id === state.selectedClipId)
    const asset = state.assets.find(a => a.id === source?.assetId)
    if (!source || !asset || asset.kind !== 'image') throw new Error('Select a still image clip first.')
    const img = await loadImg(asset.url)
    const current = get()
    if (token !== request || state.projectGeneration !== current.projectGeneration ||
        source.id !== current.selectedClipId || !current.clips.includes(source) || !current.assets.includes(asset)) {
      throw new DOMException('Image selection changed.', 'AbortError')
    }
    const mw = img.naturalWidth, mh = img.naturalHeight
    const canvas = document.createElement('canvas')
    canvas.width = mw
    canvas.height = mh
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const data = ctx.getImageData(0, 0, mw, mh)
    const [x0, y0, x1, y1] = rect ?? [0, 0, mw - 1, mh - 1]
    if (![x0, y0, x1, y1].every(Number.isFinite) || x1 < x0 || y1 < y0 ||
        x0 >= mw || y0 >= mh || x1 < 0 || y1 < 0) throw new Error('Select a region inside the image.')
    const { bbox, pixels, alpha } = matte(data.data, mw, mh, { x0, y0, x1, y1 })
    const selection = { clipId: source.id, pixels, bbox }
    if (bbox) {
      canvas.width = bbox.x1 - bbox.x0 + 1
      canvas.height = bbox.y1 - bbox.y0 + 1
      for (let y = bbox.y0; y <= bbox.y1; y++) {
        for (let i = y * mw + bbox.x0; i <= y * mw + bbox.x1; i++) {
          data.data[i * 4 + 3] *= alpha[i] / 255
        }
      }
      ctx.putImageData(data, -bbox.x0, -bbox.y0)
      crops.set(selection, { source, asset, mw, mh, url: canvas.toDataURL('image/png') })
    }
    set({ omniSelection: selection })
    return { pixels, bbox: bbox ? [bbox.x0, bbox.y0, bbox.x1, bbox.y1] as [number, number, number, number] : null }
  }

  return {
    omniTransparentSelect: (opts = {}) => select(opts.rect, (data, w, h, r) =>
      transparentMatte(data, w, h, r, {
        ignore: hex(opts.ignore ?? '#ffffff'), ignoreTol: opts.ignoreTol ?? 40,
        target: opts.target ?? 'dark', targetTol: opts.targetTol ?? 90,
      })),
    omniSelectMainElement: (rect, tol = 48) => select(rect, (data, w, h, r) => mainElementMatte(data, w, h, r, tol)),

    omniExtractCutout: () => {
      const st = get()
      const selection = st.omniSelection
      if (!selection?.bbox) return null
      const crop = crops.get(selection)
      if (!crop || crop.source.id !== st.selectedClipId || !st.clips.includes(crop.source) || !st.assets.includes(crop.asset)) {
        set({ omniSelection: null })
        return null
      }
      const { source, asset, mw, mh, url } = crop
      const index = st.tracks.findIndex(t => t.id === source.trackId && t.type === 'video' && !t.locked)
      if (index < 0) return null
      const b = selection.bbox
      const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1
      const { width, height } = st.sequenceSettings
      const t = source.transform
      // Both images are independently fitted to cover. Undo the crop's cover
      // factor, then convert its centre from sequence pixels to preview units.
      const fit = Math.max(width / mw, height / mh)
      const scale = fit * t.scale
      const px = (t.pivotX ?? 0.5) * mw, py = (t.pivotY ?? 0.5) * mh
      const dx = (b.x0 + bw / 2 - px) * scale, dy = (b.y0 + bh / 2 - py) * scale
      const angle = t.rotation * Math.PI / 180
      const cos = Math.cos(angle), sin = Math.sin(angle)
      const x = t.x + ((px - mw / 2) * fit + dx * cos - dy * sin) * PW / width
      const y = t.y + ((py - mh / 2) * fit + dx * sin + dy * cos) * PH / height
      const cx = width * (0.5 + x / PW), cy = height * (0.5 + y / PH)
      const rx = Math.abs(scale) * (bw * Math.abs(cos) + bh * Math.abs(sin)) / 2
      const ry = Math.abs(scale) * (bw * Math.abs(sin) + bh * Math.abs(cos)) / 2
      const hole = {
        x0: Math.max(0, cx - rx), y0: Math.max(0, cy - ry),
        x1: Math.min(width, cx + rx), y1: Math.min(height, cy + ry),
      }
      if (hole.x0 >= hole.x1 || hole.y0 >= hole.y1) return null
      const encodedLength = url.length - url.indexOf(',') - 1
      const padding = url.endsWith('==') ? 2 : url.endsWith('=') ? 1 : 0
      const newAsset: MediaAsset = {
        id: uid('asset-omni'), kind: 'image', name: 'Omni cutout.png', width: bw, height: bh,
        duration: source.duration, url, size: encodedLength * 3 / 4 - padding,
        attribution: asset.attribution, sourceUrl: asset.sourceUrl,
      }
      const track: Track = {
        id: uid('trk'), type: 'video', name: 'Omni cutout', muted: false, hidden: false,
        locked: false, gapless: false, height: 64,
      }
      const cutout: Clip = {
        id: uid('clip'), assetId: newAsset.id, trackId: track.id, name: newAsset.name, kind: 'image',
        start: source.start, duration: source.duration, inPoint: 0, volume: 1, hidden: false,
        transform: { x, y, rotation: t.rotation, opacity: t.opacity, scale: scale / Math.max(width / bw, height / bh) },
      }
      const updated: Source = { ...source, omniHole: hole, omniCutoutId: cutout.id }
      // A source has one patch slot. If already enabled, move it with
      // the extraction, keeping the original mask available for toggle-off.
      if (updated.omniBeforePatch) Object.assign(updated, patchRegion(hole, st.sequenceSettings))
      const tracks = [...st.tracks]
      tracks.splice(index, 0, track)
      pushSnapshot()
      set({
        tracks, assets: [...st.assets, newAsset], clips: [...st.clips.map(c => c === source ? updated : c), cutout],
        selectedClipId: cutout.id, selectedClipIds: [cutout.id], selectedTransitionId: null, omniSelection: null,
      })
      return { clipId: cutout.id, trackId: track.id }
    },

    omniSetPatchUnder: (on) => {
      const st = get()
      const source = omniPatchSource(st.clips, st.selectedClipId)
      if (!source?.omniHole || on === !!source.omniBeforePatch ||
          !st.tracks.some(t => t.id === source.trackId && !t.locked)) return
      const { x0, y0, x1, y1 } = source.omniHole
      if (on && (x0 >= x1 || y0 >= y1)) return
      const { omniBeforePatch, ...base } = source
      const updated: Source = on ? {
        ...base,
        omniBeforePatch: { mask: source.mask, patch: source.patch },
        ...patchRegion(source.omniHole, st.sequenceSettings),
      } : { ...base, mask: omniBeforePatch?.mask, patch: omniBeforePatch?.patch }
      pushSnapshot()
      set({ clips: st.clips.map(c => c === source ? updated : c) })
    },
  }
}
