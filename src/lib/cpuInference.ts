// CPU-only sessions share the smaller WASM build. Loading the GPU-capable
// build for these models can exhaust memory while WebKit compiles it.
type Runtime = typeof import('onnxruntime-web/wasm')
let loading: Promise<Runtime> | undefined

export function getCpuRuntime(): Promise<Runtime> {
  if (!loading) {
    loading = import('onnxruntime-web/wasm').then(ort => {
      ort.env.wasm.numThreads = 1
      ort.env.wasm.simd = true
      if (import.meta.env.DEV) ort.env.wasm.wasmPaths = '/ort-runtime/'
      return ort
    }).catch(error => {
      loading = undefined
      throw error
    })
  }
  return loading
}
