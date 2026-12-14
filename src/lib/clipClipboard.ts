import type { Clip } from '../types'

let clip: Clip | null = null

// Consumers clone only what they apply. Opening a menu must not copy an entire nested sequence.
export function readClipClipboard(): Readonly<Clip> | null {
  return clip
}

export function writeClipClipboard(value: Clip): void {
  clip = structuredClone(value)
}

export function clearClipClipboard(): void {
  clip = null
}
