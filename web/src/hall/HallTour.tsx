import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { DefiEntry } from '../defis/registry'
import { HALL_STOPS } from '../hall3d/hallPath'
import type { HallStop } from '../hall3d/hallPath'
import type { HallTarget, HallWing } from '../hall3d/targets'
import { WING_PIECES } from '../hall3d/wingPieces'
import ScenePanel from '../motion/ScenePanel'
import { scrollProgress, useScrollProgress } from '../motion/useScrollProgress'
import { focusRing } from '../museum/Shell'
import { useMuseum } from '../shared/museum'
import type { Exhibit, RoomId } from '../shared/types'
import { useMediaQuery } from '../story/useMediaQuery'

const Hall3D = lazy(() => import('../hall3d/Hall3D'))

/** Scroll between two stops, in screen heights, as on the tour. */
const LEG = 1.4
/** Scrolling this far while a panel is open returns to the walk. */
const RESUME_PX = 48

const KIND = { real: 'Réel', imagined: 'Imaginé' } as const

function Caption({ exhibit }: { exhibit: Exhibit }) {
  return (
    <p className="micro flex gap-3 text-bone-dim">
      <span className={exhibit.kind === 'real' ? 'text-bone' : 'text-future'}>{exhibit.year}</span>
      <span aria-hidden="true">·</span>
      <span>{KIND[exhibit.kind]}</span>
    </p>
  )
}

function goToStop(index: number, reduced: boolean) {
  const max = document.documentElement.scrollHeight - innerHeight
  scrollTo({ top: (max * index) / (HALL_STOPS.length - 1), behavior: reduced ? 'auto' : 'smooth' })
}

interface StopCardProps {
  stop: HallStop
  index: number
  title: string
  highlight: Exhibit | undefined
  faded: boolean
  onInspect: (t: HallTarget, opener: HTMLElement) => void
}

