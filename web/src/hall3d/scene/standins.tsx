import { useLayoutEffect, useMemo, useRef } from 'react'
import type { Ref } from 'react'
import { CatmullRomCurve3, CylinderGeometry, DoubleSide, LatheGeometry, Object3D, TubeGeometry, Vector2, Vector3 } from 'three'
import type { Group, InstancedMesh, MeshStandardMaterial } from 'three'
import type { RoomId } from '../../shared/types'
import { ROOM_SYMBOL } from '../highlights'
import { AMBER, BONE, Brass, FUTURE, Glow, MEMORY, MONO, NIGHT, NIGHT_2, NIGHT_3, Solid, TRAVERTINE } from './kit'
import { hash, useCanvasTexture } from './util'

/* ---------- défi props (geometry moved from the old HallScene) ---------- */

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

export function CrtStandIn() {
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
    </>
  )
}

export function DeskStandIn() {
  return (
    <>
      <mesh position={[0, 0.78, 0]}>
        <boxGeometry args={[1.8, 0.08, 0.9]} />
        <Solid />
      </mesh>
      {[-0.82, 0.82].flatMap((x) =>
        [-0.38, 0.38].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.37, z]}>
            <boxGeometry args={[0.07, 0.74, 0.07]} />
            <Solid />
          </mesh>
        )),
      )}
      <group position={[0.5, 0, 0.05]}>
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
      </group>
    </>
  )
}

/** Sits on the desk top (origin = desk surface centre). */
export function TypewriterStandIn() {
  return (
    <>
      <mesh position={[0, 0.06, 0]}>
        <boxGeometry args={[0.5, 0.12, 0.38]} />
        <Solid color={NIGHT_3} />
      </mesh>
      <mesh position={[0, 0.14, 0.08]} rotation={[-0.35, 0, 0]}>
        <boxGeometry args={[0.46, 0.06, 0.2]} />
        <Solid />
      </mesh>
      <mesh position={[0, 0.2, -0.1]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.04, 0.04, 0.56, 8]} />
        <Solid color={NIGHT_3} />
      </mesh>
      <mesh position={[0, 0.38, -0.12]} rotation={[-0.15, 0, 0]}>
        <planeGeometry args={[0.32, 0.36]} />
        <meshStandardMaterial color={BONE} roughness={0.9} side={DoubleSide} />
      </mesh>
    </>
  )
}

/** Free-standing panel on two legs; the face is centred at y = PANEL_Y. */
export const PANEL_Y = 1.55
export const PANEL_W = 1.9
export const PANEL_H = 1.25

export function PanelStand() {
  return (
    <>
      <mesh position={[0, PANEL_Y, 0]}>
        <boxGeometry args={[PANEL_W + 0.14, PANEL_H + 0.14, 0.12]} />
        <Solid color={NIGHT_2} />
      </mesh>
      {[-0.7, 0.7].map((x) => (
        <mesh key={x} position={[x, (PANEL_Y - PANEL_H / 2) / 2, -0.02]}>
          <boxGeometry args={[0.08, PANEL_Y - PANEL_H / 2, 0.08]} />
          <Solid />
        </mesh>
      ))}
    </>
  )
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

export function ScoreboardStandIn() {
  const leds = useCanvasTexture(drawScoreboard, 512, 256)
  return (
    <>
      <PanelStand />
      <mesh position={[0, PANEL_Y, 0.065]}>
        <planeGeometry args={[PANEL_W, PANEL_H]} />
        <Glow color={AMBER} base={1.3} map={leds} />
      </mesh>
    </>
  )
}

const VISITORS = 64


export function VisitorsStandIn() {
  const dots = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = dots.current
    if (!mesh) return
    const dummy = new Object3D()
    for (let i = 0; i < VISITORS; i++) {
      dummy.position.set((hash(i) - 0.5) * (PANEL_W - 0.15), PANEL_Y + (hash(i + 101) - 0.5) * (PANEL_H - 0.15), 0.075)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }, [])
  return (
    <>
      <PanelStand />
      <instancedMesh ref={dots} args={[undefined, undefined, VISITORS]}>
        <boxGeometry args={[0.035, 0.035, 0.02]} />
        <Glow color={FUTURE} base={2.2} />
      </instancedMesh>
    </>
  )
}

