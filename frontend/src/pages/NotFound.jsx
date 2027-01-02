import { Link } from 'react-router-dom'
import EmptyState from '../components/EmptyState'
import { Compass } from 'lucide-react'

export default function NotFound({ inApp = false }) {
  return (
    <div className={inApp ? '' : 'min-h-screen grid place-items-center'}>
      <EmptyState icon={Compass} title="Page not found" description="The page you were looking for does not exist.">
        <Link to={inApp ? '/app' : '/'} className="btn btn-secondary">
          {inApp ? 'Back to overview' : 'Back home'}
        </Link>
        {inApp ? (
          <>
            <Link to="/app/quick-scan" className="btn btn-secondary">
              Quick scan
            </Link>
            <Link to="/app/analyze" className="btn btn-primary">
              New analysis
            </Link>
          </>
        ) : (
          <Link to="/login" className="btn btn-primary">
            Sign in
          </Link>
        )}
      </EmptyState>
    </div>
  )
}
