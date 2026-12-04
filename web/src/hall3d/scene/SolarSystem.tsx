import { Stars } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AdditiveBlending, BackSide, DoubleSide, NormalBlending, Object3D } from 'three'
import type { CanvasTexture, Group, MeshBasicMaterial, Sprite, SpriteMaterial } from 'three'
import { HALL_CENTRE } from '../targets'
import type { Vec3 } from '../targets'
import { useSolarVisitors } from '../../shared/solarPresence'
import type { SolarVisitorPlanet } from '../../shared/solarPresence'
import { BONE, DISPLAY, MONO } from './kit'
import { SKY_FRAG } from './shaders'
import {
  describePlanetBadge,
  LEAVE_MS,
  phaseOf,
  planetVisualSize,
  pruneLeftOrbitEntries,
  reconcileOrbitEntries,
  SOLAR_SUN,
  visitorOrbit,
  type OrbitSlotEntry,
  type PlanetBadgeDescriptor,
} from './solarOrbits'
import { useBakedTexture, useCanvasTexture } from './util'

/** The sun sits high above the colonnade behind the hall and fills the screen when scrolling up into the sky. */
const SUN: Vec3 = [SOLAR_SUN[0], SOLAR_SUN[1], SOLAR_SUN[2]]

const ORBIT_SELF = { color: '#7cf7f0', opacity: 0.72 }
const ORBIT_UNIQUE = { color: '#5ee6e0', opacity: 0.38 }
const ORBIT_DUPLICATE = { color: '#ffb347', opacity: 0.76 }
const ORBIT_RESOLVED = { color: '#8a8f9c', opacity: 0.16 }
/** A resolved duplicate stays in the sky, smaller, as a trace of the correction. */
const RESOLVED_SCALE = 0.45

/** The orbital plane leans towards the hall so the orbits read as ellipses, not lines. */
const TILT: Vec3 = [0.48, 0.16, -0.05]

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

function drawSelfHalo(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.clearRect(0, 0, w, h)
  const cx = w / 2
  const cy = h / 2
  const r = w * 0.34
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)'
  ctx.shadowColor = 'rgba(255, 255, 255, 0.85)'
  ctx.shadowBlur = 10
  ctx.lineWidth = 3.5
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.stroke()

  ctx.shadowBlur = 4
  ctx.lineWidth = 2.5
  const inner = r - 7
  const outer = r + 9
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    ctx.beginPath()
    ctx.moveTo(cx + dx * inner, cy + dy * inner)
    ctx.lineTo(cx + dx * outer, cy + dy * outer)
    ctx.stroke()
  }
  ctx.restore()
}

function roundedCalloutPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  tipW: number,
  tipH: number,
) {
  const cx = x + w / 2
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(cx + tipW / 2, y + h)
  ctx.lineTo(cx, y + h + tipH)
  ctx.lineTo(cx - tipW / 2, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function badgeDrawer(badge: PlanetBadgeDescriptor) {
  return (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.clearRect(0, 0, w, h)
    const x = 12
    const y = 10
    const boxW = w - 24
    const boxH = 118
    roundedCalloutPath(ctx, x, y, boxW, boxH, 26, 24, 18)
    ctx.fillStyle = badge.prominent ? 'rgba(10, 15, 28, 0.92)' : 'rgba(10, 15, 28, 0.80)'
    ctx.fill()
    ctx.lineWidth = badge.prominent ? 5 : 3
    ctx.strokeStyle = badge.accent
    ctx.stroke()

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const centerX = x + boxW / 2
    const maxTextWidth = boxW - 44

    if (badge.tag !== null) {
      ctx.font = `700 28px ${MONO}`
      ctx.fillStyle = badge.accent
      ctx.fillText(badge.tag, centerX, y + 36, maxTextWidth)
      ctx.font = `700 44px ${DISPLAY}`
      ctx.fillStyle = BONE
      ctx.fillText(badge.name, centerX, y + 84, maxTextWidth)
    } else {
      ctx.font = `700 42px ${DISPLAY}`
      ctx.fillStyle = BONE
      ctx.fillText(badge.name, centerX, y + boxH / 2, maxTextWidth)
    }
  }
}

const plain = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
}

interface PlanetLook {
  readonly size: number
  readonly color: string
  readonly bands?: string
  readonly ring?: boolean
}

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

/** One visitor's planet: orbit, body, glow, self reticle halo, and floating badge. */
function VisitorPlanet({
  visitor,
  orbit,
  leaving,
  reduced,
  glow,
  halo,
}: {
  visitor: SolarVisitorPlanet
  orbit: number
  leaving: boolean
  reduced: boolean
  glow: CanvasTexture
  halo: CanvasTexture
}) {
  const arm = useRef<Group>(null)
  const body = useRef<Group>(null)
  const beacon = useRef<Sprite>(null)
  const ringMatRef = useRef<MeshBasicMaterial>(null)
  const glowMatRef = useRef<SpriteMaterial>(null)
  const beaconMatRef = useRef<SpriteMaterial>(null)
  const labelMatRef = useRef<SpriteMaterial>(null)

  const phase = useMemo(() => phaseOf(visitor.sessionId, visitor.self), [visitor.sessionId, visitor.self])
  const resolved = visitor.duplicate && visitor.resolved
  const targetScale = resolved ? RESOLVED_SCALE : 1
  const goal = leaving ? 0 : targetScale
  const [initialScale] = useState(() => (reduced ? goal : 0.01))
  const scale = useRef(initialScale)

  const look = resolved ? ORBIT_RESOLVED : visitor.duplicate ? ORBIT_DUPLICATE : visitor.self ? ORBIT_SELF : ORBIT_UNIQUE
  const width = resolved ? 0.07 : visitor.duplicate ? 0.12 : visitor.self ? 0.13 : 0.08
  const { appearance } = visitor
  const visualSize = planetVisualSize(appearance.size)
  const visualPlanet = useMemo(() => ({ ...appearance, size: visualSize }), [appearance, visualSize])

  const badge = describePlanetBadge(visitor)
  const { tag: badgeTag, name: badgeName, accent: badgeAccent, prominent: badgeProminent } = badge
  const drawBadge = useMemo(
    () => badgeDrawer({ tag: badgeTag, name: badgeName, accent: badgeAccent, prominent: badgeProminent }),
    [badgeTag, badgeName, badgeAccent, badgeProminent],
  )
  const labelTexture = useCanvasTexture(drawBadge, 512, 160)

  const baseGlowOpacity = resolved ? 0.25 : visitor.self ? 0.95 : 0.8
  const baseLabelOpacity = resolved ? 0.65 : 1
  const initialVisibility = Math.max(0, Math.min(1, initialScale / Math.max(0.01, targetScale)))
  const showBeacon = visitor.self && !resolved
  const glowScale = visitor.self ? visualSize * 6.5 : visualSize * 5.5
  const beaconBaseScale = visualSize * 4.2

  useFrame(({ clock }, delta) => {
    if (!reduced && arm.current) arm.current.rotation.y = phase + clock.elapsedTime * appearance.speed
    if (!reduced && beacon.current) {
      const pulse = beaconBaseScale * (1 + Math.sin(clock.elapsedTime * 2.8) * 0.07)
      beacon.current.scale.set(pulse, pulse, 1)
    }
    if (!body.current) return
    scale.current = reduced ? goal : scale.current + (goal - scale.current) * Math.min(1, delta * (leaving ? 8 : 3.5))
    body.current.scale.setScalar(scale.current)
    const visibility = Math.max(0, Math.min(1, scale.current / Math.max(0.01, targetScale)))
    if (ringMatRef.current) ringMatRef.current.opacity = look.opacity * visibility
    if (glowMatRef.current) glowMatRef.current.opacity = baseGlowOpacity * visibility
    if (beaconMatRef.current) beaconMatRef.current.opacity = 0.9 * visibility
    if (labelMatRef.current) labelMatRef.current.opacity = baseLabelOpacity * visibility
  })

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[orbit - width, orbit + width, 160]} />
        <meshBasicMaterial
          ref={ringMatRef}
          color={look.color}
          transparent
          opacity={look.opacity * initialVisibility}
          side={DoubleSide}
          depthWrite={false}
          blending={resolved ? NormalBlending : AdditiveBlending}
          toneMapped={false}
          fog={false}
        />
      </mesh>
      <group ref={arm} rotation={[0, phase, 0]}>
        <group ref={body} position={[orbit, 0, 0]} scale={initialScale}>
          <PlanetBody planet={visualPlanet} />
          <sprite scale={[glowScale, glowScale, 1]}>
            <spriteMaterial
              ref={glowMatRef}
              map={glow}
              color={visitor.duplicate && !resolved ? '#ffb347' : appearance.color}
              opacity={baseGlowOpacity * initialVisibility}
              blending={AdditiveBlending}
              depthWrite={false}
              transparent
              toneMapped={false}
              fog={false}
            />
          </sprite>
          {showBeacon && (
            <sprite ref={beacon} scale={[beaconBaseScale, beaconBaseScale, 1]} renderOrder={3}>
              <spriteMaterial
                ref={beaconMatRef}
                map={halo}
                color={visitor.duplicate ? '#ffb347' : '#7cf7f0'}
                transparent
                opacity={0.9 * initialVisibility}
                blending={AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
                fog={false}
              />
            </sprite>
          )}
          <sprite
            position={[0, visualSize + 0.65, 0]}
            center={[0.5, 0]}
            scale={badge.prominent ? [11.5, 3.8, 1] : [9.6, 3.2, 1]}
            renderOrder={5}
          >
            <spriteMaterial
              ref={labelMatRef}
              map={labelTexture}
              opacity={baseLabelOpacity * initialVisibility}
              transparent
              depthWrite={false}
              toneMapped={false}
              fog={false}
            />
          </sprite>
        </group>
      </group>
    </group>
  )
}

