import { useTexture } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { Component, Suspense, useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Object3D,
  RepeatWrapping,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
} from 'three'
import type { Points } from 'three'
import type { RoomId } from '../../shared/types'
import { useManifest } from '../models/manifest'
import type { ModelEntry } from '../models/manifest'
import SlotModel from '../models/SlotModel'
import { HALL_CENTRE, PEDESTAL_POSITIONS, WING_POSITIONS } from '../targets'
import type { Vec3 } from '../targets'
import { AMBER, AMBER_DEEP, BONE, BONE_DIM, FUTURE, Glow, MONO, NIGHT, NIGHT_2, NIGHT_3 } from './kit'
import { BenchStandIn, ColumnStandIn, RopeStandIn } from './standins'
import { faceCentre, hash, useCanvasTexture } from './util'

export const WALL_RADIUS = 8.5
export const CEILING = 6.4
const PYRAMID_HALF = 3.6
const PYRAMID_H = 3.2
const FRONT_Z = 16
const WALL_ARC = (110 * Math.PI) / 180
const SIDE_X = WALL_RADIUS * Math.sin(WALL_ARC)
const SIDE_Z = HALL_CENTRE[2] - WALL_RADIUS * Math.cos(WALL_ARC)
const BACK_Z = HALL_CENTRE[2] - WALL_RADIUS
const WALL_COLOR = '#0f1626'

const [CX, , CZ] = HALL_CENTRE

function ring(radius: number, angle: number): Vec3 {
  return [CX + radius * Math.sin(angle), 0, CZ - radius * Math.cos(angle)]
}

const angleOf = (p: Vec3) => Math.atan2(p[0] - CX, -(p[2] - CZ))

/* ---------- shell ---------- */

class TextureBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

const FLOOR_W = SIDE_X * 2
const FLOOR_D = FRONT_Z - BACK_Z

function MarbleMaterial({ entry, roughness }: { entry: ModelEntry; roughness: number }) {
  const loaded = useTexture(entry.file.startsWith('/') ? entry.file : `/models/${entry.file}`)
  const tiled = useMemo(() => {
    const t = loaded.clone()
    t.wrapS = RepeatWrapping
    t.wrapT = RepeatWrapping
    t.colorSpace = SRGBColorSpace
    t.repeat.set(FLOOR_W / entry.scale, FLOOR_D / entry.scale)
    t.needsUpdate = true
    return t
  }, [loaded, entry.scale])
  useEffect(() => () => tiled.dispose(), [tiled])
  return <meshStandardMaterial map={tiled} color={BONE_DIM} roughness={roughness} metalness={0.1} />
}

function Floor({ glossy }: { glossy: boolean }) {
  const entry = useManifest().get('texture:floor')
  const roughness = glossy ? 0.25 : 0.6
  const plain = <meshStandardMaterial color={NIGHT_2} roughness={roughness} metalness={0.15} />
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, (FRONT_Z + BACK_Z) / 2]}>
      <planeGeometry args={[FLOOR_W, FLOOR_D]} />
      {entry ? (
        <TextureBoundary key={entry.file} fallback={plain}>
          <Suspense fallback={plain}>
            <MarbleMaterial entry={entry} roughness={roughness} />
          </Suspense>
        </TextureBoundary>
      ) : (
        plain
      )}
    </mesh>
  )
}

function Inlay() {
  const spokes = Object.values(PEDESTAL_POSITIONS).map(angleOf)
  return (
    <group position={[CX, 0.003, CZ]}>
      {[2.2, 4.4].map((r) => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[r, r + 0.04, 64]} />
          <meshBasicMaterial color={AMBER_DEEP} transparent opacity={0.35} />
        </mesh>
      ))}
      {spokes.map((a) => (
        <mesh key={a} rotation={[-Math.PI / 2, 0, -a]} position={[3.3 * Math.sin(a), 0, -3.3 * Math.cos(a)]}>
          <planeGeometry args={[0.04, 2.2]} />
          <meshBasicMaterial color={AMBER_DEEP} transparent opacity={0.3} />
        </mesh>
      ))}
    </group>
  )
}

function Walls() {
  const ceiling = useMemo(() => {
    const outer = new Shape()
    outer.moveTo(-SIDE_X, BACK_Z)
    outer.lineTo(SIDE_X, BACK_Z)
    outer.lineTo(SIDE_X, FRONT_Z)
    outer.lineTo(-SIDE_X, FRONT_Z)
    outer.closePath()
    const hole = new Shape()
    hole.moveTo(CX - PYRAMID_HALF, CZ - PYRAMID_HALF)
    hole.lineTo(CX - PYRAMID_HALF, CZ + PYRAMID_HALF)
    hole.lineTo(CX + PYRAMID_HALF, CZ + PYRAMID_HALF)
    hole.lineTo(CX + PYRAMID_HALF, CZ - PYRAMID_HALF)
    hole.closePath()
    outer.holes.push(hole)
    return new ShapeGeometry(outer)
  }, [])
  useEffect(() => () => ceiling.dispose(), [ceiling])
  const sideLength = FRONT_Z - SIDE_Z

  return (
    <>
      <mesh position={[CX, CEILING / 2, CZ]}>
        <cylinderGeometry args={[WALL_RADIUS, WALL_RADIUS, CEILING, 48, 1, true, Math.PI - WALL_ARC, 2 * WALL_ARC]} />
        <meshStandardMaterial color={WALL_COLOR} roughness={0.95} side={BackSide} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * SIDE_X, CEILING / 2, SIDE_Z + sideLength / 2]} rotation={[0, (-s * Math.PI) / 2, 0]}>
          <planeGeometry args={[sideLength, CEILING]} />
          <meshStandardMaterial color={WALL_COLOR} roughness={0.95} side={DoubleSide} />
        </mesh>
      ))}
      <mesh geometry={ceiling} position={[0, CEILING, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <meshStandardMaterial color={WALL_COLOR} roughness={0.95} side={DoubleSide} />
      </mesh>
    </>
  )
}

