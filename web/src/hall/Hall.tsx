import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { defis } from '../defis/registry'
import type { DefiId } from '../defis/registry'
import { pickHighlights } from '../hall3d/highlights'
import type { HallTarget } from '../hall3d/targets'
import { hasWebGL } from '../hall3d/webgl'
import { useMuseum } from '../shared/museum'
import DefiDrawer from './DefiDrawer'
import DefisMenu from './DefisMenu'
import Hall2D from './Hall2D'
import { hallWings } from './wings'

const Hall3D = lazy(() => import('../hall3d/Hall3D'))

const VIEW_KEY = 'musee-2046:hall-view'

function readPrefers2d() {
  try {
    return localStorage.getItem(VIEW_KEY) === '2d'
  } catch {
    return false
  }
}

function savePrefers2d(value: boolean) {
  try {
    localStorage.setItem(VIEW_KEY, value ? '2d' : '3d')
  } catch {
    // Storage can be blocked (private mode); the choice then lasts for this visit only.
  }
}

/** Falls back to the 2D hall if the 3D chunk or the WebGL context fails at runtime. */
class Fallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export default function Hall() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { rooms, exhibits, votes, seen, peers } = useMuseum()
  const root = useRef<HTMLDivElement>(null)
  const active = defis.find((d) => d.id === params.get('defi')) ?? null
  const activeId = active?.id ?? null
  const previous = useRef<DefiId | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const [webgl] = useState(hasWebGL)
  const [prefers2d, setPrefers2d] = useState(readPrefers2d)
  const show3d = webgl && !prefers2d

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

  const toggleView = () => {
    savePrefers2d(!prefers2d)
    setPrefers2d(!prefers2d)
  }

  const hall2d = <Hall2D defis={defis} wings={wings} highlights={highlights} seen={seen} onOpen={open} />

  return (
    <div ref={root} className="relative min-h-screen overflow-hidden bg-night text-bone">
      <div className="absolute inset-0">
        {show3d ? (
          <Fallback fallback={hall2d}>
            <Suspense
              fallback={
                <p className="hall-bg absolute inset-0 pt-56 text-center font-mono text-xs tracking-[0.25em] text-bone-dim uppercase">
                  Les lumières s'allument…
                </p>
              }
            >
              <Hall3D defis={defis} wings={wings} highlights={highlights} seen={seen} focused={focused} onOpen={open} />
            </Suspense>
          </Fallback>
        ) : (
          hall2d
        )}
      </div>
      <header className="pointer-events-none relative z-10 px-6 pt-8 sm:px-10">
        <p className="font-mono text-xs tracking-[0.25em] text-bone-dim uppercase">Hall · 2046</p>
        <h1 className="mt-3 font-display text-5xl leading-none font-bold tracking-tight sm:text-7xl">Musée 2046</h1>
        <p className="mt-3 max-w-md text-bone-dim">Vos souvenirs du futur s'effacent. Approchez un objet.</p>
        {peers.length > 0 && (
          <p className="mt-4 font-mono text-xs tracking-[0.2em] text-bone-dim uppercase">
            <span className="text-amber tabular-nums">{peers.length}</span> {peers.length > 1 ? 'âmes' : 'âme'} dans le hall · une âme = un
            navigateur
          </p>
        )}
      </header>
      {webgl && (
        <button
          type="button"
          aria-pressed={prefers2d}
          onClick={toggleView}
          className="lit absolute top-6 right-6 z-20 border border-night-3 bg-night-2/80 px-3 py-1.5 font-mono text-xs tracking-[0.2em] text-bone-dim uppercase"
        >
          Vue 2D
        </button>
      )}
      <footer className="absolute inset-x-0 bottom-0 z-10 border-t border-night-3 bg-night/85 px-6 py-3">
        <DefisMenu />
      </footer>
      {active && <DefiDrawer key={active.id} defi={active} onClose={close} />}
    </div>
  )
}
