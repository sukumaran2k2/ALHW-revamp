import { useState, useEffect, useCallback } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { AppProvider } from './context/AppContext'
import { useAuthStore, selectIsSignedIn } from './stores/useAuthStore'
import { logout, fetchCurrentUser } from './api/auth'
import { ROLES } from './constants/roles'
import useIdleSignOut from './hooks/useIdleSignOut'
import useCopiedTabGuard from './hooks/useCopiedTabGuard'
import TopNav from './components/TopNav'
import Sidebar from './components/Sidebar'
import HeroBanner from './components/HeroBanner'
import Footer from './components/Footer'
import IdleWarningDialog from './components/IdleWarningDialog'
import Dashboard from './pages/Dashboard'
import UserList from './pages/UserList'
import RequestModules from './pages/RequestModules'
import ProjectList from './pages/ProjectList'
import ProjectAddPage from './pages/ProjectAddPage'
import ProjectEditPage from './pages/ProjectEditPage'
import DropRequestsPage from './pages/DropRequestsPage'
import ProfilePage from './pages/ProfilePage'
import LoginPage from './pages/LoginPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import MasterManagementPage from './pages/MasterManagementPage'
import ProjectViewPage from './pages/ProjectViewPage'
const IDLE_NOTICE = 'You were signed out after 20 minutes of inactivity.'

// Renders the page only for the given roles; others go to the dashboard. The
// server refuses their requests anyway; this keeps them off pages they can't use.
function RequireRole({ roles, children }) {
  const role = useAuthStore((s) => s.user?.role)
  return roles.includes(role) ? children : <Navigate to="/" replace />
}

// The signed-in part of the app, with automatic sign-out and session checks
function AppShell() {
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 1024)
  const location = useLocation()
  const setUser = useAuthStore((s) => s.setUser)

  useEffect(() => {
    if (window.innerWidth < 1024) setSidebarOpen(false)
  }, [location.pathname])

  // Pick up changes made since the tab signed in (role, name). A refused
  // session signs the tab out through the API client.
  useEffect(() => {
    fetchCurrentUser().then(setUser).catch(() => {})
  }, [setUser])

  const signOutIdle = useCallback(() => logout({ reason: 'idle', notice: IDLE_NOTICE }), [])
  const { warningDeadline, stayActive } = useIdleSignOut({ enabled: true, onIdle: signOutIdle })

  return (
    <div className="min-h-screen w-full bg-ivory text-ink">
      <TopNav onToggleSidebar={() => setSidebarOpen((v) => !v)} />

      <div className="flex min-h-[calc(100vh-4rem)] w-full items-stretch">
        {sidebarOpen && <div className="fixed inset-0 z-20 bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

        <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

        <div className="flex min-w-0 flex-1 flex-col">
          {location.pathname === '/' && <HeroBanner />}
          <main id="main-content" className="flex-1" tabIndex={-1}>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route
                path="/users"
                element={
                  <RequireRole roles={[ROLES.SUPER_ADMIN]}>
                    <UserList />
                  </RequireRole>
                }
              />
                <Route
                path="/master"
                element={
                  <RequireRole roles={[ROLES.SUPER_ADMIN]}>
                    <MasterManagementPage />
                  </RequireRole>
                }
              />
              <Route
                path="/modules"
                element={
                  <RequireRole roles={[ROLES.SUPER_ADMIN]}>
                    <RequestModules />
                  </RequireRole>
                }
              />
              <Route path="/projects" element={<ProjectList />} />
              <Route path="/projects/drop-requests" element={<DropRequestsPage />} />
              <Route
                path="/projects/new"
                element={
                  <RequireRole roles={[ROLES.NODAL_OFFICER]}>
                    <ProjectAddPage />
                  </RequireRole>
                }
              />
              <Route path="/projects/:id" element={<ProjectEditPage />} />
              <Route path="projects/:id/view" element={<ProjectViewPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          <Footer />
        </div>
      </div>

      {warningDeadline && (
        <IdleWarningDialog deadline={warningDeadline} onStay={stayActive} onSignOut={() => logout()} />
      )}
    </div>
  )
}

// Public pages bounce a signed-in tab to where it was going (or home)
function PublicOnly({ children }) {
  const isSignedIn = useAuthStore(selectIsSignedIn)
  const location = useLocation()
  if (!isSignedIn) return children
  return <Navigate to={location.state?.from || '/'} replace />
}

function RequireSignIn({ children }) {
  const isSignedIn = useAuthStore(selectIsSignedIn)
  const location = useLocation()
  if (isSignedIn) return children
  return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
}

function AppRoutes() {
  // A duplicated tab got a copy of this tab's session: it must sign in on its
  // own. Only the copy is signed out; the original keeps its server session.
  useCopiedTabGuard(() => {
    if (useAuthStore.getState().accessToken) logout({ keepServerSession: true })
  })

  return (
    <Routes>
      <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
      <Route path="/forgot-password" element={<PublicOnly><ForgotPasswordPage /></PublicOnly>} />
      {/* Works signed in or not: the link may be opened in any tab */}
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route
        path="/*"
        element={
          <RequireSignIn>
            <AppShell />
          </RequireSignIn>
        }
      />
    </Routes>
  )
}

const App = () => (
  <AppProvider>
    <AppRoutes />
  </AppProvider>
)

export default App
