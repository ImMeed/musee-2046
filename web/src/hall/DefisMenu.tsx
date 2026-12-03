import { Link } from 'react-router'
import { defis } from '../defis/registry'

export default function DefisMenu() {
  return (
    <nav aria-label="Défis">
      <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
        {defis.map((defi) => (
          <li key={defi.id}>
            <Link
              to={`/?defi=${defi.id}`}
              className="text-stone-100 underline underline-offset-4 hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
            >
              {defi.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
