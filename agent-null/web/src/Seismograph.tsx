import { useEffect, useRef, type MutableRefObject } from 'react'
import type { Tremor } from './witness'

const WINDOW_MS = 9000
const COLORS = { key: '#c3a16b', paste: '#e0866b', erase: '#80a99b' }

/** A scrolling polygraph trace of the visitor's keyboard. A paste is an earthquake. */
export default function Seismograph({ tremors, live, aside }: {
  tremors: MutableRefObject<Tremor[]>
  live: { typed: number; pasted: number; deleted: number; speed: number }
  aside: { id: number; text: string; kind: string } | null
}) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    const draw = () => {
      const ratio = window.devicePixelRatio || 1
      const w = el.clientWidth, h = el.clientHeight
      if (el.width !== w * ratio) { el.width = w * ratio; el.height = h * ratio }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, w, h)
      const now = performance.now(), mid = h / 2
      // Grid
      ctx.strokeStyle = '#ffffff0d'; ctx.lineWidth = 1
      for (let x = w - ((now / 25) % 30); x > 0; x -= 30) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke() }
      // Resting trace: a faint pulse, so the machine feels awake.
      ctx.strokeStyle = '#c3a16b88'; ctx.lineWidth = 1.2; ctx.beginPath()
      for (let x = 0; x <= w; x += 3) {
        const p = still ? 0 : Math.sin((x + now / 12) / 9) * 0.8 + Math.sin((x + now / 7) / 3.7) * 0.5
        x === 0 ? ctx.moveTo(x, mid + p) : ctx.lineTo(x, mid + p)
      }
      ctx.stroke()
      // Spikes
      let previous = 0
      for (const tremor of tremors.current) {
        const age = now - tremor.t
        if (age > WINDOW_MS) { previous = tremor.t; continue }
        const x = w - (age / WINDOW_MS) * w
        const gap = previous ? Math.min(tremor.t - previous, 1500) : 400
        previous = tremor.t
        const amp = tremor.kind === 'paste' ? mid - 3
          : tremor.kind === 'erase' ? -Math.min(4 + tremor.size, mid * 0.6)
          : Math.min(3 + gap / 90, mid * 0.75)
        ctx.strokeStyle = COLORS[tremor.kind]; ctx.lineWidth = tremor.kind === 'paste' ? 2 : 1.4
        ctx.beginPath(); ctx.moveTo(x - 3, mid); ctx.lineTo(x - 1, mid - amp); ctx.lineTo(x + 1, mid + amp * 0.45); ctx.lineTo(x + 3, mid); ctx.stroke()
        if (tremor.kind === 'paste') {
          ctx.fillStyle = COLORS.paste; ctx.font = '8px "DM Mono", monospace'
          ctx.fillText(`COLLAGE ${tremor.size}`, Math.min(x + 5, w - 62), 10)
        }
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [tremors])

  return <div className="seismo" aria-label="Sismographe de sincérité : mesure de votre frappe, dans votre navigateur">
    <div className="seismo-head">
      <span>SISMOGRAPHE DE SINCÉRITÉ</span>
      <span className="seismo-stats">
        <b>{live.speed.toFixed(1)}</b> car/s · <b className={live.pasted ? 'hot' : ''}>{live.pasted}</b> collés · <b>{live.deleted}</b> ratures
      </span>
    </div>
    <canvas ref={canvas} aria-hidden="true" />
    <p className={`seismo-aside ${aside ? 'on' : ''} ${aside?.kind ?? ''}`} role="status" aria-live="polite" key={aside?.id}>
      {aside ? <><b>NULL, À VOIX BASSE ›</b> {aside.text}</> : ' '}
    </p>
  </div>
}
