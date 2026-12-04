import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { DoubleSide, LatheGeometry, Object3D, Vector2 } from 'three'
import type { Mesh } from 'three'
import type { RoomId } from '../../shared/types'
import { WING_PIECES } from '../wingPieces'
import { DISPLAY, FUTURE, Glow, MONO } from './kit'
import { DAWN_FRAG, NEBULA_FRAG } from './shaders'
import { useBakedTexture, useCanvasTexture } from './util'

const TITLES: Record<RoomId, string> = {
  sante: 'SANTÉ',
  espace: 'ESPACE',
  numerique: 'NUMÉRIQUE',
  climat: 'CLIMAT',
  societe: 'SOCIÉTÉ',
}

const WALL = { w: 3, h: 3.6, d: 0.24, z: -0.5 }
/** A deep museum blue: art pops against it and it sits well with the night sky. */
const GALLERY = '#1b2638'
const PLINTH = '#cdbfa6'
const TITLE_INK = '#e8dcc2'

function titleDrawer(title: string) {
  return (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = GALLERY
    ctx.fillRect(0, 0, w, h)
    ctx.font = `600 ${Math.round(h * 0.42)}px ${MONO}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(h * 0.1)}px`
    ctx.fillStyle = TITLE_INK
    ctx.fillText(`SALLE ${title}  →`, w / 2, h / 2)
  }
}

function plaqueDrawer(name: string) {
  return (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = '#efe7d6'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#2a2622'
    ctx.textBaseline = 'middle'
    ctx.font = `italic 600 ${Math.round(h * 0.3)}px ${DISPLAY}`
    ctx.fillText(name, w * 0.08, h * 0.36)
    ctx.font = `${Math.round(h * 0.2)}px ${MONO}`
    ctx.fillStyle = '#6b645a'
    ctx.fillText('Huile numérique · 2046', w * 0.08, h * 0.72)
  }
}

const GILT = <meshPhysicalMaterial color="#c99a4b" metalness={1} roughness={0.38} clearcoat={0.3} />
const ART = { w: 2.2, h: 1.46 }

const PAINT_UNIFORMS = { uTime: { value: 8 }, uLight: { value: 1 } }

function Painting({ room }: { room: RoomId }) {
  const art = useBakedTexture(room === 'espace' ? NEBULA_FRAG : DAWN_FRAG, 1536, 1024, PAINT_UNIFORMS)
  const name = WING_PIECES[room].name
  const drawPlaque = useMemo(() => plaqueDrawer(name), [name])
  const plaque = useCanvasTexture(drawPlaque, 512, 128)
  return (
    <group position={[0, 1.95, WALL.z + WALL.d / 2]}>
      <mesh position={[0, 0, 0.04]}>
        <boxGeometry args={[ART.w + 0.36, ART.h + 0.36, 0.08]} />
        {GILT}
      </mesh>
      <mesh position={[0, 0, 0.05]}>
        <boxGeometry args={[ART.w + 0.2, ART.h + 0.2, 0.09]} />
        <meshStandardMaterial color="#3b2a1a" roughness={0.55} />
      </mesh>
      <mesh position={[0, 0, 0.06]}>
        <boxGeometry args={[ART.w + 0.08, ART.h + 0.08, 0.1]} />
        {GILT}
      </mesh>
      <mesh position={[0, 0, 0.111]}>
        <planeGeometry args={[ART.w, ART.h]} />
        <meshBasicMaterial map={art} color="#ebe6dc" toneMapped={false} />
      </mesh>
      <mesh position={[0, -ART.h / 2 - 0.42, 0.01]}>
        <planeGeometry args={[0.62, 0.155]} />
        <meshStandardMaterial map={plaque} roughness={0.7} />
      </mesh>
    </group>
  )
}

function Plinth({ w, h }: { w: number; h: number }) {
  return (
    <mesh position={[0, h / 2, 0.45]}>
      <boxGeometry args={[w, h, w]} />
      <meshStandardMaterial color={PLINTH} roughness={0.55} />
    </mesh>
  )
}

function useSpin(reduced: boolean, speed: number) {
  const ref = useRef<Mesh>(null)
  useFrame((_, dt) => {
    if (!reduced && ref.current) ref.current.rotation.y += Math.min(dt, 0.1) * speed
  })
  return ref
}

function KnotSculpture({ reduced }: { reduced: boolean }) {
  const spin = useSpin(reduced, 0.25)
  return (
    <>
      <Plinth w={0.75} h={1.05} />
      <mesh ref={spin} position={[0, 1.8, 0.45]}>
        <torusKnotGeometry args={[0.42, 0.13, 160, 24, 2, 3]} />
        <meshPhysicalMaterial color="#f4f1ea" roughness={0.22} clearcoat={0.6} clearcoatRoughness={0.25} sheen={0.3} />
      </mesh>
    </>
  )
}