/* ---------- hall dressing ---------- */

export function BenchStandIn() {
  return (
    <>
      <mesh position={[0, 0.45, 0]}>
        <boxGeometry args={[2.2, 0.1, 0.6]} />
        <meshStandardMaterial color="#4a3324" roughness={0.55} />
      </mesh>
      {[-0.9, 0.9].map((x) => (
        <mesh key={x} position={[x, 0.2, 0]}>
          <boxGeometry args={[0.12, 0.4, 0.5]} />
          <Solid />
        </mesh>
      ))}
    </>
  )
}

const ROPE_HALF = 0.8

/** Two brass stanchions and a sagging rope across local x. */
export function RopeStandIn() {
  const curve = useMemo(
    () =>
      new CatmullRomCurve3([
        new Vector3(-ROPE_HALF, 0.86, 0),
        new Vector3(-ROPE_HALF / 2, 0.72, 0),
        new Vector3(0, 0.68, 0),
        new Vector3(ROPE_HALF / 2, 0.72, 0),
        new Vector3(ROPE_HALF, 0.86, 0),
      ]),
    [],
  )
  return (
    <>
      {[-ROPE_HALF, ROPE_HALF].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 0.02, 0]}>
            <cylinderGeometry args={[0.14, 0.16, 0.04, 40]} />
            <Brass />
          </mesh>
          <mesh position={[0, 0.45, 0]}>
            <cylinderGeometry args={[0.022, 0.026, 0.86, 24]} />
            <Brass />
          </mesh>
          <mesh position={[0, 0.9, 0]}>
            <sphereGeometry args={[0.045, 24, 16]} />
            <Brass rough={0.25} />
          </mesh>
        </group>
      ))}
      <mesh>
        <tubeGeometry args={[curve, 48, 0.024, 12]} />
        <meshPhysicalMaterial color="#6e1420" roughness={0.9} sheen={1} sheenColor="#d0485a" sheenRoughness={0.5} />
      </mesh>
    </>
  )
}

const FLUTES = 20

/** A tapered shaft with concave flutes, carved by pushing the surface in along each groove. */
function useFlutedShaft(height: number) {
  return useMemo(() => {
    const g = new CylinderGeometry(0.26, 0.3, height, FLUTES * 4, 1, true)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const k = 1 - 0.035 * Math.max(0, Math.cos(Math.atan2(z, x) * FLUTES))
      pos.setX(i, x * k)
      pos.setZ(i, z * k)
    }
    g.computeVertexNormals()
    return g
  }, [height])
}

export function ColumnStandIn({ height }: { height: number }) {
  const shaft = useFlutedShaft(height - 0.7)
  const stone = <meshStandardMaterial color={TRAVERTINE} roughness={0.72} />
  return (
    <>
      <mesh position={[0, 0.12, 0]}>
        <boxGeometry args={[0.82, 0.24, 0.82]} />
        {stone}
      </mesh>
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.32, 0.38, 0.12, 48]} />
        {stone}
      </mesh>
      <mesh position={[0, height / 2, 0]} geometry={shaft}>
        {stone}
      </mesh>
      <mesh position={[0, height - 0.32, 0]}>
        <cylinderGeometry args={[0.38, 0.27, 0.16, 48]} />
        {stone}
      </mesh>
      <mesh position={[0, height - 0.12, 0]}>
        <boxGeometry args={[0.86, 0.24, 0.86]} />
        {stone}
      </mesh>
    </>
  )
}

export const PEDESTAL_H = 1
export const CASE_H = 0.85

