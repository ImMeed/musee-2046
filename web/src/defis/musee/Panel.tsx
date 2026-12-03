import { Link } from 'react-router'
import StubPanel from '../StubPanel'

export default function Panel({ onClose }: { onClose: () => void }) {
  return (
    <StubPanel title="Les salles" onClose={onClose}>
      <Link to="/salles" className="btn btn-primary self-start">
        Entrer dans les salles
      </Link>
    </StubPanel>
  )
}