function StopCard({ stop, index, title, highlight, faded, onInspect }: StopCardProps) {
  const card = `glass max-w-sm p-5 transition-opacity duration-300 motion-reduce:transition-none ${
    faded ? 'pointer-events-none opacity-0' : 'pointer-events-auto'
  }`
  return (
    <section
      aria-labelledby={`hall-stop-${stop}`}
      className="absolute inset-x-0 flex h-svh items-end p-4 pb-24 sm:p-8 sm:pb-24"
      style={{ top: `${index * LEG * 100}svh` }}
    >
      {stop === 'entrance' ? (
        <div className={card}>
          <p className="micro mb-2 text-future">Hall · 2046</p>
          <h1 id={`hall-stop-${stop}`} className="font-future text-3xl leading-none font-bold tracking-wide uppercase sm:text-4xl">
            Musée 2046
          </h1>
          <p className="mt-3 text-bone-dim">Vos souvenirs du futur s'effacent. Cinq ailes, cinq œuvres pour les retrouver.</p>
          <p className="mt-3 text-sm text-bone-dim">Faites défiler vers le haut pour le système solaire, ou vers le bas pour parcourir le hall.</p>
        </div>
      ) : (
        <div className={card}>
          <p className="micro mb-2 text-future">
            Aile {index} / {HALL_STOPS.length - 1} · {WING_PIECES[stop].label}
          </p>
          <h2 id={`hall-stop-${stop}`} className="font-future text-xl leading-snug font-semibold tracking-wide sm:text-2xl">
            {title}
          </h2>
          <p className="mt-1 text-bone-dim italic">{WING_PIECES[stop].name}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={(e) => onInspect({ kind: 'wing', room: stop }, e.currentTarget)}
              className={`border border-future/60 px-3 py-1.5 font-mono text-xs tracking-[0.18em] text-future uppercase hover:bg-future/10 ${focusRing}`}
            >
              Examiner l'aile
            </button>
            {highlight && (
              <button
                type="button"
                onClick={(e) => onInspect({ kind: 'highlight', room: stop, exhibitId: highlight.id }, e.currentTarget)}
                className={`border border-white/20 px-3 py-1.5 font-mono text-xs tracking-[0.18em] text-bone uppercase hover:border-bone ${focusRing}`}
              >
                Pièce maîtresse
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

/** Where the walk is: one dot per stop (plus Système solaire at top), each a shortcut there. */
function StopRail({
  current,
  inSky,
  titles,
  reduced,
  onSky,
}: {
  current: number
  inSky: boolean
  titles: Record<RoomId, string>
  reduced: boolean
  onSky: (active: boolean) => void
}) {
  return (
    <nav aria-label="Étapes du hall" className="fixed top-1/2 right-3 z-20 -translate-y-1/2 sm:right-6">
      <ol className="flex flex-col gap-3">
        <li key="solar">
          <button
            type="button"
            aria-current={inSky ? 'step' : undefined}
            onClick={() => {
              scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
              onSky(true)
            }}
            className={`group flex items-center justify-end gap-3 ${focusRing}`}
          >
            <span
              className={`glass micro rounded-md px-2 py-1 transition-opacity ${
                inSky ? 'text-bone opacity-100' : 'text-bone-dim opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
              }`}
            >
              Système solaire
            </span>
            <span
              aria-hidden="true"
              className={`block size-2.5 rounded-full border transition-colors ${
                inSky ? 'border-amber bg-amber' : 'border-bone-dim bg-transparent group-hover:border-bone'
              }`}
            />
          </button>
        </li>
        {HALL_STOPS.map((stop, i) => {
          const label = stop === 'entrance' ? 'Entrée' : titles[stop]
          const here = !inSky && i === current
          return (
            <li key={stop}>
              <button
                type="button"
                aria-current={here ? 'step' : undefined}
                onClick={() => {
                  onSky(false)
                  goToStop(i, reduced)
                }}
                className={`group flex items-center justify-end gap-3 ${focusRing}`}
              >
                <span
                  className={`glass micro rounded-md px-2 py-1 transition-opacity ${
                    here ? 'text-bone opacity-100' : 'text-bone-dim opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
                  }`}
                >
                  {label}
                </span>
                <span
                  aria-hidden="true"
                  className={`block size-2.5 rounded-full border transition-colors ${
                    here ? 'border-future bg-future' : 'border-bone-dim bg-transparent group-hover:border-bone'
                  }`}
                />
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

function WingPanel({ room, title, bottom, onClose }: { room: RoomId; title: string; bottom: boolean; onClose: () => void }) {
  const { rooms, exhibits } = useMuseum()
  const theme = rooms.find((r) => r.id === room)?.theme
  const pieces = exhibits.filter((e) => e.room === room).sort((a, b) => a.year - b.year)
  const piece = WING_PIECES[room]
  return (
    <ScenePanel
      titleId="hall-panel-title"
      subject={`wing:${room}`}
      bottom={bottom}
      meta={<p className="micro text-future">Aile · {piece.label}</p>}
      onClose={onClose}
    >
      <h2 id="hall-panel-title" className="font-display text-2xl leading-snug font-bold">
        {title}
      </h2>
      <p className="mt-1 text-bone-dim italic">{piece.name}</p>
      {theme && <p className="mt-4 leading-relaxed text-bone">{theme}</p>}
      <Link to={`/salle/${room}`} className={`btn-primary mt-5 inline-block px-4 py-2 ${focusRing}`}>
        Entrer dans la salle →
      </Link>
      {pieces.length > 0 && (
        <>
          <p className="micro mt-6 text-bone-dim">Dans cette aile · {pieces.length} œuvres</p>
          <ul className="mt-2 divide-y divide-white/10 border-y border-white/10">
            {pieces.map((e) => (
              <li key={e.id}>
                <details className="group py-2">
                  <summary className={`flex cursor-pointer list-none items-baseline justify-between gap-3 ${focusRing}`}>
                    <span className="font-bold">{e.title}</span>
                    <span className="font-mono text-xs text-bone-dim">{e.year}</span>
                  </summary>
                  <p className="mt-2 text-sm leading-relaxed text-bone-dim">{e.summary}</p>
                  <Link to={`/expo/${e.id}`} className={`text-link mt-1 inline-block text-sm ${focusRing}`}>
                    Fiche complète →
                  </Link>
                </details>
              </li>
            ))}
          </ul>
        </>
      )}
    </ScenePanel>
  )
}

function HighlightPanel({ exhibit, bottom, onClose }: { exhibit: Exhibit; bottom: boolean; onClose: () => void }) {
  const [lead] = exhibit.body.split(/\n\n+/)
  return (
    <ScenePanel
      titleId="hall-panel-title"
      subject={`expo:${exhibit.id}`}
      bottom={bottom}
      meta={<Caption exhibit={exhibit} />}
      onClose={onClose}
    >
      <p className="micro text-future">Pièce maîtresse</p>
      <h2 id="hall-panel-title" className="mt-1 font-display text-2xl leading-snug font-bold">
        {exhibit.title}
      </h2>
      <p className="mt-4 leading-relaxed text-bone">{exhibit.summary}</p>
      {lead && <p className="mt-4 leading-relaxed text-bone-dim">{lead}</p>}
      <Link to={`/expo/${exhibit.id}`} className={`text-link mt-4 inline-block text-sm ${focusRing}`}>
        Lire la fiche complète →
      </Link>
    </ScenePanel>
  )
}

/** Keeps the scroll walk and glass cards intact if the 3D canvas fails at runtime. */
class CanvasFallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

interface HallTourProps {
  defis: DefiEntry[]
  wings: HallWing[]
  highlights: Partial<Record<RoomId, Exhibit>>
  seen: ReadonlySet<string>
  /** The défi whose drawer is open. */
  defi: HallTarget | null
  reduced: boolean
  webgl?: boolean
  onOpenDefi: (t: HallTarget, el: HTMLElement | null) => void
  onVisit?: () => void
}

/**
 * The 3D hall as a walk: native scroll moves the camera from the doorway past each wing's piece. Clicking a piece
 * or a pedestal glides to it and opens a panel beside it; the scene stays in view the whole time.
 */
export default function HallTour({ defis, wings, highlights, seen, defi, reduced, webgl = true, onOpenDefi, onVisit }: HallTourProps) {
  const { markSeen } = useMuseum()
  const bottom = !useMediaQuery('(min-width: 768px)')
  const finePointer = useMediaQuery('(hover: hover) and (pointer: fine)')
  const events = useRef<HTMLDivElement>(null)
  const scroll = useScrollProgress()
  const [inspected, setInspected] = useState<HallTarget | null>(null)
  const [current, setCurrent] = useState(0)
  const [skyView, setSkyView] = useState(false)
  const opener = useRef<HTMLElement | null>(null)
  const openedAt = useRef(0)
  const skyTransitionAt = useRef(0)
  const titles = Object.fromEntries(wings.map((w) => [w.room, w.title])) as Record<RoomId, string>

  const inSky = skyView && inspected === null && defi === null
  const skyRef = useRef(inSky)
  const blockedRef = useRef(inspected !== null || defi !== null)

  useEffect(() => {
    skyRef.current = inSky
    blockedRef.current = inspected !== null || defi !== null
  }, [inSky, inspected, defi])

  const setSkyWithCooldown = useCallback((active: boolean) => {
    skyTransitionAt.current = Date.now()
    setSkyView(active)
  }, [])

  const setSkyDirect = useCallback((active: boolean) => {
    skyTransitionAt.current = 0
    setSkyView(active)
  }, [])

  useEffect(() => {
    const update = () => setCurrent(Math.round(scrollProgress() * (HALL_STOPS.length - 1)))
    update()
    addEventListener('scroll', update, { passive: true })
    return () => removeEventListener('scroll', update)
  }, [])

  useEffect(() => {
    let touchY: number | null = null

    const onWheel = (event: WheelEvent) => {
      if (blockedRef.current) return
      const targetEl = event.target instanceof Element ? event.target : null
      if (targetEl?.closest('[role="dialog"], aside')) return

      const now = Date.now()
      const cooling = now - skyTransitionAt.current < 350

      if (skyRef.current) {
        event.preventDefault()
        if (!cooling && event.deltaY > 4) setSkyWithCooldown(false)
        return
      }

      if (cooling && scrollY <= 8 && event.deltaY > 0) {
        event.preventDefault()
      } else if (!cooling && scrollY <= 8 && event.deltaY < -4) {
        event.preventDefault()
        setSkyWithCooldown(true)
      }
    }

    const onTouchStart = (event: TouchEvent) => {
      touchY = event.touches[0]?.clientY ?? null
    }

    const onTouchMove = (event: TouchEvent) => {
      if (touchY === null || blockedRef.current) return
      const targetEl = event.target instanceof Element ? event.target : null
      if (targetEl?.closest('[role="dialog"], aside')) return
      const currentY = event.touches[0]?.clientY
      if (currentY === undefined) return
      const dy = currentY - touchY
      const now = Date.now()
      const cooling = now - skyTransitionAt.current < 350

      if (skyRef.current) {
        event.preventDefault()
        if (!cooling && dy < -36) {
          touchY = currentY
          setSkyWithCooldown(false)
        }
      } else if (!cooling && scrollY <= 8 && dy > 36) {
        event.preventDefault()
        touchY = currentY
        setSkyWithCooldown(true)
      }
    }

    const onTouchEnd = () => {
      touchY = null
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (blockedRef.current) return
      const targetEl = event.target instanceof Element ? event.target : null
      if (targetEl?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return

      if (skyRef.current) {
        if (event.key === 'Escape' || event.key === 'ArrowDown') {
          event.preventDefault()
          setSkyDirect(false)
        }
      } else if (scrollY <= 8 && (event.key === 'ArrowUp' || event.key === 'PageUp')) {
        event.preventDefault()
        setSkyDirect(true)
      }
    }

    addEventListener('wheel', onWheel, { passive: false })
    addEventListener('touchstart', onTouchStart, { passive: true })
    addEventListener('touchmove', onTouchMove, { passive: false })
    addEventListener('touchend', onTouchEnd)
    addEventListener('keydown', onKeyDown)
    return () => {
      removeEventListener('wheel', onWheel)
      removeEventListener('touchstart', onTouchStart)
      removeEventListener('touchmove', onTouchMove)
      removeEventListener('touchend', onTouchEnd)
      removeEventListener('keydown', onKeyDown)
    }
  }, [setSkyWithCooldown, setSkyDirect])

  const close = useCallback(() => {
    setInspected(null)
    opener.current?.focus({ preventScroll: true })
    opener.current = null
  }, [])

  const inspect = useCallback(
    (t: HallTarget, from: HTMLElement | null) => {
      setSkyView(false)
      if (t.kind === 'defi') {
        onOpenDefi(t, from)
        return
      }
      opener.current = from
      openedAt.current = scrollY
      setInspected(t)
      if (t.kind === 'highlight') markSeen(t.exhibitId)
    },
    [onOpenDefi, markSeen],
  )

  useEffect(() => {
    if (!inspected) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const onScroll = () => {
      if (Math.abs(scrollY - openedAt.current) > RESUME_PX) close()
    }
    addEventListener('keydown', onKey)
    addEventListener('scroll', onScroll, { passive: true })
    return () => {
      removeEventListener('keydown', onKey)
      removeEventListener('scroll', onScroll)
    }
  }, [inspected, close])

  const shownHighlight = inspected?.kind === 'highlight' ? highlights[inspected.room] : undefined
  const canvasFallback = <div className="hall-bg size-full" aria-hidden="true" />

  return (
    <div className="relative bg-[#03050b] text-bone">
      <div ref={events}>
        <div className="fixed inset-0">
          {webgl ? (
            <CanvasFallback fallback={canvasFallback}>
              <Suspense fallback={<p className="micro pt-[45svh] text-center text-bone-dim">Les lumières s'allument…</p>}>
                <Hall3D
                  defis={defis}
                  wings={wings}
                  highlights={highlights}
                  seen={seen}
                  focused={defi ?? inspected}
                  onOpen={inspect}
                  onVisit={onVisit}
                  skyView={inSky}
                  scroll={scroll}
                  layout={bottom ? 'bottom' : 'side'}
                  eventSource={events}
                  parallax={finePointer}
                />
              </Suspense>
            </CanvasFallback>
          ) : (
            canvasFallback
          )}
        </div>
        <main className="pointer-events-none relative" style={{ height: `${(1 + (HALL_STOPS.length - 1) * LEG) * 100}svh` }}>
          {HALL_STOPS.map((stop, i) => (
            <StopCard
              key={stop}
              stop={stop}
              index={i}
              title={stop === 'entrance' ? '' : titles[stop]}
              highlight={stop === 'entrance' ? undefined : highlights[stop]}
              faded={inspected !== null || defi !== null || inSky}
              onInspect={inspect}
            />
          ))}
        </main>
      </div>

      <p className="glass micro pointer-events-none fixed top-[4.5rem] right-6 z-10 rounded-md px-3 py-1.5 text-bone-dim">
        Musée 2046 <span aria-hidden="true">·</span>{' '}
        <span className="text-bone">
          {inSky ? 'Système solaire' : current === 0 ? 'Entrée' : titles[HALL_STOPS[current] as RoomId]}
        </span>
      </p>

      {inSky && (
        <button
          type="button"
          onClick={() => setSkyDirect(false)}
          className="glass lit fixed bottom-20 left-1/2 z-10 -translate-x-1/2 rounded-full px-4 py-1.5 font-mono text-xs tracking-[0.18em] text-bone uppercase"
        >
          ↓ Revenir au hall
        </button>
      )}

      {!inspected && <StopRail current={current} inSky={inSky} titles={titles} reduced={reduced} onSky={setSkyDirect} />}

      {inspected?.kind === 'wing' && (
        <WingPanel room={inspected.room} title={titles[inspected.room]} bottom={bottom} onClose={close} />
      )}
      {shownHighlight && <HighlightPanel exhibit={shownHighlight} bottom={bottom} onClose={close} />}
    </div>
  )
}
