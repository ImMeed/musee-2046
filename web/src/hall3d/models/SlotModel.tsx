import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react'
import type { AnimationClip, Material, Object3D } from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { useManifest, type ModelEntry, type Slot } from './manifest'

export const FADE_MS = 300

interface SlotModelProps {
  slot: Slot
  fallback: ReactNode
  onLoad?: (scene: Object3D, animations: AnimationClip[], entry: ModelEntry) => void
  onFail?: () => void
}

class ModelBoundary extends Component<{ fallback: ReactNode; onFail?: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    console.warn('Hall model failed to load, using its stand-in:', error.message)
    this.props.onFail?.()
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

interface Fadable {
  material: Material
  opacity: number
  transparent: boolean
}

function collectFadables(root: Object3D): Fadable[] {
  const found: Fadable[] = []
  root.traverse((node) => {
    const mesh = node as Object3D & { material?: Material | Material[] }
    if (!mesh.material) return
    const own = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone()
    mesh.material = own
    for (const material of Array.isArray(own) ? own : [own]) {
      found.push({ material, opacity: material.opacity, transparent: material.transparent })
    }
  })
  return found
}

function applyFade(items: Fadable[], k: number) {
  for (const f of items) {
    f.material.transparent = k < 1 || f.transparent
    f.material.opacity = f.opacity * k
  }
}

function LoadedModel({ entry, onLoad }: { entry: ModelEntry; onLoad: SlotModelProps['onLoad'] }) {
  const url = entry.file.startsWith('/') ? entry.file : `/models/${entry.file}`
  const gltf = useGLTF(url)
  const [reduced] = useState(prefersReducedMotion)
  const object = useMemo(() => clone(gltf.scene), [gltf.scene])
  const fade = useRef<{ items: Fadable[]; elapsed: number }>({ items: [], elapsed: 0 })

  useEffect(() => {
    onLoad?.(object, gltf.animations, entry)
  }, [object, gltf.animations, entry, onLoad])

  useLayoutEffect(() => {
    const items = reduced ? [] : collectFadables(object)
    applyFade(items, 0)
    fade.current = { items, elapsed: 0 }
  }, [object, reduced])

  useFrame((_state, dt) => {
    const state = fade.current
    if (state.elapsed >= FADE_MS || state.items.length === 0) return
    state.elapsed = Math.min(state.elapsed + dt * 1000, FADE_MS)
    const k = state.elapsed / FADE_MS
    applyFade(state.items, k)
  })

  return (
    <group scale={entry.scale} position={entry.position} rotation={entry.rotation}>
      <primitive object={object} />
    </group>
  )
}

/** Renders the slot's GLB from the manifest; the stand-in shows while loading, when unlisted, or if the file fails. */
export default function SlotModel({ slot, fallback, onLoad, onFail }: SlotModelProps) {
  const entry = useManifest().get(slot)
  if (!entry) return <>{fallback}</>
  return (
    <ModelBoundary key={entry.file} fallback={fallback} onFail={onFail}>
      <Suspense fallback={fallback}>
        <LoadedModel entry={entry} onLoad={onLoad} />
      </Suspense>
    </ModelBoundary>
  )
}
