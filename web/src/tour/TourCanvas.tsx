import { Environment, Lightformer, useGLTF, useTexture } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import type { RefObject } from 'react'
import { AgXToneMapping, Object3D, PCFShadowMap } from 'three'
import ScrollRig from '../motion/ScrollRig'
import type { RigFocus } from '../motion/ScrollRig'
import { loadManifest, useManifest } from '../hall3d/models/manifest'
import type { PicturePlacement } from './layout'
import { HALF_W, OBJECT_CENTRE, PLINTH, pictureFrame } from './layout'
import type { Vec3 } from './layout'
import { buildPath, STOP_IDS } from './path'
import type { TourPath } from './path'
import { Picture, PlinthObject } from './Exhibits3D'
import type { Settle } from './Exhibits3D'
import { TOUR_EXHIBITS, fileUrl } from './exhibits'
import Room from './Room'
import { COLORS } from './layout'
import { inspectPose } from './inspect'
import type { PanelLayout } from './inspect'


export interface TourCanvasProps {
  eventSource: RefObject<HTMLElement | null>
  /** Scroll progress 0..1, written by the page on scroll. */
  scroll: RefObject<number>
  inspected: string | null
  hovered: string | null
  layout: PanelLayout
  reduced: boolean
  finePointer: boolean
  onHover: (id: string | null, e?: ThreeEvent<PointerEvent>) => void
  onSelect: (id: string) => void
  onSettle: Settle
}

function Spot({ from, to, intensity, angle, shadow = false }: { from: Vec3; to: Vec3; intensity: number; angle: number; shadow?: boolean }) {
  const target = useMemo(() => new Object3D(), [])
  return (
    <>
      <primitive object={target} position={to} />
      <spotLight
        position={from}
        target={target}
        intensity={intensity}
        angle={angle}
        penumbra={0.85}
        decay={2}
        color="#fff6ea"
        castShadow={shadow}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
    </>
  )
}

function pictureLightFrom(p: PicturePlacement): Vec3 {
  const { centre, normal } = pictureFrame(p)
  return [centre[0] + normal[0] * 2.4, 4.95, centre[2]]
}

/** Restrained lighting: soft overhead light from the environment, one shadowing spot on the object, one per picture. */
function Lighting() {
  const pictures = TOUR_EXHIBITS.filter((e) => e.kind === 'picture')
  return (
    <>
      <hemisphereLight args={['#dde5ee', '#2f3135', 0.45]} />
      <Environment resolution={128} environmentIntensity={0.55}>
        {[-2.04, 2.04].map((x) => (
          <Lightformer key={x} form="rect" intensity={2.2} position={[x, 5.1, -3]} rotation-x={Math.PI / 2} scale={[0.4, 20, 1]} />
        ))}
        <Lightformer form="rect" intensity={0.5} color={COLORS.accent} position={[0, 2, -12]} scale={[10, 3, 1]} />
        <Lightformer form="rect" intensity={0.35} position={[-HALF_W, 2.5, -3]} rotation-y={Math.PI / 2} scale={[20, 4, 1]} />
        <Lightformer form="rect" intensity={0.35} position={[HALF_W, 2.5, -3]} rotation-y={-Math.PI / 2} scale={[20, 4, 1]} />
      </Environment>
      <Spot from={[0.5, 5.0, PLINTH.at[2] + 0.5]} to={OBJECT_CENTRE} intensity={55} angle={0.34} shadow />
      {pictures.map((e) => (
        <Spot key={e.id} from={pictureLightFrom(e.placement)} to={pictureFrame(e.placement).centre} intensity={34} angle={0.42} />
      ))}
    </>
  )
}

/** Starts every exhibit file downloading as soon as the manifest is in, before the scene asks for it. */
function usePreload() {
  useEffect(() => {
    let live = true
    void loadManifest().then((entries) => {
      if (!live) return
      for (const e of TOUR_EXHIBITS) {
        const entry = entries.get(e.slot)
        if (!entry) continue
        if (e.kind === 'picture') useTexture.preload(fileUrl(entry.file))
        else useGLTF.preload(fileUrl(entry.file))
      }
    })
    return () => {
      live = false
    }
  }, [])
}

function Scene(props: TourCanvasProps & { path: TourPath }) {
  const { path, scroll, inspected, hovered, layout, reduced, finePointer, onHover, onSelect, onSettle } = props
  const manifest = useManifest()
  const [manifestReady, setManifestReady] = useState(false)
  useEffect(() => {
    let live = true
    void loadManifest().then(() => {
      if (live) setManifestReady(true)
    })
    return () => {
      live = false
    }
  }, [])
  const aspect = useThree((s) => s.size.width / s.size.height)
  const focus = useMemo<RigFocus | null>(() => {
    const e = TOUR_EXHIBITS.find((t) => t.id === inspected)
    return e ? { pose: inspectPose(path, e, layout, aspect), stop: STOP_IDS.indexOf(e.stop) } : null
  }, [inspected, path, layout, aspect])

  return (
    <>
      <color attach="background" args={['#0b0d10']} />
      <Lighting />
      <Room />
      {TOUR_EXHIBITS.map((e) => {
        const interactive = { hot: hovered === e.id || inspected === e.id, reduced, onHover, onSelect }
        return e.kind === 'picture' ? (
          <Picture
            key={e.id}
            exhibit={e}
            entry={manifest.get(e.slot)}
            manifestReady={manifestReady}
            onSettle={onSettle}
            {...interactive}
          />
        ) : (
          <PlinthObject
            key={e.id}
            exhibit={e}
            manifestReady={manifestReady}
            hasEntry={manifest.has(e.slot)}
            onSettle={onSettle}
            {...interactive}
          />
        )
      })}
      <ScrollRig path={path} scroll={scroll} focus={focus} reduced={reduced} parallax={finePointer} />
    </>
  )
}

function Sized(props: TourCanvasProps) {
  const aspect = useThree((s) => s.size.width / s.size.height)
  const path = useMemo(() => buildPath(aspect), [aspect])
  return <Scene {...props} path={path} />
}

export default function TourCanvas(props: TourCanvasProps) {
  usePreload()
  return (
    <Canvas
      eventSource={props.eventSource as RefObject<HTMLElement>}
      eventPrefix="client"
      shadows={{ type: PCFShadowMap }}
      dpr={[1, 1.5]}
      camera={{ position: [0, 1.72, 6.2], fov: 40, near: 0.05, far: 60 }}
      gl={{ antialias: true }}
      onCreated={({ gl }) => {
        gl.toneMapping = AgXToneMapping
        gl.toneMappingExposure = 1.15
      }}
    >
      <Sized {...props} />
    </Canvas>
  )
}
