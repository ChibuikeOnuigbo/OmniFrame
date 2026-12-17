import { registerThreeExportFactory, type ThreeExportSession } from '../lib/threeExportBridge'
import { createThreeSceneExport } from '../lib/threeSceneExport'
import { sampleCamera, sphereFitDistance, type CameraView } from '../lib/sceneCamera'
import { SceneCameraControls } from './SceneCameraControls'
import { createDepthPlanes, createSampledPlanes } from '../lib/threeDepth'
import { previewBitmap } from '../lib/previewCache'
import { BASE_Z } from '../lib/trackDepth'
import { extendSculptGeometry, sculptGeometry } from '../lib/sculptGeometry'
import { MAX_GRAB_DISTANCE, MAX_SCULPT_DABS, SCULPT_BRUSHES } from '../lib/sculptData'
import { previewMetrics, previewRenderFps, useDraft3D } from '../lib/performanceSettings'
import { nextRenderTime, viewportPixelRatio } from '../lib/previewPerformance'
import React, { useEffect, useRef, useState, useMemo } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  RotateCcw,
  Maximize2,
  Box,
  Eye,
  Grid,
  Film,
  Layers,
  Play,
  Pause,
  Sparkles,
  Camera,
  Paintbrush,
  PaintBucket,
  Activity,
  Plus,
  Sliders,
  Check,
  ChevronDown,
} from 'lucide-react'
import { useEditor } from '../store'
import type { BlenderMode, Scene3DObject, ThreeMaskSelection, SculptDab } from '../types'
import { evaluateCurve } from '../lib/animation/CurveEngine'
import { uid } from '../lib/time'

type GrabStroke = {
  plane: THREE.Plane
  inverse: THREE.Matrix4
  anchor: THREE.Vector3
  dab: SculptDab
  base: SculptDab[]
  expected?: SculptDab[]
  generation: number
}

const brushTips: Record<SculptDab['mode'], string> = {
  raise: 'Push along the brush normal. Ctrl reverses direction.',
  carve: 'Cut into the surface. Ctrl reverses direction.',
  grab: 'Drag the original surface in the view plane. Increase radius to move a larger area.',
  smooth: 'Soften ridges. Hold Shift with another brush to smooth temporarily.',
  inflate: 'Expand along surface normals. Ctrl to deflate.',
  deflate: 'Contract along surface normals. Ctrl to inflate.',
  flatten: 'Level the surface against the brush plane.',
  pinch: 'Pull the surface toward the brush center.',
}

const primitives = ['wheel', 'cube', 'sphere', 'torus', 'diamond', 'plane'] as const

function syncObjectTransform(root: THREE.Object3D, data: Scene3DObject) {
  root.position.copy(data.position)
  root.rotation.set(data.rotation.x, data.rotation.y, data.rotation.z)
  root.scale.copy(data.scale)
  if (data.modelUrl && root.userData.wireframe !== !!data.wireframe) {
    root.userData.wireframe = !!data.wireframe
    root.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return
      for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
        material.wireframe = !!data.wireframe
      }
    })
  }
}

function disposeObject(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  root.traverse(child => {
    const mesh = child as THREE.Mesh
    if (mesh.geometry) geometries.add(mesh.geometry)
    if (mesh.material) for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(mat)
  })
  geometries.forEach(geometry => geometry.dispose())
  materials.forEach(material => {
    for (const value of Object.values(material)) {
      if (value instanceof THREE.Texture && !(value instanceof THREE.CanvasTexture || value instanceof THREE.VideoTexture)) textures.add(value)
    }
    material.dispose()
  })
  textures.forEach(texture => texture.dispose())
}

// Scrub a baked take with absolute times. Pausing the action avoids both looping
// on the last frame and getting stuck there when the user seeks backward.
function importedTake(root: THREE.Group, clips: THREE.AnimationClip[]) {
  const clip = clips.find(c => c.tracks.length && c.duration > 0 && Number.isFinite(c.duration))
  if (!clip) return null
  const mixer = new THREE.AnimationMixer(root)
  const action = mixer.clipAction(clip).play()
  action.paused = true
  let previous = -1
  const sample = (time: number) => {
    const t = Math.min(clip.duration, Math.max(0, time))
    if (t === previous) return
    previous = action.time = t
    mixer.update(0)
  }
  // Frame a title on its settled pose, even if letters start off screen.
  sample(clip.duration)
  return { sample, dispose: () => { mixer.stopAllAction(); mixer.uncacheRoot(root) } }
}

// Project the brush's local tangent plane into CSS pixels. Keeping this guide
// outside WebGL avoids redrawing the scene on hover or including it in exports.
function brushFootprint(
  mesh: THREE.Mesh, camera: THREE.PerspectiveCamera, point: THREE.Vector3,
  normal: THREE.Vector3, radius: number, rect: DOMRect,
) {
  const tangent = new THREE.Vector3(0, 1, 0)
  if (Math.abs(normal.y) > .9) tangent.set(1, 0, 0)
  tangent.cross(normal).normalize()
  const bitangent = normal.clone().cross(tangent)
  const project = (p: THREE.Vector3) => {
    p.applyMatrix4(mesh.matrixWorld).project(camera)
    return new THREE.Vector2((1 + p.x) * rect.width / 2, (1 - p.y) * rect.height / 2)
  }
  const center = project(point.clone())
  // A short differential keeps the guide stable for large radii near the camera.
  const axis = (direction: THREE.Vector3) =>
    project(point.clone().addScaledVector(direction, .001)).sub(center).multiplyScalar(radius * 1000)
  const u = axis(tangent), v = axis(bitangent)
  return `matrix(${u.x} ${u.y} ${v.x} ${v.y} ${center.x} ${center.y})`
}

export type CameraAimTarget = 'video' | 'object' | 'composite' | 'camera_view' | 'free'

export interface ThreeViewerProps {
  width?: number
  height?: number
  videoElement?: HTMLVideoElement | null
  sourceCanvas?: HTMLCanvasElement | null
}

