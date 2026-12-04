import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CanvasTexture, DoubleSide, Matrix4, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three'
import type { InstancedMesh } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { COLORS, HALF_W, HALL, PANEL, PLINTH } from './layout'


const PANEL_BOTTOM = 0.14
const PANEL_TOP = 4.35
const PANEL_DEPTH = 0.08
const GAP = 0.03
const LENGTH = HALL.front - HALL.back
const MID_Z = (HALL.front + HALL.back) / 2

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, srgb = true) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx)
  const texture = new CanvasTexture(canvas)
  if (srgb) texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function useDisposable<T extends { dispose: () => void }>(make: () => T) {
  const [value] = useState(make)
  useEffect(() => () => value.dispose(), [value])
  return value
}

/** One tile per texture repeat: seams on the edges, a faint mottle so the floor isn't plastic. */
function drawTile(ctx: CanvasRenderingContext2D) {
  const s = ctx.canvas.width
  ctx.fillStyle = '#e4e4e4'
  ctx.fillRect(0, 0, s, s)
  for (let i = 0; i < 1400; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1
    const y = (Math.sin(i * 78.233) * 12543.123) % 1
    ctx.fillStyle = `rgb(200 200 200 / ${0.05 + ((i * 7) % 10) / 100})`
    ctx.beginPath()
    ctx.arc(Math.abs(x) * s, Math.abs(y) * s, 6 + ((i * 13) % 30), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.strokeStyle = '#7a7a7a'
  ctx.lineWidth = 3
  ctx.strokeRect(1.5, 1.5, s - 3, s - 3)
}

// alphaMap reads the green channel: white is opaque, black transparent.

/** Vertical fade, opaque at the bottom: ambient occlusion where two surfaces meet. */
function drawFade(ctx: CanvasRenderingContext2D) {
  const { width: w, height: h } = ctx.canvas
  const g = ctx.createLinearGradient(0, h, 0, 0)
  g.addColorStop(0, '#fff')
  g.addColorStop(0.35, '#5a5a5a')
  g.addColorStop(1, '#000')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

function drawPool(ctx: CanvasRenderingContext2D) {
  const s = ctx.canvas.width
  const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.18, s / 2, s / 2, s / 2)
  g.addColorStop(0, '#d9d9d9')
  g.addColorStop(1, '#000')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, s, s)
}

function Floor() {
  const map = useDisposable(() => {
    const t = canvasTexture(512, 512, drawTile)
    t.wrapS = RepeatWrapping
    t.wrapT = RepeatWrapping
    t.repeat.set(HALL.width / PANEL, LENGTH / PANEL)
    return t
  })
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, 0, MID_Z]} receiveShadow>
      <planeGeometry args={[HALL.width, LENGTH]} />
      <meshStandardMaterial map={map} color={COLORS.floor} roughness={0.34} metalness={0} />
    </mesh>
  )
}

interface WallSpec {
  /** Centre of the wall surface at floor level. */
  at: [number, number]
  /** Rotation about Y so the wall faces into the hall. */
  turn: number
  length: number
  /** Panel indices left out (doorways). */
  skip?: number[]
}

const WALLS: WallSpec[] = [
  { at: [-HALF_W, MID_Z], turn: Math.PI / 2, length: LENGTH },
  { at: [HALF_W, MID_Z], turn: -Math.PI / 2, length: LENGTH },
  { at: [0, HALL.back], turn: 0, length: HALL.width },
  { at: [0, HALL.front], turn: Math.PI, length: HALL.width, skip: [2] },
]

/** Wall-local x (along the wall) and depth to world coordinates. */
function onWall(w: WallSpec, along: number, depth: number, y: number): [number, number, number] {
  const c = Math.cos(w.turn)
  const s = Math.sin(w.turn)
  return [w.at[0] + along * c + depth * s, y, w.at[1] - along * s + depth * c]
}

