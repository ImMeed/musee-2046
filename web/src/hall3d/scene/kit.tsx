import type { ThreeElements, ThreeEvent } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { DoubleSide } from 'three'
import type { CanvasTexture, Group } from 'three'
import { targetKey } from '../targets'
import { applyGlow, faceCentre, useHotLevel } from './util'
import type { HallTarget, Vec3 } from '../targets'

// Same hex values as the @theme tokens in index.css.
export const NIGHT = '#0a0f1c'
export const NIGHT_2 = '#121a2c'
export const NIGHT_3 = '#1c2740'
export const BONE = '#ece8df'
export const BONE_DIM = '#b9b4a8'
export const AMBER = '#ffb347'
export const AMBER_DEEP = '#c9781f'
export const FUTURE = '#5ee6e0'
export const MEMORY = '#8a8f9c'

/** Powder-coated graphite steel for stands, frames and fittings. */
export const SOLID = '#2a2d33'
export const MONO = '"JetBrains Mono", Consolas, monospace'
export const DISPLAY = 'Archivo, "Helvetica Neue", Arial, sans-serif'

export function Solid({ color = SOLID, rough = 0.5 }: { color?: string; rough?: number }) {
  return <meshStandardMaterial color={color} roughness={rough} metalness={0.35} />
}

export const BRASS = '#c99a4b'
export const TRAVERTINE = '#b9ab92'

export function Brass({ rough = 0.32 }: { rough?: number }) {
  return <meshPhysicalMaterial color={BRASS} metalness={1} roughness={rough} clearcoat={0.2} />
}

/** Emissive surface whose brightness follows its object's light level. */
export function Glow({ color, base, map }: { color: string; base: number; map?: CanvasTexture }) {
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
export function Practical({ base, ...props }: { base: number } & ThreeElements['pointLight']) {
  return <pointLight {...props} intensity={base} decay={2} userData={{ glow: base }} />
}

interface TargetGroupProps {
  target: HallTarget
  position: Vec3
  hot: boolean
  reduced: boolean
  onHover: (key: string | null) => void
  onSelect: (t: HallTarget) => void
  children: ReactNode
}

/** A clickable hall target whose own lights brighten when it is hot. */
export function TargetGroup({ target, position, hot, reduced, onHover, onSelect, children }: TargetGroupProps) {
  const group = useRef<Group>(null)
  const apply = useMemo(
    () => (level: number) => {
      if (group.current) applyGlow(group.current, level)
    },
    [],
  )
  useHotLevel(hot, reduced, apply)

  return (
    <group
      ref={group}
      position={position}
      rotation={faceCentre(position)}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation()
        onHover(targetKey(target))
      }}
      onPointerOut={() => onHover(null)}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation()
        onSelect(target)
      }}
    >
      {children}
    </group>
  )
}
