import { RoundedBox, useTexture } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { useFrame } from '@react-three/fiber'
import { Component, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { Box3, CanvasTexture, Mesh, SRGBColorSpace, Vector3 } from 'three'
import type { Group, MeshBasicMaterial, Object3D, Texture } from 'three'
import type { ModelEntry, Slot } from '../hall3d/models/manifest'
import SlotModel from '../hall3d/models/SlotModel'
import { damp } from '../hall3d/camera'
import type { ObjectExhibit, PictureExhibit } from './exhibits'
import { fileUrl } from './exhibits'
import { FRAME, OBJECT_SIZE, PICTURE_H, PLINTH, pictureFrame } from './layout'
import { COLORS } from './layout'
import { FloorShade } from './Room'

export type Settle = (id: string, state: 'ready' | 'failed') => void

interface Interactive {
  hot: boolean
  reduced: boolean
  onHover: (id: string | null, e?: ThreeEvent<PointerEvent>) => void
  onSelect: (id: string) => void
}

const MAX_PICTURE_W = 2.6

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

/** Clicks only: a touch that scrolled the page or a mouse drag is not a selection. */
function handlers(id: string, { onHover, onSelect }: Interactive) {
  return {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      onHover(id, e)
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => onHover(id, e),
    onPointerOut: () => onHover(null),
    onClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation()
      if (e.delta <= 8) onSelect(id)
    },
  }
}

/** A 0..1 light level that eases towards `on`. */
function useLevel(on: boolean, reduced: boolean, apply: (k: number) => void) {
  const level = useRef(on ? 1 : 0)
  useFrame((_, dt) => {
    const goal = on ? 1 : 0
    if (Math.abs(level.current - goal) < 1e-3) return
    level.current = reduced ? goal : damp(level.current, goal, 10, Math.min(dt, 0.1))
    apply(level.current)
  })
  useLayoutEffect(() => apply(level.current), [apply])
}

/* ---------- pictures ---------- */

function drawNotice(label: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 300
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#1a1d22'
    ctx.fillRect(0, 0, 512, 300)
    ctx.strokeStyle = '#3a3f47'
    ctx.setLineDash([10, 8])
    ctx.lineWidth = 2
    ctx.strokeRect(14, 14, 484, 272)
    ctx.fillStyle = '#9aa0a8'
    ctx.font = '600 22px "JetBrains Mono", Consolas, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, 256, 150)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function Notice({ label, w, h, onShow }: { label: string; w: number; h: number; onShow?: () => void }) {
  const map = useMemo(() => drawNotice(label), [label])
  useEffect(() => () => map.dispose(), [map])
  useEffect(() => onShow?.(), [onShow])
  return (
    <mesh>
      <planeGeometry args={[w, h]} />
      <meshStandardMaterial map={map} roughness={0.9} />
    </mesh>
  )
}

function prepareImage(t: Texture) {
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  t.needsUpdate = true
}

function Image({ url, w, h, onReady }: { url: string; w: number; h: number; onReady: () => void }) {
  const map = useTexture(url)
  useLayoutEffect(() => prepareImage(map), [map])
  useEffect(() => onReady(), [onReady])
  return (
    <mesh>
      <planeGeometry args={[w, h]} />
      {/* A touch of emission keeps the image legible away from the picture light. */}
      <meshStandardMaterial map={map} emissiveMap={map} emissive="#ffffff" emissiveIntensity={0.1} roughness={0.82} />
    </mesh>
  )
}

function drawHalo() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, 256, 256)
    ctx.filter = 'blur(22px)'
    ctx.fillStyle = '#fff'
    ctx.fillRect(48, 48, 160, 160)
  }
  return new CanvasTexture(canvas)
}

interface PictureProps extends Interactive {
  exhibit: PictureExhibit
  entry: ModelEntry | undefined
  manifestReady: boolean
  onSettle: Settle
}

/** A framed image floating off the wall, with a cool backlight that brightens when it is hot. */
export function Picture({ exhibit, entry, manifestReady, onSettle, ...interactive }: PictureProps) {
  const w = Math.min(PICTURE_H * exhibit.aspect, MAX_PICTURE_W)
  const h = w / exhibit.aspect
  const { centre, normal } = pictureFrame(exhibit.placement)
  const halo = useMemo(() => drawHalo(), [])
  useEffect(() => () => halo.dispose(), [halo])
  const haloMat = useRef<MeshBasicMaterial>(null)
  const apply = useCallback((k: number) => {
    if (haloMat.current) haloMat.current.opacity = 0.16 + 0.34 * k
  }, [])
  useLevel(interactive.hot, interactive.reduced, apply)

  const ready = useCallback(() => onSettle(exhibit.id, 'ready'), [onSettle, exhibit.id])
  const failed = useCallback(() => onSettle(exhibit.id, 'failed'), [onSettle, exhibit.id])
  const unavailable = <Notice label="Image indisponible" w={w} h={h} onShow={failed} />

  let face: ReactNode = <Notice label="Chargement…" w={w} h={h} />
  if (entry) {
    face = (
      <Boundary key={entry.file} fallback={unavailable}>
        <Suspense fallback={face}>
          <Image url={fileUrl(entry.file)} w={w} h={h} onReady={ready} />
        </Suspense>
      </Boundary>
    )
  } else if (manifestReady) {
    face = unavailable
  }

  return (
    <group position={centre} rotation-y={Math.atan2(normal[0], normal[2])} {...handlers(exhibit.id, interactive)}>
      <mesh position={[0, 0, -0.035]}>
        <planeGeometry args={[w + 1.1, h + 1.1]} />
        <meshBasicMaterial
          ref={haloMat}
          alphaMap={halo}
          color={COLORS.accent}
          transparent
          opacity={0.16}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <RoundedBox args={[w + 2 * FRAME, h + 2 * FRAME, 0.05]} radius={0.012} smoothness={3} position={[0, 0, -0.026]}>
        <meshStandardMaterial color="#17191d" roughness={0.38} metalness={0.6} />
      </RoundedBox>
      <group position={[0, 0, 0.001]}>{face}</group>
    </group>
  )
}