/** Pedestal with a lit rim and a glass case on top. */
export function DisplayCaseStandIn() {
  return (
    <>
      <mesh position={[0, PEDESTAL_H / 2, 0]}>
        <boxGeometry args={[0.8, PEDESTAL_H, 0.8]} />
        <meshStandardMaterial color="#d6cab4" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.03, 0]}>
        <boxGeometry args={[0.84, 0.06, 0.84]} />
        <Solid />
      </mesh>
      <mesh position={[0, PEDESTAL_H + 0.01, 0]}>
        <boxGeometry args={[0.86, 0.02, 0.86]} />
        <Brass />
      </mesh>
      <mesh position={[0, PEDESTAL_H + CASE_H / 2 + 0.02, 0]}>
        <boxGeometry args={[0.72, CASE_H, 0.72]} />
        <meshPhysicalMaterial
          color="#eaf4f6"
          transparent
          opacity={0.12}
          roughness={0.02}
          metalness={0}
          clearcoat={1}
          clearcoatRoughness={0.02}
          envMapIntensity={1.6}
          depthWrite={false}
        />
      </mesh>
      <mesh position={[0, PEDESTAL_H + CASE_H + 0.04, 0]}>
        <boxGeometry args={[0.74, 0.03, 0.74]} />
        <Brass />
      </mesh>
    </>
  )
}

/* ---------- highlight symbols (one per room) ---------- */

/** Unseen = wireframe ghost in memory grey; seen = solid and lit. */
function SymbolMat({ seen, color = NIGHT_3, glow }: { seen: boolean; color?: string; glow?: string }) {
  if (!seen) return <meshBasicMaterial color={MEMORY} wireframe transparent opacity={0.6} />
  if (glow) return <Glow color={glow} base={1.2} />
  return <meshStandardMaterial color={color} roughness={0.35} metalness={0.4} flatShading />
}

function Vials({ seen }: { seen: boolean }) {
  return (
    <>
      <mesh position={[0, -0.18, 0]}>
        <boxGeometry args={[0.5, 0.06, 0.2]} />
        <SymbolMat seen={seen} />
      </mesh>
      {[-0.16, 0, 0.16].map((x, i) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 0.02 + i * 0.03, 0]}>
            <cylinderGeometry args={[0.055, 0.055, 0.36 + i * 0.06, 10, 1, true]} />
            <SymbolMat seen={seen} color={BONE} />
          </mesh>
          <mesh position={[0, -0.04 + i * 0.01, 0]}>
            <cylinderGeometry args={[0.045, 0.045, 0.2 + i * 0.04, 10]} />
            <SymbolMat seen={seen} glow={FUTURE} />
          </mesh>
        </group>
      ))}
    </>
  )
}

const HEX_CELLS: [number, number][] = [[0, 0], ...Array.from({ length: 6 }, (_, i): [number, number] => [Math.cos((i * Math.PI) / 3 + Math.PI / 6) * 0.17, Math.sin((i * Math.PI) / 3 + Math.PI / 6) * 0.17])]

function Mirror({ seen }: { seen: boolean }) {
  return (
    <group rotation={[-0.25, 0, 0]}>
      {HEX_CELLS.map(([x, y]) => (
        <mesh key={`${x}${y}`} position={[x, y, 0]} rotation={[Math.PI / 2, Math.PI / 6, 0]}>
          <cylinderGeometry args={[0.092, 0.092, 0.025, 6]} />
          <SymbolMat seen={seen} color={AMBER} />
        </mesh>
      ))}
      <mesh position={[0, -0.34, -0.05]}>
        <cylinderGeometry args={[0.02, 0.03, 0.3, 6]} />
        <SymbolMat seen={seen} />
      </mesh>
    </group>
  )
}

