import type { ReactNode } from 'react'
import { useGuardMood } from '../shared/guardMood'
import { ROOM_IDS } from '../shared/types'
import type { Exhibit, RoomId } from '../shared/types'
import Architecture from './scene/Architecture'
import DefiProp from './scene/DefiProps'
import Highlight from './scene/Highlight'
import Lighting from './scene/Lighting'
import Sentinel from './scene/Sentinel'
import SolarSystem from './scene/SolarSystem'
import VisitPlus, { VISIT_KEY } from './scene/VisitPlus'
import { TargetGroup } from './scene/kit'
import { WingPiece } from './scene/WingPiece'
import { positionOf, targetKey } from './targets'
import type { HallTarget } from './targets'

/** Deep space seen through the glass; the sky dome paints over it. */
const SPACE = '#050816'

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
  onVisit?: () => void
  /** The camera rig, which the hall drives from the page scroll. */
  rig?: ReactNode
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
  onVisit,
  rig,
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
      <color attach="background" args={[SPACE]} />
      <Lighting />
      <SolarSystem reduced={reduced} />
      <Architecture pedestals={shown.map((s) => s.room)} quality={quality} />
      {targets.map((t) => {
        if (t.kind === 'wing') return place(t, <WingPiece room={t.room} reduced={reduced} />)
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
      <VisitPlus hot={active === VISIT_KEY} reduced={reduced} onHover={onHover} onVisit={onVisit} />
      {rig}
    </>
  )
}
