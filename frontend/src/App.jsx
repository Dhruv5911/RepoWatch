import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import { PageLoader } from './components/Spinner'
import AppLayout from './layouts/AppLayout'
import Landing from './pages/Landing'
import Login from './pages/Login'
import Register from './pages/Register'
import Overview from './pages/Overview'
import Repositories from './pages/Repositories'
import NewAnalysis from './pages/NewAnalysis'
import QuickScan from './pages/QuickScan'
import AnalysisDetail from './pages/AnalysisDetail'
import CodeReviews from './pages/CodeReviews'
import SecurityReports from './pages/SecurityReports'
import Assistant from './pages/Assistant'
import Settings from './pages/Settings'
import NotFound from './pages/NotFound'

function Protected({ children }) {
  const { isAuthenticated, loading } = useAuth()
  const location = useLocation()
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (loading)
    return (
      <div className="min-h-screen grid place-items-center">
        <PageLoader label="Loading workspace…" />
      </div>
    )
  return children
}

function GuestOnly({ children }) {
  const { isAuthenticated, loading } = useAuth()
  if (isAuthenticated && !loading) return <Navigate to="/app" replace />
  return children
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route
        path="/login"
        element={
          <GuestOnly>
            <Login />
          </GuestOnly>
        }
      />
      <Route
        path="/register"
        element={
          <GuestOnly>
            <Register />
          </GuestOnly>
        }
      />
      <Route
        path="/app"
        element={
          <Protected>
            <AppLayout />
          </Protected>
        }
      >
        <Route index element={<Overview />} />
        <Route path="repositories" element={<Repositories />} />
        <Route path="analyze" element={<NewAnalysis />} />
        <Route path="quick-scan" element={<QuickScan />} />
        <Route path="analyses/:id" element={<AnalysisDetail />} />
        <Route path="reviews" element={<CodeReviews />} />
        <Route path="security" element={<SecurityReports />} />
        <Route path="assistant" element={<Assistant />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<NotFound inApp />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
