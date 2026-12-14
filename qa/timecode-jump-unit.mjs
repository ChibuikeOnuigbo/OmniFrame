import assert from 'node:assert/strict'
import { formatTimecode, parsePlayheadTime } from '../src/lib/time.ts'

for (const fps of [23.976, 24, 25, 29.97, 30, 50, 59.94, 60, 120]) {
  for (const drop of [false, true]) {
    for (const minute of [0, 1, 2, 9, 10, 11, 59, 60, 123]) {
      for (let offset = -12; offset <= 12; offset++) {
        const frame = Math.max(0, Math.round(minute * 60 * fps) + offset)
        const code = formatTimecode(frame / fps, fps, drop)
        assert.equal(parsePlayheadTime(code, 1, fps, drop), frame / fps, code)
      }
    }
  }
}
for (const input of ['', '-.', '2:3', '1e2', '00:60:00:00', '00:00:60:00', '00:00:00:30', '00:00:00;10']) {
  assert.equal(parsePlayheadTime(input, 5, 30, false), null, input)
}
assert.equal(parsePlayheadTime('00:01:00;01', 5, 29.97, true), null)
assert.equal(parsePlayheadTime('00:01:00:03', 5, 59.94, true), null)
assert.equal(parsePlayheadTime('00:10:00;00', 5, 59.94, true), 600)
assert.equal(parsePlayheadTime('00:00:00:119', 5, 120, false), 119 / 120)
assert.equal(parsePlayheadTime('  +.125 ', 5, 30, false), 5.125)
assert.equal(parsePlayheadTime('-00:00:00:15', 5, 30, false), 4.5)
assert.equal(parsePlayheadTime('0.001', 5, 30, false), 0.001)
console.log('Timecode jump parsing and round trips passed')
