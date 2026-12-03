import { Edges } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import type { ReactNode } from 'react'
import type { DefiId } from '../defis/registry'

type Vec3 = [number, number, number]

const LINE = '#6f8fc4'
const LINE_HOT = '#ffe9a8'
const FILL = '#16213a'
const GLOW = '#ffcf6b'

interface PartProps {
  position: Vec3
  size: Vec3
  hot: boolean
  screen?: boolean
}

function Part({ position, size, hot, screen = false }: PartProps) {
  return (
    <mesh position={position}>
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={screen ? '#0f3b46' : FILL}
        emissive={hot ? GLOW : screen ? '#2aa6b8' : '#000000'}
        emissiveIntensity={hot ? 0.35 : screen ? 0.5 : 0}
        roughness={0.9}
      />
      <Edges color={hot ? LINE_HOT : LINE} threshold={15} />
    </mesh>
  )
}

interface ObjectProps {
  hot: boolean
}

function Archway({ hot }: ObjectProps) {
  return (
    <>
      <Part hot={hot} position={[-1.1, 1.6, 0]} size={[0.5, 3.2, 0.5]} />
      <Part hot={hot} position={[1.1, 1.6, 0]} size={[0.5, 3.2, 0.5]} />
      <Part hot={hot} position={[0, 3.45, 0]} size={[2.7, 0.5, 0.5]} />
      <Part hot={hot} position={[0, 1.5, -0.2]} size={[1.7, 3, 0.05]} screen />
    </>
  )
}

function GuardBooth({ hot }: ObjectProps) {
  return (
    <>
      <Part hot={hot} position={[0, 1.1, 0]} size={[1.8, 2.2, 1.4]} />
      <Part hot={hot} position={[0, 2.3, 0]} size={[2.1, 0.15, 1.7]} />
      <Part hot={hot} position={[0, 1.5, 0.72]} size={[0.9, 0.6, 0.05]} screen />
    </>
  )
}

function Terminal({ hot }: ObjectProps) {
  return (
    <>
      <Part hot={hot} position={[0, 0.4, 0]} size={[1.4, 0.8, 1]} />
      <Part hot={hot} position={[0, 1.2, 0]} size={[0.9, 0.8, 0.8]} />
      <Part hot={hot} position={[0, 1.25, 0.41]} size={[0.65, 0.5, 0.05]} screen />
      <Part hot={hot} position={[0, 0.83, 0.65]} size={[0.8, 0.06, 0.3]} />
    </>
  )
}

function Desk({ hot }: ObjectProps) {
  return (
    <>
      <Part hot={hot} position={[0, 0.8, 0]} size={[2.2, 0.1, 1]} />
      {([-1, 1] as const).flatMap((sx) =>
        ([-1, 1] as const).map((sz) => (
          <Part key={`${sx}${sz}`} hot={hot} position={[sx * 1, 0.4, sz * 0.4]} size={[0.1, 0.8, 0.1]} />
        )),
      )}
      <Part hot={hot} position={[0, 0.97, 0]} size={[0.5, 0.2, 0.4]} />
      <Part hot={hot} position={[0, 1.25, -0.15]} size={[0.3, 0.4, 0.02]} />
    </>
  )
}

function Panel({ hot, children }: ObjectProps & { children: ReactNode }) {
  return (
    <>
      <Part hot={hot} position={[0, 0, 0]} size={[2.4, 1.4, 0.1]} />
      {children}
    </>
  )
}

function Scoreboard({ hot }: ObjectProps) {
  return (
    <Panel hot={hot}>
      {[0.4, 0, -0.4].map((y, i) => (
        <Part key={y} hot={hot} position={[-0.2 - i * 0.1, y, 0.08]} size={[1.6 - i * 0.3, 0.15, 0.05]} />
      ))}
    </Panel>
  )
}

function VisitorsWall({ hot }: ObjectProps) {
  const cells = [-0.7, 0, 0.7].flatMap((x) => [0.3, -0.3].map((y) => [x, y] as const))
  return (
    <Panel hot={hot}>
      {cells.map(([x, y]) => (
        <Part key={`${x}${y}`} hot={hot} position={[x, y, 0.08]} size={[0.5, 0.4, 0.05]} />
      ))}
    </Panel>
  )
}

const OBJECTS: Record<DefiId, { position: Vec3; Component: (p: ObjectProps) => ReactNode }> = {
  musee: { position: [0, 0, -4.6], Component: Archway },
  guard: { position: [-4.2, 0, -1.5], Component: GuardBooth },
  terminal: { position: [4.2, 0, -1.5], Component: Terminal },
  docagent: { position: [0, 0, 1], Component: Desk },
  halloffame: { position: [4.6, 2.6, -4.85], Component: Scoreboard },
  visitors: { position: [-4.6, 2.6, -4.85], Component: VisitorsWall },
}

function isObjectId(id: string): id is keyof typeof OBJECTS {
  return id in OBJECTS
}

interface HallObjectProps {
  id: keyof typeof OBJECTS
  hot: boolean
  onHover: (id: string | null) => void
  onSelect: (id: string) => void
}

function HallObject({ id, hot, onHover, onSelect }: HallObjectProps) {
  const { position, Component } = OBJECTS[id]
  return (
    <group
      position={position}
      onPointerOver={(e) => {
        e.stopPropagation()
        onHover(id)
      }}
      onPointerOut={() => onHover(null)}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(id)
      }}
    >
      <Component hot={hot} />
    </group>
  )
}

function Drift() {
  useFrame(({ camera, clock }) => {
    camera.position.x = Math.sin(clock.elapsedTime * 0.15) * 0.6
    camera.lookAt(0, 1.5, -2)
  })
  return null
}

interface HallSceneProps {
  ids: string[]
  active: string | null
  drift: boolean
  onHover: (id: string | null) => void
  onSelect: (id: string) => void
}

export default function HallScene({ ids, active, drift, onHover, onSelect }: HallSceneProps) {
  return (
    <>
      <color attach="background" args={['#0b1226']} />
      <fog attach="fog" args={['#0b1226', 9, 18]} />
      <ambientLight intensity={0.9} color="#7f97c9" />
      <pointLight position={[0, 4.2, 1]} intensity={25} color="#9db4e8" />
      <pointLight position={[0, 2, -3]} intensity={10} color={GLOW} />
      <mesh position={[0, 2.5, 0]}>
        <boxGeometry args={[14, 5, 12]} />
        <meshStandardMaterial color="#111a30" side={1} roughness={1} />
        <Edges color="#3b4f7a" threshold={15} />
      </mesh>
      <gridHelper args={[14, 14, '#2e4170', '#1d2a4a']} position={[0, 0.01, 0]} />
      {ids.filter(isObjectId).map((id) => (
        <HallObject key={id} id={id} hot={active === id} onHover={onHover} onSelect={onSelect} />
      ))}
      {drift && <Drift />}
    </>
  )
}
