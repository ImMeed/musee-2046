import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimationClip, AnimationMixer, Mesh, MeshStandardMaterial, Object3D } from 'three'
import type { Group } from 'three'
import { visorColor, visorFlicker } from '../../shared/guardMood'
import type { GuardMood } from '../../shared/guardMood'
import { damp } from '../camera'
import type { ModelEntry } from '../models/manifest'
import SlotModel from '../models/SlotModel'
import { AMBER, AMBER_DEEP, Glow, MONO, NIGHT } from './kit'
import { SentinelStandIn } from './standins'
import { hash, useCanvasTexture, useHotLevel } from './util'

export const PLINTH_H = 0.45
const PLINTH_R = 1.05
/** The statue is cast at ~5 m; shown at this scale it stays imposing without dwarfing the wings. */
const STATUE_SCALE = 0.62
const VISOR_BASE = 1.6
const VISOR_NAME = /visor|eye|screen/i

interface Loaded {
  mixer: AnimationMixer
  clips: AnimationClip[]
  entry: ModelEntry
  visors: MeshStandardMaterial[]
}

function findVisors(scene: Object3D) {
  const found: MeshStandardMaterial[] = []
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return
    const materials: unknown[] = Array.isArray(node.material) ? node.material : [node.material]
    for (const m of materials) {
      if (m instanceof MeshStandardMaterial && (VISOR_NAME.test(node.name) || VISOR_NAME.test(m.name))) found.push(m)
    }
  })
  return found
}

function drawLabel(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = NIGHT
  ctx.fillRect(0, 0, w, h)
  ctx.font = `bold ${Math.round(h * 0.5)}px ${MONO}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(h * 0.15)}px`
  ctx.fillStyle = AMBER
  ctx.fillText('GARDIEN · 2046', w / 2, h / 2)
}

function Plinth() {
  const label = useCanvasTexture(drawLabel, 512, 80)
  const apothem = PLINTH_R * Math.cos(Math.PI / 8)
  return (
    <>
      <mesh position={[0, PLINTH_H / 2, 0]} rotation={[0, Math.PI / 8, 0]}>
        <cylinderGeometry args={[PLINTH_R, PLINTH_R + 0.08, PLINTH_H, 8]} />
        <meshPhysicalMaterial color="#2a2c31" roughness={0.18} metalness={0.1} clearcoat={0.8} clearcoatRoughness={0.15} />
      </mesh>
      <mesh position={[0, PLINTH_H + 0.01, 0]} rotation={[0, Math.PI / 8, 0]}>
        <cylinderGeometry args={[PLINTH_R - 0.05, PLINTH_R - 0.05, 0.02, 8]} />
        <Glow color={AMBER_DEEP} base={0.4} />
      </mesh>
      <mesh position={[0, PLINTH_H / 2, apothem + 0.02]}>
        <planeGeometry args={[0.74, 0.116]} />
        <Glow color={AMBER} base={1} map={label} />
      </mesh>
    </>
  )
}

interface SentinelProps {
  mood: GuardMood
  hot: boolean
  reduced: boolean
}

/** The giant guard at the centre: idle/talk clips, visor tinted by the guard's mood, sweep and head tracking unless reduced. */
export default function Sentinel({ mood, hot, reduced }: SentinelProps) {
  const body = useRef<Group>(null)
  const head = useRef<Group>(null)
  const scanner = useRef<Group>(null)
  const visor = useRef<MeshStandardMaterial>(null)
  const [model, setModel] = useState<Loaded | null>(null)
  const invalidate = useThree((s) => s.invalidate)
  const noop = useCallback(() => {}, [])
  const level = useHotLevel(hot, reduced, noop)
  const talking = mood === 'speaking'
  const aim = useMemo(() => new Object3D(), [])

  const onLoad = useCallback((scene: Object3D, clips: AnimationClip[], entry: ModelEntry) => {
    setModel({ mixer: new AnimationMixer(scene), clips, entry, visors: findVisors(scene) })
  }, [])

  const paint = useCallback(
    (t: number) => {
      let k = 1
      if (!reduced) {
        if (mood === 'thinking') k = 0.55 + 0.45 * Math.sin(t * 5)
        else if (mood === 'speaking') k = 0.8 + 0.2 * Math.sin(t * 13)
        else if (visorFlicker(mood)) k = hash(Math.floor(t * 12)) > 0.35 ? 1 : 0.2
      }
      const intensity = VISOR_BASE * level.current * k
      for (const m of [visor.current, ...(model?.visors ?? [])]) {
        if (!m) continue
        m.emissive.set(visorColor(mood))
        m.emissiveIntensity = intensity
      }
    },
    [mood, reduced, model, level],
  )

  useEffect(() => {
    if (!model) return
    const { mixer } = model
    return () => {
      mixer.stopAllAction()
    }
  }, [model])

  useEffect(() => {
    if (!model) return
    const { mixer, clips, entry } = model
    const name = talking ? (entry.animations?.talk ?? entry.animations?.idle) : entry.animations?.idle
    const clip = name ? AnimationClip.findByName(clips, name) : undefined
    if (reduced || !clip) {
      mixer.stopAllAction()
      return
    }
    const action = mixer.clipAction(clip)
    action.reset().fadeIn(0.3).play()
    return () => {
      action.fadeOut(0.3)
    }
  }, [model, talking, reduced])

  useEffect(() => {
    if (!reduced) return
    if (scanner.current) scanner.current.rotation.set(0, 0, 0)
    if (head.current) head.current.rotation.set(0, 0, 0)
    if (body.current) body.current.position.y = 0
    paint(0)
    invalidate()
  }, [reduced, paint, hot, invalidate])

  useFrame(({ clock, pointer }, dt) => {
    if (reduced) return
    const t = clock.elapsedTime
    const step = Math.min(dt, 0.1)
    paint(t)
    model?.mixer.update(step)
    if (scanner.current) scanner.current.rotation.y = Math.sin(t * 0.9) * 0.85
    if (head.current) {
      head.current.rotation.y = damp(head.current.rotation.y, pointer.x * 0.5, 4, step)
      head.current.rotation.x = damp(head.current.rotation.x, -pointer.y * 0.15, 4, step)
    }
    if (body.current) body.current.position.y = Math.sin(t * 1.4) * 0.03
  })

  return (
    <>
      <Plinth />
      <primitive object={aim} position={[0, PLINTH_H + 2, 0]} />
      <spotLight position={[1.5, 7.5, 4.5]} target={aim} angle={0.42} penumbra={0.8} intensity={60} distance={14} decay={1.5} color="#ffe9cc" />
      <group position={[0, PLINTH_H, 0]} scale={STATUE_SCALE}>
        <SlotModel
          slot="sentinel"
          onLoad={onLoad}
          fallback={<SentinelStandIn body={body} head={head} scanner={scanner} visor={visor} />}
        />
      </group>
    </>
  )
}
