import { useFrame, useThree } from '@react-three/fiber'
import type { ThreeElements, ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { BackSide, CanvasTexture, DoubleSide, Light, Mesh, MeshStandardMaterial, Object3D, SRGBColorSpace } from 'three'
import type { Group, InstancedMesh } from 'three'
import type { DefiId } from '../defis/registry'
import CameraRig from './CameraRig'
import type { HallTarget } from './targets'
import { ANCHORS, WIDE, damp } from './camera'
import type { Vec3 } from './camera'

// Same hex values as the @theme tokens in index.css.
const NIGHT = '#0a0f1c'
const NIGHT_2 = '#121a2c'
const NIGHT_3 = '#1c2740'
const BONE = '#ece8df'
const AMBER = '#ffb347'
const FUTURE = '#5ee6e0'

const SOLID = '#1a2336'
const HOT_LEVEL = 2.4
const GLOW_LAMBDA = 20

function Solid({ color = SOLID }: { color?: string }) {
  return <meshStandardMaterial color={color} roughness={0.85} metalness={0.05} flatShading />
}

/** Emissive surface whose brightness follows its object's light level. */
function Glow({ color, base, map }: { color: string; base: number; map?: CanvasTexture }) {
  return (
    <meshStandardMaterial
      color={NIGHT}
      emissive={map ? '#ffffff' : color}
      emissiveMap={map}
      emissiveIntensity={base}
      userData={{ glow: base }}
      roughness={0.6}
      side={DoubleSide}
    />
  )
}

/** The object's own practical light. */
function Practical({ base, ...props }: { base: number } & ThreeElements['pointLight']) {
  return <pointLight {...props} intensity={base} decay={2} userData={{ glow: base }} />
}

function applyGlow(root: Object3D, level: number) {
  root.traverse((node) => {
    const base: unknown = node.userData.glow
    if (node instanceof Light && typeof base === 'number') node.intensity = base * level
    if (node instanceof Mesh && node.material instanceof MeshStandardMaterial) {
      const glow: unknown = node.material.userData.glow
      if (typeof glow === 'number') node.material.emissiveIntensity = glow * level
    }
  })
}

function useCanvasTexture(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number) {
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

const MONO = '"JetBrains Mono", Consolas, monospace'

function drawCrt(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#1a1308'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = AMBER
  ctx.font = `16px ${MONO}`
  const lines = ['> curl musee-2046', '', 'MUSÉE 2046 · TERMINAL', 'salles ......... 6', 'souvenirs ... 23 %', '', '> _']
  lines.forEach((line, i) => ctx.fillText(line, 14, 28 + i * 22))
  ctx.fillStyle = 'rgb(10 15 28 / 0.45)'
  for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1)
}

function drawScoreboard(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = NIGHT
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = AMBER
  ctx.font = `bold 40px ${MONO}`
  ctx.fillText('PANTHÉON', 28, 56)
  ctx.font = `bold 30px ${MONO}`
  ;['01 ······· 2046', '02 ······· 2041', '03 ······· 2033'].forEach((row, i) => ctx.fillText(row, 28, 120 + i * 44))
  ctx.fillStyle = NIGHT
  for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, h)
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1)
}

/** Rotation about Y that turns an object at `anchor` towards the doorway camera. */
function faceDoorway(anchor: Vec3): Vec3 {
  return [0, Math.atan2(WIDE.position[0] - anchor[0], WIDE.position[2] - anchor[2]), 0]
}

function Archway() {
  return (
    <>
      <mesh position={[-1.25, 1.7, 0]}>
        <boxGeometry args={[0.5, 3.4, 0.6]} />
        <Solid />
      </mesh>
      <mesh position={[1.25, 1.7, 0]}>
        <boxGeometry args={[0.5, 3.4, 0.6]} />
        <Solid />
      </mesh>
      <mesh position={[0, 3.65, 0]}>
        <boxGeometry args={[3, 0.5, 0.6]} />
        <Solid />
      </mesh>
      <mesh position={[0, 1.7, -0.2]}>
        <planeGeometry args={[2, 3.4]} />
        <Glow color={AMBER} base={0.9} />
      </mesh>
      <mesh position={[0, 0.005, 0.9]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2, 1.2]} />
        <Glow color={AMBER} base={0.08} />
      </mesh>
      <Practical base={9} color={AMBER} position={[0, 1.6, 0.9]} distance={9} />
    </>
  )
}

