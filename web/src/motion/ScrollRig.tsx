import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { PerspectiveCamera } from 'three'
import type { Camera } from 'three'
import { damp } from '../hall3d/camera'
import { nearestStopKey, progressToKey, samplePose, stopProgress } from './path'
import type { Pose, ScrollPath, Vec3 } from './path'

const PARALLAX_YAW = (2.5 * Math.PI) / 180
const PARALLAX_PITCH = (1.5 * Math.PI) / 180
const PARALLAX_SHIFT = 0.05

export interface RigFocus {
  /** Where the camera ends up while something is inspected. */
  pose: Pose
  /** Stop the camera travels to along the path first, or null to ease straight there from where it is. */
  stop: number | null
}

interface ScrollRigProps {
  path: ScrollPath
  /** Scroll progress 0..1, written by the page on scroll. */
  scroll: RefObject<number>
  focus: RigFocus | null
  reduced: boolean
  /** Mouse parallax, for fine pointers only. */
  parallax: boolean
}

function setFov(camera: Camera, fov: number) {
  if (!(camera instanceof PerspectiveCamera)) return
  camera.fov = fov
  camera.updateProjectionMatrix()
}

const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as Vec3

/** Pointer position in -1..1, centred while the pointer is off the page. */
function usePointer(enabled: boolean) {
  const pointer = useRef({ x: 0, y: 0 })
  useEffect(() => {
    if (!enabled) return
    const onMove = (e: PointerEvent) => {
      pointer.current = { x: (e.clientX / innerWidth) * 2 - 1, y: -((e.clientY / innerHeight) * 2 - 1) }
    }
    const onLeave = () => {
      pointer.current = { x: 0, y: 0 }
    }
    addEventListener('pointermove', onMove)
    document.addEventListener('pointerleave', onLeave)
    return () => {
      removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerleave', onLeave)
    }
  }, [enabled])
  return pointer
}

/**
 * Follows the scroll along a camera path. Smoothing happens in progress space, so the camera never leaves the
 * path (and its clearances). Inspecting first travels the path to the focus's stop, then eases to the focus
 * pose; closing reverses that back to the page's scroll position.
 */
export default function ScrollRig({ path, scroll, focus, reduced, parallax }: ScrollRigProps) {
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  const shown = useRef<number | null>(null)
  const closeness = useRef(0)
  const lastFocus = useRef<RigFocus | null>(null)
  const look = useRef({ x: 0, y: 0 })
  const pointer = usePointer(parallax && !reduced)

  useLayoutEffect(() => {
    setFov(camera, path.fov)
    invalidate()
  }, [camera, path.fov, invalidate])

  // On-demand canvases (reduced motion) only draw when asked.
  useEffect(() => {
    const redraw = () => invalidate()
    addEventListener('scroll', redraw, { passive: true })
    return () => removeEventListener('scroll', redraw)
  }, [invalidate])
  useEffect(() => invalidate(), [focus, invalidate])

  useFrame((_, dt) => {
    const step = Math.min(dt, 0.1)
    if (focus) lastFocus.current = focus
    const stop = focus?.stop ?? null
    const goal = stop !== null ? stopProgress(stop, path.stops.length) : (scroll.current ?? 0)
    shown.current = reduced || shown.current === null ? goal : damp(shown.current, goal, 3.2, step)
    const arrived = focus ? (stop === null ? 1 : Math.max(0, 1 - Math.abs(shown.current - goal) * 14)) : 0
    closeness.current = reduced ? arrived : damp(closeness.current, arrived, 4.5, step)
    if (reduced || (!focus && closeness.current <= 0.002)) lastFocus.current = focus

    const key = reduced ? nearestStopKey(shown.current, path.stops) : progressToKey(shown.current, path.stops)
    const onPath = samplePose(path, key)
    const activeFocus = focus ?? lastFocus.current
    const k = activeFocus ? closeness.current : 0
    const pose = activeFocus
      ? { position: lerp3(onPath.position, activeFocus.pose.position, k), target: lerp3(onPath.target, activeFocus.pose.target, k) }
      : onPath

    const free = parallax && !reduced ? 1 - closeness.current : 0
    look.current.x = damp(look.current.x, pointer.current.x * free, 2.5, step)
    look.current.y = damp(look.current.y, pointer.current.y * free, 2.5, step)

    camera.position.set(...pose.position)
    camera.lookAt(...pose.target)
    camera.translateX(look.current.x * PARALLAX_SHIFT)
    camera.translateY(look.current.y * PARALLAX_SHIFT * 0.6)
    camera.rotateY(-look.current.x * PARALLAX_YAW)
    camera.rotateX(look.current.y * PARALLAX_PITCH)
  })

  return null
}
