// Entry point for the hall's défi drawer. App brings its own scoped styles (guard.css).
import App from '../../App'

export default function Panel({ onClose }: { onClose: () => void }) {
  return <App onClose={onClose} />
}
