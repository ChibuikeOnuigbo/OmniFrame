import type { ClipEffect } from '../types'

export const FLASH_DEFAULTS = {
  blackFlash: 0, flashTempo: 96, flashWidth: 54, flashPhase: 0, flashPunch: 0,
}
export const FLASH_RANGES = {
  blackFlash: [0, 1], flashTempo: [30, 120], flashWidth: [20, 95], flashPhase: [0, 100], flashPunch: [0, 1],
} satisfies Record<keyof typeof FLASH_DEFAULTS, [number, number]>

function bounded(effect: ClipEffect, key: keyof typeof FLASH_DEFAULTS): number {
  const n = effect[key]
  const [lo, hi] = FLASH_RANGES[key]
  return n === undefined || !Number.isFinite(n) ? FLASH_DEFAULTS[key] : Math.max(lo, Math.min(hi, n))
}

const smooth = (x: number) => x * x * (3 - 2 * x)

/**
 * One dark peak per beat. Phase delays that peak by a fraction of a beat.
 * Approach from the previous beat so a loop has no brightness discontinuity.
 * Punch shortens the attack, drains color and restores contrast on release.
 * Keep the rest of the beat entirely filter-free, including on slow devices.
 */
export function beatFlashFilter(effect: ClipEffect): string {
  const depth = bounded(effect, 'blackFlash')
  if (!depth) return ''
  const time = Number.isFinite(effect.flashClock) ? effect.flashClock! : 0
  const beat = time * bounded(effect, 'flashTempo') / 60 - bounded(effect, 'flashPhase') / 100
  const p = beat - Math.floor(beat)
  const width = bounded(effect, 'flashWidth') / 100
  const punch = bounded(effect, 'flashPunch')
  const attack = width * (0.4 - 0.22 * punch)
  const release = width - attack
  if (effect.flashMode === 'once' && (beat < -attack || beat > release)) return ''
  const envelope = p < release ? 1 - smooth(p / release)
    : p > 1 - attack ? smooth(1 - (1 - p) / attack) : 0
  const amount = depth * envelope
  if (amount < 0.0001) return ''
  const accent = punch * amount
  const recovery = p < release ? 4 * (1 - envelope) : 0
  const tone = accent ? `saturate(${1 - accent}) contrast(${1 + accent * (0.32 + recovery * 0.52)}) ` : ''
  return `${tone}brightness(${1 - amount})`
}