const AMPHORA_PROFILE = [
  [0, 0],
  [0.16, 0],
  [0.2, 0.08],
  [0.38, 0.45],
  [0.42, 0.62],
  [0.36, 0.86],
  [0.16, 1.02],
  [0.13, 1.12],
  [0.2, 1.2],
  [0.21, 1.24],
].map(([x, y]) => new Vector2(x, y))

function Amphora() {
  const geometry = useMemo(() => new LatheGeometry(AMPHORA_PROFILE, 48), [])
  return (
    <>
      <Plinth w={0.7} h={0.85} />
      <group position={[0, 0.85, 0.45]}>
        <mesh geometry={geometry}>
          <meshPhysicalMaterial color="#a9562f" roughness={0.45} clearcoat={0.5} clearcoatRoughness={0.4} />
        </mesh>
        {[0.52, 0.72].map((y) => (
          <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.415, 0.018, 8, 48]} />
            <meshStandardMaterial color="#2b1d17" roughness={0.8} />
          </mesh>
        ))}
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.3, 1.0, 0]} rotation={[0, 0, (s * Math.PI) / 2]}>
            <torusGeometry args={[0.13, 0.028, 8, 24, Math.PI]} />
            <meshStandardMaterial color="#b9653b" roughness={0.7} />
          </mesh>
        ))}
      </group>
    </>
  )
}

function GlassPyramid({ reduced }: { reduced: boolean }) {
  const spin = useSpin(reduced, 0.4)
  return (
    <group position={[0, 0, 0.45]}>
      <mesh position={[0, 0.12, 0]}>
        <boxGeometry args={[1.7, 0.24, 1.7]} />
        <meshStandardMaterial color={PLINTH} roughness={0.6} />
      </mesh>
      <group position={[0, 0.24 + 0.8, 0]} rotation={[0, Math.PI / 4, 0]}>
        <mesh>
          <coneGeometry args={[1.05, 1.6, 4, 1, true]} />
          <meshPhysicalMaterial color="#bfe9f2" transparent opacity={0.28} roughness={0.05} metalness={0.2} clearcoat={1} depthWrite={false} side={DoubleSide} />
        </mesh>
        <mesh>
          <coneGeometry args={[1.052, 1.6, 4, 3, true]} />
          <meshBasicMaterial color={FUTURE} wireframe transparent opacity={0.55} toneMapped={false} />
        </mesh>
      </group>
      <mesh ref={spin} position={[0, 0.78, 0]}>
        <octahedronGeometry args={[0.2]} />
        <Glow color={FUTURE} base={1.1} />
      </mesh>
    </group>
  )
}

/**
 * A wing's museum piece, where its door used to be: a gallery wall carrying the room's name, and a painting,
 * sculpture or pyramid. Origin = wing position, +z faces the centre.
 */
export function WingPiece({ room, reduced }: { room: RoomId; reduced: boolean }) {
  const draw = useMemo(() => titleDrawer(TITLES[room]), [room])
  const title = useCanvasTexture(draw, 640, 80)
  const piece = WING_PIECES[room]
  const aim = useMemo(() => new Object3D(), [])

  return (
    <group>
      <mesh position={[0, WALL.h / 2, WALL.z]}>
        <boxGeometry args={[WALL.w, WALL.h, WALL.d]} />
        <meshStandardMaterial color={GALLERY} roughness={0.9} />
      </mesh>
      <mesh position={[0, WALL.h - 0.32, WALL.z + WALL.d / 2 + 0.005]}>
        <planeGeometry args={[2.6, 0.32]} />
        <meshStandardMaterial map={title} roughness={0.9} />
      </mesh>
      <mesh position={[0, WALL.h - 0.52, WALL.z + WALL.d / 2 + 0.006]}>
        <planeGeometry args={[2.2, 0.025]} />
        <meshPhysicalMaterial color="#c99a4b" metalness={1} roughness={0.35} />
      </mesh>
      <primitive object={aim} position={[0, piece.kind === 'painting' ? 1.95 : 1.3, WALL.z]} />
      <spotLight position={[0, 4.6, 2.6]} target={aim} angle={0.5} penumbra={0.7} intensity={14} distance={9} decay={1.6} color="#ffe6c4" />
      {piece.kind === 'painting' && <Painting room={room} />}
      {piece.kind === 'pyramid' && <GlassPyramid reduced={reduced} />}
      {piece.kind === 'sculpture' && (room === 'societe' ? <Amphora /> : <KnotSculpture reduced={reduced} />)}
    </group>
  )
}
