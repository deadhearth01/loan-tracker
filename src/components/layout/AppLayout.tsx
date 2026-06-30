import { useEffect, useRef, useState } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  X,
  User,
} from 'lucide-react'
import type { RealtimePostgresInsertPayload } from '@supabase/supabase-js'
import { toast } from 'sonner'
import { useAuthStore } from '@/stores/auth-store'
import { useThemeStore } from '@/stores/theme-store'
import { supabase } from '@/lib/supabase'
import { cn, getInitials, formatDate } from '@/lib/utils'
import { markAllNotificationsRead, markNotificationRead } from '@/lib/notifications'
import type { Notification } from '@/types/database'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Sidebar } from '@/components/layout/Sidebar'
import { OfflineBanner } from '@/components/layout/OfflineBanner'
import { ChangePasswordDialog } from '@/components/layout/ChangePasswordDialog'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export function AppLayout() {
  const { profile, agent, admin, signOut } = useAuthStore()
  const { updateResolvedTheme } = useThemeStore()
  const navigate = useNavigate()

  const [mobileOpen, setMobileOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [profileDialogOpen, setProfileDialogOpen] = useState(false)
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [loadingNotifs, setLoadingNotifs] = useState(false)

  useEffect(() => {
    if (profile?.first_login) {
      setChangePasswordOpen(true)
    }
  }, [profile?.first_login])

  const userMenuRef = useRef<HTMLDivElement>(null)
  const notifRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    updateResolvedTheme()
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = () => {
      if (useThemeStore.getState().theme === 'system') updateResolvedTheme()
    }
    media.addEventListener('change', handler)
    return () => media.removeEventListener('change', handler)
  }, [updateResolvedTheme])

  useEffect(() => {
    if (!profile?.id) return

    const loadNotifications = async () => {
      setLoadingNotifs(true)
      const { data } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(8)
      setNotifications(data ?? [])
      setLoadingNotifs(false)
    }

    loadNotifications()

    const channel = supabase
      .channel(`notifications:${profile.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${profile.id}`,
        },
        (payload: RealtimePostgresInsertPayload<{ [key: string]: unknown }>) => {
          const notification = payload.new as unknown as Notification
          setNotifications((prev) => [notification, ...prev].slice(0, 8))
          toast.info(notification.title, { description: notification.message })
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [profile?.id])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false)
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const unreadCount = notifications.filter((n) => !n.read_status).length
  const displayName = profile?.full_name ?? profile?.email ?? 'User'
  const branchName =
    agent?.branch?.name ?? admin?.branch?.name ?? (profile?.role === 'SUPER_ADMIN' ? 'Head Office' : undefined)



  const handleSignOut = async () => {
    await signOut()
    toast.success('Signed out successfully')
    navigate('/login')
  }

  const handleNotificationClick = async (notification: Notification) => {
    if (!notification.read_status) {
      await markNotificationRead(notification.id)
      setNotifications((prev) =>
        prev.map((n) => (n.id === notification.id ? { ...n, read_status: true } : n))
      )
    }
    setNotifOpen(false)
  }

  const handleMarkAllRead = async () => {
    if (!profile?.id || unreadCount === 0) return
    await markAllNotificationsRead(profile.id)
    setNotifications((prev) => prev.map((n) => ({ ...n, read_status: true })))
  }

  if (!profile) return null

  return (
    <div className="relative flex min-h-screen bg-background">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-32 top-0 h-96 w-96 rounded-full bg-violet-600/10 blur-3xl dark:bg-violet-600/20" />
        <div className="absolute -right-32 bottom-0 h-96 w-96 rounded-full bg-indigo-600/10 blur-3xl dark:bg-indigo-600/20" />
      </div>

      {/* Desktop sidebar */}
      <aside className="relative hidden w-[250px] shrink-0 border-r border-[#CFE5FF] bg-[#DCEEFF] lg:flex lg:flex-col">
        <div className="flex h-20 items-center px-[25px] pt-4">
          <span className="text-[30px] font-bold text-[#1565C0]">🏦 MicroFinance</span>
        </div>
        <div className="flex-1 overflow-y-auto">
          <Sidebar role={profile.role} />
        </div>
        {branchName && (
          <div className="border-t border-[#CFE5FF] p-5">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Company</p>
            <p className="truncate text-xs font-bold text-[#1565C0]">{branchName}</p>
          </div>
        )}
      </aside>

      {/* Mobile sidebar overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-background/80 backdrop-blur-sm lg:hidden"
              onClick={() => setMobileOpen(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              className="fixed inset-y-0 left-0 z-50 flex w-[250px] flex-col border-r border-[#CFE5FF] bg-[#DCEEFF] lg:hidden"
            >
              <div className="flex h-20 items-center justify-between px-5 pt-4">
                <span className="text-[28px] font-bold text-[#1565C0]">🏦 MicroFinance</span>
                <Button variant="ghost" size="icon" onClick={() => setMobileOpen(false)} className="text-[#1565C0]">
                  <X className="h-5 w-5" />
                </Button>
              </div>
              <div className="flex-1 overflow-y-auto">
                <Sidebar role={profile.role} onNavigate={() => setMobileOpen(false)} />
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-border/50 bg-background/60 px-4 backdrop-blur-xl sm:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </Button>

          <div className="flex-1" />

          <div className="flex items-center gap-1 sm:gap-2">
            <div className="relative" ref={notifRef}>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-violet-600 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.96 }}
                    className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border border-border/50 bg-card/95 shadow-xl backdrop-blur-xl"
                  >
                    <div className="flex items-center justify-between border-b border-border/50 px-4 py-3">
                      <p className="text-sm font-semibold">Notifications</p>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="text-xs text-violet-500 hover:underline"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto">
                      {loadingNotifs ? (
                        <p className="p-4 text-center text-sm text-muted-foreground">Loading…</p>
                      ) : notifications.length === 0 ? (
                        <p className="p-6 text-center text-sm text-muted-foreground">No notifications yet</p>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => handleNotificationClick(n)}
                            className={cn(
                              'flex w-full flex-col gap-0.5 border-b border-border/30 px-4 py-3 text-left transition-colors hover:bg-accent/50',
                              !n.read_status && 'bg-violet-500/5'
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-medium">{n.title}</p>
                              {!n.read_status && (
                                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-violet-500" />
                              )}
                            </div>
                            <p className="line-clamp-2 text-xs text-muted-foreground">{n.message}</p>
                            <p className="text-[10px] text-muted-foreground/70">
                              {formatDate(n.created_at)}
                            </p>
                          </button>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((o) => !o)}
                className="flex items-center gap-2 rounded-[50px] bg-[#EAF4FF] text-[#1565C0] font-bold px-[20px] py-[10px] transition-all hover:opacity-90 border border-[#CFE5FF]/40"
              >
                <span className="text-xs sm:text-sm">👤 {displayName} ({profile.role === 'SUPER_ADMIN' ? 'Admin' : profile.role.replace('_', ' ')})</span>
                <ChevronDown className="h-4 w-4 text-[#1565C0]" />
              </button>

              <AnimatePresence>
                {userMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.96 }}
                    className="absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl border border-border/50 bg-card/95 shadow-xl backdrop-blur-xl"
                  >
                    <div className="border-b border-border/50 px-4 py-3">
                      <p className="truncate text-sm font-medium">{displayName}</p>
                      <p className="truncate text-xs text-muted-foreground">{profile.email}</p>
                    </div>
                    <div className="p-1 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileDialogOpen(true)
                          setUserMenuOpen(false)
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-foreground transition-colors hover:bg-accent/50"
                      >
                        <User className="h-4 w-4 text-muted-foreground" />
                        Profile Information
                      </button>
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-red-500 transition-colors hover:bg-red-500/10"
                      >
                        <LogOut className="h-4 w-4" />
                        Sign out
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>

      <Dialog open={profileDialogOpen} onOpenChange={setProfileDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Profile Information</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex items-center gap-4">
              <Avatar className="h-14 w-14">
                <AvatarImage src={profile.avatar_url ?? undefined} alt={displayName} />
                <AvatarFallback className="bg-gradient-to-br from-violet-600/30 to-indigo-600/30 text-lg font-bold">
                  {getInitials(displayName)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <h3 className="truncate text-base font-semibold">{displayName}</h3>
                <Badge className="mt-1" variant="secondary">
                  {profile.role.replace('_', ' ')}
                </Badge>
              </div>
            </div>
            
            <div className="grid gap-3.5 border-t border-border/40 pt-4 text-sm">
              <div className="grid grid-cols-3 gap-1">
                <span className="text-muted-foreground font-medium">Email</span>
                <span className="col-span-2 break-all text-foreground/90">{profile.email}</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <span className="text-muted-foreground font-medium">Phone</span>
                <span className="col-span-2 text-foreground/90">{profile.phone ?? '—'}</span>
              </div>
              {branchName && (
                <div className="grid grid-cols-3 gap-1">
                  <span className="text-muted-foreground font-medium">Company</span>
                  <span className="col-span-2 text-foreground/90">{branchName}</span>
                </div>
              )}
              <div className="border-t border-border/40 pt-4 flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setProfileDialogOpen(false)
                    setChangePasswordOpen(true)
                  }}
                >
                  Change Password
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ChangePasswordDialog
        open={changePasswordOpen}
        onOpenChange={setChangePasswordOpen}
        targetProfileId={profile.id}
        targetName={displayName}
        isForceReset={!!profile?.first_login}
      />

      <OfflineBanner />
    </div>
  )
}
