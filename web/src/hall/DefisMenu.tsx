import { Link } from 'react-router'
import { defis } from '../defis/registry'

export default function DefisMenu() {
  return (
    <nav aria-label="Défis" className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
      <span aria-hidden="true" className="micro text-memory">
        Défis
      </span>
      <ul className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
        {defis.map((defi) => (
          <li key={defi.id}>
            <Link to={`/?defi=${defi.id}`} className="nav-link inline-block py-1">
              {defi.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
