import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ShieldAlert, ArrowLeft, Home } from 'lucide-react'
import { useAuthStore } from '@/stores/auth-store'
import { getDashboardPath } from '@/components/layout/ProtectedRoute'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

export function UnauthorizedPage() {
  const { profile } = useAuthStore()
  const dashboardPath = profile ? getDashboardPath(profile.role) : '/login'

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background p-4">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/3 h-96 w-96 -translate-x-1/2 rounded-full bg-amber-600/10 blur-3xl" />
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4 }}
        className="relative w-full max-w-md"
      >
        <Card className="border-amber-500/20 bg-card/60 text-center shadow-2xl backdrop-blur-xl">
          <CardHeader className="items-center pb-2">
            <div className="mb-2 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/10">
              <ShieldAlert className="h-8 w-8 text-amber-500" />
            </div>
            <CardTitle className="text-xl">Access denied</CardTitle>
            <CardDescription className="max-w-sm">
              You don&apos;t have permission to view this page. Contact your administrator if you
              believe this is an error.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 pt-2">
            {profile && (
              <Button variant="gradient" asChild>
                <Link to={dashboardPath}>
                  <Home className="h-4 w-4" />
                  Go to dashboard
                </Link>
              </Button>
            )}
            <Button variant="outline" asChild>
              <Link to={profile ? dashboardPath : '/login'}>
                <ArrowLeft className="h-4 w-4" />
                {profile ? 'Back to home' : 'Back to sign in'}
              </Link>
            </Button>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  )
}
