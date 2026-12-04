import { Stars } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { AdditiveBlending, BackSide, DoubleSide, Object3D } from 'three'
import type { Group } from 'three'
import { HALL_CENTRE } from '../targets'
import type { Vec3 } from '../targets'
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

const plain = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
}

function PlanetBody({ planet }: { planet: Planet }) {
  const draw = useMemo(() => (planet.bands ? bandsDrawer(planet.color, planet.bands) : plain), [planet])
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

/** Stars, the sun with its glow, and eight planets on faint orbits. Planets drift unless motion is reduced. */
export default function SolarSystem({ reduced }: { reduced: boolean }) {
  const glow = useCanvasTexture(drawGlow, 256, 256)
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
        </group>
      </group>
    </>
  )
}