export function ThreeViewer({
  width = 800,
  height = 450,
  videoElement,
  sourceCanvas,
}: ThreeViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const [webglUnavailable, setWebglUnavailable] = useState(false)

  // Meshes
  const videoPlaneMeshRef = useRef<THREE.Mesh | null>(null)
  const objectMeshRef = useRef<THREE.Group | THREE.Mesh | null>(null)
  const modelTake = useRef<ReturnType<typeof importedTake>>(null)
  const [modelError, setModelError] = useState('')
  const renderedDabs = useRef<SculptDab[]>()
  const videoTextureRef = useRef<THREE.Texture | null>(null)

  // Zustand state
  const quality = useEditor((s) => s.previewQuality)
  const playing = useEditor((s) => s.playing)
  const previewQuality = useDraft3D() && playing && quality !== 'full' ? 'low' : quality
  const togglePlay = useEditor((s) => s.togglePlay)
  const sequenceSettings = useEditor((s) => s.sequenceSettings)
  const activeBlenderMode = useEditor((s) => s.activeBlenderMode)
  const setActiveBlenderMode = useEditor((s) => s.setActiveBlenderMode)
  const setGraphEditorOpen = useEditor((s) => s.setGraphEditorOpen)
  const setActiveCurveProperty = useEditor((s) => s.setActiveCurveProperty)
  const clips = useEditor((s) => s.clips)
  const selectedClipId = useEditor((s) => s.selectedClipId)
  const leftTab = useEditor((s) => s.leftTab)
  const activeSubMode = useEditor((s) => s.activeSubMode)
  const threeMaskMode = useEditor((s) => s.threeMaskMode)
  const threeMaskTargetKind = useEditor((s) => s.threeMaskTargetKind)
  const threeMaskSelection = useEditor((s) => s.threeMaskSelection)
  const setThreeMaskSelection = useEditor((s) => s.setThreeMaskSelection)
  const clearThreeMaskSelection = useEditor((s) => s.clearThreeMaskSelection)
  const sceneObject = useEditor((s) => s.scene3DObjects.find((object) => object.id === s.selected3DObjectId) || s.scene3DObjects[0])
  const threeMaskToolActive = leftTab === 'threed' && activeSubMode === 'threed-mask' && threeMaskMode !== 'off'

  const [sculptMode, setSculptMode] = useState<SculptDab['mode']>('raise')
  const [mirrorX, setMirrorX] = useState(false)
  const [sculptRadius, setSculptRadius] = useState(.35)
  const [sculptStrength, setSculptStrength] = useState(.6)
  const [sculptNotice, setSculptNotice] = useState('')
  const [sculptControlsOpen, setSculptControlsOpen] = useState(true)
  const brushGuide = useRef<SVGGElement>(null)
  const hoverFrame = useRef<number>()
  const hideBrush = () => {
    if (hoverFrame.current !== undefined) cancelAnimationFrame(hoverFrame.current)
    hoverFrame.current = undefined
    brushGuide.current?.setAttribute('visibility', 'hidden')
  }
  const sculptGesture = useRef<{ pointerId: number; id: string; x: number; y: number; ownsHistory: boolean; grab?: GrabStroke } | null>(null)
  const canSculpt = !!sceneObject && !sceneObject.modelUrl && sceneObject.type !== 'wheel'
  const endSculpt = () => {
    hideBrush()
    if (sculptGesture.current?.ownsHistory) useEditor.getState().endHistory()
    sculptGesture.current = null
  }
  useEffect(() => { setSculptNotice(''); return endSculpt }, [sceneObject?.id, sceneObject?.type, sceneObject?.modelUrl, activeBlenderMode])
  useEffect(() => {
    if ((sceneObject?.sculptDabs?.length ?? 0) < MAX_SCULPT_DABS) setSculptNotice('')
  }, [sceneObject?.sculptDabs?.length])
  useEffect(() => {
    window.addEventListener('blur', endSculpt)
    return () => { window.removeEventListener('blur', endSculpt); endSculpt() }
  }, [])
  const sculptAt = (e: React.PointerEvent, action: 'start' | 'drag' | 'hover') => {
    const mesh = objectMeshRef.current, camera = cameraRef.current, canvas = containerRef.current
    const gesture = sculptGesture.current
    if (action === 'drag' && (!gesture || gesture.pointerId !== e.pointerId || gesture.id !== sceneObject?.id ||
      Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < (gesture.grab ? 1 : 6))) return
    hideBrush()
    if (!canSculpt || !sceneObject || !(mesh instanceof THREE.Mesh) || !camera || !canvas) return
    if ([sceneObject.scale.x, sceneObject.scale.y, sceneObject.scale.z].some(v => !Number.isFinite(v) || Math.abs(v) < 1e-6)) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const ray = new THREE.Raycaster()
    camera.updateMatrixWorld()
    ray.setFromCamera(new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1), camera)
    mesh.updateWorldMatrix(true, false)
    const state = useEditor.getState()
    const grab = gesture?.grab
    if (grab && action === 'drag') {
      const current = state.scene3DObjects.find(o => o.id === gesture.id)
      if (!current || current.sculptDabs !== grab.expected || state.projectGeneration !== grab.generation) {
        endSculpt()
        return
      }
      // The view plane is fixed at pointer-down. The pointer may leave the
      // silhouette without losing the original vertices or picking a new face.
      const target = ray.ray.intersectPlane(grab.plane, new THREE.Vector3())
      if (!target) return
      const delta = target.applyMatrix4(grab.inverse).sub(grab.anchor).clampLength(0, MAX_GRAB_DISTANCE)
      if (grab.dab.mirrorX && Math.abs(grab.anchor.x) < 1e-7) delta.x = 0
      if (!Number.isFinite(delta.lengthSq())) return
      if (delta.lengthSq() < 1e-12 && (grab.expected?.length ?? 0) === grab.base.length) return
      if (!state.inInteraction) { state.beginHistory(); gesture.ownsHistory = true }
      const dab = { ...grab.dab, offset: { x: delta.x, y: delta.y, z: delta.z } }
      const next = [...grab.base, dab]
      state.updateScene3DObject(gesture.id, { sculptDabs: next })
      grab.expected = next
      gesture.x = e.clientX
      gesture.y = e.clientY
      const guide = brushGuide.current
      if (guide) {
        const center = grab.anchor.clone().addScaledVector(delta, dab.strength)
        guide.setAttribute('transform', brushFootprint(mesh, camera, center, new THREE.Vector3().copy(dab.normal), dab.radius, rect))
        guide.setAttribute('visibility', 'visible')
      }
      return
    }
    const hit = ray.intersectObject(mesh, false)[0]
    if (!hit?.face) return
    const point = mesh.worldToLocal(hit.point.clone())
    // Interpolated normals avoid brush direction jumps between adjacent triangles.
    const normal = (hit.normal ?? hit.face.normal).clone().normalize()
    if (!normal.lengthSq() || ![point.x, point.y, point.z].every(v => Number.isFinite(v) && Math.abs(v) <= 20)) return
    const guide = brushGuide.current
    if (guide) {
      guide.setAttribute('transform', brushFootprint(mesh, camera, point, normal, sculptRadius, rect))
      guide.setAttribute('visibility', 'visible')
    }
    if (action === 'hover') return
    const strength = sculptStrength * (e.pointerType === 'pen' ? e.pressure : 1)
    if (strength <= 0) return
    if ((sceneObject.sculptDabs?.length ?? 0) >= MAX_SCULPT_DABS) { setSculptNotice('Stroke limit reached. Undo or Reset to continue.'); return }
    let mode = sculptMode
    if (e.shiftKey || (mode === 'grab' && action === 'drag')) mode = 'smooth'
    else if (e.ctrlKey || e.metaKey) {
      if (mode === 'raise') mode = 'carve'
      else if (mode === 'carve') mode = 'raise'
      else if (mode === 'inflate') mode = 'deflate'
      else if (mode === 'deflate') mode = 'inflate'
    }
    const dab: SculptDab = {
      point: { x: point.x, y: point.y, z: point.z }, normal: { x: normal.x, y: normal.y, z: normal.z },
      radius: sculptRadius, strength, mode, ...(mirrorX && { mirrorX }),
    }
    if (action === 'start') {
      const ownsHistory = mode !== 'grab' && !state.inInteraction
      if (ownsHistory) state.beginHistory()
      sculptGesture.current = { pointerId: e.pointerId, id: sceneObject.id, x: e.clientX, y: e.clientY, ownsHistory }
      canvas.setPointerCapture(e.pointerId)
      if (mode === 'grab') {
        sculptGesture.current.grab = {
          plane: new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), hit.point),
          anchor: point, inverse: mesh.matrixWorld.clone().invert(), dab, generation: state.projectGeneration,
          base: sceneObject.sculptDabs ?? [], expected: sceneObject.sculptDabs,
        }
        return
      }
    }
    state.appendSceneSculpt(sceneObject.id, dab)
    if (sculptGesture.current) { sculptGesture.current.x = e.clientX; sculptGesture.current.y = e.clientY }
  }

  const enterSculpt = () => {
    useEditor.getState().pause()
    setActiveBlenderMode('sculpt')
    useEditor.getState().setThreeMaskMode('off')
  }

  // Component UI state mirrors the persisted scene object so an .omni load
  // and geometry-subset export refer to the same editable primitive.
  const primitive = sceneObject?.type ?? 'wheel'
  const [wireframe, setWireframe] = useState(!!sceneObject?.wireframe)
  const showGrid = useEditor(s => s.sceneGridVisible)
  const [aimTarget, setAimTarget] = useState<CameraAimTarget>(() => useEditor.getState().sceneCamera ? 'free' : 'composite')
  const aimTargetRef = useRef<CameraAimTarget>(aimTarget)
  const setCameraAim = (target: CameraAimTarget) => { aimTargetRef.current = target; setAimTarget(target) }
  const [materialRoughness, setMaterialRoughness] = useState(sceneObject?.roughness ?? 0.25)
  const [materialMetalness, setMaterialMetalness] = useState(sceneObject?.metalness ?? 0.8)
  const [materialColor, setMaterialColor] = useState(sceneObject?.color ?? '#8b5cf6')

  // Project sequence aspect ratio for 2.5D plane and camera FOV
  const planeAspect = sequenceSettings.width / Math.max(1, sequenceSettings.height)
  const planeH = 2.0
  const planeW = planeH * planeAspect

  // Coordinates
  const objectPosition = useRef(new THREE.Vector3(
    sceneObject?.position.x ?? planeW * 0.45 + 0.8,
    sceneObject?.position.y ?? 0.15,
    sceneObject?.position.z ?? 0.6,
  ))

  // A new project has no scene objects. Choosing a primitive/material must
  // create editable project geometry rather than only changing local UI state.
  const updatePreviewObject = (updates: Partial<Scene3DObject>) => {
    const state = useEditor.getState()
    const current = state.scene3DObjects.find((object) => object.id === state.selected3DObjectId) || state.scene3DObjects[0]
    if (current) state.updateScene3DObject(current.id, updates)
    else state.addScene3DObject({
      id: uid('3d'), name: `3D ${updates.type ?? primitive}`, type: primitive,
      position: { x: objectPosition.current.x, y: objectPosition.current.y, z: objectPosition.current.z },
      rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 },
      color: materialColor, roughness: materialRoughness, metalness: materialMetalness, wireframe,
      ...updates,
    })
  }

  const chooseShape = (type: typeof primitives[number]) => {
    updatePreviewObject({ type, modelUrl: undefined, sourceUrl: undefined, attribution: undefined, license: undefined })
  }

  useEffect(() => {
    if (!sceneObject) return
    setWireframe(!!sceneObject.wireframe)
    setMaterialColor(sceneObject.color)
    setMaterialRoughness(sceneObject.roughness ?? 0.25)
    setMaterialMetalness(sceneObject.metalness ?? 0.8)
    objectPosition.current.set(sceneObject.position.x, sceneObject.position.y, sceneObject.position.z)
    if (objectMeshRef.current) syncObjectTransform(objectMeshRef.current, sceneObject)
  }, [
    sceneObject?.id,
    sceneObject?.type,
    sceneObject?.wireframe,
    sceneObject?.color,
    sceneObject?.roughness,
    sceneObject?.metalness,
    sceneObject?.position.x,
    sceneObject?.position.y,
    sceneObject?.position.z,
    sceneObject?.rotation.x,
    sceneObject?.rotation.y,
    sceneObject?.rotation.z,
    sceneObject?.scale.x,
    sceneObject?.scale.y,
    sceneObject?.scale.z,
  ])

  // Camera spherical coordinates for smooth orbit/pan/dolly
  const sphericalRef = useRef({ radius: 5.4, theta: 0.38, phi: 1.35 })
  const targetRef = useRef(new THREE.Vector3(objectPosition.current.x * 0.4, 0.1, 0.3))
  const isPointerDownRef = useRef(false)
  const lastPointerRef = useRef({ x: 0, y: 0, button: 0 })
  const pointerStartRef = useRef({ x: 0, y: 0, button: 0 })
  const viewportMaskStartRef = useRef<{ x: number; y: number } | null>(null)
  const [viewportMaskDraft, setViewportMaskDraft] = useState<ThreeMaskSelection['bounds'] | null>(null)

  // Active clip animation for keyframed 3D wheel/object rotation
  const activeClip = clips.find((c) => c.id === selectedClipId) || clips[0]

  // Active keys tracking for WASD navigation
  const keysPressedRef = useRef<Set<string>>(new Set())

  const updateCameraPosition = () => {
    const cam = cameraRef.current
    if (!cam) return
    const s = sphericalRef.current
    const sinPhiRadius = s.radius * Math.sin(Math.max(0.01, Math.min(Math.PI - 0.01, s.phi)))
    cam.position.x = targetRef.current.x + sinPhiRadius * Math.sin(s.theta)
    cam.position.y = targetRef.current.y + s.radius * Math.cos(s.phi)
    cam.position.z = targetRef.current.z + sinPhiRadius * Math.cos(s.theta)
    cam.lookAt(targetRef.current)
  }

  const dragGesture = useRef({})
  const keyboardGesture = useRef({})
  const wheelGesture = useRef({ last: -Infinity })
  const readCamera = (): CameraView => {
    const { x, y, z } = targetRef.current
    return { x, y, z, ...sphericalRef.current }
  }
  const storeCamera = (gesture?: object) => useEditor.getState().moveSceneCamera(readCamera(), gesture)
  const restoreCamera = (view: CameraView) => {
    targetRef.current.set(view.x, view.y, view.z)
    sphericalRef.current = { radius: view.radius, theta: view.theta, phi: view.phi }
    const camera = cameraRef.current
    if (camera && view.radius * 2 > camera.far) {
      camera.far = view.radius * 3
      camera.updateProjectionMatrix()
    }
    updateCameraPosition()
  }
  const fillVideoFrame = () => {
    setCameraAim('camera_view')
    const fov = cameraRef.current?.fov ?? 45
    restoreCamera({ x: 0, y: 0, z: 0, theta: 0, phi: Math.PI / 2,
      radius: planeH / (2 * Math.tan(fov * Math.PI / 360)) })
    storeCamera()
  }

  const projectTargetsToViewport = (targets: THREE.Object3D[]) => {
    const camera = cameraRef.current
    if (!camera || targets.length === 0) return null
    camera.updateMatrixWorld(true)
    const bounds3D = new THREE.Box3()
    targets.forEach((target) => bounds3D.expandByObject(target))
    if (bounds3D.isEmpty()) return null

    const { min, max } = bounds3D
    const corners = [
      new THREE.Vector3(min.x, min.y, min.z), new THREE.Vector3(min.x, min.y, max.z),
      new THREE.Vector3(min.x, max.y, min.z), new THREE.Vector3(min.x, max.y, max.z),
      new THREE.Vector3(max.x, min.y, min.z), new THREE.Vector3(max.x, min.y, max.z),
      new THREE.Vector3(max.x, max.y, min.z), new THREE.Vector3(max.x, max.y, max.z),
    ].map((corner) => corner.project(camera))
    const visibleCorners = corners.filter((corner) => corner.z >= -1 && corner.z <= 1)
    const points = visibleCorners.length > 0 ? visibleCorners : corners
    const xs = points.map((point) => Math.max(0, Math.min(1, (point.x + 1) / 2)))
    const ys = points.map((point) => Math.max(0, Math.min(1, (1 - point.y) / 2)))
    const x = Math.min(...xs)
    const y = Math.min(...ys)
    const right = Math.max(...xs)
    const bottom = Math.max(...ys)
    if (right - x < 0.005 || bottom - y < 0.005) return null
    return { x, y, width: right - x, height: bottom - y }
  }

  const selectSceneMaskTarget = (clientX: number, clientY: number) => {
    const renderer = rendererRef.current
    const camera = cameraRef.current
    if (!renderer || !camera) return

    const rect = renderer.domElement.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const pointer = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    )
    const raycaster = new THREE.Raycaster()
    raycaster.setFromCamera(pointer, camera)
    const roots: THREE.Object3D[] = [videoPlaneMeshRef.current, objectMeshRef.current].filter(
      (root) => root !== null,
    )
    const hit = raycaster.intersectObjects(roots, true).find((item) => item.object instanceof THREE.Mesh)
    if (!hit || !(hit.object instanceof THREE.Mesh)) {
      clearThreeMaskSelection()
      return
    }

    const hitMesh = hit.object
    const materials = Array.isArray(hitMesh.material) ? hitMesh.material : [hitMesh.material]
    const pickedMaterial = materials[hit.face?.materialIndex ?? 0] || materials[0]
    const targetObjects: THREE.Object3D[] = []
    let targetName = hitMesh.name || `${primitive} mesh`

    if (threeMaskTargetKind === 'material' && pickedMaterial) {
      for (const root of roots) {
        root.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return
          const childMaterials = Array.isArray(child.material) ? child.material : [child.material]
          if (childMaterials.includes(pickedMaterial)) targetObjects.push(child)
        })
      }
      targetName = `${pickedMaterial.name || `${hitMesh.name || primitive} material`} (${targetObjects.length} mesh${targetObjects.length === 1 ? '' : 'es'})`
    } else {
      targetObjects.push(hitMesh)
    }

    const bounds = projectTargetsToViewport(targetObjects)
    if (!bounds) {
      clearThreeMaskSelection()
      return
    }
    setThreeMaskSelection({
      id: `three-scene-mask-${Date.now()}`,
      mode: 'scene',
      targetKind: threeMaskTargetKind,
      targetName,
      targetIds: targetObjects.map((target) => target.uuid),
      bounds,
    })
  }

  // Handle Aim / Camera transitions
  const fitObject = () => {
    const object = objectMeshRef.current, camera = cameraRef.current
    if (!object || !camera) return
    object.updateWorldMatrix(true, true)
    const sphere = object instanceof THREE.Mesh && object.geometry.boundingSphere
      ? object.geometry.boundingSphere.clone().applyMatrix4(object.matrixWorld)
      : new THREE.Box3().setFromObject(object, true).getBoundingSphere(new THREE.Sphere())
    if (!Number.isFinite(sphere.radius) || sphere.radius < 0) return
    targetRef.current.copy(sphere.center)
    sphericalRef.current.radius = sphereFitDistance(sphere.radius, camera.fov, camera.aspect)
    camera.far = Math.max(1000, sphericalRef.current.radius + sphere.radius * 4)
    camera.updateProjectionMatrix()
  }

  const handleAim = (target: CameraAimTarget) => {
    setCameraAim(target)
    if (target === 'camera_view') {
      // Direct Camera Perspective View (Unreal/Unity/Blender Numpad 0)
      targetRef.current.set(0, 0, 0)
      sphericalRef.current = { radius: Math.max(3.2, planeH * 2.2), theta: 0, phi: Math.PI / 2 }
    } else if (target === 'video') {
      targetRef.current.set(0, 0, 0)
      sphericalRef.current = { radius: Math.max(3.8, planeH * 2.1), theta: 0.05, phi: 1.5 }
    } else if (target === 'object') {
      targetRef.current.copy(objectPosition.current)
      sphericalRef.current = { radius: 2.8, theta: Math.PI / 4, phi: Math.PI / 3 }
      fitObject()
    } else if (target === 'composite') {
      targetRef.current.set(objectPosition.current.x * 0.4, 0.1, 0.3)
      sphericalRef.current = { radius: 5.4, theta: 0.38, phi: 1.35 }
    }
    updateCameraPosition()
    storeCamera()
  }

  // Reset Camera
  const handleResetCamera = () => {
    handleAim('composite')
  }

  // Keyboard WASD camera listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Camera movement belongs only to the focused viewport, never dialogs or inputs.
      if (document.activeElement !== containerRef.current || e.altKey || e.ctrlKey || e.metaKey) return
      const k = e.code
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'].includes(k)) {
        if (!keysPressedRef.current.size) keyboardGesture.current = {}
        keysPressedRef.current.add(k)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.code)
    }
    const clearKeys = () => keysPressedRef.current.clear()
    window.addEventListener('blur', clearKeys)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('blur', clearKeys)
      clearKeys()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])

  const animationState = useRef({ activeClip, sceneObject })
  animationState.current = { activeClip, sceneObject }

  // Initialize once: timeline ticks must not destroy the WebGL context and scene.
  // Initialize Three.js Scene
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    } catch {
      // Unsupported drivers and exhausted context budgets can both reject WebGL 2.
      // The rest of the project must stay mounted and editable.
      setWebglUnavailable(true)
      return
    }
    setWebglUnavailable(false)
    const scene = new THREE.Scene()
    const depthPlanes = createDepthPlanes(scene)
    const syncDepth = () => {
      const { width, height } = useEditor.getState().sequenceSettings
      depthPlanes.update(videoTextureRef.current, previewMetrics.presented, width / height)
    }
    scene.background = new THREE.Color(0x06080d)
    sceneRef.current = scene

    // The working viewport may have a different shape from the sequence.
    const camera = new THREE.PerspectiveCamera(45, Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight), 0.1, 1000)
    cameraRef.current = camera
    const initial = useEditor.getState()
    if (initial.sceneCamera) restoreCamera(sampleCamera(initial.sceneCamera, initial.playhead))
    else if (initial.activeBlenderMode === 'camera') handleAim('camera_view')
    else updateCameraPosition()
    const unsubscribeCamera = useEditor.subscribe((state, previous) => {
      const track = state.sceneCamera
      if (!track) return
      if (track !== previous.sceneCamera || (track.keys.length && state.playhead !== previous.playhead)) {
        restoreCamera(sampleCamera(track, state.playhead))
      }
    })

    // Size once from the viewport in the resize effect before the first draw.
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15
    renderer.domElement.id = 'of-three-canvas'
    renderer.domElement.setAttribute('data-testid', 'three-canvas-element')
    rendererRef.current = renderer
    container.replaceChildren(renderer.domElement)
    const cachedShot = document.createElement('canvas')
    cachedShot.dataset.testid = 'camera-preview'
    cachedShot.className = 'absolute inset-0 h-full w-full pointer-events-none'
    cachedShot.hidden = true
    container.append(cachedShot)
    let lastShot: ImageBitmap | undefined
    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.85)
    scene.add(ambientLight)

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.5)
    keyLight.position.set(6, 10, 7)
    scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.4) // Electric cyan rim
    rimLight.position.set(-6, 4, -4)
    scene.add(rimLight)

    const fillLight = new THREE.DirectionalLight(0xf59e0b, 0.9) // Amber fill
    fillLight.position.set(4, -3, 3)
    scene.add(fillLight)

    // Ground Grid
    const gridHelper = new THREE.GridHelper(14, 28, 0x6366f1, 0x1e1e2d)
    gridHelper.position.y = -planeH * 0.52
    gridHelper.name = 'gridHelper'
    gridHelper.userData.editorOnly = true
    scene.add(gridHelper)

    // Coordinate Axes
    const axesHelper = new THREE.AxesHelper(1.8)
    axesHelper.position.set(-planeW * 0.6, -planeH * 0.5, 0)
    axesHelper.name = 'axesHelper'
    axesHelper.userData.editorOnly = true
    scene.add(axesHelper)

    const applyPose = (time: number) => {
      const { activeClip, sceneObject } = animationState.current
      const clipPlayheadTime = activeClip ? Math.max(0, time - activeClip.start) : time
      // 3D Object Rotation (Keyframed or Auto-spin)
      if (objectMeshRef.current) {
        modelTake.current?.sample(time)
        const base = sceneObject?.rotation ?? { x: 0, y: 0, z: 0 }
        objectMeshRef.current.rotation.set(base.x, base.y, base.z)
        const wheelCurve = activeClip?.animation?.curves?.['wheel_rotation'] || activeClip?.animation?.curves?.['rotation_z']
        if (wheelCurve && wheelCurve.keyframes.length > 0) {
          // Evaluate exact curve at current playhead time
          const evalDeg = evaluateCurve(wheelCurve, clipPlayheadTime)
          objectMeshRef.current.rotation.z = (evalDeg * Math.PI) / 180
        } else if (!modelTake.current) {
          // Derive the pose from timeline time: rewind, replay and export must
          // not depend on how many animation frames happened previously.
          objectMeshRef.current.rotation.z = base.z + 2.4 * clipPlayheadTime
          objectMeshRef.current.rotation.y = base.y + 0.6 * clipPlayheadTime
        }
      }
    }
    const offlineSessions = new Set<ThreeExportSession>()
    const exportSessions = new Set<ThreeExportSession>()
    const unregisterExport = registerThreeExportFactory((w, h) => {
      const session = createThreeSceneExport(renderer, scene, camera, w, h)
      const { render, dispose } = session
      let sampler: ReturnType<typeof createSampledPlanes> | undefined
      session.render = (time, program) => {
        if (time !== undefined) {
          if (animationState.current.sceneObject && !objectMeshRef.current) {
            throw new Error('Wait for the 3D model to load before exporting.')
          }
          if (program) {
            const material = videoPlaneMeshRef.current?.material
            if (!(material instanceof THREE.MeshBasicMaterial)) throw new Error('Wait for Camera View to load.')
            const { sceneCamera, playhead, sequenceSettings } = useEditor.getState()
            const view = readCamera()
            sampler ??= createSampledPlanes(program)
            try {
              if (sceneCamera) restoreCamera(sampleCamera(sceneCamera, time))
              applyPose(time)
              sampler.render(scene, depthPlanes, material, sequenceSettings.width / sequenceSettings.height, () => render(time))
            } finally {
              restoreCamera(view)
              applyPose(playhead)
            }
            return
          }
          // The program clock has committed this frame. Sample both the geometry
          // and the plane here, without waiting on the viewport refresh rate.
          offlineSessions.add(session)
          applyPose(time)
          if (videoTextureRef.current) videoTextureRef.current.needsUpdate = true
        }
        syncDepth()
        render(time)
      }
      session.dispose = () => {
        sampler?.dispose()
        sampler = undefined
        offlineSessions.delete(session)
        exportSessions.delete(session)
        dispose()
      }
      exportSessions.add(session)
      return session
    })

    // Render & Animation Loop
    let animId: number
    let lastTime = performance.now()
    let lastRenderTime = -Infinity
    let lastRenderedState: ReturnType<typeof useEditor.getState> | null = null
    let lastView = ''
    let lastUpload = -1

    const animate = () => {
      animId = requestAnimationFrame(animate)
      const now = performance.now()
      const dt = (now - lastTime) / 1000
      lastTime = now

      // WASD Camera Navigation Processing
      if (keysPressedRef.current.size > 0 && cameraRef.current) {
        const cam = cameraRef.current
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)
        forward.y = 0
        forward.normalize()

        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion)
        right.y = 0
        right.normalize()

        const speed = 3.5 * dt

        if (keysPressedRef.current.has('KeyW')) {
          targetRef.current.addScaledVector(forward, speed)
          cam.position.addScaledVector(forward, speed)
        }
        if (keysPressedRef.current.has('KeyS')) {
          targetRef.current.addScaledVector(forward, -speed)
          cam.position.addScaledVector(forward, -speed)
        }
        if (keysPressedRef.current.has('KeyA')) {
          targetRef.current.addScaledVector(right, -speed)
          cam.position.addScaledVector(right, -speed)
        }
        if (keysPressedRef.current.has('KeyD')) {
          targetRef.current.addScaledVector(right, speed)
          cam.position.addScaledVector(right, speed)
        }
        if (keysPressedRef.current.has('KeyQ')) {
          targetRef.current.y -= speed
          cam.position.y -= speed
        }
        if (keysPressedRef.current.has('KeyE')) {
          targetRef.current.y += speed
          cam.position.y += speed
        }
        setCameraAim('free')
        storeCamera(keyboardGesture.current)
      }

      const live = useEditor.getState()
      if (offlineSessions.size) return
      const bitmap = previewBitmap(live.playhead, live)
      if (bitmap) {
        // A 24 fps cache can remain on screen for several display refreshes.
        if (bitmap === lastShot) return
        if (cachedShot.width !== bitmap.width) cachedShot.width = bitmap.width
        if (cachedShot.height !== bitmap.height) cachedShot.height = bitmap.height
        const ctx = cachedShot.getContext('2d')
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0)
          lastShot = bitmap
          cachedShot.hidden = false
          cachedShot.dataset.presented = String(Number(cachedShot.dataset.presented || 0) + 1)
          return
        }
      }
      const leavingCache = !cachedShot.hidden
      applyPose(live.playhead)

      const view = [camera.position.x, camera.position.y, camera.position.z,
        camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w,
        camera.aspect, renderer.domElement.width, renderer.domElement.height,
        objectMeshRef.current?.uuid,
        objectMeshRef.current instanceof THREE.Mesh ? objectMeshRef.current.geometry.id : undefined,
        renderedDabs.current?.length, scene.getObjectByName('gridHelper')?.visible,
        previewMetrics.presented, videoElement?.currentTime].join('|')
      // Keep the animation clock alive, but leave an unchanged paused GPU buffer alone.
      if (!leavingCache && !live.playing && live === lastRenderedState && view === lastView) return
      // Do not draw the working monitor faster than the 3D recorder.
      const renderFps = exportSessions.size > 0 ? 30 : previewRenderFps(live.projectFps)
      const nextFrame = nextRenderTime(now, lastRenderTime, renderFps)
      if (!leavingCache && nextFrame === null) return
      lastRenderTime = nextFrame ?? now

      // Orbiting and sculpting do not change the pixels of the video plane.
      // A new CanvasTexture starts dirty, and VideoTexture updates itself.
      if (videoTextureRef.current instanceof THREE.CanvasTexture && previewMetrics.presented !== lastUpload) {
        videoTextureRef.current.needsUpdate = true
        lastUpload = previewMetrics.presented
      }

      syncDepth()
      renderer.render(scene, camera)
      if (leavingCache) {
        cachedShot.hidden = true
        lastShot = undefined
      }
      lastRenderedState = live
      lastView = view
      renderer.domElement.dataset.renderedFrames = String(Number(renderer.domElement.dataset.renderedFrames || 0) + 1)
    }
    animId = requestAnimationFrame(animate)

    return () => {
      cancelAnimationFrame(animId)
      unsubscribeCamera()
      unregisterExport()
      exportSessions.forEach(session => session.dispose())
      depthPlanes.dispose()
      disposeObject(scene)
      videoTextureRef.current?.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      rendererRef.current = null
      sceneRef.current = null
      cameraRef.current = null
      objectMeshRef.current = null
      videoPlaneMeshRef.current = null
      videoTextureRef.current = null
      container.replaceChildren()
    }
  }, [])

  useEffect(() => {
    const renderer = rendererRef.current, camera = cameraRef.current, container = containerRef.current
    if (!renderer || !camera || !container) return
    const resize = () => {
      const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight)
      const pixelRatio = viewportPixelRatio(w, h, previewQuality, window.devicePixelRatio)
      renderer.setDrawingBufferSize(w, h, pixelRatio)
      renderer.domElement.style.width = w + 'px'
      renderer.domElement.style.height = h + 'px'
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      if (aimTargetRef.current === 'object' && !useEditor.getState().sceneCamera?.keys.length) {
        fitObject()
        updateCameraPosition()
        storeCamera()
      }
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(container)
    return () => observer.disconnect()
  }, [width, height, previewQuality])

  // Setup / Update 2.5D Video Plane
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return

    // The border and backing belong to the same group as the video plane.
    // Dispose the entire old group on aspect/source changes.
    if (videoPlaneMeshRef.current) {
      const old = videoPlaneMeshRef.current.parent ?? videoPlaneMeshRef.current
      scene.remove(old)
      disposeObject(old)
      videoPlaneMeshRef.current = null
    }

    if (videoTextureRef.current) {
      videoTextureRef.current.dispose()
      videoTextureRef.current = null
    }

    // Determine texture source
    let texture: THREE.Texture

    if (videoElement) {
      texture = new THREE.VideoTexture(videoElement)
      texture.colorSpace = THREE.SRGBColorSpace
    } else if (sourceCanvas) {
      texture = new THREE.CanvasTexture(sourceCanvas)
      texture.minFilter = THREE.LinearFilter
      texture.magFilter = THREE.LinearFilter
      texture.generateMipmaps = false
      texture.colorSpace = THREE.SRGBColorSpace
    } else {
      // Fallback synthetic high-res preview canvas
      const fallbackCanvas = document.createElement('canvas')
      fallbackCanvas.width = 640
      fallbackCanvas.height = 360
      const ctx = fallbackCanvas.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#0f172a'
        ctx.fillRect(0, 0, 640, 360)
        ctx.strokeStyle = '#38bdf8'
        ctx.lineWidth = 4
        ctx.strokeRect(8, 8, 624, 344)
        ctx.fillStyle = '#f8fafc'
        ctx.font = 'bold 28px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('OMNIFRAME 2.5D VIDEO', 320, 175)
        ctx.fillStyle = '#f59e0b'
        ctx.font = '16px monospace'
        ctx.fillText('LIVE SEQUENCE PLAYBACK', 320, 210)
      }
      texture = new THREE.CanvasTexture(fallbackCanvas)
      texture.colorSpace = THREE.SRGBColorSpace
    }

    videoTextureRef.current = texture

    // 2.5D Video Plane Group (Screen + Bezel Frame)
    const planeGroup = new THREE.Group()
    planeGroup.name = 'videoPlaneGroup'

    // Bezel frame behind the video
    const bezelGeom = new THREE.BoxGeometry(planeW + 0.08, planeH + 0.08, 0.04)
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      metalness: 0.9,
      roughness: 0.2,
    })
    const bezelMesh = new THREE.Mesh(bezelGeom, bezelMat)
    bezelMesh.position.z = -0.02
    planeGroup.add(bezelMesh)

    // The live video plane
    const videoGeom = new THREE.PlaneGeometry(planeW, planeH)
    // Program pixels are already display-referred. Filmic lighting applies to the models.
    const videoMat = new THREE.MeshBasicMaterial({
      map: texture, toneMapped: false,
      side: THREE.DoubleSide,
    })
    const videoMesh = new THREE.Mesh(videoGeom, videoMat)
    videoMesh.position.z = BASE_Z
    planeGroup.add(videoMesh)

    // Cyan glowing rim border
    const edgeGeom = new THREE.EdgesGeometry(videoGeom)
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, linewidth: 2 })
    const edgeLines = new THREE.LineSegments(edgeGeom, edgeMat)
    edgeLines.position.z = 0.002
    edgeLines.userData.editorOnly = true
    planeGroup.add(edgeLines)

    videoMesh.name = 'video-plane'
    videoPlaneMeshRef.current = videoMesh
    scene.add(planeGroup)
  }, [sourceCanvas, videoElement, planeW, planeH])

  // Setup / Update 3D Floating Object (Wheel, Cube, Sphere, Torus, Diamond, Plane)
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return

    if (objectMeshRef.current) {
      scene.remove(objectMeshRef.current)
      disposeObject(objectMeshRef.current)
      objectMeshRef.current = null
    }

    setModelError('')
    if (!sceneObject) return

    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(materialColor),
      metalness: materialMetalness,
      roughness: materialRoughness,
      wireframe,
    })
    let cancelled = false
    if (sceneObject?.modelUrl) {
      mat.dispose()
      new GLTFLoader().loadAsync(sceneObject.modelUrl).then((gltf) => {
        if (cancelled || !sceneRef.current) {
          disposeObject(gltf.scene)
          return
        }
        const model = gltf.scene
        // Keep the loader's node names. Renaming the root to the filename can
        // steal animation bindings from a child with exactly that name.
        modelTake.current = importedTake(model, gltf.animations)
        // Normalize wildly different source units into an editor-friendly box.
        const bounds = new THREE.Box3().setFromObject(model, true)
        if (bounds.isEmpty()) {
          disposeObject(model)
          throw new Error('The model has no visible geometry.')
        }
        const size = bounds.getSize(new THREE.Vector3())
        const center = bounds.getCenter(new THREE.Vector3())
        const largest = Math.max(size.x, size.y, size.z, 0.001)
        // Apply the same unit conversion to the source offset and its geometry.
        // Otherwise a model authored far from the origin orbits outside the shot.
        const factor = 1.6 / largest
        const fit = new THREE.Group()
        fit.scale.setScalar(factor)
        fit.position.copy(center).multiplyScalar(-factor)
        fit.add(model)
        const normalized = new THREE.Group()
        normalized.name = `${sceneObject.name}-model`
        normalized.add(fit)
        syncObjectTransform(normalized, animationState.current.sceneObject ?? sceneObject)
        modelTake.current?.sample(useEditor.getState().playhead)
        objectMeshRef.current = normalized
        sceneRef.current.add(normalized)
      }).catch((error) => {
        if (cancelled) return
        setModelError(`Unable to open ${sceneObject.name}. Try a self-contained GLB without mesh compression.`)
        console.warn(`Could not load 3D model ${sceneObject.name}`, error)
      })
    } else if (primitive === 'wheel') {
      mat.dispose() // Wheel parts have their own materials.
      // High-detail 3D Wheel: Rim + Spokes + Outer Tire + Center Hub
      const wheelGroup = new THREE.Group()
      wheelGroup.name = 'wheelGroup'

      // Outer Rubber Tire
      const tireGeom = new THREE.CylinderGeometry(0.9, 0.9, 0.4, 32)
      tireGeom.rotateX(Math.PI / 2)
      const tireMat = new THREE.MeshStandardMaterial({
        color: 0x181e28,
        metalness: 0.2,
        roughness: 0.85,
        wireframe,
      })
      const tireMesh = new THREE.Mesh(tireGeom, tireMat)
      tireMesh.name = 'wheel-tire'
      wheelGroup.add(tireMesh)

      // Inner Metallic Rim
      const rimGeom = new THREE.TorusGeometry(0.72, 0.1, 16, 32)
      const rimMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(materialColor),
        metalness: 0.9,
        roughness: 0.2,
        wireframe,
      })
      const rimMesh = new THREE.Mesh(rimGeom, rimMat)
      rimMesh.name = 'wheel-rim'
      wheelGroup.add(rimMesh)

      // 6 Spokes
      for (let i = 0; i < 6; i++) {
        const spokeGeom = new THREE.CylinderGeometry(0.04, 0.04, 1.4, 12)
        const spokeMesh = new THREE.Mesh(spokeGeom, rimMat)
        spokeMesh.rotation.z = (i * Math.PI) / 3
        wheelGroup.add(spokeMesh)
      }

      // Center Hub
      const hubGeom = new THREE.CylinderGeometry(0.24, 0.24, 0.44, 16)
      hubGeom.rotateX(Math.PI / 2)
      const hubMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        metalness: 0.8,
        roughness: 0.3,
        wireframe,
      })
      const hubMesh = new THREE.Mesh(hubGeom, hubMat)
      hubMesh.name = 'wheel-hub'
      wheelGroup.add(hubMesh)

      syncObjectTransform(wheelGroup, sceneObject)
      objectMeshRef.current = wheelGroup
      scene.add(wheelGroup)
    } else {
      const geom = sculptGeometry(THREE, sceneObject)
      renderedDabs.current = sceneObject.sculptDabs

      const mesh = new THREE.Mesh(geom, mat)
      mesh.name = `${primitive}-object`
      syncObjectTransform(mesh, sceneObject)
      objectMeshRef.current = mesh
      scene.add(mesh)
    }
    return () => {
      cancelled = true
      modelTake.current?.dispose()
      modelTake.current = null
    }
  }, [
    sceneObject?.id,
    sceneObject?.modelUrl,
    primitive,
    // Local material controls should never download or decode an imported model again.
    sceneObject?.modelUrl ? undefined : wireframe,
    sceneObject?.modelUrl ? undefined : materialRoughness,
    sceneObject?.modelUrl ? undefined : materialMetalness,
    sceneObject?.modelUrl ? undefined : materialColor,
  ])

  // Keep the mesh, material and GPU buffers alive throughout a brush drag.
  // Object/primitive changes above already initialized this exact dab list.
  useEffect(() => {
    const mesh = objectMeshRef.current
    const next = sceneObject?.sculptDabs
    if (!(mesh instanceof THREE.Mesh) || !sceneObject || next === renderedDabs.current) return
    if (!extendSculptGeometry(mesh.geometry, renderedDabs.current, next)) {
      const geometry = sculptGeometry(THREE, sceneObject)
      mesh.geometry.dispose()
      mesh.geometry = geometry
    }
    renderedDabs.current = next
  }, [sceneObject?.sculptDabs])

  // Toggle Grid Visibility
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return
    const grid = scene.getObjectByName('gridHelper')
    if (grid) grid.visible = showGrid
  }, [showGrid])

  const pointInViewport = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
    }
  }

  const handleViewportMaskPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!threeMaskToolActive || threeMaskMode !== 'viewport' || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const start = pointInViewport(e)
    viewportMaskStartRef.current = start
    setViewportMaskDraft({ x: start.x, y: start.y, width: 0, height: 0 })
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handleViewportMaskPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = viewportMaskStartRef.current
    if (!start) return
    e.preventDefault()
    e.stopPropagation()
    const end = pointInViewport(e)
    setViewportMaskDraft({
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
    })
  }

  const handleViewportMaskPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = viewportMaskStartRef.current
    if (!start) return
    e.preventDefault()
    e.stopPropagation()
    const end = pointInViewport(e)
    const bounds = {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
    }
    viewportMaskStartRef.current = null
    setViewportMaskDraft(null)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    if (bounds.width < 0.01 || bounds.height < 0.01) return
    setThreeMaskSelection({
      id: `three-viewport-mask-${Date.now()}`,
      mode: 'viewport',
      targetName: 'Camera-space rectangle',
      bounds,
    })
  }

  const handleViewportMaskPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    viewportMaskStartRef.current = null
    setViewportMaskDraft(null)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }

  // Pointer Event Handlers for Free Orbit, Pan, Dolly, and scene-space selection.
  const handlePointerDown = (e: React.PointerEvent) => {
    if (sculptGesture.current) return
    containerRef.current?.focus({ preventScroll: true })
    if (activeBlenderMode === 'sculpt' && e.button === 0 && !e.altKey) { e.preventDefault(); sculptAt(e, 'start'); return }
    hideBrush()
    isPointerDownRef.current = true
    dragGesture.current = {}
    pointerStartRef.current = { x: e.clientX, y: e.clientY, button: e.button }
    lastPointerRef.current = { x: e.clientX, y: e.clientY, button: e.button }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (sculptGesture.current) { sculptAt(e, 'drag'); return }
    if (!isPointerDownRef.current) {
      if (activeBlenderMode === 'sculpt' && canSculpt) {
        if (hoverFrame.current !== undefined) cancelAnimationFrame(hoverFrame.current)
        hoverFrame.current = requestAnimationFrame(() => sculptAt(e, 'hover'))
      }
      return
    }
    const dx = e.clientX - lastPointerRef.current.x
    const dy = e.clientY - lastPointerRef.current.y
    lastPointerRef.current = { x: e.clientX, y: e.clientY, button: e.button }

    if ((Math.abs(dx) > 2 || Math.abs(dy) > 2) && threeMaskSelection) {
      clearThreeMaskSelection()
    }

    const s = sphericalRef.current
    if ((e.buttons & 2) !== 0 || e.shiftKey) {
      // Pan camera target and position together
      const cam = cameraRef.current
      if (!cam) return
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion)
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion)
      targetRef.current.addScaledVector(right, -dx * 0.005 * s.radius)
      targetRef.current.addScaledVector(up, dy * 0.005 * s.radius)
      setCameraAim('free')
    } else {
      // Orbit camera around target
      s.theta -= dx * 0.008
      s.phi = Math.max(0.08, Math.min(Math.PI - 0.08, s.phi - dy * 0.008))
      setCameraAim('free')
    }

    updateCameraPosition()
    storeCamera(dragGesture.current)
  }

  const handlePointerUp = (e: React.PointerEvent) => {
    if (sculptGesture.current?.pointerId === e.pointerId) {
      if (sculptGesture.current.grab && e.type === 'pointerup') sculptAt(e, 'drag')
      endSculpt()
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      return
    }
    const dx = e.clientX - pointerStartRef.current.x
    const dy = e.clientY - pointerStartRef.current.y
    const shouldPick =
      threeMaskToolActive &&
      threeMaskMode === 'scene' &&
      pointerStartRef.current.button === 0 &&
      Math.hypot(dx, dy) < 4
    isPointerDownRef.current = false
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    if (shouldPick) selectSceneMaskTarget(e.clientX, e.clientY)
  }

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    hideBrush()
    if (threeMaskSelection) clearThreeMaskSelection()
    if (threeMaskToolActive && threeMaskMode === 'viewport') return
    setCameraAim('free')
    const factor = e.deltaY < 0 ? 0.88 : 1.12
    sphericalRef.current.radius = Math.max(1.0, Math.min(35, sphericalRef.current.radius * factor))
    updateCameraPosition()
    const now = performance.now()
    if (now - wheelGesture.current.last > 350) wheelGesture.current = { last: now }
    wheelGesture.current.last = now
    storeCamera(wheelGesture.current)
  }

  if (webglUnavailable) return (
    <div role="alert" className="flex h-full w-full flex-col items-center justify-center gap-3 p-4 text-center text-sm">
      <p>3D preview needs WebGL 2. Check hardware acceleration in your browser.</p>
      <button type="button" onClick={() => useEditor.getState().setIs3DMode(false)} className="rounded bg-brand px-3 py-1.5 text-white">
        Return to 2D editor
      </button>
    </div>
  )

  return (
    <div
      data-testid="three-viewer-container"
      className="scene-viewport relative w-full h-full flex items-center justify-center overflow-hidden select-none bg-ink-950"
    >
      <div className={activeBlenderMode === 'camera' ? 'scene-shot' : 'relative h-full w-full shrink-0'}
        data-testid="scene-filmback" style={{ '--shot-aspect': planeAspect } as React.CSSProperties}>
      <div
        ref={containerRef}
        data-testid="three-canvas-wrapper"
        tabIndex={0}
        aria-label="3D viewport"
        onBlur={() => keysPressedRef.current.clear()}
        className={`w-full h-full relative ${
          activeBlenderMode === 'sculpt' || (threeMaskToolActive && threeMaskMode === 'viewport')
            ? 'cursor-crosshair'
            : threeMaskToolActive
              ? 'cursor-cell'
              : 'cursor-grab active:cursor-grabbing'
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onLostPointerCapture={e => { if (e.pointerId === sculptGesture.current?.pointerId) endSculpt() }}
        onPointerLeave={hideBrush}
        style={{ touchAction: activeBlenderMode === 'sculpt' ? 'none' : undefined }}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
      />
      {activeBlenderMode === 'sculpt' && canSculpt && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
          <g ref={brushGuide} data-testid="sculpt-brush-guide" visibility="hidden" fill="none">
            <circle r={1} stroke="#0c101b" strokeWidth={3} vectorEffect="non-scaling-stroke" />
            <circle r={1} stroke="#a5f3fc" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          </g>
        </svg>
      )}

      {/* Camera-space mask capture layer. Pointer events land here first so a
          drag never orbits the camera while a viewport selection is drawn. */}
      {threeMaskToolActive && threeMaskMode === 'viewport' && (
        <div
          data-testid="three-viewport-mask-layer"
          className="absolute inset-0 z-10 cursor-crosshair"
          onPointerDown={handleViewportMaskPointerDown}
          onPointerMove={handleViewportMaskPointerMove}
          onPointerUp={handleViewportMaskPointerUp}
          onPointerCancel={handleViewportMaskPointerCancel}
        >
          {viewportMaskDraft && (
            <div
              data-testid="three-viewport-mask-draft"
              className="pointer-events-none absolute border-2 border-cyan-400/80 bg-cyan-400/10"
              style={{
                left: `${viewportMaskDraft.x * 100}%`,
                top: `${viewportMaskDraft.y * 100}%`,
                width: `${viewportMaskDraft.width * 100}%`,
                height: `${viewportMaskDraft.height * 100}%`,
              }}
            />
          )}
        </div>
      )}

      {/* Active 3D mask selection outline (scene target or camera-space) */}
      {threeMaskToolActive && threeMaskSelection && (
        <div
          data-testid="three-mask-selection-outline"
          className="pointer-events-none absolute z-10 border-2 border-dashed border-cyan-300/90 bg-cyan-300/5"
          style={{
            left: `${threeMaskSelection.bounds.x * 100}%`,
            top: `${threeMaskSelection.bounds.y * 100}%`,
            width: `${threeMaskSelection.bounds.width * 100}%`,
            height: `${threeMaskSelection.bounds.height * 100}%`,
          }}
        >
          <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-ink-950/80 px-1.5 py-0.5 font-mono text-[9px] text-cyan-200">
            {threeMaskSelection.mode === 'viewport'
              ? 'CAMERA MASK'
              : `${threeMaskSelection.targetKind === 'material' ? 'MATERIAL' : 'GEOMETRY'} MASK`}
          </span>
        </div>
      )}

      <div
        data-testid="camera-safe-frame"
        aria-hidden="true"
        className="pointer-events-none absolute inset-[5%] border border-white/15"
      />

      </div>
      {activeBlenderMode === 'camera' && <SceneCameraControls read={readCamera} fill={fillVideoFrame} />}
      {modelError && <div role="alert" className="absolute z-20 max-w-[90%] rounded bg-ink-900 p-2 text-xs text-amber-300">{modelError}</div>}

      {/* Blender Modes Top Toolbar (Object Mode, Camera View, Texturing, Animation) */}
      <div
        data-testid="blender-modes-toolbar"
        className="scene-modes absolute top-3 left-4 z-20 flex max-w-[calc(100%-2rem)] overflow-x-auto items-center gap-1 p-1 [&>button]:shrink-0 [&>button]:whitespace-nowrap rounded-lg bg-ink-900/90 border border-ink-700/80 shadow-2xl backdrop-blur-md text-xs"
      >
        <button
          type="button"
          data-testid="blender-mode-object"
          aria-pressed={activeBlenderMode === 'object'}
          title="Select and transform meshes"
          onClick={() => setActiveBlenderMode('object')}
          className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
            activeBlenderMode === 'object'
              ? 'bg-brand text-white font-semibold shadow-xs'
              : 'text-ink-400 hover:text-white hover:bg-ink-800'
          }`}
        >
          <Box size={13} />
          <span>Object Mode</span>
        </button>

        <button
          type="button"
          data-testid="blender-mode-camera"
          aria-pressed={activeBlenderMode === 'camera'}
          title="Preview the render camera"
          onClick={() => {
            setActiveBlenderMode('camera')
            if (!useEditor.getState().sceneCamera) handleAim('camera_view')
          }}
          className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
            activeBlenderMode === 'camera'
              ? 'bg-amber-500 text-ink-950 font-semibold shadow-xs'
              : 'text-ink-400 hover:text-white hover:bg-ink-800'
          }`}
        >
          <Camera size={13} />
          <span>Camera View</span>
        </button>

        <button
          type="button"
          data-testid="blender-mode-texturing"
          aria-pressed={activeBlenderMode === 'texturing'}
          title="Edit material and textures"
          onClick={() => setActiveBlenderMode('texturing')}
          className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
            activeBlenderMode === 'texturing'
              ? 'bg-emerald-500 text-ink-950 font-semibold shadow-xs'
              : 'text-ink-400 hover:text-white hover:bg-ink-800'
          }`}
        >
          <PaintBucket size={13} />
          <span>Texturing</span>
        </button>

        <button type="button" data-testid="blender-mode-sculpt" title="Sculpt" aria-pressed={activeBlenderMode === 'sculpt'} onClick={enterSculpt} className={`flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] ${activeBlenderMode === 'sculpt' ? 'bg-brand text-white' : 'text-ink-300 hover:bg-ink-800'}`}><Paintbrush size={13}/><span>Sculpt</span></button>

        <button
          type="button"
          data-testid="blender-mode-animation"
          aria-pressed={activeBlenderMode === 'animation'}
          title="Open the keyframe curve editor"
          onClick={() => {
            setActiveBlenderMode('animation')
            setActiveCurveProperty('wheel_rotation')
            setGraphEditorOpen(true)
          }}
          className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
            activeBlenderMode === 'animation'
              ? 'bg-brand-600 text-white font-semibold shadow-xs'
              : 'text-ink-400 hover:text-white hover:bg-ink-800'
          }`}
        >
          <Activity size={13} />
          <span>Curves</span>
        </button>
      </div>

      {activeBlenderMode === 'sculpt' && (
        <div data-testid="sculpt-controls" className="scene-sculpt absolute top-14 left-4 z-20 w-52 max-w-[calc(100%-2rem)] max-h-[calc(100%-4rem)] overflow-y-auto space-y-2 rounded-lg border border-ink-700 bg-ink-900/95 p-2.5 text-xs shadow-xl">
          <div className="flex items-center justify-between">
            <button type="button" aria-expanded={sculptControlsOpen} aria-controls="sculpt-brush-settings" onClick={() => setSculptControlsOpen(!sculptControlsOpen)} className="flex items-center gap-2 font-semibold">
              Sculpt <ChevronDown size={13} className={sculptControlsOpen ? '' : '-rotate-90'} />
            </button>
            <button type="button" disabled={!sceneObject?.sculptDabs?.length} onClick={() => { if (sceneObject) useEditor.getState().resetSceneSculpt(sceneObject.id) }} className="rounded px-2 py-1 hover:bg-ink-700 disabled:opacity-40">Reset</button>
          </div>
          {sculptControlsOpen && <div id="sculpt-brush-settings" className="space-y-2">
            {!canSculpt ? <p>Choose a cube, sphere, torus, plane or diamond.</p> : <>
              <div className="grid grid-cols-2 gap-1">
                {SCULPT_BRUSHES.map(mode => (
                  <button type="button" key={mode} title={brushTips[mode]} aria-pressed={sculptMode === mode}
                    onClick={() => setSculptMode(mode)}
                    className="h-7 rounded border border-ink-700 px-1 capitalize hover:border-ink-500 aria-pressed:border-brand aria-pressed:bg-brand/20">{mode}</button>
                ))}
              </div>
              <button type="button" aria-pressed={mirrorX} onClick={() => setMirrorX(!mirrorX)}
                title="Mirror each stroke across the object's local X axis"
                className="h-7 w-full rounded border border-ink-700 hover:border-ink-500 aria-pressed:border-brand aria-pressed:bg-brand/20">Mirror X</button>
              <label className="grid grid-cols-[3.5rem_minmax(0,1fr)_2rem] items-center gap-1">Radius
                <input aria-label="Sculpt radius" type="range" min=".02" max="2" step=".01" value={sculptRadius}
                  onChange={e => setSculptRadius(Number(e.target.value))} className="min-w-0 w-full" />
                <span className="text-right tabular-nums">{sculptRadius.toFixed(2)}</span>
              </label>
              <label className="grid grid-cols-[3.5rem_minmax(0,1fr)_2rem] items-center gap-1">Strength
                <input aria-label="Sculpt strength" type="range" min="0" max="1" step=".01" value={sculptStrength}
                  onChange={e => setSculptStrength(Number(e.target.value))} className="min-w-0 w-full" />
                <span className="text-right tabular-nums">{Math.round(sculptStrength * 100)}%</span>
              </label>
            </>}
          </div>}
          {sculptNotice && <p role="status">{sculptNotice}</p>}
        </div>
      )}

      {/* Texturing / Material Drawer (Visible when in Texturing mode) */}
      {activeBlenderMode === 'texturing' && (
        <div
          data-testid="texturing-material-panel"
          className="absolute top-14 left-4 z-20 w-64 max-w-[calc(100%-2rem)] p-3 rounded-lg bg-ink-900/95 border border-ink-700/80 shadow-2xl backdrop-blur-md text-xs text-ink-200 space-y-2.5 animate-in fade-in duration-150"
        >
          <div className="flex items-center justify-between border-b border-ink-800 pb-1.5 font-semibold text-ink-100">
            Material
          </div>

          <div className="space-y-1">
            <span className="text-[11px] text-ink-400">Diffuse Color</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Material diffuse colour"
                data-testid="material-color-picker"
                value={materialColor}
                onChange={(e) => {
                  const color = e.target.value
                  setMaterialColor(color)
                  updatePreviewObject({ color })
                }}
                className="w-7 h-7 rounded border border-ink-700 bg-transparent cursor-pointer"
              />
              <span className="text-[11px] font-mono text-ink-300">{materialColor}</span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-ink-400">
              <span>Roughness</span>
              <span className="font-mono">{materialRoughness.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.02"
              value={materialRoughness}
              onChange={(e) => {
                const roughness = parseFloat(e.target.value)
                setMaterialRoughness(roughness)
                updatePreviewObject({ roughness })
              }}
              className="w-full accent-brand"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-ink-400">
              <span>Metalness</span>
              <span className="font-mono">{materialMetalness.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.02"
              value={materialMetalness}
              onChange={(e) => {
                const metalness = parseFloat(e.target.value)
                setMaterialMetalness(metalness)
                updatePreviewObject({ metalness })
              }}
              className="w-full accent-brand"
            />
          </div>
        </div>
      )}

      {/* 3D Navigation & Viewport HUD Toolbar */}
      <div
        data-testid="three-hud-toolbar"
        className="scene-tools absolute bottom-12 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ink-900/95 border border-ink-700/80 shadow-2xl backdrop-blur-md text-xs text-ink-200 max-w-[calc(100%-2rem)] overflow-x-auto scrollbar-none"
      >
        {/* Play/Pause live video sequence in 3D */}
        <button
          type="button"
          data-testid="three-play-btn"
          title={playing ? 'Pause Playback (Space)' : 'Play Live Video in 3D (Space)'}
          onClick={togglePlay}
          className={`flex items-center gap-1 px-2 py-1 rounded font-medium transition-colors ${
            playing ? 'bg-amber-500 text-ink-950 font-semibold' : 'bg-brand text-white hover:bg-brand/90'
          }`}
        >
          {playing ? <Pause size={13} /> : <Play size={13} />}
          <span className="text-[11px]">{playing ? 'Pause' : 'Play'}</span>
        </button>

        <div className="w-px h-4 bg-ink-700 shrink-0" />

        {/* Camera Aim Selectors ("3D in 2D") */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="aim-composite-btn"
            aria-pressed={aimTarget === 'composite'}
            title="Show the whole scene"
            onClick={() => handleAim('composite')}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
              aimTarget === 'composite'
                ? 'bg-ink-800 text-white border border-brand/50 shadow-xs'
                : 'text-ink-400 hover:bg-ink-800 hover:text-white'
            }`}
          >
            <Layers size={13} aria-hidden="true" />
            <span>Scene</span>
          </button>

          <button
            type="button"
            data-testid="aim-video-btn"
            aria-pressed={aimTarget === 'video'}
            title="Focus on the video plane"
            onClick={() => handleAim('video')}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
              aimTarget === 'video'
                ? 'bg-ink-800 text-white border border-brand/50 shadow-xs'
                : 'text-ink-400 hover:bg-ink-800 hover:text-white'
            }`}
          >
            <Film size={13} aria-hidden="true" />
            <span>Video</span>
          </button>

          <button
            type="button"
            data-testid="aim-object-btn"
            aria-pressed={aimTarget === 'object'}
            title="Focus on the 3D object"
            onClick={() => handleAim('object')}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
              aimTarget === 'object'
                ? 'bg-ink-800 text-white border border-brand/50 shadow-xs'
                : 'text-ink-400 hover:bg-ink-800 hover:text-white'
            }`}
          >
            <Box size={13} aria-hidden="true" />
            <span>Object</span>
          </button>
        </div>

        <div className="w-px h-4 bg-ink-700 shrink-0" />

        {/* 3D Floating Primitive Selectors (Wheel, Cube, Sphere, Torus, Diamond, Plane) */}
        <select
          aria-label="3D shape"
          value={sceneObject && !sceneObject.modelUrl ? primitive : ''}
          onChange={e => {
            const next = primitives.find(value => value === e.target.value)
            if (next) chooseShape(next)
          }}
          className="scene-shape-picker hidden shrink-0 rounded border border-ink-700 bg-ink-800 px-1 text-[11px] capitalize"
        >
          <option value="" disabled>{sceneObject?.modelUrl ? sceneObject.name : 'Shape'}</option>
          {primitives.map(type => <option key={type} value={type}>{type}</option>)}
        </select>
        <div className="scene-shapes flex items-center gap-1 shrink-0">
          {sceneObject?.modelUrl && <span data-testid="three-model-badge" title={sceneObject.name} className="max-w-24 truncate px-1 text-[11px] text-ink-300">{sceneObject.name}</span>}
          {primitives.map((prim) => (
            <button
              key={prim}
              type="button"
              data-testid={`three-primitive-${prim}`}
              title={sceneObject ? `Change 3D Object to ${prim}` : `Add ${prim}`}
              onClick={() => chooseShape(prim)}
              aria-pressed={!!sceneObject && !sceneObject.modelUrl && primitive === prim}
              className={`min-h-7 px-1.5 rounded text-[11px] capitalize font-medium transition-colors ${
                sceneObject && !sceneObject.modelUrl && primitive === prim
                  ? 'bg-brand/20 text-brand-400 border border-brand/40 font-semibold'
                  : 'text-ink-400 hover:bg-ink-800 hover:text-white'
              }`}
            >
              {prim}
            </button>
          ))}
        </div>

        <div className="w-px h-4 bg-ink-700 shrink-0" />

        {/* Reset Camera */}
        <button
          type="button"
          data-testid="reset-camera-btn"
          title="Reset Camera Angle & Zoom"
          onClick={handleResetCamera}
          className="p-1 rounded hover:bg-ink-800 text-ink-400 hover:text-white shrink-0"
        >
          <RotateCcw size={14} />
        </button>

        {/* Wireframe toggle */}
        <button
          type="button"
          data-testid="wireframe-toggle-btn"
          aria-pressed={wireframe}
          title="Wireframe"
          onClick={() => {
            const next = !wireframe
            setWireframe(next)
            updatePreviewObject({ wireframe: next })
          }}
          className={`p-1 rounded transition-colors shrink-0 ${
            wireframe ? 'bg-brand/20 text-brand-400' : 'text-ink-400 hover:bg-ink-800 hover:text-white'
          }`}
        >
          <Eye size={14} />
        </button>

        {/* Grid toggle */}
        <button
          type="button"
          data-testid="grid-toggle-btn"
          aria-pressed={showGrid}
          title="Grid"
          onClick={() => useEditor.setState({ sceneGridVisible: !showGrid })}
          className={`p-1 rounded transition-colors shrink-0 ${
            showGrid ? 'bg-brand/20 text-brand-400' : 'text-ink-400 hover:bg-ink-800 hover:text-white'
          }`}
        >
          <Grid size={14} />
        </button>
      </div>

      <div data-testid="camera-aim-status" role="status" className="sr-only">
        {aimTarget === 'camera_view'
          ? 'Camera View'
          : aimTarget === 'composite'
          ? '3D in 2D'
          : aimTarget === 'video'
          ? 'Video Plane'
          : aimTarget === 'object'
          ? '3D Object'
          : 'Free Orbit'}
      </div>
    </div>
  )
}
