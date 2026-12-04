import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import type { Group, Mesh } from 'three'
import { AMBER, FUTURE, Practical } from './kit'
import { applyGlow, useHotLevel } from './util'

export const VISIT_KEY = 'visit:tour'

interface VisitPlusProps {
  hot: boolean
  reduced: boolean
  onHover: (key: string | null) => void
  onVisit?: () => void
}

/**
 * Floating, rotating 3D plus artifact standing in the hall foreground;
 * clicking it opens the guided /visite exhibition.
 */
export default function VisitPlus({ hot, reduced, onHover, onVisit }: VisitPlusProps) {
  const root = useRef<Group>(null)
  const rotor = useRef<Group>(null)
  const ring = useRef<Mesh>(null)

  const apply = useMemo(
    () => (level: number) => {
      if (root.current) applyGlow(root.current, level)
    },
    [],
  )
  useHotLevel(hot, reduced, apply)

  useFrame(({ clock }, dt) => {
    if (reduced) return
    const step = Math.min(dt, 0.1)
    if (rotor.current) {
      rotor.current.position.y = Math.sin(clock.elapsedTime * 1.9) * 0.14
      rotor.current.rotation.y += step * 0.85
    }
    if (ring.current) ring.current.rotation.z -= step * 0.45
  })

  return (
    <group
      ref={root}
      position={[4.5, 1.05, 1.4]}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation()
        onHover(VISIT_KEY)
      }}
      onPointerOut={() => onHover(null)}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation()
        onVisit?.()
      }}
    >
      <group ref={rotor} rotation={[0.14, 0, 0.08]}>
        <mesh>
          <boxGeometry args={[0.18, 0.82, 0.18]} />
          <meshPhysicalMaterial
            color={FUTURE}
            emissive={FUTURE}
            emissiveIntensity={0.85}
            userData={{ glow: 0.85 }}
            roughness={0.2}
            metalness={0.35}
            clearcoat={0.8}
          />
        </mesh>
        <mesh>
          <boxGeometry args={[0.82, 0.18, 0.18]} />
          <meshPhysicalMaterial
            color={FUTURE}
            emissive={FUTURE}
            emissiveIntensity={0.85}
            userData={{ glow: 0.85 }}
            roughness={0.2}
            metalness={0.35}
            clearcoat={0.8}
          />
        </mesh>
        <mesh ref={ring} rotation={[Math.PI / 2.2, 0.3, 0]}>
          <torusGeometry args={[0.62, 0.018, 12, 64]} />
          <meshStandardMaterial
            color={AMBER}
            emissive={AMBER}
            emissiveIntensity={0.75}
            userData={{ glow: 0.75 }}
            roughness={0.3}
            metalness={0.6}
          />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.68, 12, 12]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>
      <mesh position={[0, -1.045, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.4, 0.45, 48]} />
        <meshBasicMaterial color={FUTURE} transparent opacity={0.35} depthWrite={false} toneMapped={false} />
      </mesh>
      <Practical base={1.8} color={FUTURE} position={[0, 0, 0.4]} distance={3.5} />
    </group>
  )
}
