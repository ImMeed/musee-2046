import App from '../../App'
import '../../index.css'

export default function Panel({ onClose }: { onClose: () => void }) {
  return <App onClose={onClose} />
}
