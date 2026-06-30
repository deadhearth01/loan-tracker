import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Key, Eye, MapPin } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { formatCurrency, cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ChangePasswordDialog } from '@/components/layout/ChangePasswordDialog'
import { TableSkeleton } from '@/components/ui/loading'

export default function AgentsPage() {
  const navigate = useNavigate()
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)
  const [selectedAgentForPassword, setSelectedAgentForPassword] = useState<any>(null)

  function openChangePassword(agent: any) {
    setSelectedAgentForPassword(agent)
    setChangePasswordOpen(true)
  }

  const { data: agents, isLoading } = useQuery({
    queryKey: ['super-admin-agents'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agents')
        .select(`
          *, 
          profile:profiles(*), 
          branch:branches(name, code),
          borrowers:borrowers(id),
          loans:loans(id, status, total_amount, outstanding_balance),
          emi_collections(amount),
          agent_villages(village:villages(village_name))
        `)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data as any[]
    },
  })

  if (isLoading) return <TableSkeleton rows={8} />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1565C0]">All Agents</h1>
        <p className="text-sm text-muted-foreground">View agents across all branches</p>
      </div>

      {!agents?.length ? (
        <div className="rounded-[25px] border border-dashed border-[#DCEEFF] p-8 text-center text-sm text-[#64748B] bg-white shadow-sm">
          No agents found.
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => {
            const totalCustomers = agent.borrowers?.length ?? 0
            const outstandingAmount = agent.loans?.filter((l: any) => l.status === 'ACTIVE').reduce((sum: number, l: any) => sum + Number(l.outstanding_balance), 0) ?? 0
            const assignedVillagesList = agent.agent_villages?.map((av: any) => av.village?.village_name).filter(Boolean).join(', ') || 'None'

            return (
              <div key={agent.id} className={cn(
                "border border-[#DCEEFF] bg-white p-[25px] rounded-[25px] text-center shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:-translate-y-1 transition-all duration-300 relative",
                agent.profile?.status === 'SUSPENDED' && "opacity-75 border-red-500/20 bg-red-50/50"
              )}>
                <div>
                  {/* Avatar */}
                  {agent.profile?.profile_photo_url || agent.profile_photo_url ? (
                    <img
                      src={agent.profile?.profile_photo_url || agent.profile_photo_url || ''}
                      className="h-[100px] w-[100px] rounded-full mx-auto object-cover border border-[#DCEEFF] shadow-sm"
                      alt="Agent"
                    />
                  ) : (
                    <div className="h-[100px] w-[100px] rounded-full bg-[#EAF4FF] mx-auto flex items-center justify-center text-[40px] text-[#1565C0] font-bold border border-[#DCEEFF]">
                      👨
                    </div>
                  )}

                  {/* Name & ID */}
                  <h3 className="text-[#1565C0] font-bold text-lg mt-[15px] line-clamp-1">{agent.profile?.full_name}</h3>
                  <p className="text-xs text-[#64748B] mt-1 font-semibold">
                    {agent.profile?.phone ?? 'No Phone'} • <span className="font-mono">{agent.employee_id}</span>
                  </p>

                  <p className="text-xs text-[#1565C0] font-bold mt-2 uppercase tracking-wide bg-[#EAF4FF] px-2.5 py-1.5 rounded-full inline-block mx-auto">
                    🏦 {agent.branch?.name}
                  </p>

                  {/* Balance Amount */}
                  <div className="text-[#0F172A] text-[28px] font-bold mt-[15px]">{formatCurrency(outstandingAmount)}</div>
                  <div className="text-[#64748B] text-xs font-semibold mt-1">Balance Amount</div>

                  {/* Collections / Customers count */}
                  <div className="mt-[15px]">
                    <span className="py-2 px-4 rounded-[10px] bg-[#DCFCE7] text-[#15803D] font-bold text-xs inline-block">
                      {totalCustomers} Customers
                    </span>
                  </div>

                  {/* Assigned Villages */}
                  <div className="mt-3.5 text-xs text-[#64748B] font-medium flex items-center justify-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[#1565C0]/60 shrink-0" />
                    <span className="truncate max-w-[220px]" title={assignedVillagesList}>
                      {assignedVillagesList}
                    </span>
                  </div>
                </div>

                {/* Agent Action Buttons */}
                <div className="mt-5 pt-4 border-t border-[#DCEEFF] flex gap-2 justify-center items-center">
                  <Button variant="outline" size="sm" className="h-8 text-xs font-semibold" onClick={() => navigate(`/super-admin/agents/${agent.id}`)}>
                    <Eye className="h-3.5 w-3.5 mr-1" /> Profile
                  </Button>
                  <Button variant="ghost" size="sm" className="h-8 text-xs font-semibold hover:bg-amber-500/10 hover:text-amber-600" onClick={() => openChangePassword(agent)}>
                    <Key className="h-3.5 w-3.5 mr-1" /> Password
                  </Button>
                  <Badge variant={agent.profile?.status === 'ACTIVE' ? 'success' : 'destructive'} className="h-7">
                    {agent.profile?.status}
                  </Badge>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <ChangePasswordDialog
        open={changePasswordOpen}
        onOpenChange={setChangePasswordOpen}
        targetProfileId={(selectedAgentForPassword?.profile as { id: string })?.id}
        targetName={(selectedAgentForPassword?.profile as { full_name: string | null })?.full_name ?? (selectedAgentForPassword?.profile as { email: string })?.email}
      />
    </div>
  )
}
