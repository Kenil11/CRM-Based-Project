import { Link } from 'react-router-dom'
import './welcome.css'

export function Brand({ onClick }: { onClick?: () => void }) {
  return <Link className="ns-brand" to="/" onClick={onClick} aria-label="Northstar home">
    <svg viewBox="0 0 40 40" aria-hidden="true" fill="currentColor">
      <path d="M20 0 23 13 33.5 6.5 27 17 40 20 27 23 33.5 33.5 23 27 20 40 17 27 6.5 33.5 13 23 0 20 13 17 6.5 6.5 17 13Z" />
    </svg>
    Northstar
  </Link>
}