function GuardBooth() {
  return (
    <>
      <mesh position={[0, 1.1, 0]}>
        <boxGeometry args={[1.8, 2.2, 1.4]} />
        <Solid />
      </mesh>
      <mesh position={[0, 2.26, 0]}>
        <boxGeometry args={[2.1, 0.12, 1.7]} />
        <Solid color={NIGHT_3} />
      </mesh>
      <mesh position={[0, 1.6, 0.705]}>
        <planeGeometry args={[1.2, 0.7]} />
        <Glow color={AMBER} base={0.12} />
      </mesh>
      <mesh position={[0, 1.15, 0.85]}>
        <boxGeometry args={[1.9, 0.08, 0.4]} />
        <Solid color={NIGHT_3} />
      </mesh>
      <mesh position={[0.55, 1.21, 0.85]}>
        <cylinderGeometry args={[0.08, 0.09, 0.04, 10]} />
        <Solid />
      </mesh>
      <mesh position={[0.55, 1.4, 0.85]} rotation={[0.25, 0, 0]}>
        <boxGeometry args={[0.03, 0.36, 0.03]} />
        <Solid />
      </mesh>
      <mesh position={[0.55, 1.6, 0.92]}>
        <coneGeometry args={[0.13, 0.15, 10, 1, true]} />
        <Solid color={NIGHT_3} />
      </mesh>
      <mesh position={[0.55, 1.53, 0.92]}>
        <sphereGeometry args={[0.04, 8, 6]} />
        <Glow color={AMBER} base={2.5} />
      </mesh>
      <Practical base={3} color={AMBER} position={[0.55, 1.45, 1]} distance={3.5} />
    </>
  )
}

function Terminal() {
  const screen = useCanvasTexture(drawCrt, 256, 192)
  return (
    <>
      <mesh position={[0, 0.375, 0]}>
        <boxGeometry args={[1.4, 0.75, 0.9]} />
        <Solid />
      </mesh>
      <mesh position={[0, 1.1, 0]}>
        <boxGeometry args={[0.8, 0.7, 0.75]} />
        <Solid color={NIGHT_3} />
      </mesh>
      <mesh position={[0, 1.1, -0.45]}>
        <boxGeometry args={[0.6, 0.5, 0.4]} />
        <Solid color={NIGHT_3} />
      </mesh>
      <mesh position={[0, 1.12, 0.38]}>
        <planeGeometry args={[0.62, 0.46]} />
        <Glow color={AMBER} base={1.4} map={screen} />
      </mesh>
      <mesh position={[0, 0.78, 0.6]}>
        <boxGeometry args={[0.7, 0.05, 0.25]} />
        <Solid />
      </mesh>
      <Practical base={2.5} color={AMBER} position={[0, 1.12, 0.85]} distance={4} />
    </>
  )
}

function Desk() {
  return (
    <>
      <mesh position={[0, 0.78, 0]}>
        <boxGeometry args={[2, 0.08, 0.9]} />
        <Solid />
      </mesh>
      {[-0.92, 0.92].flatMap((x) =>
        [-0.38, 0.38].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.37, z]}>
            <boxGeometry args={[0.07, 0.74, 0.07]} />
            <Solid />
          </mesh>
        )),
      )}
      <group position={[-0.25, 0, 0]}>
        <mesh position={[0, 0.88, 0]}>
          <boxGeometry args={[0.5, 0.12, 0.38]} />
          <Solid color={NIGHT_3} />
        </mesh>
        <mesh position={[0, 0.96, 0.08]} rotation={[-0.35, 0, 0]}>
          <boxGeometry args={[0.46, 0.06, 0.2]} />
          <Solid />
        </mesh>
        <mesh position={[0, 1.02, -0.1]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.04, 0.04, 0.56, 8]} />
          <Solid color={NIGHT_3} />
        </mesh>
        <mesh position={[0, 1.2, -0.12]} rotation={[-0.15, 0, 0]}>
          <planeGeometry args={[0.32, 0.36]} />
          <meshStandardMaterial color={BONE} roughness={0.9} side={DoubleSide} />
        </mesh>
      </group>
      <group position={[0.55, 0, 0.05]}>
        <mesh position={[0, 0.835, 0]}>
          <cylinderGeometry args={[0.1, 0.11, 0.03, 10]} />
          <Solid color={NIGHT_3} />
        </mesh>
        <mesh position={[0, 0.98, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.3, 6]} />
          <Solid />
        </mesh>
        <mesh position={[0, 1.13, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.09, 0.09, 0.42, 12, 1, true, 0, Math.PI]} />
          <meshStandardMaterial
            color="#1f4d3a"
            emissive="#2f8a5f"
            emissiveIntensity={0.25}
            userData={{ glow: 0.25 }}
            roughness={0.4}
            side={DoubleSide}
          />
        </mesh>
        <mesh position={[0, 1.09, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.025, 0.025, 0.3, 8]} />
          <Glow color={AMBER} base={2} />
        </mesh>
        <Practical base={2.5} color={AMBER} position={[0, 1.02, 0.05]} distance={3} />
      </group>
    </>
  )
}