/** Stars, the sun with its glow, and one dynamic glowing planet per connected visitor. */
export default function SolarSystem({ reduced }: { reduced: boolean }) {
  const glow = useCanvasTexture(drawGlow, 256, 256)
  const softGlow = useCanvasTexture(drawSoftGlow, 128, 128)
  const selfHalo = useCanvasTexture(drawSelfHalo, 128, 128)
  const visitors = useSolarVisitors()
  const sky = useBakedTexture(SKY_FRAG, 2048, 1024)
  const target = useMemo(() => new Object3D(), [])

  const [synced, setSynced] = useState<{
    visitors: readonly SolarVisitorPlanet[]
    entries: readonly OrbitSlotEntry[]
  }>(() => ({
    visitors,
    entries: reconcileOrbitEntries([], visitors, reduced),
  }))

  if (synced.visitors !== visitors) {
    setSynced({
      visitors,
      entries: reconcileOrbitEntries(synced.entries, visitors, reduced),
    })
  }

  const leavingEntries = synced.entries.filter((entry) => entry.leaving)
  const earliestDeadline =
    leavingEntries.length === 0
      ? null
      : Math.min(...leavingEntries.map((entry) => (entry.leavingAt ?? 0) + LEAVE_MS))

  useEffect(() => {
    if (earliestDeadline === null) return
    const timer = window.setTimeout(() => {
      setSynced((prev) => {
        const pruned = pruneLeftOrbitEntries(prev.entries)
        return pruned === prev.entries ? prev : { ...prev, entries: pruned }
      })
    }, Math.max(0, earliestDeadline - Date.now()))
    return () => window.clearTimeout(timer)
  }, [earliestDeadline])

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
          <sphereGeometry args={[3.6, 48, 24]} />
          <meshBasicMaterial color="#ffd98a" toneMapped={false} fog={false} />
        </mesh>
        <sprite scale={[34, 34, 1]}>
          <spriteMaterial map={glow} blending={AdditiveBlending} depthWrite={false} transparent toneMapped={false} fog={false} />
        </sprite>
        <group rotation={TILT}>
          {synced.entries.map((entry) => (
            <VisitorPlanet
              key={entry.visitor.sessionId}
              visitor={entry.visitor}
              orbit={visitorOrbit(entry.slot)}
              leaving={entry.leaving}
              reduced={reduced}
              glow={softGlow}
              halo={selfHalo}
            />
          ))}
        </group>
      </group>
    </>
  )
}
