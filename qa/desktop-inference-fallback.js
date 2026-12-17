// Run in a browser with the Tauri calls rejected, or a desktop test build
// without Python on PATH. Use the same four shipped models on each runtime.
import { encodeAudioBufferToWav, processVoiceIsolation } from '../src/lib/voiceIsolation.ts'
import { runRotoSegmentation } from '../src/lib/rotoMaskEngine.ts'
import { BUILTIN_ROTO_MODELS } from '../src/lib/rotoModels.ts'

export async function checkLocalFallback() {
  const frame = document.createElement('canvas')
  frame.width = 128
  frame.height = 72
  const g = frame.getContext('2d')
  g.fillStyle = 'black'
  g.fillRect(0, 0, 128, 72)
  g.fillStyle = 'rgb(230,120,80)'
  g.beginPath()
  g.arc(50, 30, 25, 0, 2 * Math.PI)
  g.fill()
  const fixture = new AudioBuffer({ length: 16000, sampleRate: 16000, numberOfChannels: 1 })
  const samples = fixture.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = .5 * Math.sin(2 * Math.PI * 440 * i / 16000)
  const input = URL.createObjectURL(encodeAudioBufferToWav(fixture))
  const messages = []
  try {
    const out = await processVoiceIsolation(input, {
      model: 'omni-denoise-onnx', mode: 'keep_vocal', strength: .92,
    }, (_, message) => messages.push(message))
    URL.revokeObjectURL(out.url)
    if (!messages.some(message => message.includes('Native denoise unavailable'))) throw Error('Expected WASM recovery')
    if (Math.abs(out.duration - 1) > .005 || out.blob.size < 32000 || !out.waveform.every(Number.isFinite)) {
      throw Error('Invalid denoise output')
    }
  } finally {
    URL.revokeObjectURL(input)
  }
  const masks = {}
  for (const model of BUILTIN_ROTO_MODELS.filter(m => m.id.startsWith('omni-roto'))) {
    const mask = await runRotoSegmentation(frame, 128, 72, [], model)
    if (mask.engine !== model.id || mask.width !== 128 || mask.height !== 72 || !(mask.coverage > 0 && mask.coverage < 1)) {
      throw Error('Unexpected mask from ' + model.id)
    }
    masks[model.domain] = mask.coverage
  }
  if (Object.keys(masks).length !== 4) throw Error('Expected all four local cutout models')
  return masks
}