function drawBeamFade(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(1, '#262626')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

function drawPool(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(1, '#000000')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

/** Glass pyramid over the centre and the cool beam it lets in. */
function Pyramid() {
  const target = useMemo(() => new Object3D(), [])
  const fade = useCanvasTexture(drawBeamFade, 4, 64)
  const pool = useCanvasTexture(drawPool, 128, 128)
  const radius = PYRAMID_HALF * Math.SQRT2
  const top = CEILING + PYRAMID_H

  return (
    <>
      <group position={[CX, CEILING + PYRAMID_H / 2, CZ]} rotation={[0, Math.PI / 4, 0]}>
        <mesh>
          <coneGeometry args={[radius, PYRAMID_H, 4, 1, true]} />
          <meshPhysicalMaterial
            color={FUTURE}
            emissive={FUTURE}
            emissiveIntensity={0.12}
            transparent
            opacity={0.16}
            roughness={0.08}
            metalness={0.3}
            clearcoat={1}
            side={DoubleSide}
            depthWrite={false}
          />
        </mesh>
        <mesh>
          <coneGeometry args={[radius * 0.999, PYRAMID_H, 4, 5, true]} />
          <meshBasicMaterial color={BONE_DIM} wireframe transparent opacity={0.3} />
        </mesh>
      </group>
      <primitive object={target} position={HALL_CENTRE} />
      <spotLight
        position={[CX, top, CZ]}
        target={target}
        color={FUTURE}
        intensity={140}
        angle={0.42}
        penumbra={0.7}
        decay={2}
      />
      <mesh position={[CX, top / 2, CZ]}>
        <coneGeometry args={[2.8, top, 32, 1, true]} />
        <meshBasicMaterial
          color={FUTURE}
          alphaMap={fade}
          transparent
          opacity={0.06}
          blending={AdditiveBlending}
          depthWrite={false}
          side={DoubleSide}
        />
      </mesh>
      <mesh position={[CX, 0.005, CZ]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[6.4, 6.4]} />
        <meshBasicMaterial color={FUTURE} alphaMap={pool} transparent opacity={0.22} blending={AdditiveBlending} depthWrite={false} />
      </mesh>
    </>
  )
}

const DUST = 240
const DUST_RADIUS = 2.6

/** Specks drifting up through the beam. */
function Dust() {
  const { geometry, base } = useMemo(() => {
    const positions = new Float32Array(DUST * 3)
    const base: number[] = []
    for (let i = 0; i < DUST; i++) {
      const r = DUST_RADIUS * Math.sqrt(hash(i + 7))
      const a = hash(i + 501) * Math.PI * 2
      base.push(CX + r * Math.cos(a), CZ + r * Math.sin(a))
      positions.set([base[i * 2], hash(i + 903) * CEILING, base[i * 2 + 1]], i * 3)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(positions, 3))
    return { geometry, base }
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const points = useRef<Points>(null)

  useFrame(({ clock }, dt) => {
    if (!points.current) return
    const step = Math.min(dt, 0.1)
    const t = clock.elapsedTime
    const pos = points.current.geometry.attributes.position as BufferAttribute
    for (let i = 0; i < DUST; i++) {
      let y = pos.getY(i) + (0.04 + hash(i) * 0.08) * step
      if (y > CEILING) y = 0.1
      pos.setXYZ(i, base[i * 2] + Math.sin(t * 0.3 + i) * 0.15, y, base[i * 2 + 1] + Math.cos(t * 0.23 + i) * 0.15)
    }
    pos.needsUpdate = true
  })

  return (
    <points ref={points} geometry={geometry}>
      <pointsMaterial color={BONE} size={0.035} transparent opacity={0.55} depthWrite={false} blending={AdditiveBlending} />
    </points>
  )
}

/* ---------- dressing ---------- */

const wingAngles = Object.values(WING_POSITIONS).map(angleOf)
const COLUMN_ANGLES = [
  wingAngles[0] - (wingAngles[1] - wingAngles[0]) / 2,
  ...wingAngles.slice(1).map((a, i) => (a + wingAngles[i]) / 2),
  wingAngles[wingAngles.length - 1] + (wingAngles[1] - wingAngles[0]) / 2,
]
const COLUMNS = COLUMN_ANGLES.map((a) => ring(WALL_RADIUS - 0.45, a))
const BENCHES: { at: Vec3; turn: number }[] = [
  { at: [-2.7, 0, 0.6], turn: 0.3 },
  { at: [2.7, 0, 0.6], turn: -0.3 },
]
const ROPE_INSET = 0.75

function ropeAt(room: RoomId): Vec3 {
  return ring(Math.hypot(PEDESTAL_POSITIONS[room][0] - CX, PEDESTAL_POSITIONS[room][2] - CZ) - ROPE_INSET, angleOf(PEDESTAL_POSITIONS[room]))
}

interface ArchitectureProps {
  /** Rooms whose pedestal is shown, each gets a rope in front. */
  pedestals: RoomId[]
  reduced: boolean
  quality: 'high' | 'low'
}

/** Static hall shell: floor, rotunda, pyramid and beam, columns, benches, ropes, dust. */
export default function Architecture({ pedestals, reduced, quality }: ArchitectureProps) {
  return (
    <>
      <Floor glossy={quality === 'high'} />
      <Inlay />
      <Walls />
      <Pyramid />
      {!reduced && quality === 'high' && <Dust />}
      {COLUMNS.map((at) => (
        <group key={at.join()} position={at} rotation={faceCentre(at)}>
          <SlotModel slot="prop:column" fallback={<ColumnStandIn height={CEILING} />} />
        </group>
      ))}
      {BENCHES.map(({ at, turn }) => (
        <group key={at.join()} position={at} rotation={[0, turn, 0]}>
          <SlotModel slot="prop:bench" fallback={<BenchStandIn />} />
        </group>
      ))}
      {pedestals.map((room) => {
        const at = ropeAt(room)
        return (
          <group key={room} position={at} rotation={faceCentre(at)}>
            <SlotModel slot="prop:rope" fallback={<RopeStandIn />} />
          </group>
        )
      })}
    </>
  )
}

/* ---------- wings ---------- */

const TITLES: Record<RoomId, string> = {
  sante: 'SANTÉ',
  espace: 'ESPACE',
  numerique: 'NUMÉRIQUE',
  climat: 'CLIMAT',
  societe: 'SOCIÉTÉ',
}

const OPEN_W = 1.7
const ARCH_H = 3.8
const PILLAR = 0.4
/** The arch stands this far behind its wing position (towards the wall), clear of the défi props. */
const ARCH_Z = -0.5

function drawArchLight(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, AMBER_DEEP)
  g.addColorStop(0.55, AMBER)
  g.addColorStop(1, BONE)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

function drawSpill(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createRadialGradient(w / 2, 0, 0, w / 2, 0, h)
  g.addColorStop(0, AMBER)
  g.addColorStop(1, '#000000')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

function titleDrawer(title: string) {
  return (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = NIGHT_2
    ctx.fillRect(0, 0, w, h)
    ctx.font = `bold ${Math.round(h * 0.52)}px ${MONO}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(h * 0.12)}px`
    ctx.fillStyle = NIGHT
    ctx.fillText(title, w / 2 - 2, h / 2 - 2)
    ctx.fillStyle = BONE_DIM
    ctx.fillText(title, w / 2, h / 2)
  }
}

/** A wing's portal: pillars, lintel with the carved room title, warm light from the rooms beyond. Origin = wing position, +z faces the centre. */
export function Wing({ room }: { room: RoomId }) {
  const draw = useMemo(() => titleDrawer(TITLES[room]), [room])
  const title = useCanvasTexture(draw, 512, 80)
  const glow = useCanvasTexture(drawArchLight, 4, 128)
  const spill = useCanvasTexture(drawSpill, 64, 64)
  const pillarX = OPEN_W / 2 + PILLAR / 2

  return (
    <group position={[0, 0, ARCH_Z]}>
      {[-pillarX, pillarX].map((x) => (
        <mesh key={x} position={[x, ARCH_H / 2, 0]}>
          <boxGeometry args={[PILLAR, ARCH_H, 0.6]} />
          <meshStandardMaterial color={NIGHT_3} roughness={0.8} flatShading />
        </mesh>
      ))}
      <mesh position={[0, ARCH_H + 0.3, 0]}>
        <boxGeometry args={[OPEN_W + 2 * PILLAR + 0.3, 0.6, 0.7]} />
        <meshStandardMaterial color={NIGHT_3} roughness={0.8} flatShading />
      </mesh>
      <mesh position={[0, ARCH_H + 0.3, 0.352]}>
        <planeGeometry args={[OPEN_W + 2 * PILLAR, 0.42]} />
        <Glow color={BONE} base={0.9} map={title} />
      </mesh>
      <mesh position={[0, ARCH_H / 2, -0.32]}>
        <planeGeometry args={[OPEN_W, ARCH_H]} />
        <Glow color={AMBER} base={0.9} map={glow} />
      </mesh>
      <mesh position={[0, 0.006, 1.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[OPEN_W + 1, 2.4]} />
        <meshBasicMaterial map={spill} transparent opacity={0.35} blending={AdditiveBlending} depthWrite={false} />
      </mesh>
    </group>
  )
}
