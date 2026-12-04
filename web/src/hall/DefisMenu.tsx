import { Link } from 'react-router'
import { defis } from '../defis/registry'

export default function DefisMenu() {
  return (
    <nav
      aria-label="Défis"
      className="flex items-center gap-x-6 gap-y-2 overflow-x-auto whitespace-nowrap [scrollbar-width:none] sm:flex-wrap sm:justify-center sm:whitespace-normal [&::-webkit-scrollbar]:hidden"
    >
      <span aria-hidden="true" className="micro shrink-0 text-memory">
        Défis
      </span>
      <ul className="flex items-center gap-x-6 gap-y-2 sm:flex-wrap sm:justify-center">
        {defis.map((defi) => (
          <li key={defi.id} className="shrink-0">
            <Link to={`/?defi=${defi.id}`} className="nav-link inline-block py-1">
              {defi.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