function Panels() {
  const geometry = useDisposable(() => new RoundedBoxGeometry(PANEL - GAP, PANEL_TOP - PANEL_BOTTOM, PANEL_DEPTH, 3, 0.025))
  const placements = useMemo(
    () =>
      WALLS.flatMap((w) => {
        const count = Math.round(w.length / PANEL)
        return Array.from({ length: count }, (_, i) => i)
          .filter((i) => !w.skip?.includes(i))
          .map((i) => ({ w, along: -w.length / 2 + PANEL * (i + 0.5) }))
      }),
    [],
  )
  const mesh = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = new Matrix4()
    const q = new Quaternion()
    const up = new Vector3(0, 1, 0)
    const one = new Vector3(1, 1, 1)
    placements.forEach(({ w, along }, i) => {
      const [x, y, z] = onWall(w, along, PANEL_DEPTH / 2, (PANEL_TOP + PANEL_BOTTOM) / 2)
      mesh.current?.setMatrixAt(i, m.compose(new Vector3(x, y, z), q.setFromAxisAngle(up, w.turn), one))
    })
    if (mesh.current) {
      mesh.current.instanceMatrix.needsUpdate = true
      mesh.current.computeBoundingSphere()
    }
  }, [placements])

  return (
    <instancedMesh ref={mesh} args={[geometry, undefined, placements.length]} receiveShadow>
      <meshStandardMaterial color={COLORS.panel} roughness={0.72} metalness={0} />
    </instancedMesh>
  )
}

function Shell() {
  const fade = useDisposable(() => canvasTexture(4, 128, drawFade, false))
  return (
    <>
      {WALLS.map((w, i) => {
        const [x, , z] = onWall(w, 0, 0, 0)
        return (
          <group key={i} position={[x, 0, z]} rotation-y={w.turn}>
            <mesh position={[0, HALL.height / 2, 0]}>
              <planeGeometry args={[w.length, HALL.height]} />
              <meshStandardMaterial color={COLORS.backing} roughness={0.9} />
            </mesh>
            {/* Light line in the recess under the panels. */}
            <mesh position={[0, PANEL_BOTTOM * 0.45, 0.012]}>
              <planeGeometry args={[w.length, 0.025]} />
              <meshBasicMaterial color={COLORS.accent} toneMapped={false} transparent opacity={0.55} />
            </mesh>
            {/* Cove light above the panels, washing up onto the ceiling. */}
            <mesh position={[0, PANEL_TOP + 0.22, 0.02]}>
              <planeGeometry args={[w.length, 0.035]} />
              <meshBasicMaterial color={COLORS.glow} />
            </mesh>
            <mesh position={[0, 0.45, PANEL_DEPTH + 0.004]}>
              <planeGeometry args={[w.length, 0.9]} />
              <meshBasicMaterial alphaMap={fade} color="#000" transparent opacity={0.55} depthWrite={false} />
            </mesh>
            <mesh position={[0, HALL.height - 0.45, 0.01]} rotation-z={Math.PI}>
              <planeGeometry args={[w.length, 0.9]} />
              <meshBasicMaterial alphaMap={fade} color="#000" transparent opacity={0.5} depthWrite={false} />
            </mesh>
          </group>
        )
      })}
    </>
  )
}

const SLOT_X = PANEL

function Ceiling() {
  return (
    <group position={[0, HALL.height, MID_Z]}>
      <mesh rotation-x={Math.PI / 2}>
        <planeGeometry args={[HALL.width, LENGTH]} />
        <meshStandardMaterial color={COLORS.ceiling} emissive={COLORS.ceiling} emissiveIntensity={0.9} roughness={0.85} side={DoubleSide} />
      </mesh>
      {[-SLOT_X, SLOT_X].map((x) => (
        <mesh key={x} position={[x, -0.01, 0]} rotation-x={Math.PI / 2}>
          <planeGeometry args={[0.12, LENGTH - 1.2]} />
          <meshBasicMaterial color={COLORS.glow} side={DoubleSide} />
        </mesh>
      ))}
      <mesh position={[PLINTH.at[0], -0.012, PLINTH.at[2] - MID_Z]} rotation-x={Math.PI / 2}>
        <ringGeometry args={[1.05, 1.11, 96]} />
        <meshBasicMaterial color={COLORS.accent} toneMapped={false} side={DoubleSide} />
      </mesh>
    </group>
  )
}

/** Soft dark pool on the floor round a footprint, standing in for contact shadow and bounce occlusion. */
export function FloorShade({ at, size, opacity = 0.7 }: { at: [number, number]; size: number; opacity?: number }) {
  const pool = useDisposable(() => canvasTexture(128, 128, drawPool, false))
  return (
    <mesh rotation-x={-Math.PI / 2} position={[at[0], 0.004, at[1]]}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial alphaMap={pool} color="#000" transparent opacity={opacity} depthWrite={false} />
    </mesh>
  )
}

/** The hall: tiled floor, panelled walls with light lines, ceiling slots and the ring over the plinth. */
export default function Room() {
  return (
    <>
      <Floor />
      <Panels />
      <Shell />
      <Ceiling />
    </>
  )
}
