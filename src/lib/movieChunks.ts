// MP4 sizes and WebM indexes are patched after the media is written. Keep
// immutable pages so those updates never need to copy the entire movie.
export const pageSize = 1024 * 1024
const maxDownloadBytes = 192 * pageSize

export function checkDownloadSize(end: number) {
  if (end > maxDownloadBytes) {
    throw new Error('Download exceeds 192 MiB. Use a shorter In/Out range or save directly to disk.')
  }
}

export class MovieChunks {
  private pages: Blob[] = []
  private size = 0

  write(position: number, data: Uint8Array<ArrayBuffer>) {
    if (!Number.isSafeInteger(position) || position < 0) throw new Error('Invalid video file offset.')
    if (!data.length) return
    const end = position + data.length
    checkDownloadSize(end)
    let start = 0
    while (position < end) {
      const index = Math.floor(position / pageSize)
      const offset = position % pageSize
      const length = Math.min(pageSize - offset, end - position)
      const page = this.pages[index] ?? new Blob()
      this.pages[index] = new Blob([
        page.slice(0, offset),
        new Uint8Array(Math.max(0, offset - page.size)),
        data.subarray(start, start + length),
        page.slice(offset + length),
      ])
      position += length
      start += length
    }
    this.size = Math.max(this.size, end)
  }

  finish(type: string) {
    if (!this.size) throw new Error('No video data received.')
    // Match a file writer's zero-filled holes, even if pages arrive out of order.
    let zeros: Blob | undefined
    for (let i = 0; i < this.pages.length - 1; i++) {
      const page = this.pages[i]
      if (page?.size === pageSize) continue
      zeros ??= new Blob([new Uint8Array(pageSize)])
      this.pages[i] = page ? new Blob([page, zeros.slice(page.size)]) : zeros
    }
    const result = new Blob(this.pages, { type })
    if (result.size !== this.size) throw new Error('Incomplete video data.')
    return result
  }
}
