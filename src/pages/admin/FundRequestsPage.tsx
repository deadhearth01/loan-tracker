import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Coins, Calendar, Search } from 'lucide-react'
import { toast } from 'sonner'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { logAudit } from '@/lib/audit'
import { createNotification } from '@/lib/notifications'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { TableSkeleton } from '@/components/ui/loading'
import type { Agent, FundAllocation } from '@/types/database'

export default function AdminFundRequestsPage() {
  const { admin } = useAuthStore()
  const branchId = admin?.branch_id
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()

  // State Management
  const [collectDialogOpen, setCollectDialogOpen] = useState(false)
  const [remarksDialogOpen, setRemarksDialogOpen] = useState(false)
  const [selectedRequest, setSelectedRequest] = useState<any | null>(null)
  const [remarksAction, setRemarksAction] = useState<'APPROVE' | 'REJECT'>('APPROVE')
  const [adminRemarks, setAdminRemarks] = useState('')
  const [approvedAmount, setApprovedAmount] = useState('')
  const [activeTab, setActiveTab] = useState<'requests' | 'balances' | 'history'>('requests')

  // Filter States
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [searchTerm, setSearchTerm] = useState<string>('')
  const [fromDate, setFromDate] = useState<string>('')
  const [toDate, setToDate] = useState<string>('')

  // Collect Cash States
  const [agentId, setAgentId] = useState('')
  const [collectAmount, setCollectAmount] = useState('')
  const [collectNotes, setCollectNotes] = useState('')

  const queryAgentId = searchParams.get('agentId')

  useEffect(() => {
    if (queryAgentId) {
      setAgentId(queryAgentId)
      setSearchParams({}, { replace: true })
    }
  }, [queryAgentId, setSearchParams])

  // Queries
  const { data: agents = [] } = useQuery({
    queryKey: ['branch-agents-funds', branchId],
    queryFn: async () => {
      const { data, error } = await supabase
          .from('agents')
          .select('*, profile:profiles(full_name)')
          .eq('branch_id', branchId!)
          .order('employee_id')

      if (error) throw error
      return data as Agent[]
    },
    enabled: !!branchId,
  })

  const { data: allocations = [], isLoading: isLoadingAllocations } = useQuery({
    queryKey: ['fund-allocations-funds', branchId],
    queryFn: async () => {
      const { data, error } = await supabase
          .from('fund_allocations')
          .select('*, agent:agents(employee_id, profile:profiles(full_name))')
          .eq('branch_id', branchId!)
          .order('created_at', { ascending: false })

      if (error) throw error
      return data as FundAllocation[]
    },
    enabled: !!branchId,
  })

  const { data: fundRequests = [], isLoading: isLoadingRequests } = useQuery({
    queryKey: ['branch-fund-requests-master', branchId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('fund_requests')
        .select(`
          *,
          agent:agents(
            employee_id,
            available_balance,
            profile:profiles(full_name),
            branch:branches(name)
          ),
          approver:profiles!approved_by(
            full_name
          ),
          allocations:fund_allocations(
            id
          )
        `)
        .order('requested_at', { ascending: false })

      if (error) throw error
      return data as any[]
    },
    enabled: !!branchId,
  })

  // Mutations
  const approveMutation = useMutation({
    mutationFn: async ({ requestId, remarks, approvedAmount }: { requestId: string; remarks: string; approvedAmount: number }) => {
      const { data, error } = await supabase.rpc('approve_fund_request', {
        p_request_id: requestId,
        p_admin_id: admin!.profile_id,
        p_remarks: remarks || null,
        p_approved_amount: approvedAmount
      })
      if (error) throw error
      return data
    },
    onSuccess: () => {
      toast.success('Fund request approved successfully!')
      setRemarksDialogOpen(false)
      setAdminRemarks('')
      setApprovedAmount('')
      setSelectedRequest(null)
      queryClient.invalidateQueries({ queryKey: ['branch-fund-requests-master', branchId] })
      queryClient.invalidateQueries({ queryKey: ['fund-allocations-funds', branchId] })
      queryClient.invalidateQueries({ queryKey: ['branch-agents-funds', branchId] })
      queryClient.invalidateQueries({ queryKey: ['branch-stats', branchId] })
      queryClient.invalidateQueries({ queryKey: ['branch-cash-transactions'] })
      queryClient.invalidateQueries({ queryKey: ['agent-cash-transactions'] })
      queryClient.invalidateQueries({ queryKey: ['agent-profile'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to approve request')
    }
  })

  const rejectMutation = useMutation({
    mutationFn: async ({ requestId, remarks }: { requestId: string; remarks: string }) => {
      const { error } = await supabase.rpc('reject_fund_request', {
        p_request_id: requestId,
        p_admin_id: admin!.profile_id,
        p_remarks: remarks || null
      })
      if (error) throw error
    },
    onSuccess: () => {
      toast.success('Fund request rejected successfully')
      setRemarksDialogOpen(false)
      setAdminRemarks('')
      setApprovedAmount('')
      setSelectedRequest(null)
      queryClient.invalidateQueries({ queryKey: ['branch-fund-requests-master', branchId] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to reject request')
    }
  })

  const collectMutation = useMutation({
    mutationFn: async () => {
      const agent = agents?.find((a) => a.id === agentId)
      if (!agent) throw new Error('Agent not found')

      const collAmount = Number(collectAmount)
      if (collAmount <= 0) throw new Error('Amount must be greater than zero')

      const { data, error: allocError } = await supabase.from('fund_allocations').insert({
        branch_id: branchId!,
        agent_id: agentId,
        amount: collAmount,
        allocated_by: admin!.profile_id,
        notes: collectNotes ? `[HANDOVER] ${collectNotes}` : '[HANDOVER] Cash Collection',
      }).select().single()

      if (allocError) throw allocError

      await logAudit('CASH_COLLECTION', 'fund_allocations', agentId, {
        amount: collAmount,
        notes: collectNotes,
      })

      if (agent.profile_id) {
        await createNotification(
            agent.profile_id,
            'Cash Collected By Admin',
            `${formatCurrency(collAmount)} has been collected from your wallet.`,
            'CASH_COLLECTED',
            'agents',
            agentId
        )
      }
      return data
    },
    onSuccess: () => {
      toast.success('Cash collected successfully')
      setCollectDialogOpen(false)
      setAgentId('')
      setCollectAmount('')
      setCollectNotes('')
      queryClient.invalidateQueries({ queryKey: ['fund-allocations-funds', branchId] })
      queryClient.invalidateQueries({ queryKey: ['branch-agents-funds', branchId] })
      queryClient.invalidateQueries({ queryKey: ['branch-cash-transactions'] })
      queryClient.invalidateQueries({ queryKey: ['agent-cash-transactions'] })
      queryClient.invalidateQueries({ queryKey: ['agent-profile'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to collect cash')
    },
  })

  if (!branchId) {
    return <p className="text-muted-foreground p-6">No company branch assigned.</p>
  }

  // Summary Metrics calculations
  const totalPendingAmount = fundRequests
    .filter((r: any) => r.status === 'PENDING')
    .reduce((sum: number, r: any) => sum + Number(r.amount), 0)

  const totalApprovedAmount = fundRequests
    .filter((r: any) => r.status === 'APPROVED')
    .reduce((sum: number, r: any) => sum + Number(r.amount), 0)

  const totalRejectedAmount = fundRequests
    .filter((r: any) => r.status === 'REJECTED')
    .reduce((sum: number, r: any) => sum + Number(r.amount), 0)

  const totalRequestsCount = fundRequests.length

  // Filter implementation
  const filteredRequests = fundRequests.filter((req: any) => {
    // 1. Status Filter
    if (statusFilter !== 'ALL' && req.status !== statusFilter) return false

    // 2. Agent Name Search
    if (searchTerm) {
      const agentName = (req.agent?.profile?.full_name || req.agent?.employee_id || '').toLowerCase()
      if (!agentName.includes(searchTerm.toLowerCase())) return false
    }

    // 3. Date Range
    if (fromDate && req.requested_at < fromDate) return false
    if (toDate) {
      const endOfDay = toDate + 'T23:59:59.999Z'
      if (req.requested_at > endOfDay) return false
    }

    return true
  })

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1565C0]">Fund Requests Management</h1>
          <p className="text-sm text-muted-foreground">Approve/reject agent fund requests and view movement trails</p>
        </div>
      </div>

      {/* Tabs Menu */}
      <div className="flex border-b border-slate-200 overflow-x-auto gap-2">
        <button
          className={`py-3 px-6 font-semibold text-sm border-b-2 transition-all whitespace-nowrap ${
            activeTab === 'requests'
              ? 'border-[#1565C0] text-[#1565C0]'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
          onClick={() => setActiveTab('requests')}
        >
          Fund Requests
        </button>
        <button
          className={`py-3 px-6 font-semibold text-sm border-b-2 transition-all whitespace-nowrap ${
            activeTab === 'balances'
              ? 'border-[#1565C0] text-[#1565C0]'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
          onClick={() => setActiveTab('balances')}
        >
          Agent Balances & Collect Cash
        </button>
        <button
          className={`py-3 px-6 font-semibold text-sm border-b-2 transition-all whitespace-nowrap ${
            activeTab === 'history'
              ? 'border-[#1565C0] text-[#1565C0]'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
          onClick={() => setActiveTab('history')}
        >
          Fund Movement History
        </button>
      </div>

      {/* Content Rendering based on Tab */}
      {activeTab === 'requests' && (
        <div className="space-y-6">
          {/* Summary Metric Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="border-[#DCEEFF] shadow-[0_4px_15px_rgba(77,168,255,0.05)] bg-[#FFFBEB]">
              <CardContent className="pt-5">
                <span className="text-amber-800 text-xs font-bold uppercase tracking-wider">Pending Amount</span>
                <div className="text-2xl font-bold text-amber-700 mt-1">{formatCurrency(totalPendingAmount)}</div>
              </CardContent>
            </Card>
            <Card className="border-[#DCEEFF] shadow-[0_4px_15px_rgba(77,168,255,0.05)] bg-[#F0FDF4]">
              <CardContent className="pt-5">
                <span className="text-emerald-800 text-xs font-bold uppercase tracking-wider">Approved Amount</span>
                <div className="text-2xl font-bold text-emerald-700 mt-1">{formatCurrency(totalApprovedAmount)}</div>
              </CardContent>
            </Card>
            <Card className="border-[#DCEEFF] shadow-[0_4px_15px_rgba(77,168,255,0.05)] bg-[#FEF2F2]">
              <CardContent className="pt-5">
                <span className="text-rose-800 text-xs font-bold uppercase tracking-wider">Rejected Amount</span>
                <div className="text-2xl font-bold text-rose-700 mt-1">{formatCurrency(totalRejectedAmount)}</div>
              </CardContent>
            </Card>
            <Card className="border-[#DCEEFF] shadow-[0_4px_15px_rgba(77,168,255,0.05)] bg-slate-50">
              <CardContent className="pt-5">
                <span className="text-slate-800 text-xs font-bold uppercase tracking-wider">Total Requests</span>
                <div className="text-2xl font-bold text-slate-700 mt-1">{totalRequestsCount} requests</div>
              </CardContent>
            </Card>
          </div>

          {/* Filters Bar */}
          <Card className="border-[#DCEEFF] shadow-sm">
            <CardContent className="pt-6">
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-[#64748B] uppercase">Status</Label>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="rounded-xl border-[#DCEEFF]">
                      <SelectValue placeholder="All Requests" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Requests</SelectItem>
                      <SelectItem value="PENDING">Pending</SelectItem>
                      <SelectItem value="APPROVED">Approved</SelectItem>
                      <SelectItem value="REJECTED">Rejected</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold text-[#64748B] uppercase">Search Agent</Label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Agent name..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-9 rounded-xl border-[#DCEEFF]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold text-[#64748B] uppercase">From Date</Label>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                    <Input
                      type="date"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                      className="pl-9 rounded-xl border-[#DCEEFF]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold text-[#64748B] uppercase">To Date</Label>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                    <Input
                      type="date"
                      value={toDate}
                      onChange={(e) => setToDate(e.target.value)}
                      className="pl-9 rounded-xl border-[#DCEEFF]"
                    />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Requests Table */}
          <Card className="border-[#DCEEFF] shadow-sm">
            <CardHeader className="pb-3 border-b border-[#DCEEFF]/40">
              <CardTitle className="text-base text-[#1565C0]">Fund Request Log</CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              {isLoadingRequests ? (
                <TableSkeleton />
              ) : filteredRequests.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground">No matching fund requests found.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DCEEFF] text-muted-foreground font-semibold bg-[#F8FCFF]">
                        <th className="p-3">Request ID</th>
                        <th className="p-3">Agent Name</th>
                        <th className="p-3">Branch</th>
                        <th className="p-3">Request Date</th>
                        <th className="p-3 text-right">Requested Amount</th>
                        <th className="p-3">Reason</th>
                        <th className="p-3">Remarks</th>
                        <th className="p-3 text-center">Status</th>
                        <th className="p-3">Admin Remarks</th>
                        <th className="p-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRequests.map((req: any) => (
                        <tr key={req.id} className="border-b border-border/10 last:border-0 hover:bg-[#F8FCFF]/50 transition-colors">
                          <td className="p-3 font-mono text-slate-500 font-semibold">{req.id.slice(0, 8)}</td>
                          <td className="p-3 font-bold text-slate-900">
                            {req.agent?.profile?.full_name ?? req.agent?.employee_id ?? '—'}
                          </td>
                          <td className="p-3 text-slate-600">{req.agent?.branch?.name ?? '—'}</td>
                          <td className="p-3 text-slate-500 whitespace-nowrap">{formatDate(req.requested_at)}</td>
                          <td className="p-3 text-right font-bold text-slate-900">{formatCurrency(Number(req.amount))}</td>
                          <td className="p-3 text-slate-700 max-w-[150px] truncate" title={req.reason}>{req.reason}</td>
                          <td className="p-3 text-slate-500 max-w-[120px] truncate" title={req.remarks || ''}>{req.remarks || '—'}</td>
                          <td className="p-3 text-center">
                            <Badge
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                req.status === 'PENDING'
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : req.status === 'APPROVED'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                            >
                              {req.status}
                            </Badge>
                          </td>
                          <td className="p-3 text-slate-600 min-w-[180px]">
                            {req.status === 'APPROVED' && (
                              <div className="flex flex-col space-y-0.5">
                                <span className="font-semibold text-slate-700">{req.admin_remarks || 'No remarks'}</span>
                                <span className="text-[10px] text-slate-500">
                                  Approved By: {req.approver?.full_name ?? '—'}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  Approved Date: {formatDate(req.approved_at)}
                                </span>
                                {req.allocations?.[0]?.id && (
                                  <span className="text-[10px] text-[#1565C0] font-semibold font-mono">
                                    Txn Ref: {req.allocations[0].id.slice(0, 8)}
                                  </span>
                                )}
                              </div>
                            )}
                            {req.status === 'REJECTED' && (
                              <div className="flex flex-col space-y-0.5">
                                <span className="font-semibold text-slate-700">{req.admin_remarks || 'No reason specified'}</span>
                                <span className="text-[10px] text-slate-500">
                                  Rejected By: {req.approver?.full_name ?? '—'}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  Rejected Date: {formatDate(req.approved_at)}
                                </span>
                              </div>
                            )}
                            {req.status === 'PENDING' && <span className="text-muted-foreground">—</span>}
                          </td>
                          <td className="p-3 text-right">
                            {req.status === 'PENDING' ? (
                              <div className="flex justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setSelectedRequest(req)
                                    setRemarksAction('REJECT')
                                    setAdminRemarks('')
                                    setApprovedAmount('')
                                    setRemarksDialogOpen(true)
                                  }}
                                  className="h-7 text-[10px] font-bold text-rose-600 border-rose-100 hover:bg-rose-50 px-2 rounded-lg"
                                >
                                  Reject
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() => {
                                    setSelectedRequest(req)
                                    setRemarksAction('APPROVE')
                                    setAdminRemarks('')
                                    setApprovedAmount(String(req.amount))
                                    setRemarksDialogOpen(true)
                                  }}
                                  className="h-7 text-[10px] font-bold bg-[#1565C0] hover:bg-[#1565C0]/90 text-white px-2 rounded-lg"
                                >
                                  Approve
                                </Button>
                              </div>
                            ) : (
                              <span className="text-muted-foreground select-none">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'balances' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center bg-white p-5 rounded-[20px] border border-[#DCEEFF] shadow-sm">
            <div>
              <h2 className="text-lg font-bold text-[#1565C0]">Field Agent Wallets</h2>
              <p className="text-xs text-muted-foreground">Monitor current limits, fund usage, and perform manual cash collection</p>
            </div>
            <Button variant="outline" onClick={() => setCollectDialogOpen(true)} className="border-[#DCEEFF] hover:bg-[#EAF4FF] rounded-xl font-semibold">
              <Coins className="h-4 w-4 mr-1 text-[#1565C0]" />
              Collect Cash
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {agents.map((agent) => (
              <Card key={agent.id} className="border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.03)] hover:-translate-y-1 transition-all duration-300">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base text-[#1565C0] font-bold">
                    {agent.profile?.full_name ?? agent.employee_id}
                  </CardTitle>
                  <p className="text-[10px] text-muted-foreground font-mono">ID: {agent.employee_id}</p>
                </CardHeader>
                <CardContent className="space-y-1.5 text-sm pt-2">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground text-xs font-semibold">Fund Limit</span>
                    <span className="font-semibold text-[#0F172A]">{formatCurrency(Number(agent.fund_limit))}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground text-xs font-semibold">Fund Used</span>
                    <span className="font-semibold text-[#0F172A]">{formatCurrency(Number(agent.fund_used))}</span>
                  </div>
                  <div className="flex justify-between border-t border-dashed pt-1.5 mt-1">
                    <span className="text-slate-900 text-xs font-bold">Available Wallet Balance</span>
                    <span className="font-bold text-emerald-600">
                      {formatCurrency(Number(agent.available_balance ?? 0))}
                    </span>
                  </div>
                </CardContent>
              </Card>
            ))}
            {agents.length === 0 && (
              <p className="py-12 text-center text-sm text-muted-foreground col-span-3">No agents found.</p>
            )}
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <Card className="border-[#DCEEFF] shadow-sm">
          <CardHeader className="pb-3 border-b border-[#DCEEFF]/40">
            <CardTitle className="text-base text-[#1565C0] font-bold">Audit History / Fund Movement Ledger</CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            {isLoadingAllocations ? (
              <TableSkeleton />
            ) : allocations.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No ledger entries found.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCEEFF] text-muted-foreground font-semibold bg-[#F8FCFF]">
                      <th className="p-3">Date</th>
                      <th className="p-3">Agent</th>
                      <th className="p-3">Type</th>
                      <th className="p-3 text-right">Amount</th>
                      <th className="p-3">Reference / Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allocations.map((alloc) => {
                      const isCollection = !!alloc.notes?.startsWith('[HANDOVER]')
                      const displayAmount = isCollection ? `-${formatCurrency(Number(alloc.amount))}` : `+${formatCurrency(Number(alloc.amount))}`
                      const displayNotes = isCollection ? (alloc.notes || '').replace(/^\[HANDOVER\]\s*/, '') : alloc.notes
                      const displayType = isCollection ? 'Cash Collection' : 'Allocation'
                      return (
                        <tr key={alloc.id} className="border-b border-border/10 last:border-0 hover:bg-[#F8FCFF]/50 transition-colors">
                          <td className="p-3 text-slate-500">{formatDate(alloc.created_at)}</td>
                          <td className="p-3 font-semibold text-slate-900">
                            {(alloc.agent as Agent)?.profile?.full_name ??
                              (alloc.agent as Agent)?.employee_id ??
                              '—'}
                          </td>
                          <td className="p-3">
                            <Badge
                              className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${
                                isCollection
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {displayType}
                            </Badge>
                          </td>
                          <td className={`p-3 text-right font-bold ${isCollection ? 'text-rose-600' : 'text-emerald-600'}`}>
                            {displayAmount}
                          </td>
                          <td className="p-3 text-slate-600 font-medium">
                            {displayNotes ?? '—'}
                            {alloc.fund_request_id && (
                              <span className="block text-[10px] text-muted-foreground font-mono mt-0.5">
                                Request ID: {alloc.fund_request_id.slice(0, 8)}
                              </span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Approve/Reject Remarks Dialog */}
      <Dialog open={remarksDialogOpen} onOpenChange={setRemarksDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[#1565C0]">
              {remarksAction === 'APPROVE' ? 'Approve Fund Request' : 'Reject Fund Request'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2 text-xs">
            <div className="grid grid-cols-2 gap-4 border border-dashed rounded-xl p-3 bg-slate-50">
              <div>
                <Label className="text-[10px] text-[#64748B] font-bold uppercase">Requested Amount</Label>
                <p className="text-sm font-bold text-[#0F172A] mt-0.5">
                  {selectedRequest ? formatCurrency(Number(selectedRequest.amount)) : '—'}
                </p>
              </div>
              <div>
                <Label className="text-[10px] text-[#64748B] font-bold uppercase">Agent Wallet Balance</Label>
                <p className="text-sm font-bold text-[#0F172A] mt-0.5">
                  {selectedRequest ? formatCurrency(Number(selectedRequest.agent?.available_balance ?? 0)) : '—'}
                </p>
              </div>
            </div>

            {remarksAction === 'APPROVE' && (
              <div className="space-y-2">
                <Label htmlFor="approve_amt" className="text-xs font-bold text-[#64748B]">Amount to Approve (₹) *</Label>
                <Input
                  id="approve_amt"
                  type="number"
                  placeholder="e.g. 50000"
                  value={approvedAmount}
                  onChange={(e) => setApprovedAmount(e.target.value)}
                  className="rounded-xl border-[#DCEEFF] h-9 text-xs"
                  required
                />
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="remarks" className="text-xs font-bold text-[#64748B]">
                Admin Remarks / Reason {remarksAction === 'REJECT' && '*'}
              </Label>
              <Textarea
                id="remarks"
                placeholder={remarksAction === 'APPROVE' ? "Add approval remarks..." : "Please specify the reason for rejection..."}
                value={adminRemarks}
                onChange={(e) => setAdminRemarks(e.target.value)}
                rows={3}
                className="rounded-xl border-[#DCEEFF] text-xs resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" className="rounded-xl h-9 text-xs" onClick={() => setRemarksDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (remarksAction === 'REJECT' && !adminRemarks.trim()) {
                    toast.error('Rejection remarks/reason is required')
                    return
                  }
                  if (remarksAction === 'APPROVE') {
                    const amt = Number(approvedAmount)
                    if (isNaN(amt) || amt <= 0) {
                      toast.error('Please enter a valid amount to approve')
                      return
                    }
                    approveMutation.mutate({
                      requestId: selectedRequest.id,
                      remarks: adminRemarks,
                      approvedAmount: amt
                    })
                  } else {
                    rejectMutation.mutate({
                      requestId: selectedRequest.id,
                      remarks: adminRemarks
                    })
                  }
                }}
                disabled={approveMutation.isPending || rejectMutation.isPending}
                className={`rounded-xl h-9 text-xs font-semibold ${
                  remarksAction === 'APPROVE'
                    ? 'bg-[#1565C0] hover:bg-[#1565C0]/90 text-white'
                    : 'bg-rose-600 hover:bg-rose-700 text-white'
                }`}
              >
                {remarksAction === 'APPROVE'
                  ? (approveMutation.isPending ? 'Approving...' : 'Confirm Approve')
                  : (rejectMutation.isPending ? 'Rejecting...' : 'Confirm Reject')
                }
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Collect Cash Dialog */}
      <Dialog open={collectDialogOpen} onOpenChange={setCollectDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[#1565C0]">Collect Cash From Agent</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[#64748B]">Agent</Label>
              <Select value={agentId} onValueChange={setAgentId}>
                <SelectTrigger className="rounded-xl border-[#DCEEFF] h-9">
                  <SelectValue placeholder="Select agent" />
                </SelectTrigger>
                <SelectContent>
                  {agents?.map((agent) => (
                    <SelectItem key={agent.id} value={agent.id}>
                      {agent.profile?.full_name ?? agent.employee_id} ({formatCurrency(Number(agent.available_balance ?? 0))})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="collect_amount" className="text-xs font-bold text-[#64748B]">Amount to Collect (₹) *</Label>
              <Input
                id="collect_amount"
                type="number"
                value={collectAmount}
                onChange={(e) => setCollectAmount(e.target.value)}
                placeholder="5000"
                className="rounded-xl border-[#DCEEFF] h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="collect_notes" className="text-xs font-bold text-[#64748B]">Notes (optional)</Label>
              <Textarea
                id="collect_notes"
                value={collectNotes}
                onChange={(e) => setCollectNotes(e.target.value)}
                rows={3}
                className="rounded-xl border-[#DCEEFF] resize-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t mt-4">
              <Button variant="outline" className="rounded-xl h-9" onClick={() => setCollectDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                className="bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl h-9"
                onClick={() => collectMutation.mutate()}
                disabled={!agentId || !collectAmount || collectMutation.isPending}
              >
                {collectMutation.isPending ? 'Collecting...' : 'Collect Cash'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
