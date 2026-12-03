import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { defis } from '../defis/registry'
import type { DefiId } from '../defis/registry'
import DefiDrawer from './DefiDrawer'
import DefisMenu from './DefisMenu'
import Hotspot from './Hotspot'

const Hall3D = lazy(() => import('../hall3d/Hall3D'))

export default function Hall() {
  const [params, setParams] = useSearchParams()
  const root = useRef<HTMLDivElement>(null)
  const active = defis.find((d) => d.id === params.get('defi')) ?? null
  const activeId = active?.id ?? null
  const previous = useRef<DefiId | null>(null)
  const [view3d, setView3d] = useState(false)

  useEffect(() => {
    if (previous.current && !activeId) {
      root.current?.querySelector<HTMLElement>(`[data-defi="${previous.current}"]`)?.focus()
    }
    previous.current = activeId
  }, [activeId])

  const open = useCallback((id: DefiId) => setParams({ defi: id }), [setParams])
  const close = useCallback(() => setParams({}), [setParams])

  return (
    <div ref={root} className="hall-bg relative min-h-screen overflow-hidden">
      <header className="relative z-10 px-6 pt-8 text-center">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Musée 2046</h1>
        <p className="mt-2 text-stone-200">Vos souvenirs du futur s'effacent. Approchez un objet.</p>
      </header>
      <button
        type="button"
        aria-pressed={view3d}
        onClick={() => setView3d((v) => !v)}
        className="absolute top-4 right-4 z-20 rounded border border-stone-400 bg-stone-900/80 px-3 py-1 text-sm text-stone-100 hover:border-amber-300 focus-visible:outline-2 focus-visible:outline-amber-300"
      >
        Vue 3D
      </button>
      <div className="absolute inset-0">
        {view3d ? (
          <Suspense fallback={<p className="pt-40 text-center text-stone-200">Chargement de la salle…</p>}>
            <Hall3D defis={defis} onOpen={(id) => open(id)} />
          </Suspense>
        ) : (
          defis.map((defi) => <Hotspot key={defi.id} defi={defi} onOpen={open} />)
        )}
      </div>
      <footer className="absolute inset-x-0 bottom-0 z-10 bg-stone-950/60 px-6 py-3">
        <DefisMenu />
      </footer>
      {active && <DefiDrawer key={active.id} defi={active} onClose={close} />}
    </div>
  )
}
