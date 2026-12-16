// Withhold alternate frames and score the three predictions against real decoded pixels.
// Usage: node qa/motion-interpolation-benchmark.mjs clip.mp4 [more.webm ...]
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import { motionPair } from '../src/lib/motionInterpolation.ts'

const width = 320, height = 180, frameBytes = width * height * 4
const files = process.argv.slice(2)
if (!files.length) throw new Error('Supply at least one video path.')

function rgbError(a, b) {
  let error = 0
  for (let i = 0; i < frameBytes; i += 4) {
    error += Math.abs(a[i] - b[i]) + Math.abs(a[i+1] - b[i+1]) + Math.abs(a[i+2] - b[i+2])
  }
  return error / (width * height * 3)
}

const rows = files.map(file => {
  const buf = execFileSync(process.env.FFMPEG_PATH || ffmpeg.path, [
    '-v', 'error', '-threads', '2', '-i', file, '-map', '0:v:0', '-frames:v', '151',
    '-vf', 'scale=320:180', '-pix_fmt', 'rgba', '-vsync', '0', '-f', 'rawvideo', '-',
  ], { maxBuffer: 40e6 })
  if (buf.length < 3 * frameBytes) throw new Error('Expected at least three frames in ' + file)
  const get = i => new Uint8ClampedArray(buf.buffer, buf.byteOffset + frameBytes * i, frameBytes)
  const out = new Uint8ClampedArray(frameBytes)
  let cuts = 0, count = 0, ms = 0, hold = 0, blend = 0, motion = 0, wins = 0
  for (let i = 0; i + 2 < buf.length / frameBytes; i += 2) {
    const a = get(i), b = get(i + 2), truth = get(i + 1)
    const start = performance.now()
    const pair = motionPair(a, b, width, height, 'motion')
    pair.render(.5, out)
    ms += performance.now() - start
    cuts += Number(pair.cut)
    count++
    const error = rgbError(out, truth)
    motion += error
    hold += rgbError(a, truth)
    motionPair(a, b, width, height, 'blend').render(.5, out)
    const baseline = rgbError(out, truth)
    blend += baseline
    wins += Number(error < baseline)
  }
  return { video: basename(file), count, cuts, hold: hold / count, blend: blend / count,
    motion: motion / count, wins, ms: ms / count }
})
const sum = fn => rows.reduce((n, row) => n + fn(row), 0)
const count = sum(row => row.count)
const mean = key => sum(row => row.count * row[key]) / count
const total = { count, cuts: sum(row => row.cuts), hold: mean('hold'), blend: mean('blend'),
  motion: mean('motion'), wins: sum(row => row.wins), ms: mean('ms') }
console.table([...rows, { video: 'All frames', ...total }])
if (process.env.REPORT_PATH) {
  writeFileSync(process.env.REPORT_PATH, JSON.stringify({ width, height, rows, total }, null, 2) + '\n')
}
