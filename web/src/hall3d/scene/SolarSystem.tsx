import { Stars } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, useState } from 'react'
import { AdditiveBlending, BackSide, DoubleSide, NormalBlending, Object3D } from 'three'
import type { CanvasTexture, Group } from 'three'
import { HALL_CENTRE } from '../targets'
import type { Vec3 } from '../targets'
import { useSolarVisitors } from '../../shared/solarPresence'
import type { SolarVisitorPlanet } from '../../shared/solarPresence'
import { SKY_FRAG } from './shaders'
import { useBakedTexture, useCanvasTexture } from './util'

/** The sun sits high behind the hall, so its system fills the sky seen over the walls and through the glass. */
const SUN: Vec3 = [-26, 24, HALL_CENTRE[2] - 62]

interface Planet {
  name: string
  orbit: number
  size: number
  color: string
  /** Radians per second. */
  speed: number
  phase: number
  bands?: string
  ring?: boolean
}

const PLANETS: Planet[] = [
  { name: 'mercure', orbit: 9, size: 0.5, color: '#a19a92', speed: 0.06, phase: 0.6 },
  { name: 'venus', orbit: 13, size: 0.9, color: '#e3c58f', speed: 0.045, phase: 2.2 },
  { name: 'terre', orbit: 18, size: 1, color: '#3c7fd1', speed: 0.035, phase: 4.1, bands: '#5fa35a' },
  { name: 'mars', orbit: 23, size: 0.7, color: '#c2512c', speed: 0.028, phase: 5.3 },
  { name: 'jupiter', orbit: 32, size: 2.8, color: '#d4a373', speed: 0.016, phase: 1.1, bands: '#9c6b43' },
  { name: 'saturne', orbit: 42, size: 2.3, color: '#e6cf98', speed: 0.012, phase: 3.0, bands: '#b8995e', ring: true },
  { name: 'uranus', orbit: 50, size: 1.5, color: '#9bd8dd', speed: 0.009, phase: 0.2 },
  { name: 'neptune', orbit: 57, size: 1.45, color: '#4466d6', speed: 0.007, phase: 2.7 },
]

/** Visitor planets orbit between and beyond the core planets, so every orbit stays visible. */
const VISITOR_ORBITS = [11, 15.5, 20.5, 27.5, 37, 46, 53.5, 61, 66, 71]
const ORBIT_UNIQUE = { color: '#5ee6e0', opacity: 0.4 }
const ORBIT_DUPLICATE = { color: '#ffb347', opacity: 0.72 }
const ORBIT_RESOLVED = { color: '#8a8f9c', opacity: 0.14 }
/** A resolved duplicate stays in the sky, smaller, as a trace of the correction. */
const RESOLVED_SCALE = 0.45

/** The orbital plane leans towards the hall so the orbits read as ellipses, not lines. */
const TILT: Vec3 = [0.62, 0.35, -0.12]