function WallPanel({ children }: { children: ReactNode }) {
  return (
    <>
      <mesh>
        <boxGeometry args={[2.6, 1.5, 0.12]} />
        <Solid color={NIGHT_2} />
      </mesh>
      {children}
    </>
  )
}

function Scoreboard() {
  const leds = useCanvasTexture(drawScoreboard, 512, 256)
  return (
    <WallPanel>
      <mesh position={[0, 0, 0.065]}>
        <planeGeometry args={[2.4, 1.3]} />
        <Glow color={AMBER} base={1.3} map={leds} />
      </mesh>
      <Practical base={2} color={AMBER} position={[0, 0, 0.8]} distance={3.5} />
    </WallPanel>
  )
}

const VISITORS = 72

/** Deterministic scatter so the wall looks the same on every load. */
function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

function VisitorsWall() {
  const dots = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = dots.current
    if (!mesh) return
    const dummy = new Object3D()
    for (let i = 0; i < VISITORS; i++) {
      dummy.position.set((hash(i) - 0.5) * 2.3, (hash(i + 101) - 0.5) * 1.25, 0.075)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }, [])
  return (
    <WallPanel>
      <instancedMesh ref={dots} args={[undefined, undefined, VISITORS]}>
        <boxGeometry args={[0.035, 0.035, 0.02]} />
        <Glow color={FUTURE} base={2.2} />
      </instancedMesh>
      <Practical base={1.6} color={FUTURE} position={[0, 0, 0.8]} distance={3.5} />
    </WallPanel>
  )
}

const OBJECTS: Record<DefiId, { Component: () => ReactNode; rotation: Vec3 }> = {
  musee: { Component: Archway, rotation: [0, 0, 0] },
  guard: { Component: GuardBooth, rotation: faceDoorway(ANCHORS.guard) },
  terminal: { Component: Terminal, rotation: faceDoorway(ANCHORS.terminal) },
  docagent: { Component: Desk, rotation: faceDoorway(ANCHORS.docagent) },
  halloffame: { Component: Scoreboard, rotation: [0, 0, 0] },
  visitors: { Component: VisitorsWall, rotation: [0, 0, 0] },
}

interface HallObjectProps {
  id: DefiId
  hot: boolean
  reduced: boolean
  onHover: (id: DefiId | null) => void
  onSelect: (id: DefiId) => void
}

function HallObject({ id, hot, reduced, onHover, onSelect }: HallObjectProps) {
  const { Component, rotation } = OBJECTS[id]
  const group = useRef<Group>(null)
  const level = useRef(1)
  const goal = hot ? HOT_LEVEL : 1
  const invalidate = useThree((s) => s.invalidate)

  useEffect(() => {
    if (!reduced || !group.current) return
    level.current = goal
    applyGlow(group.current, goal)
    invalidate()
  }, [reduced, goal, invalidate])

  useFrame((_, dt) => {
    if (reduced || !group.current || Math.abs(level.current - goal) < 1e-3) return
    level.current = damp(level.current, goal, GLOW_LAMBDA, Math.min(dt, 0.1))
    applyGlow(group.current, level.current)
  })

  return (
    <group
      ref={group}
      position={ANCHORS[id]}
      rotation={rotation}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation()
        onHover(id)
      }}
      onPointerOut={() => onHover(null)}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation()
        onSelect(id)
      }}
    >
      <Component />
    </group>
  )
}

interface HallSceneProps {
  ids: DefiId[]
  active: DefiId | null
  focused: DefiId | null
  reduced: boolean
  onHover: (id: DefiId | null) => void
  onSelect: (id: DefiId) => void
}

export default function HallScene({ ids, active, focused, reduced, onHover, onSelect }: HallSceneProps) {
  const target = useMemo<HallTarget | null>(
    () => (focused && focused !== 'musee' ? { kind: 'defi', id: focused } : null),
    [focused],
  )
  return (
    <>
      <color attach="background" args={[NIGHT]} />
      <fog attach="fog" args={[NIGHT, 9, 24]} />
      <hemisphereLight args={[NIGHT_3, NIGHT, 0.9]} />
      <mesh position={[0, 2.5, 1.25]}>
        <boxGeometry args={[14, 5, 14.5]} />
        <meshStandardMaterial color="#0f1626" roughness={0.95} side={BackSide} />
      </mesh>
      <mesh position={[0, 0.002, 1.25]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[14, 14.5]} />
        <meshStandardMaterial color={NIGHT_2} roughness={0.55} metalness={0.1} />
      </mesh>
      {ids.map((id) => (
        <HallObject
          key={id}
          id={id}
          hot={active === id || focused === id}
          reduced={reduced}
          onHover={onHover}
          onSelect={onSelect}
        />
      ))}
      <CameraRig focused={target} reduced={reduced} />
    </>
  )
}
