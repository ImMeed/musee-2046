import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { defis } from '../defis/registry'
import type { DefiId } from '../defis/registry'
import { pickHighlights } from '../hall3d/highlights'
import type { HallTarget } from '../hall3d/targets'
import { hasWebGL } from '../hall3d/webgl'
import { useMuseum } from '../shared/museum'
import { useReducedMotion } from '../story/useMediaQuery'
import DefiDrawer from './DefiDrawer'
import DefisMenu from './DefisMenu'
import HallTour from './HallTour'
import { hallWings } from './wings'

export default function Hall() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { rooms, exhibits, votes, seen } = useMuseum()
  const root = useRef<HTMLDivElement>(null)
  const active = defis.find((d) => d.id === params.get('defi')) ?? null
  const activeId = active?.id ?? null
  const previous = useRef<DefiId | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const [webgl] = useState(hasWebGL)
  const reduced = useReducedMotion()

  const wings = useMemo(() => hallWings(rooms), [rooms])
  const highlights = useMemo(() => pickHighlights(rooms, exhibits, votes), [rooms, exhibits, votes])
  const focused = useMemo<HallTarget | null>(
    () => (activeId && activeId !== 'musee' ? { kind: 'defi', id: activeId } : null),
    [activeId],
  )

  useEffect(() => {
    const closed = previous.current
    if (closed && !activeId) {
      const el =
        (opener.current?.isConnected ? opener.current : null) ??
        root.current?.querySelector<HTMLElement>(`[data-defi="${closed}"]`) ??
        root.current?.querySelector<HTMLElement>(`a[href="/?defi=${closed}"]`)
      el?.focus()
      opener.current = null
    }
    previous.current = activeId
  }, [activeId])

  const open = useCallback(
    (t: HallTarget, el: HTMLElement | null) => {
      if (t.kind === 'defi') {
        opener.current = el
        setParams({ defi: t.id })
      } else {
        navigate(t.kind === 'wing' ? `/salle/${t.room}` : `/expo/${t.exhibitId}`)
      }
    },
    [setParams, navigate],
  )
  const close = useCallback(() => setParams({}), [setParams])
  const visit = useCallback(() => navigate('/visite'), [navigate])

  const footer = (
    <footer className="glass fixed bottom-4 left-1/2 z-10 w-fit max-w-[calc(100vw-2rem)] -translate-x-1/2 px-5 py-2.5">
      <DefisMenu />
    </footer>
  )
  const drawer = active && <DefiDrawer key={active.id} defi={active} scene={webgl} onClose={close} />

  return (
    <div ref={root}>
      <HallTour
        defis={defis}
        wings={wings}
        highlights={highlights}
        seen={seen}
        defi={focused}
        reduced={reduced}
        webgl={webgl}
        onOpenDefi={open}
        onVisit={visit}
      />
      {footer}
      {drawer}
    </div>
  )
}
