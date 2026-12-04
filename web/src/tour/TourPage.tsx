import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { ThreeEvent } from '@react-three/fiber'
import { useManifest } from '../hall3d/models/manifest'
import { hasWebGL } from '../hall3d/webgl'
import { focusRing } from '../museum/Shell'
import { useMuseum } from '../shared/museum'
import type { Exhibit } from '../shared/types'
import ScenePanel from '../motion/ScenePanel'
import { useScrollProgress } from '../motion/useScrollProgress'
import { useMediaQuery, useReducedMotion } from '../story/useMediaQuery'
import { TOUR_EXHIBITS, exhibitAt, fileUrl } from './exhibits'
import type { TourExhibit } from './exhibits'
import { STOP_IDS } from './path'
import type { StopId } from './path'

const TourCanvas = lazy(() => import('./TourCanvas'))

/** Scroll between two stops, in screen heights. Longer legs make the walk calmer per wheel notch. */
const LEG = 1.6
/** Scrolling this far while inspecting returns to the tour. */
const RESUME_PX = 48

class Fallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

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

const STOP_COPY: Record<StopId, { label: string; hint?: string }> = {
  entrance: { label: 'Galerie Espace', hint: 'Faites défiler pour avancer dans la galerie.' },
  first: { label: 'Œuvre 1 / 3' },
  object: { label: 'Œuvre 2 / 3' },
  second: { label: 'Œuvre 3 / 3', hint: 'Fin de la galerie. Remontez pour revenir sur vos pas.' },
}

interface StopProps {
  stop: StopId
  index: number
  exhibit: Exhibit | undefined
  tour: TourExhibit | undefined
  onInspect: (id: string, opener: HTMLElement) => void
  /** Faded while an exhibit is inspected, so the card never covers it. */
  faded: boolean
}

/** One screen-tall section per stop, its card kept to a corner so the exhibit stays in view. */
function Stop({ stop, index, exhibit, tour, onInspect, faded }: StopProps) {
  const copy = STOP_COPY[stop]
  return (
    <section
      aria-labelledby={`stop-${stop}`}
      className="absolute inset-x-0 flex h-svh items-end p-4 sm:p-8"
      style={{ top: `${index * LEG * 100}svh` }}
    >
      <div
        className={`max-w-sm border border-white/10 bg-[#0d1014]/80 p-5 backdrop-blur-md transition-opacity duration-300 motion-reduce:transition-none ${faded ? 'pointer-events-none opacity-0' : 'pointer-events-auto'}`}
      >
        <p className="micro mb-2 text-future">{copy.label}</p>
        {stop === 'entrance' ? (
          <>
            <h1 id={`stop-${stop}`} className="font-display text-3xl leading-tight font-bold sm:text-4xl">
              Musée 2046
            </h1>
            <p className="mt-2 text-bone-dim">Deux images et un objet qui ont élargi notre regard sur l'espace.</p>
          </>
        ) : exhibit && tour ? (
          <>
            <Caption exhibit={exhibit} />
            <h2 id={`stop-${stop}`} className="mt-2 font-display text-xl leading-snug font-bold sm:text-2xl">
              {exhibit.title}
            </h2>
            <button
              type="button"
              onClick={(e) => onInspect(tour.id, e.currentTarget)}
              className={`mt-4 border border-future/60 px-3 py-1.5 font-mono text-xs tracking-[0.18em] text-future uppercase hover:bg-future/10 ${focusRing}`}
            >
              Examiner
            </button>
          </>
        ) : (
          <h2 id={`stop-${stop}`} className="text-bone-dim">
            Chargement…
          </h2>
        )}
        {copy.hint && <p className="mt-3 text-sm text-bone-dim">{copy.hint}</p>}
      </div>
    </section>
  )
}

interface PanelProps {
  exhibit: Exhibit
  credit: string | null
  bottom: boolean
  onClose: () => void
}

