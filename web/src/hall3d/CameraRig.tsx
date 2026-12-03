import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PerspectiveCamera } from 'three'
import type { Camera } from 'three'
import { damp, fovFor, framePose, glideProgress, lerpPose, parallax, wideFor } from './camera'
import type { Pose } from './camera'
import { targetKey } from './targets'
import type { HallTarget } from './targets'

function place(camera: Camera, pose: Pose, yaw: number, pitch: number) {
  camera.position.set(...pose.position)
  camera.lookAt(...pose.target)
  camera.rotateY(yaw)
  camera.rotateX(pitch)
}

function fit(camera: Camera, aspect: number) {
  if (!(camera instanceof PerspectiveCamera)) return
  camera.fov = fovFor(aspect)
  camera.updateProjectionMatrix()
}

interface CameraRigProps {
  focused: HallTarget | null
  reduced: boolean
}

/** Glides between the wide view and a framed target; first pose and reduced motion are instant cuts. */
export default function CameraRig({ focused, reduced }: CameraRigProps) {
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  const aspect = useThree((s) => s.size.width / s.size.height)
  const [framed, setFramed] = useState(focused)
  if ((focused && targetKey(focused)) !== (framed && targetKey(framed))) setFramed(focused)
  const goal = useMemo(() => (framed ? framePose(framed) : wideFor(aspect)), [framed, aspect])
  const current = useRef<Pose | null>(null)
  const glide = useRef<{ from: Pose; start: number } | null>(null)
  const look = useRef({ yaw: 0, pitch: 0 })

  useLayoutEffect(() => {
    fit(camera, aspect)
    invalidate()
  }, [aspect, camera, invalidate])

  useLayoutEffect(() => {
    if (!current.current || reduced) {
      current.current = goal
      glide.current = null
      place(camera, goal, 0, 0)
      invalidate()
      return
    }
    glide.current = { from: current.current, start: performance.now() }
    invalidate()
  }, [goal, reduced, camera, invalidate])

  useFrame(({ pointer }, dt) => {
    const g = glide.current
    if (g) {
      const t = glideProgress(performance.now() - g.start)
      current.current = lerpPose(g.from, goal, t)
      if (t >= 1) glide.current = null
    }
    if (!current.current || reduced) return
    const aim = parallax(pointer)
    const step = Math.min(dt, 0.1)
    look.current.yaw = damp(look.current.yaw, aim.yaw, 3, step)
    look.current.pitch = damp(look.current.pitch, aim.pitch, 3, step)
    place(camera, current.current, look.current.yaw, look.current.pitch)
  })

  return null
}
