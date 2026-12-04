import type { ReactNode } from 'react'
import { useGuardMood } from '../shared/guardMood'
import { ROOM_IDS } from '../shared/types'
import type { Exhibit, RoomId } from '../shared/types'
import CameraRig from './CameraRig'
import Architecture, { CEILING, WALL_RADIUS, Wing } from './scene/Architecture'
import DefiProp from './scene/DefiProps'
import Highlight from './scene/Highlight'
import Sentinel from './scene/Sentinel'
import { hallFog } from './scene/fog'
import { NIGHT, NIGHT_3, TargetGroup } from './scene/kit'
import { positionOf, targetKey } from './targets'
import type { HallTarget } from './targets'

const FOG = hallFog(WALL_RADIUS, CEILING)

export interface HallSceneProps {
  /** Wings and défi objects to draw; highlights come from `highlights`. */
  targets: HallTarget[]
  highlights: Partial<Record<RoomId, Exhibit>>
  seen: ReadonlySet<string>
  /** Key (`targetKey`) of the hovered or pending target. */
  active: string | null
  focused: HallTarget | null
  reduced: boolean
  quality: 'high' | 'low'
  onHover: (key: string | null) => void
  onSelect: (t: HallTarget) => void
}

export default function HallScene({
  targets,
  highlights,
  seen,
  active,
  focused,
  reduced,
  quality,
  onHover,
  onSelect,
}: HallSceneProps) {
  const mood = useGuardMood()
  const focusedKey = focused && targetKey(focused)
  const isHot = (t: HallTarget) => {
    const key = targetKey(t)
    return key === active || key === focusedKey
  }
  const shown = ROOM_IDS.flatMap((room) => {
    const exhibit = highlights[room]
    return exhibit ? [{ room, exhibit }] : []
  })

  const place = (t: HallTarget, node: ReactNode) => (
    <TargetGroup
      key={targetKey(t)}
      target={t}
      position={positionOf(t)}
      hot={isHot(t)}
      reduced={reduced}
      onHover={onHover}
      onSelect={onSelect}
    >
      {node}
    </TargetGroup>
  )

  return (
    <>
      <color attach="background" args={[NIGHT]} />
      <fog attach="fog" args={[NIGHT, FOG.near, FOG.far]} />
      <hemisphereLight args={[NIGHT_3, NIGHT, 0.9]} />
      <Architecture pedestals={shown.map((s) => s.room)} reduced={reduced} quality={quality} />
      {targets.map((t) => {
        if (t.kind === 'wing') return place(t, <Wing room={t.room} />)
        if (t.kind !== 'defi') return null
        if (t.id === 'guard') return place(t, <Sentinel mood={mood} hot={isHot(t)} reduced={reduced} />)
        return place(t, <DefiProp id={t.id} />)
      })}
      {shown.map(({ room, exhibit }) =>
        place(
          { kind: 'highlight', room, exhibitId: exhibit.id },
          <Highlight exhibit={exhibit} room={room} seen={seen.has(exhibit.id)} reduced={reduced} />,
        ),
      )}
      <CameraRig focused={focused} reduced={reduced} />
    </>
  )
}
