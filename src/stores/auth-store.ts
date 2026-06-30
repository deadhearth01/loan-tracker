import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Profile, Agent, Admin } from '@/types/database'
import { supabase } from '@/lib/supabase'

interface AuthState {
  profile: Profile | null
  agent: Agent | null
  admin: Admin | null
  isLoading: boolean
  isInitialized: boolean
  setProfile: (profile: Profile | null) => void
  setAgent: (agent: Agent | null) => void
  setAdmin: (admin: Admin | null) => void
  setLoading: (loading: boolean) => void
  setInitialized: (initialized: boolean) => void
  fetchProfile: () => Promise<void>
  signOut: () => Promise<void>
  reset: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      profile: null,
      agent: null,
      admin: null,
      isLoading: true,
      isInitialized: false,

      setProfile: (profile) => set({ profile }),
      setAgent: (agent) => set({ agent }),
      setAdmin: (admin) => set({ admin }),
      setLoading: (isLoading) => set({ isLoading }),
      setInitialized: (isInitialized) => set({ isInitialized }),

      fetchProfile: async () => {
        const hasCached = !!get().profile
        if (!hasCached) {
          set({ isLoading: true })
        }
        try {
          const { data: { user } } = await supabase.auth.getUser()
          console.log('[DEBUG STORE] getUser returned user ID:', user?.id)
          if (!user) {
            set({ profile: null, agent: null, admin: null })
            return
          }

          const { data: profile, error: profileErr } = await supabase
            .from('profiles')
            .select('*')
            .eq('auth_user_id', user.id)
            .single()

          console.log('[DEBUG STORE] profiles table lookup result:', profile, 'error details:', profileErr)

          if (!profile) {
            set({ profile: null, agent: null, admin: null })
            return
          }

          set({ profile })

          if (profile.role === 'AGENT') {
            const { data: agent, error: agentErr } = await supabase
              .from('agents')
              .select('*, branch:branches(*)')
              .eq('profile_id', profile.id)
              .single()
            console.log('[DEBUG STORE] agents table lookup result:', agent, 'error details:', agentErr)
            set({ agent: agent ?? null, admin: null })
          } else if (profile.role === 'ADMIN') {
            const { data: admin, error: adminErr } = await supabase
              .from('admins')
              .select('*, branch:branches(*)')
              .eq('profile_id', profile.id)
              .single()
            console.log('[DEBUG STORE] admins table lookup result:', admin, 'error details:', adminErr)
            set({ admin: admin ?? null, agent: null })
          } else {
            set({ agent: null, admin: null })
          }
        } catch (err) {
          console.error('[DEBUG STORE] fetchProfile encountered exception:', err)
        } finally {
          set({ isLoading: false, isInitialized: true })
        }
      },

      signOut: async () => {
        localStorage.removeItem('last_active_route')
        await supabase.auth.signOut()
        get().reset()
      },

      reset: () =>
        set({
          profile: null,
          agent: null,
          admin: null,
          isLoading: false,
        }),
    }),
    {
      name: 'auth-storage',
      partialize: (state) => ({
        profile: state.profile,
        agent: state.agent,
        admin: state.admin,
      }),
    }
  )
)
