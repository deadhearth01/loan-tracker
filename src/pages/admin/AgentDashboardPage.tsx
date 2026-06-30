import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/stores/auth-store'
import { supabase } from '@/lib/supabase'
import { AgentDashboardView } from '@/pages/agent/DashboardPage'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { DashboardSkeleton } from '@/components/ui/loading'

export default function AgentDashboardPage() {
  const { admin } = useAuthStore()
  const branchId = admin?.branch_id
  const [selectedAgentId, setSelectedAgentId] = useState<string>('')

  // 1. Fetch Agents in Branch
  const { data: agents = [], isLoading: isAgentsLoading } = useQuery({
    queryKey: ['branch-agents-master', branchId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agents')
        .select('id, employee_id, profile:profiles(full_name)')
        .eq('branch_id', branchId!)
      if (error) throw error
      return data
    },
    enabled: !!branchId,
  })

  if (!branchId) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <p className="text-muted-foreground">No branch assigned to your admin account.</p>
      </div>
    )
  }

  if (isAgentsLoading) {
    return <DashboardSkeleton />
  }

  return (
    <div className="space-y-6 bg-[#F8FCFF]">
      {/* Header */}
      <div className="bg-white p-6 rounded-[20px] shadow-[0_4px_15px_rgba(77,168,255,0.08)] flex justify-between items-center flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1565C0]">Agent Analytics Dashboard</h1>
          <p className="text-sm text-[#64748B] mt-1">
            Select an agent to analyze their active wallet ledger, collections, and expenses.
          </p>
        </div>
      </div>

      {/* Select Agent dropdown - always visible */}
      <div className="bg-white p-5 rounded-[20px] border border-[#DCEEFF] shadow-sm max-w-md">
        <div className="space-y-1.5">
          <Label className="text-xs font-bold text-[#64748B] uppercase tracking-wider">Select Agent</Label>
          <Select value={selectedAgentId} onValueChange={setSelectedAgentId}>
            <SelectTrigger className="rounded-xl border-[#DCEEFF] text-[#0F172A]">
              <SelectValue placeholder="Select Agent to View Analytics" />
            </SelectTrigger>
            <SelectContent>
              {agents.map((agent: any) => (
                <SelectItem key={agent.id} value={agent.id}>
                  {agent.profile?.full_name ?? agent.employee_id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Load Agent Dashboard inside Master Dashboard only after selection */}
      {selectedAgentId ? (
        <div className="border-t border-[#DCEEFF]/40 pt-4 animate-in fade-in duration-300">
          <AgentDashboardView agentId={selectedAgentId} hideToggle={true} hideFundRequests={true} />
        </div>
      ) : (
        <div className="bg-white border border-[#DCEEFF] border-dashed rounded-[20px] p-12 text-center text-slate-400">
          🔍 No agent selected. Please select an agent from the dropdown above to view their details.
        </div>
      )}
    </div>
  )
}
