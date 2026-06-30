import { useQuery } from '@tanstack/react-query'
import { MapPin } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { TableSkeleton } from '@/components/ui/loading'
import type { Village } from '@/types/database'

export default function AgentVillagesPage() {
  const { agent } = useAuthStore()

  const { data: villages, isLoading } = useQuery({
    queryKey: ['agent-assigned-villages', agent?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agent_villages')
        .select('assigned_at, village:villages(*)')
        .eq('agent_id', agent!.id)
        .order('assigned_at', { ascending: false })

      if (error) throw error
      return data.map((row) => ({
        assigned_at: row.assigned_at,
        village: row.village as unknown as Village,
      }))
    },
    enabled: !!agent?.id,
  })

  if (!agent) {
    return <p className="text-muted-foreground">Agent profile not found.</p>
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Assigned Villages</h1>
        <p className="text-sm text-muted-foreground">Villages assigned to you for field operations</p>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="pt-6">
                <TableSkeleton rows={2} />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : !villages?.length ? (
        <Card>
          <CardContent className="py-12 text-center">
            <MapPin className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">No villages assigned yet.</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Contact your administrator to assign villages.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {villages.map(({ village, assigned_at }) => (
            <Card key={village.id} className="border border-border/40 bg-card hover:shadow-md transition-all">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-base">
                  <span className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-violet-500" />
                    {village.village_name}
                  </span>
                  {village.village_code && (
                    <Badge variant="outline" className="font-mono text-[10px] border-violet-500/20 bg-violet-500/5 text-violet-400">
                      {village.village_code}
                    </Badge>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm text-muted-foreground">
                {village.mandal && <p>Mandal: <span className="text-foreground">{village.mandal}</span></p>}
                {village.district && <p>District: <span className="text-foreground">{village.district}</span></p>}
                {village.state && <p>State: <span className="text-foreground">{village.state}</span></p>}
                {village.pincode && <p>Pincode: <span className="font-mono text-foreground">{village.pincode}</span></p>}
                <p className="pt-2 text-xs text-muted-foreground">
                  Assigned {new Date(assigned_at).toLocaleDateString('en-IN')}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
