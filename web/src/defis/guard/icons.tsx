// A few 14–16 px line icons, inline so the panel needs no icon package.
const paths = {
  sound: 'M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2-3.7v7.4a4.5 4.5 0 0 0 2-3.7z',
  mute: 'M4 9v6h4l5 4V5L8 9H4zm12 0 5 6m0-6-5 6',
  close: 'M6 6l12 12M18 6 6 18',
  send: 'M12 19V5m-6 6 6-6 6 6',
  download: 'M12 4v11m-5-5 5 5 5-5M5 20h14',
  restart: 'M4 12a8 8 0 1 0 2.3-5.6M4 4v5h5',
  alert: 'M12 3 2 20h20L12 3zm0 6v5m0 3v.5',
} as const

export function Icon({ name, size = 14 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={paths[name]} />
    </svg>
  )
}
