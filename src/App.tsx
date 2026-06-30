import { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { App as CapApp } from '@capacitor/app'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { useThemeStore } from '@/stores/theme-store'
import { AppLayout } from '@/components/layout/AppLayout'
import { ProtectedRoute, getDashboardPath } from '@/components/layout/ProtectedRoute'

import { LoginPage } from '@/pages/auth/LoginPage'
import { SuspendedPage } from '@/pages/shared/SuspendedPage'
import { UnauthorizedPage } from '@/pages/shared/UnauthorizedPage'
import NotificationsPage from '@/pages/shared/NotificationsPage'
import AgentProfilePage from './pages/shared/AgentProfilePage'
import BorrowerProfilePage from './pages/shared/BorrowerProfilePage'
import AdminProfilePage from './pages/shared/AdminProfilePage'

import SuperAdminDashboard from '@/pages/super-admin/DashboardPage'
import AdminsPage from '@/pages/super-admin/AdminsPage'
import VillagesPage from '@/pages/super-admin/VillagesPage'
import AuditLogsPage from '@/pages/super-admin/AuditLogsPage'
import SettingsPage from '@/pages/super-admin/SettingsPage'
import SuperAdminAgentsPage from '@/pages/super-admin/AgentsPage'
import SuperAdminBorrowersPage from '@/pages/super-admin/BorrowersPage'
import SuperAdminApplicationsPage from '@/pages/super-admin/ApplicationsPage'
import SuperAdminLoansPage from '@/pages/super-admin/LoansPage'
import SuperAdminCollectionsPage from '@/pages/super-admin/CollectionsPage'
import SuperAdminFundsPage from '@/pages/super-admin/FundsPage'
import SuperAdminReportsPage from '@/pages/super-admin/ReportsPage'

import AdminDashboard from '@/pages/admin/DashboardPage'
import AdminAgentDashboardPage from '@/pages/admin/AgentDashboardPage'
import AdminAgentsPage from '@/pages/admin/AgentsPage'
import AdminFundRequestsPage from '@/pages/admin/FundRequestsPage'
import AdminBorrowersPage from '@/pages/admin/BorrowersPage'
import AdminLoansPage from '@/pages/admin/LoansPage'
import AdminCollectionsPage from '@/pages/admin/CollectionsPage'
import AdminReportsPage from '@/pages/admin/ReportsPage'
import AdminVillagesPage from './pages/admin/VillagesPage'
import LoanConfigurationPage from './pages/admin/LoanConfigurationPage'



import AgentDashboard from '@/pages/agent/DashboardPage'
import AgentBorrowersPage from '@/pages/agent/BorrowersPage'
import AgentLoansPage from '@/pages/agent/LoansPage'
import AgentCollectionsPage from '@/pages/agent/CollectionsPage'
import AgentVillagesPage from '@/pages/agent/VillagesPage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
})


function RoutePersister() {
  const location = useLocation()
  useEffect(() => {
    const path = location.pathname
    if (path && path !== '/' && path !== '/login' && path !== '/suspended' && path !== '/unauthorized') {
      localStorage.setItem('last_active_route', path + location.search)
    }
  }, [location])
  return null
}

function RootRedirect() {
  const { profile, isInitialized, isLoading } = useAuthStore()
  if (!isInitialized || isLoading) return null
  if (!profile) return <Navigate to="/login" replace />

  const savedRoute = localStorage.getItem('last_active_route')
  if (savedRoute && savedRoute !== '/' && savedRoute !== '/login') {
    return <Navigate to={savedRoute} replace />
  }

  return <Navigate to={getDashboardPath(profile.role)} replace />
}

