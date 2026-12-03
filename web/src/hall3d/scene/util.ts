import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { CanvasTexture, Light, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three'
import type { Object3D } from 'three'
import { damp } from '../camera'
import { HALL_CENTRE } from '../targets'
import type { Vec3 } from '../targets'

const HOT_LEVEL = 2.4
const GLOW_LAMBDA = 20

export function applyGlow(root: Object3D, level: number) {
  root.traverse((node) => {
    const base: unknown = node.userData.glow
    if (node instanceof Light && typeof base === 'number') node.intensity = base * level
    if (node instanceof Mesh && node.material instanceof MeshStandardMaterial) {
      const glow: unknown = node.material.userData.glow
      if (typeof glow === 'number') node.material.emissiveIntensity = glow * level
    }
  })
}

export function useCanvasTexture(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (ctx) draw(ctx, w, h)
    const t = new CanvasTexture(canvas)
    t.colorSpace = SRGBColorSpace
    return t
  }, [draw, w, h])
  useEffect(() => () => texture.dispose(), [texture])
  return texture
}

/** Rotation about Y that turns an object at `at` towards the hall centre (the centre itself faces the doorway). */
export function faceCentre(at: Vec3): Vec3 {
  const dx = HALL_CENTRE[0] - at[0]
  const dz = HALL_CENTRE[2] - at[2]
  return [0, Math.hypot(dx, dz) < 1e-6 ? 0 : Math.atan2(dx, dz), 0]
}

/** Damped 1 → HOT_LEVEL light level for hovered/focused objects; a cut under reduced motion. */
export function useHotLevel(hot: boolean, reduced: boolean, apply: (level: number) => void) {
  const level = useRef(1)
  const goal = hot ? HOT_LEVEL : 1
  const invalidate = useThree((s) => s.invalidate)

  useEffect(() => {
    if (!reduced) return
    level.current = goal
    apply(goal)
    invalidate()
  }, [reduced, goal, apply, invalidate])

  useFrame((_, dt) => {
    if (reduced || Math.abs(level.current - goal) < 1e-3) return
    level.current = damp(level.current, goal, GLOW_LAMBDA, Math.min(dt, 0.1))
    apply(level.current)
  })
  return level
}

/** Deterministic scatter so the wall looks the same on every load. */
export function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}
