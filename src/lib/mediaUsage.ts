import type { Clip, MediaAsset, Rig, Sequence } from '../types'

export function indexMediaUsage(
  assets: MediaAsset[],
  clips: Clip[],
  sequences: Sequence[],
  activeSequenceId: string,
  rigs: Rig[],
) {
  const sequencesById = new Map(sequences.map((sequence) => [sequence.id, sequence.clips]))
  // The live timeline takes precedence over its last saved sequence snapshot.
  sequencesById.set(activeSequenceId, clips)
  const textReferences = new Map<string, string>()
  for (const asset of assets) {
    for (const reference of [asset.id, asset.url, asset.name]) {
      // Match the preview engine's first matching asset, including legacy names and URLs.
      if (reference && !textReferences.has(reference)) textReferences.set(reference, asset.id)
    }
  }

  function collect(roots: Clip[], target: Set<string>, visited: Set<Clip>) {
    const pending = roots.slice()
    while (pending.length) {
      const clip = pending.pop()!
      if (visited.has(clip)) continue
      visited.add(clip)
      if (clip.assetId) target.add(clip.assetId)
      if (clip.textStyle?.insideVideo) {
        const assetId = textReferences.get(clip.textStyle.insideVideo)
        if (assetId) target.add(assetId)
      }
      if (clip.kind === 'compound') {
        const children = (clip.sourceSequenceId && sequencesById.get(clip.sourceSequenceId)) || clip.originalChildClips
        for (const child of children ?? []) pending.push(child)
      }
    }
  }

  // A nested source is represented by its enclosing clip in the current timeline.
  const occurrences = new Map<string, Clip[]>()
  const used = new Set<string>()
  for (const clip of [...clips].sort((a, b) => a.start - b.start)) {
    const sources = new Set<string>()
    collect([clip], sources, new Set())
    for (const id of sources) {
      const matches = occurrences.get(id)
      if (matches) matches.push(clip)
      else occurrences.set(id, [clip])
      used.add(id)
    }
  }

  const visited = new Set<Clip>()
  for (const sequence of sequencesById.values()) collect(sequence, used, visited)
  for (const rig of rigs) {
    for (const part of rig.parts) {
      if (part.sourceAssetId) used.add(part.sourceAssetId)
    }
  }
  return { used, occurrences }
}
