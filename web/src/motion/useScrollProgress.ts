import { useEffect, useRef } from 'react'

export function scrollProgress() {
  const max = document.documentElement.scrollHeight - innerHeight
  return max > 0 ? Math.min(Math.max(scrollY / max, 0), 1) : 0
}

/** Page scroll as 0..1, kept in a ref so the 3D rig reads it every frame without re-rendering the page. */
export function useScrollProgress() {
  const scroll = useRef(0)
  useEffect(() => {
    const update = () => {
      scroll.current = scrollProgress()
    }
    update()
    addEventListener('scroll', update, { passive: true })
    addEventListener('resize', update)
    return () => {
      removeEventListener('scroll', update)
      removeEventListener('resize', update)
    }
  }, [])
  return scroll
}