function Slab({ seen }: { seen: boolean }) {
  return (
    <>
      <mesh>
        <boxGeometry args={[0.32, 0.52, 0.05]} />
        <SymbolMat seen={seen} />
      </mesh>
      <mesh position={[0, 0.02, 0.027]}>
        <planeGeometry args={[0.27, 0.42]} />
        <SymbolMat seen={seen} glow={FUTURE} />
      </mesh>
    </>
  )
}

function Globe({ seen }: { seen: boolean }) {
  return (
    <>
      <mesh position={[0, 0.04, 0]}>
        <icosahedronGeometry args={[0.2, 1]} />
        <SymbolMat seen={seen} color="#2f6f6c" />
      </mesh>
      <mesh position={[0, 0.04, 0]} rotation={[Math.PI / 2 - 0.4, 0, 0]}>
        <torusGeometry args={[0.27, 0.012, 6, 32]} />
        <SymbolMat seen={seen} glow={AMBER} />
      </mesh>
      <mesh position={[0, -0.24, 0]}>
        <cylinderGeometry args={[0.08, 0.11, 0.06, 8]} />
        <SymbolMat seen={seen} />
      </mesh>
    </>
  )
}

function Lamp({ seen }: { seen: boolean }) {
  return (
    <>
      <mesh position={[0, -0.22, 0]}>
        <cylinderGeometry args={[0.12, 0.14, 0.06, 10]} />
        <SymbolMat seen={seen} />
      </mesh>
      <mesh position={[0, -0.08, 0]}>
        <cylinderGeometry args={[0.03, 0.05, 0.24, 8]} />
        <SymbolMat seen={seen} />
      </mesh>
      <mesh position={[0, 0.12, 0]}>
        <icosahedronGeometry args={[0.12, 1]} />
        <SymbolMat seen={seen} glow={AMBER} />
      </mesh>
      <mesh position={[0, 0.12, 0]}>
        <icosahedronGeometry args={[0.17, 0]} />
        <meshBasicMaterial color={seen ? AMBER : MEMORY} wireframe transparent opacity={seen ? 0.35 : 0.6} />
      </mesh>
    </>
  )
}

const SYMBOLS = { vial: Vials, mirror: Mirror, slab: Slab, globe: Globe, lamp: Lamp }

/** Procedural room symbol, centred on its origin, about 0.5 units tall. */
export function RoomSymbol({ room, seen }: { room: RoomId; seen: boolean }) {
  const Shape = SYMBOLS[ROOM_SYMBOL[room]]
  return <Shape seen={seen} />
}

/* ---------- sentinel ---------- */

export interface SentinelRefs {
  body: Ref<Group>
  head: Ref<Group>
  scanner: Ref<Group>
  visor: Ref<MeshStandardMaterial>
}

/** Patinated bronze: the guardian reads as a cast statue, not a toy robot. */
const BRONZE = '#8a6a48'

const ROBE_PROFILE = [
  [0, 0],
  [0.96, 0],
  [0.99, 0.06],
  [0.92, 0.45],
  [0.8, 1.35],
  [0.67, 2.3],
  [0.63, 2.7],
  [0.72, 3.2],
  [0.9, 3.62],
  [0.93, 3.78],
  [0.72, 4.02],
  [0.36, 4.18],
  [0.29, 4.3],
  [0, 4.32],
].map(([x, y]) => new Vector2(x, y))

const FOLDS = 9

/** A lathe-turned robe with drapery folds that fade towards the shoulders. */
function useRobe() {
  return useMemo(() => {
    const g = new LatheGeometry(ROBE_PROFILE, 96)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const z = pos.getZ(i)
      const a = Math.atan2(z, x)
      const fold = 1 + 0.045 * Math.sin(a * FOLDS + Math.sin(y * 1.3)) * Math.max(0, 1 - y / 3.4)
      pos.setXYZ(i, x * fold, y, z * fold * 0.72)
    }
    g.computeVertexNormals()
    return g
  }, [])
}