function InfoPanel({ exhibit, credit, bottom, onClose }: PanelProps) {
  const [lead, ...rest] = exhibit.body.split(/\n\n+/)
  return (
    <ScenePanel titleId="inspect-title" subject={exhibit.id} bottom={bottom} meta={<Caption exhibit={exhibit} />} onClose={onClose}>
      <h2 id="inspect-title" className="font-display text-2xl leading-snug font-bold">
        {exhibit.title}
      </h2>
      <p className="mt-4 text-base leading-relaxed text-bone">{exhibit.summary}</p>
      {lead && <p className="mt-4 text-base leading-relaxed text-bone-dim">{lead}</p>}
      {rest.length > 0 && (
        <Link to={`/expo/${exhibit.id}`} className={`text-link mt-4 inline-block text-sm ${focusRing}`}>
          Lire la fiche complète →
        </Link>
      )}
      {credit && <p className="mt-6 border-t border-white/10 pt-3 font-mono text-xs text-bone-dim">{credit}</p>}
    </ScenePanel>
  )
}

/** Plain page shown without WebGL: same stops, same texts, the images as images. */
function Tour2D({ exhibits, images }: { exhibits: Map<string, Exhibit>; images: Map<string, string> }) {
  return (
    <main className="mx-auto max-w-3xl px-5 py-16">
      <p className="micro mb-3 text-future">Galerie Espace · Vue 2D</p>
      <h1 className="font-display text-5xl font-bold">Musée 2046</h1>
      <ol className="mt-12 flex flex-col gap-14">
        {TOUR_EXHIBITS.map((t) => {
          const exhibit = exhibits.get(t.id)
          const image = images.get(t.id)
          return (
            <li key={t.id}>
              {image && <img src={image} alt="" className="mb-5 w-full border border-white/10" loading="lazy" />}
              {exhibit ? (
                <>
                  <Caption exhibit={exhibit} />
                  <h2 className="mt-2 font-display text-2xl font-bold">{exhibit.title}</h2>
                  <p className="mt-3 text-bone-dim">{exhibit.summary}</p>
                  <Link to={`/expo/${t.id}`} className={`text-link mt-3 inline-block text-sm ${focusRing}`}>
                    Fiche complète →
                  </Link>
                </>
              ) : (
                <p className="text-bone-dim">Chargement…</p>
              )}
            </li>
          )
        })}
      </ol>
    </main>
  )
}

