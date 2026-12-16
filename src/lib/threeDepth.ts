import * as THREE from 'three'
import { depthPlacement, depthSurfaces, type TrackDepth } from './trackDepth'

// The texture already contains the track's opacity, masks, keys and effects.
// Premultiplied output keeps the edges of Screen and Add overlays transparent.
function configure(material: THREE.MeshBasicMaterial, mode: GlobalCompositeOperation) {
  const screen = mode === 'screen'
  const add = mode === 'lighter'
  material.blending = screen || add ? THREE.CustomBlending : THREE.NormalBlending
  material.blendSrc = THREE.OneFactor
  material.blendDst = screen ? THREE.OneMinusSrcColorFactor : THREE.OneFactor
  material.blendSrcAlpha = THREE.OneFactor
  material.blendDstAlpha = THREE.OneMinusSrcAlphaFactor
}

export function createDepthPlanes(scene: THREE.Scene) {
  const planes = new Map<TrackDepth, {
    mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
    texture: THREE.CanvasTexture
    width: number
    height: number
  }>()
  let lastFrame = -1
  let lastSource: HTMLCanvasElement | undefined
  function drop(key: TrackDepth) {
    const plane = planes.get(key)
    if (!plane) return
    scene.remove(plane.mesh)
    plane.mesh.geometry.dispose()
    plane.texture.dispose()
    plane.mesh.material.dispose()
    planes.delete(key)
  }
  return {
    update(source: THREE.Texture | null, frame: number, aspect: number) {
      const canvas = source instanceof THREE.CanvasTexture ? source.image as HTMLCanvasElement : undefined
      if (canvas === lastSource && frame === lastFrame) return
      lastFrame = frame
      lastSource = canvas
      const layers = canvas && depthSurfaces(canvas)
      for (const key of planes.keys()) if (!layers?.has(key)) drop(key)
      if (!layers) return
      for (const [depth, layer] of layers) {
        const image = layer.ctx.canvas
        let plane = planes.get(depth)
        if (!plane || plane.width !== image.width || plane.height !== image.height) {
          drop(depth)
          const texture = new THREE.CanvasTexture(image)
          texture.minFilter = texture.magFilter = THREE.LinearFilter
          texture.generateMipmaps = false
          texture.colorSpace = THREE.SRGBColorSpace
          const material = new THREE.MeshBasicMaterial({
            map: texture, toneMapped: false, transparent: true, side: THREE.DoubleSide, depthWrite: false, premultipliedAlpha: true,
          })
          material.forceSinglePass = true
          const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
          mesh.name = 'track-depth-' + depth
          const { z, scale } = depthPlacement(depth)
          mesh.position.z = z
          mesh.scale.set(aspect * scale, scale, 1)
          scene.add(mesh)
          plane = { mesh, texture, width: image.width, height: image.height }
          planes.set(depth, plane)
        }
        configure(plane.mesh.material, layer.blend)
        plane.texture.image = image
        plane.texture.needsUpdate = true
      }
    },
    dispose() { for (const key of planes.keys()) drop(key) },
  }
}
