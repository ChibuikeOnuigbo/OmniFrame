import assert from 'node:assert/strict'
import { subtitleTracks, serializeSubtitles } from '../src/lib/subtitleExport.ts'
import { parseSubtitles } from '../src/lib/importUtils.ts'

const track = { id: 'a', name: 'Titles', type: 'video' }
const tracks = [track, { ...track, id: 'b', hidden: true }, { ...track, id: 'c', type: 'audio' }]
const clip = { kind: 'text', trackId: 'a', start: 59.9999, duration: 0.0001, textStyle: { text: 'A' } }
const ignored = [
  { hidden: true }, { trackId: 'b' }, { trackId: 'c' }, { trackId: 'missing' }, { kind: 'image' },
  { textStyle: { text: ' \n ' } }, { textStyle: undefined }, { start: -0.0001 }, { start: Infinity },
  { duration: 0 }, { duration: NaN }, { duration: Infinity },
].map(patch => ({ ...clip, ...patch }))
assert.deepEqual(subtitleTracks(tracks, ignored), [])

const text = 'NOTE literal &lt;a&gt; <b>bold?</b>\nSTYLE 3 < 5 > 2\nREGION 🍰'
const [result] = subtitleTracks(tracks, [
  { ...clip, start: 360000.045, duration: 0.944, textStyle: { text } },
  clip, { ...clip, start: 59.9999, duration: 1, textStyle: { text: 'Overlap' } },
])
for (const format of ['vtt', 'srt']) {
  const output = serializeSubtitles(result.cues, format)
  assert(output.includes(format === 'srt' ? '100:00:00,045' : '100:00:00.045'))
  assert.deepEqual(parseSubtitles(output), [
    { start: 60, end: 60.001, text: 'A' },
    { start: 60, end: 61, text: 'Overlap' },
    { start: 360000.045, end: 360000.989, text },
  ])
}
assert.equal(result.cues[0].text, text, 'export does not reorder source data')
console.log('PASS subtitle filtering, minute rollover, 100-hour clocks, overlaps, short clips and literal text')
