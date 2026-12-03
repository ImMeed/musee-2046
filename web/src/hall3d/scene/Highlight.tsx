import { useFrame } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Mesh } from 'three'
import type { Group, Material, Object3D } from 'three'
import type { Exhibit, RoomId } from '../../shared/types'
import SlotModel from '../models/SlotModel'
import { AMBER, BONE, BONE_DIM, DISPLAY, FUTURE, Glow, MEMORY, MONO, NIGHT_2, NIGHT_3 } from './kit'
import { useCanvasTexture } from './util'
import { CASE_H, DisplayCaseStandIn, PEDESTAL_H, RoomSymbol } from './standins'

export const CROSSFADE_MS = 400

const original = new WeakMap<Material, { opacity: number; transparent: boolean }>()

function setOpacity(root: Object3D, k: number) {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return
    const materials: Material[] = Array.isArray(node.material) ? node.material : [node.material]
    for (const m of materials) {
      let base = original.get(m)
      if (!base) {
        base = { opacity: m.opacity, transparent: m.transparent }
        original.set(m, base)
      }
      m.transparent = k < 1 || base.transparent
      m.opacity = base.opacity * k
    }
  })
}

/** Fades its children in or out over CROSSFADE_MS; instant under reduced motion. */
function Fader({ out, reduced, children }: { out: boolean; reduced: boolean; children: ReactNode }) {
  const group = useRef<Group>(null)
  const start = useRef(0)
  const done = useRef(reduced)

  useLayoutEffect(() => {
    start.current = performance.now()
    if (group.current && !reduced) setOpacity(group.current, out ? 1 : 0)
  }, [out, reduced])

  useFrame(() => {
    if (done.current || !group.current) return
    const k = Math.min((performance.now() - start.current) / CROSSFADE_MS, 1)
    setOpacity(group.current, out ? 1 - k : k)
    if (k >= 1) done.current = true
  })

  return <group ref={group}>{children}</group>
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width > width && line) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

function cardDrawer(exhibit: Exhibit, seen: boolean) {
  return (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const imagined = exhibit.kind === 'imagined'
    ctx.fillStyle = NIGHT_2
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = seen ? NIGHT_3 : MEMORY
    ctx.lineWidth = 3
    if (!seen) ctx.setLineDash([12, 8])
    ctx.strokeRect(6, 6, w - 12, h - 12)
    ctx.setLineDash([])
    if (imagined && seen) {
      ctx.fillStyle = FUTURE
      ctx.fillRect(6, 6, 6, h - 12)
    }
    ctx.textBaseline = 'top'
    ctx.font = `600 22px ${MONO}`
    ctx.fillStyle = !seen ? MEMORY : imagined ? FUTURE : AMBER
    ctx.fillText(`${exhibit.year} · ${imagined ? 'IMAGINÉ' : 'RÉEL'}`, 30, 28)
    ctx.font = `bold 40px ${DISPLAY}`
    ctx.fillStyle = seen ? BONE : BONE_DIM
    wrap(ctx, exhibit.title, w - 60)
      .slice(0, 3)
      .forEach((line, i) => ctx.fillText(line, 30, 70 + i * 46))
    if (!seen) {
      ctx.fillStyle = 'rgb(10 15 28 / 0.35)'
      for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1)
    }
  }
}

function Card({ exhibit, seen }: { exhibit: Exhibit; seen: boolean }) {
  const draw = useMemo(() => cardDrawer(exhibit, seen), [exhibit, seen])
  const map = useCanvasTexture(draw, 512, 256)
  return (
    <mesh position={[0, PEDESTAL_H * 0.62, 0.405]} rotation={[-0.12, 0, 0]}>
      <planeGeometry args={[0.7, 0.35]} />
      <Glow color={BONE} base={seen ? 0.9 : 0.6} map={map} />
    </mesh>
  )
}

function Exhibited({ exhibit, room, seen }: { exhibit: Exhibit; room: RoomId; seen: boolean }) {
  const [model, setModel] = useState<Object3D | null>(null)
  const onLoad = useCallback((scene: Object3D) => setModel(scene), [])

  useEffect(() => {
    model?.traverse((node) => {
      if (!(node instanceof Mesh)) return
      for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
        if ('wireframe' in m) m.wireframe = !seen
      }
    })
  }, [model, seen])

  return (
    <>
      <group position={[0, PEDESTAL_H + CASE_H / 2 + 0.02, 0]}>
        <SlotModel slot={`highlight:${exhibit.id}`} onLoad={onLoad} fallback={<RoomSymbol room={room} seen={seen} />} />
      </group>
      <Card exhibit={exhibit} seen={seen} />
    </>
  )
}

interface HighlightProps {
  exhibit: Exhibit
  room: RoomId
  seen: boolean
  reduced: boolean
}

/** A wing's highlight: pedestal, glass case, the exhibit's model or room symbol, and its card. */
export default function Highlight({ exhibit, room, seen, reduced }: HighlightProps) {
  const [current, setCurrent] = useState(exhibit)
  const [leaving, setLeaving] = useState<Exhibit | null>(null)
  if (current !== exhibit) {
    if (current.id !== exhibit.id) setLeaving(reduced ? null : current)
    setCurrent(exhibit)
  }

  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => setLeaving(null), CROSSFADE_MS)
    return () => window.clearTimeout(timer)
  }, [leaving])

  return (
    <>
      <SlotModel slot="prop:display-case" fallback={<DisplayCaseStandIn />} />
      <Fader key={current.id} out={false} reduced={reduced}>
        <Exhibited exhibit={current} room={room} seen={seen} />
      </Fader>
      {leaving && (
        <Fader key={`out:${leaving.id}`} out reduced={reduced}>
          <Exhibited exhibit={leaving} room={room} seen={seen} />
        </Fader>
      )}
    </>
  )
}
