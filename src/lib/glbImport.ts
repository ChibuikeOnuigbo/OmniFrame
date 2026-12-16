// UI imports are packed as a single project attachment. Inspect just the GLB
// header and JSON block so a large embedded texture stays on disk until render.
export async function checkGlbFile(file: File) {
  const invalid = 'Choose a GLB 2.0 file containing a 3D mesh.'
  if (file.size > 512 * 1024 * 1024) throw new Error('The project limit is 512 MB per file.')
  const header = new DataView(await file.slice(0, 20).arrayBuffer())
  if (header.byteLength < 20 || header.getUint32(0, true) !== 0x46546c67 ||
    header.getUint32(4, true) !== 2 || header.getUint32(8, true) !== file.size ||
    header.getUint32(16, true) !== 0x4e4f534a) throw new Error(invalid)
  const length = header.getUint32(12, true)
  if (!length || length % 4 || length > file.size - 20) throw new Error(invalid)
  if (length > 16 * 1024 * 1024) throw new Error('The model metadata exceeds 16 MB.')
  const text = await file.slice(20, 20 + length).text()
  const data = JSON.parse(text)
  if (data?.asset?.version !== '2.0' || !Array.isArray(data.meshes) || !data.meshes.length ||
    !Array.isArray(data.buffers) || !data.buffers.length ||
    (data.images != null && !Array.isArray(data.images))) throw new Error(invalid)
  for (const part of [...data.buffers, ...data.images ?? []]) {
    if (part.uri != null && (typeof part.uri !== 'string' || !part.uri.startsWith('data:'))) {
      throw new Error('Export the GLB with its textures and geometry embedded.')
    }
  }
  if (!data.buffers[0].uri) {
    const bin = new DataView(await file.slice(20 + length, 28 + length).arrayBuffer())
    if (bin.byteLength !== 8 || bin.getUint32(4, true) !== 0x004e4942 ||
      bin.getUint32(0, true) > file.size - length - 28 || bin.getUint32(0, true) < data.buffers[0].byteLength) {
      throw new Error(invalid)
    }
  }
}
