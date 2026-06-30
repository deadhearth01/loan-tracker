import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { useSearchParams } from 'react-router-dom'
import { MapPin, Pencil, Plus, Eye, Users, ToggleLeft, ToggleRight, Check, ShieldAlert, BarChart3, TrendingUp, DollarSign, FileClock } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { logAudit } from '@/lib/audit'
import { useAuthStore } from '@/stores/auth-store'
import { formatCurrency } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { TableSkeleton } from '@/components/ui/loading'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from 'sonner'

const villageSchema = z.object({
  village_name: z.string().min(2, 'Location name is required'),
  status: z.enum(['ACTIVE', 'INACTIVE']),
})

type VillageFormValues = z.infer<typeof villageSchema>

interface AgentWithProfile {
  id: string
  employee_id: string
  profile: {
    full_name: string | null
    email: string
  } | null
}

export default function AdminVillagesPage() {
  const [searchParams] = useSearchParams()
  const filterAgentId = searchParams.get('agent_id')
  const { admin } = useAuthStore()
  const branchId = admin?.branch_id
  const queryClient = useQueryClient()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingVillage, setEditingVillage] = useState<any | null>(null)
  
  const [assignDialogOpen, setAssignDialogOpen] = useState(false)
  const [selectedVillageForAssign, setSelectedVillageForAssign] = useState<any | null>(null)
  const [tempAssignedAgents, setTempAssignedAgents] = useState<string[]>([])

  const [dashboardOpen, setDashboardOpen] = useState(false)
  const [selectedVillageForDashboard, setSelectedVillageForDashboard] = useState<any | null>(null)

  // Fetch villages in branch with assigned agents count, borrowers count, and active loans
  const { data: villages = [], isLoading, error } = useQuery({
    queryKey: ['branch-villages-list', branchId, filterAgentId],
    queryFn: async () => {
      if (!branchId) return []
      
      const { data, error } = await supabase
        .from('villages')
        .select(`
          *,
          agent_villages(agent_id),
          borrowers(
            id, 
            status,
            loans(outstanding_balance, status)
          )
        `)
        .eq('branch_id', branchId)
        .order('village_name')

      if (error) throw error

      let list = data.map((v: any) => {
        // Calculate borrowers count
        const borrowersCount = v.borrowers?.length ?? 0
        
        // Calculate active loans count and outstanding
        let activeLoansCount = 0
        v.borrowers?.forEach((b: any) => {
          b.loans?.forEach((l: any) => {
            if (l.status === 'ACTIVE') {
              activeLoansCount++
            }
          });
        });

        return {
          ...v,
          agentsCount: v.agent_villages?.length ?? 0,
          borrowersCount,
          activeLoansCount
        }
      })

      if (filterAgentId) {
        list = list.filter((v: any) =>
          v.agent_villages?.some((av: any) => av.agent_id === filterAgentId)
        )
      }

      return list
    },
    enabled: !!branchId,
  })

  // Fetch all agents in branch for assignment
  const { data: branchAgents = [] } = useQuery<AgentWithProfile[]>({
    queryKey: ['branch-agents-for-assign', branchId],
    queryFn: async () => {
      if (!branchId) return []
      const { data, error } = await supabase
        .from('agents')
        .select(`
          id,
          employee_id,
          profile:profiles(full_name, email)
        `)
        .eq('branch_id', branchId)
      
      if (error) throw error
      return (data ?? []) as any[]
    },
    enabled: !!branchId,
  })

  // Form for Add/Edit
  const form = useForm<VillageFormValues>({
    resolver: zodResolver(villageSchema),
    defaultValues: {
      village_name: '',
      status: 'ACTIVE',
    },
  })

  const saveMutation = useMutation({
    mutationFn: async (values: VillageFormValues) => {
      if (!branchId) throw new Error('No company assigned')

      // Check duplicate location name in same branch
      const lowercaseName = values.village_name.trim().toLowerCase()
      
      const duplicateName = villages.find((v: any) => 
        v.village_name.toLowerCase() === lowercaseName && 
        (!editingVillage || v.id !== editingVillage.id)
      )

      if (duplicateName) {
        throw new Error('A location with this name already exists in this company')
      }

      const payload = {
        branch_id: branchId,
        village_name: values.village_name.trim(),
        status: values.status || 'ACTIVE',
      }

      if (editingVillage) {
        const { data, error: updateError } = await supabase
          .from('villages')
          .update(payload)
          .eq('id', editingVillage.id)
          .select()
          .single()
        
        if (updateError) {
          throw updateError
        }
        await logAudit('UPDATE_LOCATION', 'villages', editingVillage.id, payload)
        return data
      } else {
        const { data, error: insertError } = await supabase
          .from('villages')
          .insert(payload)
          .select()
          .single()

        if (insertError) {
          throw insertError
        }
        await logAudit('CREATE_LOCATION', 'villages', data.id, payload)
        return data
      }
    },
    onSuccess: () => {
      toast.success(editingVillage ? 'Location updated successfully' : 'Location created successfully')
      queryClient.invalidateQueries({ queryKey: ['branch-villages-list'] })
      closeDialog()
    },
    onError: (err: Error) => {
      toast.error(err.message)
    }
  })

  const statusToggleMutation = useMutation({
    mutationFn: async (village: any) => {
      const newStatus = village.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
      const { error } = await supabase
        .from('villages')
        .update({ status: newStatus })
        .eq('id', village.id)
      
      if (error) throw error
      await logAudit('TOGGLE_VILLAGE_STATUS', 'villages', village.id, { status: newStatus, village_name: village.village_name })
    },
    onSuccess: () => {
      toast.success('Village status updated')
      queryClient.invalidateQueries({ queryKey: ['branch-villages-list'] })
    },
    onError: (err: Error) => {
      toast.error(err.message)
    }
  })

  // Fetch individual village detailed stats for dashboard
  const { data: villageDashboardStats, isLoading: loadingStats } = useQuery({
    queryKey: ['village-dashboard-stats', selectedVillageForDashboard?.id],
    queryFn: async () => {
      if (!selectedVillageForDashboard) return null
      const villageId = selectedVillageForDashboard.id

      // 1. Agents list
      const { data: avData } = await supabase
        .from('agent_villages')
        .select('agent:agents(employee_id, profile:profiles(full_name))')
        .eq('village_id', villageId)
      
      const agentsList = avData?.map((row: any) => row.agent?.profile?.full_name ?? row.agent?.employee_id).filter(Boolean) ?? []

      // 2. Borrowers in village
      const { data: borrowersData } = await supabase
        .from('borrowers')
        .select('id, name')
        .eq('village_id', villageId)
      
      const borrowerIds = borrowersData?.map(b => b.id) ?? []

      if (borrowerIds.length === 0) {
        return {
          totalAgents: agentsList.length,
          agentsList,
          totalBorrowers: 0,
          activeLoans: 0,
          pendingApplications: 0,
          collectionsToday: 0,
          totalCollections: 0,
          outstandingAmount: 0
        }
      }

      // 3. Applications
      const { data: apps } = await supabase
        .from('loan_applications')
        .select('id, status')
        .in('borrower_id', borrowerIds)
      
      const pendingApplications = apps?.filter(a => a.status === 'PENDING' || a.status === 'PENDING_APPROVAL').length ?? 0

      // 4. Loans
      const { data: loans } = await supabase
        .from('loans')
        .select('id, total_amount, amount_paid, outstanding_balance, status')
        .in('borrower_id', borrowerIds)
      
      const activeLoans = loans?.filter(l => l.status === 'ACTIVE').length ?? 0
      const outstandingAmount = loans?.filter(l => l.status === 'ACTIVE').reduce((s, l) => s + Number(l.outstanding_balance), 0) ?? 0

      // 5. Collections
      const loanIds = loans?.map(l => l.id) ?? []
      let collectionsToday = 0
      let totalCollections = 0

      if (loanIds.length > 0) {
        const todayStr = new Date().toISOString().split('T')[0]
        const { data: collections } = await supabase
          .from('emi_collections')
          .select('amount, payment_date')
          .in('loan_id', loanIds)
        
        collections?.forEach((c: any) => {
          const cAmt = Number(c.amount)
          totalCollections += cAmt
          if (c.payment_date === todayStr) {
            collectionsToday += cAmt
          }
        })
      }

      return {
        totalAgents: agentsList.length,
        agentsList,
        totalBorrowers: borrowerIds.length,
        activeLoans,
        pendingApplications,
        collectionsToday,
        totalCollections,
        outstandingAmount
      }
    },
    enabled: !!selectedVillageForDashboard?.id && dashboardOpen
  })

  // Agent Assignment Mutation
  const assignAgentsMutation = useMutation({
    mutationFn: async () => {
      const villageId = selectedVillageForAssign.id
      
      // Step 1: Delete existing assignments for this village
      const { error: deleteError } = await supabase
        .from('agent_villages')
        .delete()
        .eq('village_id', villageId)
      
      if (deleteError) throw deleteError

      // Step 2: Insert new assignments
      if (tempAssignedAgents.length > 0) {
        const insertRows = tempAssignedAgents.map(agentId => ({
          agent_id: agentId,
          village_id: villageId
        }))

        const { error: insertError } = await supabase
          .from('agent_villages')
          .insert(insertRows)
        
        if (insertError) throw insertError
      }

      await logAudit('ASSIGN_VILLAGE_AGENTS', 'villages', villageId, {
        agent_ids: tempAssignedAgents,
        village_name: selectedVillageForAssign.village_name
      })
    },
    onSuccess: () => {
      toast.success('Agent mappings updated successfully')
      queryClient.invalidateQueries({ queryKey: ['branch-villages-list'] })
      setAssignDialogOpen(false)
      setSelectedVillageForAssign(null)
    },
    onError: (err: Error) => {
      toast.error(err.message)
    }
  })

  function openCreate() {
    setEditingVillage(null)
    form.reset({
      village_name: '',
      status: 'ACTIVE',
    })
    setDialogOpen(true)
  }

  function openEdit(village: any) {
    setEditingVillage(village)
    form.reset({
      village_name: village.village_name,
      status: village.status,
    })
    setDialogOpen(true)
  }

  function openAssignAgents(village: any) {
    setSelectedVillageForAssign(village)
    // Fetch currently assigned agent ids for this village
    const assignedIds = village.agent_villages?.map((av: any) => av.agent_id) ?? []
    setTempAssignedAgents(assignedIds)
    setAssignDialogOpen(true)
  }

  function toggleAgentSelection(agentId: string) {
    if (tempAssignedAgents.includes(agentId)) {
      setTempAssignedAgents(tempAssignedAgents.filter(id => id !== agentId))
    } else {
      setTempAssignedAgents([...tempAssignedAgents, agentId])
    }
  }

  function openDashboard(village: any) {
    setSelectedVillageForDashboard(village)
    setDashboardOpen(true)
  }

  function closeDialog() {
    setDialogOpen(false)
    setEditingVillage(null)
    form.reset()
  }

  if (!branchId) {
    return (
      <div className="flex h-[50vh] flex-col items-center justify-center space-y-2 text-center">
        <ShieldAlert className="h-10 w-10 text-destructive" />
        <h3 className="text-lg font-semibold">Access Denied</h3>
        <p className="text-sm text-muted-foreground max-w-sm">
          No company office is currently mapped to your Admin profile. Contact Super Admin to configure your account.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Location Management</h1>
          <p className="text-muted-foreground">Manage company operations areas and field agent mappings</p>
        </div>
        <Button onClick={openCreate} className="bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 shadow-md">
          <Plus className="mr-1.5 h-4 w-4" />
          Add Location
        </Button>
      </div>

      {isLoading ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <div className="rounded-xl border border-destructive/20 bg-destructive/10 p-4 text-center text-sm text-destructive">
          Failed to load operational locations.
        </div>
      ) : villages.length === 0 ? (
        <Card className="border-dashed border-2">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <MapPin className="mb-4 h-12 w-12 text-muted-foreground/60" />
            <h3 className="text-base font-semibold">No operational areas mapped</h3>
            <p className="mt-1 text-sm text-muted-foreground max-w-sm">
              Your company doesn't have any locations registered yet. Click **Add Location** above to initialize your company boundaries.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border/50 shadow-sm bg-card">
          <table className="w-full text-sm">
            <thead className="border-b border-border/50 bg-muted/30">
              <tr className="text-left text-muted-foreground">
                <th className="px-4 py-3.5 font-medium">Location Name</th>
                <th className="px-4 py-3.5 font-medium text-center">Agents</th>
                <th className="px-4 py-3.5 font-medium text-center">Borrowers</th>
                <th className="px-4 py-3.5 font-medium text-center">Active Loans</th>
                <th className="px-4 py-3.5 font-medium">Status</th>
                <th className="px-4 py-3.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {villages.map((village: any) => (
                <tr key={village.id} className="border-b border-border/30 last:border-0 hover:bg-muted/10 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/10 text-violet-500">
                        <MapPin className="h-4 w-4" />
                      </div>
                      <div>
                        <span className="font-semibold text-foreground block">{village.village_name}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center font-medium">
                    <Badge variant="outline" className="border-violet-500/20 bg-violet-500/5 text-violet-400">
                      {village.agentsCount}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-center font-medium">
                    <Badge variant="outline" className="border-indigo-500/20 bg-indigo-500/5 text-indigo-400">
                      {village.borrowersCount}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-center font-medium">
                    <Badge variant="outline" className="border-emerald-500/20 bg-emerald-500/5 text-emerald-400">
                      {village.activeLoansCount}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={village.status === 'ACTIVE' ? 'success' : 'secondary'}>
                      {village.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => openDashboard(village)} title="Village Performance">
                        <Eye className="h-4 w-4 mr-1" />
                        View
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openAssignAgents(village)} title="Assign Agents">
                        <Users className="h-4 w-4 mr-1" />
                        Agents
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openEdit(village)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className={village.status === 'ACTIVE' ? 'text-amber-500 hover:text-amber-600' : 'text-emerald-500 hover:text-emerald-600'}
                        onClick={() => statusToggleMutation.mutate(village)}
                      >
                        {village.status === 'ACTIVE' ? <ToggleRight className="h-5 w-5" /> : <ToggleLeft className="h-5 w-5" />}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add/Edit Location Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingVillage ? 'Edit Operational Location' : 'Add Operational Location'}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
          >
            <div className="space-y-2">
              <Label htmlFor="village_name">Location Name *</Label>
              <Input id="village_name" {...form.register('village_name')} placeholder="e.g. Shivaji Nagar" />
              {form.formState.errors.village_name && (
                <p className="text-xs text-red-400">{form.formState.errors.village_name.message}</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={closeDialog}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMutation.isPending} className="bg-violet-600 hover:bg-violet-700">
                {saveMutation.isPending ? 'Saving...' : editingVillage ? 'Save Changes' : 'Create'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Assign Agents Dialog */}
      <Dialog open={assignDialogOpen} onOpenChange={setAssignDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Assign Agents to Operational Location</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <h3 className="font-semibold text-base">{selectedVillageForAssign?.village_name}</h3>
              {selectedVillageForAssign?.village_code && (
                <p className="text-xs text-muted-foreground font-mono">Code: {selectedVillageForAssign.village_code}</p>
              )}
            </div>
            
            <div className="border border-border/40 rounded-xl p-3 max-h-60 overflow-y-auto space-y-2.5">
              {branchAgents.length === 0 ? (
                <p className="text-sm text-center text-muted-foreground py-4">No active agents found in this company.</p>
              ) : (
                branchAgents.map(agent => {
                  const isSelected = tempAssignedAgents.includes(agent.id)
                  return (
                    <div
                      key={agent.id}
                      onClick={() => toggleAgentSelection(agent.id)}
                      className={`flex items-center justify-between p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        isSelected 
                          ? 'border-violet-500/40 bg-violet-500/5' 
                          : 'border-border/30 hover:bg-muted/10'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                          isSelected ? 'bg-violet-500 border-violet-500 text-white' : 'border-muted-foreground/30 text-transparent'
                        }`}>
                           <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </div>
                        <div>
                          <span className="text-sm font-medium block text-foreground">
                            {agent.profile?.full_name ?? 'Unnamed Agent'}
                          </span>
                          <span className="text-xs font-mono text-muted-foreground">{agent.employee_id}</span>
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setAssignDialogOpen(false)}>
                Cancel
              </Button>
              <Button 
                onClick={() => assignAgentsMutation.mutate()} 
                disabled={assignAgentsMutation.isPending}
                className="bg-violet-600 hover:bg-violet-700"
              >
                {assignAgentsMutation.isPending ? 'Mapping...' : 'Save Mapping'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Location Dashboard Modal */}
      <Dialog open={dashboardOpen} onOpenChange={setDashboardOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Location Performance Dashboard</DialogTitle>
          </DialogHeader>
          
          <div className="space-y-6 py-2">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/20 text-violet-500">
                <MapPin className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-foreground">{selectedVillageForDashboard?.village_name}</h2>
                {(selectedVillageForDashboard?.mandal || selectedVillageForDashboard?.pincode) && (
                  <p className="text-xs text-muted-foreground font-medium">
                    {[
                      selectedVillageForDashboard?.mandal && `Mandal: ${selectedVillageForDashboard.mandal}`,
                      selectedVillageForDashboard?.pincode && `Pincode: ${selectedVillageForDashboard.pincode}`,
                    ].filter(Boolean).join(' | ')}
                  </p>
                )}
              </div>
            </div>

            {loadingStats ? (
              <div className="space-y-4 py-12">
                <TableSkeleton rows={4} />
              </div>
            ) : !villageDashboardStats ? (
              <p className="text-sm text-center text-muted-foreground py-8">Failed to calculate performance metrics.</p>
            ) : (
              <div className="space-y-6">
                <div className="grid gap-4 grid-cols-2 sm:grid-cols-3">
                  <Card className="border border-border/30 bg-muted/10 shadow-none">
                    <CardHeader className="pb-1.5 pt-3 px-3.5">
                      <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-violet-400" />
                        Total Agents
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="px-3.5 pb-3">
                      <p className="text-xl font-bold">{villageDashboardStats.totalAgents}</p>
                    </CardContent>
                  </Card>

                  <Card className="border border-border/30 bg-muted/10 shadow-none">
                    <CardHeader className="pb-1.5 pt-3 px-3.5">
                      <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-indigo-400" />
                        Total Borrowers
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="px-3.5 pb-3">
                      <p className="text-xl font-bold">{villageDashboardStats.totalBorrowers}</p>
                    </CardContent>
                  </Card>

                  <Card className="border border-border/30 bg-muted/10 shadow-none">
                    <CardHeader className="pb-1.5 pt-3 px-3.5">
                      <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                        <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                        Active Loans
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="px-3.5 pb-3">
                      <p className="text-xl font-bold">{villageDashboardStats.activeLoans}</p>
                    </CardContent>
                  </Card>

                  <Card className="border border-border/30 bg-muted/10 shadow-none">
                    <CardHeader className="pb-1.5 pt-3 px-3.5">
                      <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                        <FileClock className="h-3.5 w-3.5 text-amber-400" />
                        Pending Apps
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="px-3.5 pb-3">
                      <p className="text-xl font-bold">{villageDashboardStats.pendingApplications}</p>
                    </CardContent>
                  </Card>

                  <Card className="border border-border/30 bg-muted/10 shadow-none">
                    <CardHeader className="pb-1.5 pt-3 px-3.5">
                      <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                        <DollarSign className="h-3.5 w-3.5 text-emerald-400" />
                        Collections Today
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="px-3.5 pb-3">
                      <p className="text-xl font-bold text-emerald-400">
                        {formatCurrency(villageDashboardStats.collectionsToday)}
                      </p>
                    </CardContent>
                  </Card>

                  <Card className="border border-border/30 bg-muted/10 shadow-none">
                    <CardHeader className="pb-1.5 pt-3 px-3.5">
                      <CardTitle className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                        <DollarSign className="h-3.5 w-3.5 text-sky-400" />
                        Total Collections
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="px-3.5 pb-3">
                      <p className="text-xl font-bold text-sky-400">
                        {formatCurrency(villageDashboardStats.totalCollections)}
                      </p>
                    </CardContent>
                  </Card>
                </div>

                <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-4 flex items-center justify-between">
                  <div className="space-y-0.5">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Total Outstanding Balance</span>
                    <h3 className="text-2xl font-black text-rose-400">{formatCurrency(villageDashboardStats.outstandingAmount)}</h3>
                  </div>
                  <BarChart3 className="h-8 w-8 text-rose-500/40" />
                </div>

                <div className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-violet-400" />
                    Assigned Field Agents ({villageDashboardStats.agentsList.length})
                  </h3>
                  {villageDashboardStats.agentsList.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No agents assigned to this location.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {villageDashboardStats.agentsList.map((name: string, i: number) => (
                        <Badge key={i} variant="secondary" className="px-2.5 py-1 text-xs font-medium">
                          {name}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