export default function TourPage() {
  const { exhibits, markSeen } = useMuseum()
  const manifest = useManifest()
  const reduced = useReducedMotion()
  const finePointer = useMediaQuery('(hover: hover) and (pointer: fine)')
  const bottom = !useMediaQuery('(min-width: 768px)')
  const [webgl] = useState(hasWebGL)
  const [failed3d, setFailed3d] = useState(false)
  const events = useRef<HTMLDivElement>(null)
  const scroll = useScrollProgress()
  const [inspected, setInspected] = useState<string | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const [settled, setSettled] = useState<Record<string, 'ready' | 'failed'>>({})
  const label = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const openedAt = useRef(0)

  const byId = new Map(exhibits.map((e) => [e.id, e]))
  const images = new Map(
    TOUR_EXHIBITS.flatMap((t) => {
      const entry = t.kind === 'picture' ? manifest.get(t.slot) : undefined
      return entry ? [[t.id, fileUrl(entry.file)] as const] : []
    }),
  )


  const close = useCallback(() => {
    setInspected(null)
    opener.current?.focus({ preventScroll: true })
    opener.current = null
  }, [])

  const inspect = useCallback(
    (id: string, from?: HTMLElement) => {
      opener.current = from ?? null
      openedAt.current = scrollY
      setInspected(id)
      setHovered(null)
      markSeen(id)
    },
    [markSeen],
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

  const onHover = useCallback((id: string | null, e?: ThreeEvent<PointerEvent>) => {
    if (e && e.pointerType !== 'mouse') return
    setHovered(id)
    if (e && label.current) label.current.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 18}px)`
  }, [])

  const onSettle = useCallback((id: string, state: 'ready' | 'failed') => {
    setSettled((s) => (s[id] === state ? s : { ...s, [id]: state }))
  }, [])

  if (!webgl || failed3d) return <Tour2D exhibits={byId} images={images} />

  const pending = TOUR_EXHIBITS.length - Object.keys(settled).length
  const failures = Object.values(settled).filter((s) => s === 'failed').length
  const shownExhibit = inspected ? byId.get(inspected) : undefined
  const entry = inspected ? manifest.get(TOUR_EXHIBITS.find((t) => t.id === inspected)!.slot) : undefined
  const hoverTitle = hovered && !inspected ? byId.get(hovered)?.title : undefined

  return (
    <div className="relative bg-[#0b0d10] text-bone">
      <div ref={events} style={{ cursor: hoverTitle ? 'pointer' : undefined }}>
        <div aria-hidden="true" className="fixed inset-0">
          <Fallback fallback={<FailNotice onFail={() => setFailed3d(true)} />}>
            <Suspense fallback={<p className="micro pt-[45svh] text-center text-bone-dim">Les lumières s'allument…</p>}>
              <TourCanvas
                eventSource={events}
                scroll={scroll}
                inspected={inspected}
                hovered={hovered}
                layout={bottom ? 'bottom' : 'side'}
                reduced={reduced}
                finePointer={finePointer}
                onHover={onHover}
                onSelect={(id) => inspect(id)}
                onSettle={onSettle}
              />
            </Suspense>
          </Fallback>
        </div>
        <main className="pointer-events-none relative" style={{ height: `${(1 + (STOP_IDS.length - 1) * LEG) * 100}svh` }}>
          {STOP_IDS.map((stop, i) => {
            const tour = exhibitAt(stop)
            return (
              <Stop key={stop} stop={stop} index={i} tour={tour} exhibit={tour && byId.get(tour.id)}
                onInspect={inspect}
                faded={inspected !== null}
              />
            )
          })}
        </main>
      </div>

      <nav aria-label="Visite" className="fixed top-0 right-0 z-20 flex gap-2 p-4 sm:p-6">
        <Link to="/" className={`border border-white/15 bg-[#0d1014]/70 px-3 py-1.5 font-mono text-xs tracking-[0.18em] text-bone uppercase backdrop-blur ${focusRing}`}>
          Hall
        </Link>
        <Link
          to="/salle/espace"
          className={`border border-white/15 bg-[#0d1014]/70 px-3 py-1.5 font-mono text-xs tracking-[0.18em] text-bone uppercase backdrop-blur ${focusRing}`}
        >
          Vue 2D
        </Link>
      </nav>

      {(pending > 0 || failures > 0) && (
        <p role="status" className="micro fixed top-5 left-1/2 z-20 -translate-x-1/2 bg-[#0d1014]/80 px-3 py-1.5 text-bone-dim">
          {pending > 0 ? `Chargement des œuvres · ${TOUR_EXHIBITS.length - pending}/${TOUR_EXHIBITS.length}` : `${failures} œuvre(s) indisponible(s)`}
        </p>
      )}

      <div
        ref={label}
        aria-hidden="true"
        className={`pointer-events-none fixed top-0 left-0 z-20 max-w-64 bg-[#0d1014]/90 px-3 py-2 text-sm transition-opacity duration-150 ${
          hoverTitle ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <span className="block font-bold">{hoverTitle}</span>
        <span className="micro text-future">Cliquer pour examiner</span>
      </div>

      {shownExhibit && (
        <InfoPanel
          exhibit={shownExhibit}
          credit={entry ? `Crédit : ${entry.author} · ${entry.licence}` : null}
          bottom={bottom}
          onClose={close}
        />
      )}
    </div>
  )
}

function FailNotice({ onFail }: { onFail: () => void }) {
  useEffect(onFail, [onFail])
  return null
}
