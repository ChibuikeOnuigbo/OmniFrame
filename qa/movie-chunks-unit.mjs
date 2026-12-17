import assert from 'node:assert/strict'
import { MovieChunks, pageSize } from '../src/lib/movieChunks.ts'

const movie = new MovieChunks()
const expected = new Uint8Array(4 * pageSize + 91)
assert.throws(() => movie.finish('video/mp4'), /No video/)
for (const offset of [-1, NaN, Infinity, 0.5]) {
  assert.throws(() => movie.write(offset, Uint8Array.of(1)), /offset/)
}
assert.throws(() => movie.write(pageSize * 192 - 1, Uint8Array.of(7, 8)), /192 MiB/)
movie.write(pageSize * 192, new Uint8Array())
function write(position, length, seed) {
  const data = new Uint8Array(length)
  for (let i = 0; i < length; i++) data[i] = (seed + i * 3) & 255
  expected.set(data, position)
  movie.write(position, data)
  data.fill(0) // Encoder recycles its buffer after write.
}
write(expected.length - 97, 97, 1)
write(0, pageSize * 2, 2)
write(pageSize - 8, 28, 5)
write(pageSize, pageSize, 6)
write(8, 32, 9)
write(0, 12, 11)
const file = movie.finish('video/mp4')
assert.equal(file.type, 'video/mp4')
assert.equal(file.size, expected.length)
assert.deepEqual(new Uint8Array(await file.arrayBuffer()), expected)
console.log('PASS out-of-order video pages, cross-page patches, source reuse, gaps and download ceiling')
