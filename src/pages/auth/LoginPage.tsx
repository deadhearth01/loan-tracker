import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion } from 'framer-motion'
import { Eye, EyeOff, Loader2, Mail, Lock } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { logAudit } from '@/lib/audit'
import { getDashboardPath } from '@/components/layout/ProtectedRoute'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const loginSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
})

type LoginForm = z.infer<typeof loginSchema>

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { fetchProfile, profile } = useAuthStore()
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const from = (location.state as { from?: { pathname: string } } | null)?.from?.pathname

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  const onSubmit = async (data: LoginForm) => {
    setIsSubmitting(true)
    console.log('[DEBUG LOGIN] 1. Login attempt email:', data.email)
    try {
      const { data: authData, error } = await supabase.auth.signInWithPassword({
        email: data.email,
        password: data.password,
      })

      if (error) {
        console.error('[DEBUG LOGIN] Auth error:', error)
        toast.error('Sign in failed', { description: error.message })
        return
      }

      console.log('[DEBUG LOGIN] 2. Auth response:', authData)
      console.log('[DEBUG LOGIN] 3. User ID returned:', authData.user?.id)

      await fetchProfile()
      const currentProfile = useAuthStore.getState().profile

      console.log('[DEBUG LOGIN] 4. Profile lookup result:', currentProfile)

      if (!currentProfile) {
        toast.error('Profile not found', {
          description: 'Your account exists but no profile was found. Contact your administrator.',
        })
        await supabase.auth.signOut()
        return
      }

      console.log('[DEBUG LOGIN] 5. Role returned:', currentProfile.role)
      console.log('[DEBUG LOGIN] 5b. Status returned:', currentProfile.status)

      await logAudit('LOGIN', 'profiles', currentProfile.id)

      if (currentProfile.status === 'SUSPENDED') {
        toast.error("Your account has been suspended. Please contact administrator.")
        await supabase.auth.signOut()
        return
      }

      toast.success('Welcome back!', {
        description: currentProfile.full_name ?? currentProfile.email,
      })

      const destination = from ?? getDashboardPath(currentProfile.role)
      console.log('[DEBUG LOGIN] 6. Redirect target:', destination)
      navigate(destination, { replace: true })
    } catch (err) {
      console.error('[DEBUG LOGIN] Catch error block:', err)
      toast.error('Something went wrong', { description: 'Please try again.' })
    } finally {
      setIsSubmitting(false)
    }
  }

  useEffect(() => {
    if (profile) {
      if (profile.status === 'SUSPENDED') {
        toast.error("Your account has been suspended. Please contact administrator.")
        supabase.auth.signOut()
        return
      }
      navigate(getDashboardPath(profile.role), { replace: true })
    }
  }, [profile, navigate])

  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-gradient-to-br from-[#DCEEFF] to-[#F8FCFF]">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-[400px] bg-white p-[40px] rounded-[25px] shadow-[0_10px_30px_rgba(77,168,255,0.15)]"
      >
        <div className="text-center text-[32px] font-bold text-[#1565C0] mb-2">
          🏦 MicroFinance
        </div>

        <div className="text-center text-[#64748B] mb-8 text-sm font-medium">
          Finance Management System
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="email" className="block text-[#334155] font-semibold text-sm">
              Email Address / Username
            </Label>
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="Enter Email Address"
                className="w-full pl-11 pr-4 py-[14px] border border-[#DCEEFF] rounded-[12px] outline-none text-[15px] focus:border-[#4DA8FF] bg-white text-foreground transition-all"
                {...register('email')}
              />
            </div>
            {errors.email && (
              <p className="text-xs text-red-500 font-semibold">{errors.email.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password" className="block text-[#334155] font-semibold text-sm">
              Password
            </Label>
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter Password"
                className="w-full pl-11 pr-11 py-[14px] border border-[#DCEEFF] rounded-[12px] outline-none text-[15px] focus:border-[#4DA8FF] bg-white text-foreground transition-all"
                {...register('password')}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-foreground"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && (
              <p className="text-xs text-red-500 font-semibold">{errors.password.message}</p>
            )}
          </div>

          <button
            type="submit"
            className="w-full h-[50px] bg-[#1565C0] hover:bg-[#0D47A1] text-white font-semibold rounded-[12px] text-lg cursor-pointer transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin text-white" />
                Signing in...
              </>
            ) : (
              'Login'
            )}
          </button>
        </form>

        <div className="mt-6 p-4 bg-[#EAF4FF] rounded-[12px] text-center text-xs text-[#1565C0] leading-relaxed">
          <span className="font-bold">Authorized Personnel Only</span>
          <br />
          Please contact system admin if you need credentials.
        </div>
      </motion.div>
    </div>
  )
}
