import SlotModel from '../models/SlotModel'
import type { HallDefiId } from '../targets'
import { AMBER, FUTURE, Practical } from './kit'
import {
  CrtStandIn,
  DeskStandIn,
  PANEL_Y,
  ScoreboardStandIn,
  TypewriterStandIn,
  VisitorsStandIn,
} from './standins'

function Terminal() {
  return (
    <>
      <SlotModel slot="prop:crt" fallback={<CrtStandIn />} />
      <Practical base={2.5} color={AMBER} position={[0, 1.12, 0.85]} distance={4} />
    </>
  )
}

function Desk() {
  return (
    <>
      <SlotModel slot="prop:desk" fallback={<DeskStandIn />} />
      <group position={[-0.25, 0.82, 0]}>
        <SlotModel slot="prop:typewriter" fallback={<TypewriterStandIn />} />
      </group>
      <Practical base={2.5} color={AMBER} position={[0.5, 1.02, 0.1]} distance={3} />
    </>
  )
}

function Scoreboard() {
  return (
    <>
      <SlotModel slot="prop:scoreboard" fallback={<ScoreboardStandIn />} />
      <Practical base={2} color={AMBER} position={[0, PANEL_Y, 0.8]} distance={3.5} />
    </>
  )
}

function VisitorsWall() {
  return (
    <>
      <VisitorsStandIn />
      <Practical base={1.6} color={FUTURE} position={[0, PANEL_Y, 0.8]} distance={3.5} />
    </>
  )
}

const PROPS = { terminal: Terminal, docagent: Desk, halloffame: Scoreboard, visitors: VisitorsWall }

/** The défi object along the wall; the guard is the sentinel and lives in Sentinel.tsx. */
export default function DefiProp({ id }: { id: Exclude<HallDefiId, 'guard'> }) {
  const Prop = PROPS[id]
  return <Prop />
}