function AuthProvider({ children }: { children: React.ReactNode }) {
  const fetchProfile = useAuthStore((s) => s.fetchProfile)
  const updateResolvedTheme = useThemeStore((s) => s.updateResolvedTheme)

  useEffect(() => {
    updateResolvedTheme()
    fetchProfile()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        fetchProfile()
      } else {
        useAuthStore.getState().reset()
      }
    })

    // Capacitor Native AppState Change Listeners
    let capListener: any = null
    try {
      CapApp.addListener('appStateChange', (state: any) => {
        const isActive = state.isActive
        console.log('App state changed, isActive:', isActive)
        if (isActive) {
          // Trigger React Query window focus refresh
          window.dispatchEvent(new Event('focus'))
          // Quietly verify supabase session token
          supabase.auth.getSession().then(({ data: { session } }) => {
            if (session) {
              fetchProfile()
            }
          })
        } else {
          // Dispatch background custom event so active forms dump drafts
          window.dispatchEvent(new CustomEvent('app-pause'))
        }
      }).then((handle) => {
        capListener = handle
      })
    } catch (err) {
      console.warn('Capacitor App listener not active:', err)
    }

    // Standard Visibility Change fallback listener for web browser
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        window.dispatchEvent(new Event('focus'))
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (session) {
            fetchProfile()
          }
        })
      } else {
        window.dispatchEvent(new CustomEvent('app-pause'))
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      subscription.unsubscribe()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      if (capListener && typeof capListener.remove === 'function') {
        capListener.remove()
      }
    }
  }, [fetchProfile, updateResolvedTheme])

  return <>{children}</>
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <RoutePersister />
          <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/suspended" element={<SuspendedPage />} />
            <Route path="/unauthorized" element={<UnauthorizedPage />} />

            <Route
              element={
                <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/super-admin" element={<SuperAdminDashboard />} />
              <Route path="/super-admin/admins" element={<AdminsPage />} />
              <Route path="/super-admin/admins/:id" element={<AdminProfilePage />} />
              <Route path="/super-admin/villages" element={<VillagesPage />} />
              <Route path="/super-admin/agents" element={<SuperAdminAgentsPage />} />
              <Route path="/super-admin/agents/:id" element={<AgentProfilePage />} />
              <Route path="/super-admin/borrowers" element={<SuperAdminBorrowersPage />} />
              <Route path="/super-admin/applications" element={<SuperAdminApplicationsPage />} />
              <Route path="/super-admin/loans" element={<SuperAdminLoansPage />} />
              <Route path="/super-admin/collections" element={<SuperAdminCollectionsPage />} />
              <Route path="/super-admin/funds" element={<SuperAdminFundsPage />} />
              <Route path="/super-admin/reports" element={<SuperAdminReportsPage />} />
              <Route path="/super-admin/audit" element={<AuditLogsPage />} />
              <Route path="/super-admin/settings" element={<SettingsPage />} />
              <Route path="/super-admin/notifications" element={<NotificationsPage />} />
            </Route>

            <Route
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/admin/agent-dashboard" element={<AdminAgentDashboardPage />} />
              <Route path="/admin/agents" element={<AdminAgentsPage />} />
              <Route path="/admin/agents/:id" element={<AgentProfilePage />} />
              <Route path="/admin/borrowers" element={<AdminBorrowersPage />} />
              <Route path="/admin/borrowers/:id" element={<BorrowerProfilePage />} />
              <Route path="/admin/loans" element={<AdminLoansPage />} />
              <Route path="/admin/collections" element={<AdminCollectionsPage />} />
              <Route path="/admin/villages" element={<AdminVillagesPage />} />
              <Route path="/admin/fund-requests" element={<AdminFundRequestsPage />} />
              <Route path="/admin/reports" element={<AdminReportsPage />} />
              <Route path="/admin/settings" element={<LoanConfigurationPage />} />
              <Route path="/admin/notifications" element={<NotificationsPage />} />
            </Route>

            <Route
              element={
                <ProtectedRoute allowedRoles={['AGENT']}>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/agent" element={<AgentDashboard />} />
              <Route path="/agent/borrowers" element={<AgentBorrowersPage />} />
              <Route path="/agent/borrowers/:id" element={<BorrowerProfilePage />} />
              <Route path="/agent/loans" element={<AgentLoansPage />} />
              <Route path="/agent/collect" element={<AgentCollectionsPage />} />
              <Route path="/agent/collections" element={<AgentCollectionsPage />} />
              <Route path="/agent/villages" element={<AgentVillagesPage />} />
              <Route path="/agent/notifications" element={<NotificationsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
      <Toaster richColors position="top-right" />
    </QueryClientProvider>
  )
}
