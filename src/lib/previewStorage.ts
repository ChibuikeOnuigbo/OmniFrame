import type { Shot } from './previewRanges'

const DB = 'omniframe-rendered-previews'
const LIMIT = 256 * 1024 * 1024
const MAX_FILES = 8
type Entry = { hash: string; saved: number; bytes: number }
// Preserve the single-range format so previous previews remain readable.
export type SavedPreview = Shot & { earlier?: Shot[] }

// One transaction owns the frames and their small size index. Evicting an old
// preview does not require loading its JPEGs or reading the source file.
function transaction<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction, done: (value: T) => void) => void) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open(DB, 1)
    open.onupgradeneeded = () => {
      open.result.createObjectStore('sizes', { keyPath: 'hash' })
      open.result.createObjectStore('shots')
    }
    let blocked = false
    open.onblocked = () => { blocked = true; reject(new Error('Preview database busy')) }
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        if (blocked) return
        const tx = db.transaction(['sizes', 'shots'], mode)
        let result: T
        tx.oncomplete = () => resolve(result)
        tx.onabort = () => reject(tx.error ?? new Error('Preview storage failed'))
        work(tx, value => { result = value })
      } catch (error) { reject(error) }
      finally { db.close() }
    }
  })
}

export function storedPreview(hash: string) {
  return transaction<SavedPreview | undefined>('readonly', (tx, done) => {
    const request = tx.objectStore('shots').get(hash)
    request.onsuccess = () => done(request.result)
  })
}

// WebKitGTK may invalidate a Blob read from IndexedDB when the underlying
// file is evicted. Detach compressed bytes in small batches before playback,
// without decoding the full range or making a second full-size byte buffer.
export async function detachFrames(images: Blob[], current: () => boolean) {
  const frames: Blob[] = []
  for (let i = 0; i < images.length; i += 16) {
    if (!current()) return
    const batch = images.slice(i, i + 16)
    const bytes = await new Blob(batch).arrayBuffer()
    let offset = 0
    for (const image of batch) {
      frames.push(new Blob([new Uint8Array(bytes, offset, image.size)], { type: image.type }))
      offset += image.size
    }
  }
  return frames
}

export function storePreview(hash: string, shot: SavedPreview) {
  const size = (shot.earlier ?? []).reduce((sum, item) => sum + item.range.bytes, shot.range.bytes)
  return transaction<void>('readwrite', tx => {
    const sizes = tx.objectStore('sizes')
    const shots = tx.objectStore('shots')
    const reading = sizes.getAll()
    reading.onsuccess = () => {
      try {
        const others: Entry[] = reading.result.filter(item => item.hash !== hash)
        others.sort((a, b) => a.saved - b.saved)
        let bytes = others.reduce((sum, item) => sum + item.bytes, size)
        while (others.length && (others.length >= MAX_FILES || bytes > LIMIT)) {
          const oldest = others.shift()!
          sizes.delete(oldest.hash)
          shots.delete(oldest.hash)
          bytes -= oldest.bytes
        }
        sizes.put({ hash, saved: Date.now(), bytes: size })
        shots.put(shot, hash)
      } catch { tx.abort() }
    }
  })
}

export function deleteStoredPreviews(hash?: string) {
  // WebKitGTK can leave JPEG files behind after objectStore.clear(). The
  // database contains only disposable previews, so drop it on a full purge.
  if (!hash) return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Preview database busy'))
  })
  return transaction<void>('readwrite', tx => {
    tx.objectStore('sizes').delete(hash)
    tx.objectStore('shots').delete(hash)
  })
}