function drawGlow(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
  g.addColorStop(0, 'rgba(255,236,190,1)')
  g.addColorStop(0.18, 'rgba(255,196,110,0.55)')
  g.addColorStop(0.5, 'rgba(255,150,60,0.12)')
  g.addColorStop(1, 'rgba(255,120,40,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

function bandsDrawer(base: string, band: string) {
  return (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = band
    for (let i = 0; i < 9; i++) {
      const y = (h * (i + 0.5 + Math.sin(i * 2.3) * 0.25)) / 9
      ctx.globalAlpha = 0.35 + 0.3 * Math.abs(Math.sin(i * 1.7))
      ctx.fillRect(0, y, w, h / (14 + (i % 3) * 6))
    }
    ctx.globalAlpha = 1
  }
}

function drawSoftGlow(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
  g.addColorStop(0, 'rgba(255,255,255,0.9)')
  g.addColorStop(0.3, 'rgba(255,255,255,0.28)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

/** FNV-1a over the session id: the same visitor always starts at the same angle. */
function phaseOf(sessionId: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < sessionId.length; i++) {
    hash ^= sessionId.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return (hash / 0x100000000) * Math.PI * 2
}

function visitorOrbit(index: number): number {
  return VISITOR_ORBITS[index % VISITOR_ORBITS.length] + Math.floor(index / VISITOR_ORBITS.length) * 2.5
}

const plain = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
}

type PlanetLook = Pick<Planet, 'size' | 'color' | 'bands' | 'ring'>

function PlanetBody({ planet }: { planet: PlanetLook }) {
  const { color, bands } = planet
  const draw = useMemo(() => (bands ? bandsDrawer(color, bands) : plain), [color, bands])
  const map = useCanvasTexture(draw, 64, 64)
  return (
    <>
      <mesh>
        <sphereGeometry args={[planet.size, 32, 16]} />
        <meshStandardMaterial map={map} color={planet.bands ? '#ffffff' : planet.color} roughness={0.9} fog={false} />
      </mesh>
      {planet.ring && (
        <mesh rotation={[Math.PI / 2.4, 0, 0]}>
          <ringGeometry args={[planet.size * 1.35, planet.size * 2.2, 64]} />
          <meshStandardMaterial color="#d9c48f" transparent opacity={0.7} side={DoubleSide} roughness={1} fog={false} />
        </mesh>
      )}
    </>
  )
}

/** One visitor's planet: its orbit, its body and a soft glow. It pops in, and a resolved duplicate shrinks. */
function VisitorPlanet({
  visitor,
  orbit,
  reduced,
  glow,
}: {
  visitor: SolarVisitorPlanet
  orbit: number
  reduced: boolean
  glow: CanvasTexture
}) {
  const arm = useRef<Group>(null)
  const body = useRef<Group>(null)
  const phase = useMemo(() => phaseOf(visitor.sessionId), [visitor.sessionId])
  const resolved = visitor.duplicate && visitor.resolved
  const goal = resolved ? RESOLVED_SCALE : 1
  const [initialScale] = useState(() => (reduced ? goal : 0.01))
  const scale = useRef(initialScale)
  const look = resolved ? ORBIT_RESOLVED : visitor.duplicate ? ORBIT_DUPLICATE : ORBIT_UNIQUE
  const { appearance } = visitor
  const width = visitor.duplicate && !resolved ? 0.12 : 0.08

  useFrame(({ clock }, delta) => {
    if (!reduced && arm.current) arm.current.rotation.y = phase + clock.elapsedTime * appearance.speed
    if (!body.current) return
    scale.current = reduced ? goal : scale.current + (goal - scale.current) * Math.min(1, delta * 3.5)
    body.current.scale.setScalar(scale.current)
  })

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[orbit - width, orbit + width, 160]} />
        <meshBasicMaterial
          color={look.color}
          transparent
          opacity={look.opacity}
          side={DoubleSide}
          depthWrite={false}
          blending={resolved ? NormalBlending : AdditiveBlending}
          toneMapped={false}
          fog={false}
        />
      </mesh>
      <group ref={arm} rotation={[0, phase, 0]}>
        <group ref={body} position={[orbit, 0, 0]} scale={initialScale}>
          <PlanetBody planet={appearance} />
          <sprite scale={[appearance.size * 5.5, appearance.size * 5.5, 1]}>
            <spriteMaterial
              map={glow}
              color={visitor.duplicate && !resolved ? '#ffb347' : appearance.color}
              opacity={resolved ? 0.25 : 0.85}
              blending={AdditiveBlending}
              depthWrite={false}
              transparent
              toneMapped={false}
              fog={false}
            />
          </sprite>
        </group>
      </group>
    </group>
  )
}

/** Stars, the sun with its glow, eight planets on faint orbits, and one glowing planet per visitor. Planets drift unless motion is reduced. */
export default function SolarSystem({ reduced }: { reduced: boolean }) {
  const glow = useCanvasTexture(drawGlow, 256, 256)
  const softGlow = useCanvasTexture(drawSoftGlow, 128, 128)
  const visitors = useSolarVisitors()
  const sky = useBakedTexture(SKY_FRAG, 2048, 1024)
  const arms = useRef<(Group | null)[]>([])
  const target = useMemo(() => new Object3D(), [])

  useFrame(({ clock }) => {
    if (reduced) return
    const t = clock.elapsedTime
    PLANETS.forEach((p, i) => {
      const arm = arms.current[i]
      if (arm) arm.rotation.y = p.phase + t * p.speed
    })
  })

  return (
    <>
      <mesh renderOrder={-1} frustumCulled={false}>
        <sphereGeometry args={[150, 48, 24]} />
        <meshBasicMaterial map={sky} side={BackSide} depthWrite={false} toneMapped={false} fog={false} />
      </mesh>
      <Stars radius={110} depth={40} count={4000} factor={5} saturation={0} fade speed={reduced ? 0 : 0.4} />
      <primitive object={target} position={HALL_CENTRE} />
      {/* Sunlight pours into the open hall: it lights the room and the planets from the same side. */}
      <directionalLight position={SUN} target={target} intensity={1.2} color="#fff1dc" />
      <group position={SUN}>
        <mesh>
          <sphereGeometry args={[5, 48, 24]} />
          <meshBasicMaterial color="#ffd98a" toneMapped={false} fog={false} />
        </mesh>
        <sprite scale={[46, 46, 1]}>
          <spriteMaterial map={glow} blending={AdditiveBlending} depthWrite={false} transparent toneMapped={false} fog={false} />
        </sprite>
        <group rotation={TILT}>
          {PLANETS.map((p, i) => (
            <group key={p.name}>
              <mesh rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[p.orbit - 0.06, p.orbit + 0.06, 160]} />
                <meshBasicMaterial color="#9fb6d8" transparent opacity={0.16} side={DoubleSide} depthWrite={false} fog={false} />
              </mesh>
              <group
                ref={(g) => {
                  arms.current[i] = g
                }}
                rotation={[0, p.phase, 0]}
              >
                <group position={[p.orbit, 0, 0]}>
                  <PlanetBody planet={p} />
                </group>
              </group>
            </group>
          ))}
          {visitors.map((visitor, i) => (
            <VisitorPlanet key={visitor.sessionId} visitor={visitor} orbit={visitorOrbit(i)} reduced={reduced} glow={softGlow} />
          ))}
        </group>
      </group>
    </>
  )
}