function sleeve(side: number) {
  return new TubeGeometry(
    new CatmullRomCurve3([
      new Vector3(side * 0.74, 3.62, 0.02),
      new Vector3(side * 0.7, 3.1, 0.22),
      new Vector3(side * 0.46, 2.78, 0.5),
      new Vector3(side * 0.12, 2.66, 0.62),
    ]),
    32,
    0.15,
    16,
  )
}

/** A hooded bronze guardian holding a staff, ~5 units tall, origin at its feet. */
export function SentinelStandIn({ body, head, scanner, visor }: SentinelRefs) {
  const robe = useRobe()
  const sleeves = useMemo(() => [sleeve(-1), sleeve(1)], [])
  const bronze = <meshPhysicalMaterial color={BRONZE} metalness={0.75} roughness={0.42} clearcoat={0.3} clearcoatRoughness={0.35} />
  const gilt = <meshPhysicalMaterial color="#c99a4b" metalness={1} roughness={0.3} />
  return (
    <group ref={body}>
      <mesh geometry={robe}>{bronze}</mesh>
      {[
        [2.45, 0.66],
        [3.74, 0.93],
      ].map(([y, r]) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.72, 1]}>
          <torusGeometry args={[r, 0.014, 8, 96]} />
          {gilt}
        </mesh>
      ))}
      {sleeves.map((g, i) => (
        <mesh key={i} geometry={g}>
          {bronze}
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.08, 2.66, 0.66]} scale={[0.11, 0.15, 0.12]}>
          <sphereGeometry args={[1, 24, 16]} />
          {bronze}
        </mesh>
      ))}
      {/* A long sword held point-down between the clasped hands. */}
      <mesh position={[0, 1.42, 0.74]}>
        <boxGeometry args={[0.1, 2.2, 0.018]} />
        <meshPhysicalMaterial color="#d9dde3" metalness={1} roughness={0.18} />
      </mesh>
      <mesh position={[0, 0.3, 0.74]} rotation={[0, 0, Math.PI / 4]}>
        <boxGeometry args={[0.07, 0.07, 0.016]} />
        <meshPhysicalMaterial color="#d9dde3" metalness={1} roughness={0.18} />
      </mesh>
      <mesh position={[0, 2.55, 0.74]}>
        <boxGeometry args={[0.62, 0.055, 0.07]} />
        {gilt}
      </mesh>
      <mesh position={[0, 2.86, 0.74]}>
        <sphereGeometry args={[0.07, 16, 12]} />
        <Glow color={AMBER} base={1.4} />
      </mesh>
      <group ref={head} position={[0, 4.05, 0]}>
        <mesh position={[0, 0.5, 0.02]} scale={[0.86, 1.12, 0.92]}>
          <sphereGeometry args={[0.42, 32, 24]} />
          <meshStandardMaterial color="#07080c" roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.5, 0]} scale={[1, 1.22, 1.06]}>
          <sphereGeometry args={[0.5, 48, 32, Math.PI / 2 + 0.85, 2 * Math.PI - 1.7, 0, Math.PI * 0.78]} />
          <meshPhysicalMaterial color={BRONZE} metalness={0.85} roughness={0.34} clearcoat={0.35} side={DoubleSide} />
        </mesh>
        <mesh position={[0, 0.52, 0.02]}>
          <cylinderGeometry args={[0.37, 0.37, 0.045, 32, 1, true, -0.65, 1.3]} />
          <meshStandardMaterial ref={visor} color={NIGHT} emissive={BONE} emissiveIntensity={1.6} roughness={0.3} side={DoubleSide} />
        </mesh>
        <group ref={scanner} position={[0, 0.52, 0.02]}>
          <mesh position={[0, 0, 0.375]}>
            <boxGeometry args={[0.07, 0.03, 0.01]} />
            <meshBasicMaterial color={BONE} />
          </mesh>
        </group>
      </group>
    </group>
  )
}

