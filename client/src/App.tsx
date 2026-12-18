import { Suspense, lazy } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './core/auth'
import { LoadingState } from './components/ui'
import { appModules } from './apps/registry'
import Shell from './shell/Shell'
import LoginPage from './pages/LoginPage'
import WelcomePage from './pages/welcome/WelcomePage'
import DashboardPage from './pages/DashboardPage'

const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage'))

function Protected() {
  const auth = useAuth()
  const location = useLocation()
  if (auth.loading) return <div className="grid min-h-screen place-items-center"><LoadingState label="Opening your workspace" /></div>
  if (!auth.user && location.pathname === '/') return <WelcomePage />
  if (!auth.user) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
  return <Shell />
}

export default function App() {
  return <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/register" element={<LoginPage register />} />
    <Route element={<Protected />}>
      <Route index element={<DashboardPage />} />
      {appModules.flatMap((app) => app.routes.map(({ id, path, Page, loadingLabel }) => <Route key={id} path={path} element={<Suspense fallback={<LoadingState label={loadingLabel} />}><Page /></Suspense>} />))}
      <Route path="admin/users" element={<Suspense fallback={<LoadingState label="Loading administration" />}><AdminUsersPage /></Suspense>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Route>
  </Routes>
}
