import { EncodedPacketSink, type InputAudioTrack } from 'mediabunny'

// With AAC-LC some native decoders consume the first packet as preroll,
// then stamp the second packet's samples with the first packet's time.
// Check four real packets on this decoder before moving a source clock.
export async function aacDecoderOffset(track: InputAudioTrack): Promise<number> {
  if (typeof AudioDecoder === 'undefined' || await track.getCodec() !== 'aac') return 0
  const config = await track.getDecoderConfig()
  if (!config || config.codec !== 'mp4a.40.2') return 0
  const packets = new EncodedPacketSink(track)
  let packet = await packets.getFirstPacket()
  if (!packet) return 0
  const start = packet.timestamp
  const frame = 1024
  const count = 4
  let samples = 0
  let failed = false
  const decoder = new AudioDecoder({
    output(data) {
      if (data.sampleRate !== config.sampleRate) failed = true
      samples += data.numberOfFrames
      data.close()
    },
    error() { failed = true },
  })
  try {
    decoder.configure(config)
    for (let i = 0; i < count; i++) {
      if (!packet || Math.abs((packet.timestamp - start) * config.sampleRate - i * frame) > 1) return 0
      decoder.decode(packet.clone({ timestamp: packet.timestamp - start }).toEncodedAudioChunk())
      if (i + 1 < count) packet = await packets.getNextPacket(packet)
    }
    await decoder.flush()
    return !failed && samples === (count - 1) * frame ? frame / config.sampleRate : 0
  } catch {
    // Let the regular decoder handle unsupported configurations and errors.
    return 0
  } finally {
    if (decoder.state !== 'closed') decoder.close()
  }
}
