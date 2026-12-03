import { Link } from 'react-router'
import StubPanel from '../StubPanel'

export default function Panel({ onClose }: { onClose: () => void }) {
  return (
    <StubPanel title="Les salles" onClose={onClose}>
      <Link
        to="/salles"
        className="self-start rounded bg-amber-300 px-4 py-2 font-medium text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Entrer dans les salles
      </Link>
    </StubPanel>
  )
}
