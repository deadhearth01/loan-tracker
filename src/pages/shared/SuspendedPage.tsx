import { motion } from 'framer-motion'
import { ShieldOff, Mail, LogOut } from 'lucide-react'
import { useAuthStore } from '@/stores/auth-store'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

export function SuspendedPage() {
  const { profile, signOut } = useAuthStore()

  const handleSignOut = async () => {
    await signOut()
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background p-4">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/3 h-96 w-96 -translate-x-1/2 rounded-full bg-red-600/10 blur-3xl" />
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4 }}
        className="relative w-full max-w-md"
      >
        <Card className="border-red-500/20 bg-card/60 text-center shadow-2xl backdrop-blur-xl">
          <CardHeader className="items-center pb-2">
            <div className="mb-2 flex h-16 w-16 items-center justify-center rounded-2xl bg-red-500/10">
              <ShieldOff className="h-8 w-8 text-red-500" />
            </div>
            <CardTitle className="text-xl">Account suspended</CardTitle>
            <CardDescription className="max-w-sm">
              Your account has been suspended and you cannot access the platform at this time.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {profile?.email && (
              <p className="text-sm text-muted-foreground">
                Account: <span className="font-medium text-foreground">{profile.email}</span>
              </p>
            )}
            <p className="text-sm text-muted-foreground">
              Please contact your administrator or system support to resolve this issue.
            </p>
            <div className="flex flex-col gap-2 pt-2">
              <Button variant="outline" asChild>
                <a href="mailto:support@fintrack.app">
                  <Mail className="h-4 w-4" />
                  Contact support
                </a>
              </Button>
              <Button variant="ghost" onClick={handleSignOut}>
                <LogOut className="h-4 w-4" />
                Sign out
              </Button>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  )
}