/* ---------- object ---------- */

const GOLD = '#c9a24a'

/** Stand-in telescope (gold hex mirror over a sunshield) while the model loads, or if it fails. */
function TelescopeStandIn() {
  const hexes = useMemo(() => {
    const r = 0.13
    const cells: [number, number][] = [[0, 0]]
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6
      cells.push([Math.cos(a) * r * 1.8, Math.sin(a) * r * 1.8])
    }
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      cells.push([Math.cos(a) * r * 3.1, Math.sin(a) * r * 3.1])
      cells.push([Math.cos(a + Math.PI / 6) * r * 3.6, Math.sin(a + Math.PI / 6) * r * 3.6])
    }
    return cells
  }, [])
  return (
    <group>
      <mesh position={[0, 0.06, 0]} rotation-y={Math.PI / 4} castShadow>
        <boxGeometry args={[1.2, 0.03, 0.7]} />
        <meshStandardMaterial color="#b6a6c9" roughness={0.35} metalness={0.4} />
      </mesh>
      <group position={[0, 0.62, -0.05]} rotation-x={-0.25}>
        {hexes.map(([x, y]) => (
          <mesh key={`${x}:${y}`} position={[x, y, 0]} rotation-x={Math.PI / 2} castShadow>
            <cylinderGeometry args={[0.125, 0.125, 0.025, 6]} />
            <meshStandardMaterial color={GOLD} roughness={0.22} metalness={1} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.03, 0.03, 0.5, 8]} />
        <meshStandardMaterial color="#2a2d33" roughness={0.5} />
      </mesh>
    </group>
  )
}

/** Scales and seats a loaded model so its largest side is OBJECT_SIZE, centred on the plinth top. */
function fitOnPlinth(fit: Group) {
  fit.scale.setScalar(1)
  fit.position.set(0, 0, 0)
  fit.updateWorldMatrix(true, true)
  const box = new Box3().setFromObject(fit)
  if (box.isEmpty()) return
  const parent = new Vector3()
  fit.parent?.getWorldPosition(parent)
  const size = box.getSize(new Vector3())
  const s = OBJECT_SIZE / Math.max(size.x, size.y, size.z)
  const centre = box.getCenter(new Vector3()).sub(parent)
  fit.scale.setScalar(s)
  fit.position.set(-centre.x * s, -(box.min.y - parent.y) * s + 0.03, -centre.z * s)
}

interface ObjectProps extends Interactive {
  exhibit: ObjectExhibit
  manifestReady: boolean
  hasEntry: boolean
  onSettle: Settle
}

/** The plinth, its floor shade and accent line, and the exhibit's model fitted on top. */
export function PlinthObject({ exhibit, manifestReady, hasEntry, onSettle, ...interactive }: ObjectProps) {
  const fit = useRef<Group>(null)
  const line = useRef<MeshBasicMaterial>(null)
  const apply = useCallback((k: number) => {
    if (line.current) line.current.opacity = 0.35 + 0.65 * k
  }, [])
  useLevel(interactive.hot, interactive.reduced, apply)

  useEffect(() => {
    if (manifestReady && !hasEntry) onSettle(exhibit.id, 'failed')
  }, [manifestReady, hasEntry, onSettle, exhibit.id])

  const onLoad = useCallback(
    (scene: Object3D) => {
      scene.traverse((node) => {
        if (node instanceof Mesh) {
          node.castShadow = true
          node.receiveShadow = true
        }
      })
      if (fit.current) fitOnPlinth(fit.current)
      onSettle(exhibit.id, 'ready')
    },
    [onSettle, exhibit.id],
  )

  const onFail = useCallback(() => onSettle(exhibit.id, 'failed'), [onSettle, exhibit.id])

  const [x, , z] = PLINTH.at
  return (
    <group position={[x, 0, z]} {...handlers(exhibit.id, interactive)}>
      <FloorShade at={[0, 0]} size={PLINTH.width * 2.6} opacity={0.75} />
      <RoundedBox
        args={[PLINTH.width, PLINTH.height, PLINTH.width]}
        radius={0.035}
        smoothness={4}
        position={[0, PLINTH.height / 2, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#cfcdc8" roughness={0.5} />
      </RoundedBox>
      <mesh position={[0, 0.035, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[PLINTH.width * 0.72, PLINTH.width * 0.735, 4, 1, Math.PI / 4]} />
        <meshBasicMaterial ref={line} color={COLORS.accent} transparent opacity={0.35} toneMapped={false} />
      </mesh>
      <group position={[0, PLINTH.height, 0]} rotation-y={exhibit.turn}>
        <group ref={fit}>
          <SlotModel slot={exhibit.slot as Slot} onLoad={onLoad} onFail={onFail} fallback={<TelescopeStandIn />} />
        </group>
      </group>
    </group>
  )
}
