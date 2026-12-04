import { useTexture } from '@react-three/drei'
import { Component, Suspense, useEffect, useMemo } from 'react'
import type { ReactNode } from 'react'
import { DoubleSide, RepeatWrapping, SRGBColorSpace } from 'three'
import type { RoomId } from '../../shared/types'
import { useManifest } from '../models/manifest'
import type { ModelEntry } from '../models/manifest'
import SlotModel from '../models/SlotModel'
import { HALL_CENTRE, PEDESTAL_POSITIONS, WING_POSITIONS } from '../targets'
import type { Vec3 } from '../targets'
import { AMBER_DEEP, FUTURE } from './kit'
import { BenchStandIn, ColumnStandIn, RopeStandIn } from './standins'
import { faceCentre } from './util'

export const WALL_RADIUS = 8.5
export const CEILING = 6.4
const FRONT_Z = 16
const WALL_ARC = (110 * Math.PI) / 180
const SIDE_X = WALL_RADIUS * Math.sin(WALL_ARC)
const SIDE_Z = HALL_CENTRE[2] - WALL_RADIUS * Math.cos(WALL_ARC)
const BACK_Z = HALL_CENTRE[2] - WALL_RADIUS
/** Warm travertine: bridges the deep-blue gallery walls and the night sky instead of glaring white. */
const WALL_COLOR = '#a99b84'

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
  return <meshStandardMaterial map={tiled} color="#8e877c" roughness={roughness} metalness={0.05} />
}

function Floor({ glossy }: { glossy: boolean }) {
  const entry = useManifest().get('texture:floor')
  const roughness = glossy ? 0.25 : 0.6
  const plain = <meshStandardMaterial color="#6f6a62" roughness={roughness} metalness={0.05} />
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

const BASE_H = 0.9
const GLASS = '#cfe6f5'

/** Low stone base and tall glass all round, so the bright room opens onto space. */
function Walls() {
  const sideLength = FRONT_Z - SIDE_Z
  const glass = (
    <meshPhysicalMaterial
      color={GLASS}
      transparent
      opacity={0.07}
      roughness={0.05}
      metalness={0.1}
      side={DoubleSide}
      depthWrite={false}
    />
  )
  const stone = <meshStandardMaterial color={WALL_COLOR} roughness={0.8} side={DoubleSide} />
  const arc = (h: number, r = WALL_RADIUS) => (
    <cylinderGeometry args={[r, r, h, 64, 1, true, Math.PI - WALL_ARC, 2 * WALL_ARC]} />
  )

  return (
    <>
      <mesh position={[CX, BASE_H / 2, CZ]}>
        {arc(BASE_H)}
        {stone}
      </mesh>
      <mesh position={[CX, (BASE_H + CEILING) / 2, CZ]}>
        {arc(CEILING - BASE_H)}
        {glass}
      </mesh>
      <mesh position={[CX, BASE_H + 0.02, CZ]}>
        {arc(0.04, WALL_RADIUS - 0.02)}
        <meshBasicMaterial color={FUTURE} toneMapped={false} side={DoubleSide} />
      </mesh>
      <mesh position={[CX, CEILING, CZ]}>
        {arc(0.35, WALL_RADIUS - 0.05)}
        {stone}
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * SIDE_X, 0, SIDE_Z + sideLength / 2]} rotation={[0, (-s * Math.PI) / 2, 0]}>
          <mesh position={[0, BASE_H / 2, 0]}>
            <planeGeometry args={[sideLength, BASE_H]} />
            {stone}
          </mesh>
          <mesh position={[0, (BASE_H + CEILING) / 2, 0]}>
            <planeGeometry args={[sideLength, CEILING - BASE_H]} />
            {glass}
          </mesh>
          <mesh position={[0, BASE_H + 0.02, 0.01]}>
            <planeGeometry args={[sideLength, 0.04]} />
            <meshBasicMaterial color={FUTURE} toneMapped={false} side={DoubleSide} />
          </mesh>
        </group>
      ))}
    </>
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
  quality: 'high' | 'low'
}

/** Static hall shell: floor, glass rotunda, columns, benches, ropes. */
export default function Architecture({ pedestals, quality }: ArchitectureProps) {
  return (
    <>
      <Floor glossy={quality === 'high'} />
      <Inlay />
      <Walls />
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
