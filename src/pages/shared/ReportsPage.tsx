import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { formatCurrency, formatDate, isEmiOverdue } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { TableSkeleton } from '@/components/ui/loading'
import { fetchAgentPerformance, fetchCollectionTrend } from '@/services/dashboard'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { MapPin, Users, DollarSign, TrendingUp, AlertTriangle, FileText } from 'lucide-react'
import type { Village } from '@/types/database'

interface ReportsPageProps {
  branchId?: string
  title?: string
}

function groupTransactionsByPeriod(
  transactions: any[],
  period: 'daily' | 'weekly' | 'monthly'
) {
  const sortedTx = [...transactions].sort((a, b) => a.created_at.localeCompare(b.created_at))

  const periodsMap: Record<string, {
    key: string
    label: string
    collections: number
    disbursements: number
    expenses: number
    adminCollections: number
    adjustments: number
  }> = {}

  const getPeriodInfo = (dateStr: string) => {
    const date = new Date(dateStr)
    if (period === 'daily') {
      return { key: dateStr, label: dateStr }
    } else if (period === 'weekly') {
      const weekStart = new Date(date)
      weekStart.setDate(date.getDate() - date.getDay())
      const key = weekStart.toISOString().split('T')[0]
      return { key, label: `Week of ${key}` }
    } else {
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
      const monthLabel = date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      return { key, label: monthLabel }
    }
  }

  sortedTx.forEach((tx) => {
    const dateStr = tx.created_at.split('T')[0]
    const { key, label } = getPeriodInfo(dateStr)
    if (!periodsMap[key]) {
      periodsMap[key] = {
        key,
        label,
        collections: 0,
        disbursements: 0,
        expenses: 0,
        adminCollections: 0,
        adjustments: 0
      }
    }
    
    const amount = Number(tx.amount)
    if (tx.transaction_type === 'EMI_COLLECTION') {
      periodsMap[key].collections += amount
    } else if (tx.transaction_type === 'LOAN_DISBURSED') {
      periodsMap[key].disbursements += amount
    } else if (tx.transaction_type === 'EXPENSE') {
      periodsMap[key].expenses += amount
    } else if (tx.transaction_type === 'ADMIN_COLLECTION') {
      periodsMap[key].adminCollections += amount
    } else if (tx.transaction_type === 'BALANCE_ADJUSTMENT' || tx.transaction_type === 'FUND_ALLOCATED') {
      periodsMap[key].adjustments += amount
    }
  })

  let runningBalance = 0
  const result: {
    period: string
    label: string
    openingBalance: number
    collections: number
    disbursements: number
    expenses: number
    adminCollections: number
    adjustments: number
    closingBalance: number
  }[] = []

  const sortedPeriodKeys = Object.keys(periodsMap).sort()

  sortedPeriodKeys.forEach((key) => {
    const p = periodsMap[key]
    const opening = runningBalance
    const inflows = p.collections + p.adjustments
    const outflows = p.disbursements + p.expenses + p.adminCollections
    const closing = opening + inflows - outflows

    runningBalance = closing

    result.push({
      period: p.key,
      label: p.label,
      openingBalance: opening,
      collections: p.collections,
      disbursements: p.disbursements,
      expenses: p.expenses,
      adminCollections: p.adminCollections,
      adjustments: p.adjustments,
      closingBalance: closing
    })
  })

  return result.reverse()
}

export function CollectionReport({
  branchId,
  period,
}: {
  branchId?: string
  period: 'daily' | 'weekly' | 'monthly'
}) {
  const { data, isLoading } = useQuery({
    queryKey: ['collections-report', branchId, period],
    queryFn: async () => {
      let agentIds: string[] = []
      if (branchId) {
        const { data: branchAgents, error: agentsErr } = await supabase
          .from('agents')
          .select('id')
          .eq('branch_id', branchId)
        if (agentsErr) throw agentsErr
        agentIds = branchAgents?.map((a: any) => a.id) ?? []
      }

      let query = supabase
        .from('agent_wallet_transactions')
        .select('*')
      
      if (branchId && agentIds.length > 0) {
        query = query.in('agent_id', agentIds)
      } else if (branchId) {
        return []
      }

      const { data: rows, error } = await query
      if (error) throw error
      
      return groupTransactionsByPeriod(rows ?? [], period)
    },
  })

  if (isLoading) return <TableSkeleton rows={6} />

  if (!data?.length) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No transaction data found.</p>
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border/50 text-left text-muted-foreground font-semibold">
            <th className="pb-3 font-medium">Period</th>
            <th className="pb-3 font-medium text-right">Opening Balance</th>
            <th className="pb-3 font-medium text-right text-emerald-600">EMI Collections (+)</th>
            <th className="pb-3 font-medium text-right text-rose-500">Loan Disbursements (-)</th>
            <th className="pb-3 font-medium text-right text-rose-500">Expenses (-)</th>
            <th className="pb-3 font-medium text-right text-rose-500">Admin Collections (-)</th>
            <th className="pb-3 font-medium text-right font-bold text-[#1565C0]">Closing Balance</th>
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={row.period} className="border-b border-border/30 hover:bg-slate-50/50 transition-colors">
              <td className="py-3 font-semibold text-slate-800">{row.label}</td>
              <td className="py-3 text-right text-slate-600">{formatCurrency(row.openingBalance)}</td>
              <td className="py-3 text-right font-medium text-emerald-600">+{formatCurrency(row.collections)}</td>
              <td className="py-3 text-right font-medium text-rose-500">-{formatCurrency(row.disbursements)}</td>
              <td className="py-3 text-right font-medium text-rose-500">-{formatCurrency(row.expenses)}</td>
              <td className="py-3 text-right font-medium text-rose-500">-{formatCurrency(row.adminCollections)}</td>
              <td className={`py-3 text-right font-extrabold ${row.closingBalance >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                {formatCurrency(row.closingBalance)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function AgentPerformanceReport({ branchId }: { branchId?: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['agent-performance', branchId],
    queryFn: () => fetchAgentPerformance(branchId),
  })

  if (isLoading) return <TableSkeleton rows={5} />

  if (!data?.length) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No agent data found.</p>
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border/50 text-left text-muted-foreground">
            <th className="pb-3 font-medium">Agent</th>
            <th className="pb-3 font-medium text-right">Total Collections</th>
          </tr>
        </thead>
        <tbody>
          {data.map((agent, i) => (
            <tr key={i} className="border-b border-border/30">
              <td className="py-3">{agent.name}</td>
              <td className="py-3 text-right font-medium">{formatCurrency(agent.collections)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function RecoveryReport({ branchId }: { branchId?: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['recovery-report', branchId],
    queryFn: async () => {
      let loansQuery = supabase.from('loans').select('total_amount, amount_paid, outstanding_balance')
      let collectionsQuery = supabase.from('emi_collections').select('amount')

      if (branchId) {
        loansQuery = loansQuery.eq('branch_id', branchId)
        collectionsQuery = collectionsQuery.eq('branch_id', branchId)
      }

      const [{ data: loans }, { data: collections }] = await Promise.all([loansQuery, collectionsQuery])

      const totalLoanAmount = loans?.reduce((s, l) => s + Number(l.total_amount), 0) ?? 0
      const totalCollected = collections?.reduce((s, c) => s + Number(c.amount), 0) ?? 0
      const recoveryRate = totalLoanAmount > 0 ? (totalCollected / totalLoanAmount) * 100 : 0

      return { totalLoanAmount, totalCollected, recoveryRate }
    },
  })

  if (isLoading) return <TableSkeleton rows={3} />

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">Total Disbursed</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-bold">{formatCurrency(data?.totalLoanAmount ?? 0)}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">Total Collected</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-bold">{formatCurrency(data?.totalCollected ?? 0)}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">Recovery Rate</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-bold">{(data?.recoveryRate ?? 0).toFixed(1)}%</p>
        </CardContent>
      </Card>
    </div>
  )
}

export function OutstandingReport({ branchId }: { branchId?: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['outstanding-report', branchId],
    queryFn: async () => {
      let query = supabase
        .from('loans')
        .select('id, outstanding_balance, monthly_emi, status, borrower:borrowers(name)')
        .eq('status', 'ACTIVE')
        .order('outstanding_balance', { ascending: false })

      if (branchId) query = query.eq('branch_id', branchId)

      const { data: loans, error } = await query
      if (error) throw error
      return loans ?? []
    },
  })

  if (isLoading) return <TableSkeleton rows={6} />

  if (!data?.length) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No outstanding loans.</p>
  }

  const totalOutstanding = data.reduce((s, l) => s + Number(l.outstanding_balance), 0)

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Total outstanding: <span className="font-semibold text-foreground">{formatCurrency(totalOutstanding)}</span>
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border/50 text-left text-muted-foreground">
              <th className="pb-3 font-medium">Borrower</th>
              <th className="pb-3 font-medium text-right">Outstanding</th>
              <th className="pb-3 font-medium text-right">Monthly EMI</th>
            </tr>
          </thead>
          <tbody>
            {data.map((loan) => (
              <tr key={loan.id} className="border-b border-border/30">
                <td className="py-3">{(loan.borrower as unknown as { name: string })?.name ?? '—'}</td>
                <td className="py-3 text-right font-medium">{formatCurrency(Number(loan.outstanding_balance))}</td>
                <td className="py-3 text-right">{formatCurrency(Number(loan.monthly_emi))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function CollectionTrendChart({ branchId }: { branchId?: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['collection-trend', branchId],
    queryFn: () => fetchCollectionTrend(branchId, 30),
  })

  if (isLoading) return <TableSkeleton rows={5} />

  if (!data?.length) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No trend data available.</p>
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border/50 text-left text-muted-foreground">
            <th className="pb-3 font-medium">Date</th>
            <th className="pb-3 font-medium text-right">Collections</th>
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={row.date} className="border-b border-border/30">
              <td className="py-3">{formatDate(row.date)}</td>
              <td className="py-3 text-right font-medium">{formatCurrency(row.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function LocationPerformanceReport({ branchId }: { branchId?: string }) {
  const [selectedVillageId, setSelectedVillageId] = useState<string>('all')

  const { data: villagesList = [], isLoading: loadingVillages } = useQuery({
    queryKey: ['report-villages-list', branchId],
    queryFn: async () => {
      let query = supabase
        .from('villages')
        .select('*, branch:branches(name)')
        .eq('status', 'ACTIVE')
        .order('village_name')
      
      if (branchId) {
        query = query.eq('branch_id', branchId)
      }
      
      const { data, error } = await query
      if (error) throw error
      return (data ?? []) as (Village & { branch?: { name: string } | null })[]
    }
  })

  const { data: stats, isLoading: loadingStats } = useQuery({
    queryKey: ['report-village-stats', selectedVillageId],
    queryFn: async () => {
      if (!selectedVillageId || selectedVillageId === 'all') return null

      // Fetch agents in the village
      const { data: agentsData, error: agentsErr } = await supabase
        .from('agent_villages')
        .select('agent:agents(id, employee_id, profile:profiles(full_name))')
        .eq('village_id', selectedVillageId)
      if (agentsErr) throw agentsErr
      const agents = agentsData?.map(r => r.agent).filter(Boolean) ?? []

      // Fetch borrowers in the village
      const { data: borrowersData, error: borrowersErr } = await supabase
        .from('borrowers')
        .select('id, name, mobile, status')
        .eq('village_id', selectedVillageId)
      if (borrowersErr) throw borrowersErr
      const borrowerIds = borrowersData?.map(b => b.id) ?? []

      if (borrowerIds.length === 0) {
        return {
          agents,
          borrowersCount: 0,
          activeLoansCount: 0,
          outstandingAmount: 0,
          totalLoanAmount: 0,
          totalCollected: 0,
          recoveryRate: 0,
          defaulters: [],
          agentCollections: []
        }
      }

      // Fetch loans for these borrowers
      const { data: loansData, error: loansErr } = await supabase
        .from('loans')
        .select('*, borrower:borrowers(name, mobile)')
        .in('borrower_id', borrowerIds)
      if (loansErr) throw loansErr

      const activeLoans = loansData?.filter(l => l.status === 'ACTIVE') ?? []
      const activeLoansCount = activeLoans.length
      const outstandingAmount = activeLoans.reduce((sum, l) => sum + Number(l.outstanding_balance), 0)
      
      const totalLoanAmount = loansData?.reduce((sum, l) => sum + Number(l.total_amount), 0) ?? 0

      // Let's get collections for these loans
      const loanIds = loansData?.map(l => l.id) ?? []
      let totalCollected = 0
      let agentCollections: { agentId: string; name: string; employeeId: string; amount: number }[] = []

      if (loanIds.length > 0) {
        const { data: colls, error: collsErr } = await supabase
          .from('emi_collections')
          .select('amount, agent_id, agent:agents(employee_id, profile:profiles(full_name))')
          .in('loan_id', loanIds)
        
        if (collsErr) throw collsErr

        colls?.forEach(c => {
          totalCollected += Number(c.amount)
          const agentId = c.agent_id
          const existing = agentCollections.find(ac => ac.agentId === agentId)
          if (existing) {
            existing.amount += Number(c.amount)
          } else {
            agentCollections.push({
              agentId,
              name: (c.agent as any)?.profile?.full_name ?? 'Unknown Agent',
              employeeId: (c.agent as any)?.employee_id ?? '',
              amount: Number(c.amount)
            })
          }
        })
      }

      const recoveryRate = totalLoanAmount > 0 ? (totalCollected / totalLoanAmount) * 100 : 0

      // Identify defaulters
      let defaulters: { borrowerName: string; mobile: string; outstanding: number; overdueCount: number }[] = []
      if (loanIds.length > 0) {
        const { data: schedule, error: schedErr } = await supabase
          .from('emi_schedule')
          .select('status, due_date, loan_id')
          .in('loan_id', loanIds)
        
        if (schedErr) throw schedErr
        
        const loanOverdueCounts: Record<string, number> = {}
        schedule?.forEach(s => {
          if (isEmiOverdue(s)) {
            loanOverdueCounts[s.loan_id] = (loanOverdueCounts[s.loan_id] ?? 0) + 1
          }
        })

        activeLoans.forEach(l => {
          const oCount = loanOverdueCounts[l.id] ?? 0
          if (oCount > 0) {
            defaulters.push({
              borrowerName: (l.borrower as any)?.name ?? 'Unknown',
              mobile: (l.borrower as any)?.mobile ?? '—',
              outstanding: Number(l.outstanding_balance),
              overdueCount: oCount
            })
          }
        })
      }

      return {
        agents,
        borrowersCount: borrowerIds.length,
        activeLoansCount,
        outstandingAmount,
        totalLoanAmount,
        totalCollected,
        recoveryRate,
        defaulters,
        agentCollections
      }
    },
    enabled: !!selectedVillageId && selectedVillageId !== 'all'
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-border/40 pb-4">
        <div>
          <h3 className="text-lg font-semibold text-foreground">Location Operations Performance</h3>
          <p className="text-xs text-muted-foreground">Detailed location-level collections, outstanding balances, and field agent performance</p>
        </div>
        <div className="w-full sm:w-72">
          {loadingVillages ? (
            <p className="text-xs text-muted-foreground animate-pulse">Loading location registry...</p>
          ) : (
            <Select value={selectedVillageId} onValueChange={setSelectedVillageId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select location area" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Select a location...</SelectItem>
                {villagesList.map((v) => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.village_name} {v.branch ? `(${v.branch.name})` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      {selectedVillageId === 'all' ? (
        <div className="flex flex-col items-center justify-center py-16 text-center border border-dashed rounded-2xl bg-muted/5">
          <MapPin className="h-10 w-10 text-muted-foreground/60 mb-3" />
          <h4 className="text-sm font-semibold text-foreground">No Location Selected</h4>
          <p className="text-xs text-muted-foreground max-w-xs mt-1">
            Choose an operational area from the dropdown at the top right to analyze loan recoveries and collections.
          </p>
        </div>
      ) : loadingStats ? (
        <TableSkeleton rows={6} />
      ) : !stats ? (
        <p className="text-sm text-center text-muted-foreground py-8">Failed to calculate performance metrics.</p>
      ) : (
        <div className="space-y-6">
          {/* Key Metrics Grid */}
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="border border-border/40 bg-card hover:shadow-sm transition-all">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Borrowers & Agents</p>
                  <p className="text-xl font-bold mt-1">
                    {stats.borrowersCount} <span className="text-xs text-muted-foreground font-normal">Borrowers</span> / {stats.agents.length} <span className="text-xs text-muted-foreground font-normal">Agents</span>
                  </p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-violet-500/10 text-violet-500 flex items-center justify-center">
                  <Users className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border border-border/40 bg-card hover:shadow-sm transition-all">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Active Loans & Limit</p>
                  <p className="text-xl font-bold mt-1">{stats.activeLoansCount}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5 font-medium">Disbursed: {formatCurrency(stats.totalLoanAmount)}</p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
                  <FileText className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border border-border/40 bg-card hover:shadow-sm transition-all">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Collections</p>
                  <p className="text-xl font-bold mt-1 text-emerald-400">{formatCurrency(stats.totalCollected)}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5 font-medium">Outstanding: {formatCurrency(stats.outstandingAmount)}</p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                  <DollarSign className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border border-border/40 bg-card hover:shadow-sm transition-all">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Recovery Rate</p>
                  <p className="text-xl font-bold mt-1 text-sky-400">{stats.recoveryRate.toFixed(1)}%</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">Total collected / disbursals</p>
                </div>
                <div className="h-10 w-10 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center">
                  <TrendingUp className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 grid-cols-1 lg:grid-cols-2">
            {/* Agent Performance Table */}
            <Card className="border border-border/40 bg-card">
              <CardHeader className="py-4 border-b border-border/30">
                <CardTitle className="text-sm font-semibold flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-violet-400" />
                  Field Agent Performance
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                {stats.agentCollections.length === 0 ? (
                  <p className="text-xs text-center text-muted-foreground py-8">No collections recorded by agents in this area.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border/50 text-left text-muted-foreground">
                          <th className="pb-2 font-medium">Agent</th>
                          <th className="pb-2 font-medium">Employee ID</th>
                          <th className="pb-2 font-medium text-right">Collections</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stats.agentCollections.map((agent, idx) => (
                          <tr key={idx} className="border-b border-border/20 last:border-0">
                            <td className="py-2.5 font-medium text-foreground">{agent.name}</td>
                            <td className="py-2.5 font-mono text-xs text-muted-foreground">{agent.employeeId}</td>
                            <td className="py-2.5 text-right font-bold text-emerald-400">{formatCurrency(agent.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Overdue Defaulters Table */}
            <Card className="border border-border/40 bg-card">
              <CardHeader className="py-4 border-b border-border/30">
                <CardTitle className="text-sm font-semibold flex items-center gap-1.5 text-rose-400">
                  <AlertTriangle className="h-4 w-4 text-rose-400" />
                  Location Defaulters (Overdue EMIs)
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                {stats.defaulters.length === 0 ? (
                  <p className="text-xs text-center text-muted-foreground py-8">No overdue payments in this location area.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border/50 text-left text-muted-foreground">
                          <th className="pb-2 font-medium">Borrower</th>
                          <th className="pb-2 font-medium">Overdue Installments</th>
                          <th className="pb-2 font-medium text-right">Outstanding</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stats.defaulters.map((def, idx) => (
                          <tr key={idx} className="border-b border-border/20 last:border-0">
                            <td className="py-2.5">
                              <span className="font-medium text-foreground block">{def.borrowerName}</span>
                              <span className="text-[10px] text-muted-foreground">{def.mobile}</span>
                            </td>
                            <td className="py-2.5 text-center">
                              <Badge variant="destructive" className="font-bold px-2 py-0.5 text-[10px]">
                                {def.overdueCount} Overdue
                              </Badge>
                            </td>
                            <td className="py-2.5 text-right font-bold text-rose-400">{formatCurrency(def.outstanding)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}

export default function SharedReportsPage({ branchId, title = 'Reports' }: ReportsPageProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">Collection analytics and performance metrics</p>
      </div>

      <Tabs defaultValue="daily">
        <TabsList className="mb-4 flex flex-wrap">
          <TabsTrigger value="daily">Daily</TabsTrigger>
          <TabsTrigger value="weekly">Weekly</TabsTrigger>
          <TabsTrigger value="monthly">Monthly</TabsTrigger>
          <TabsTrigger value="agents">Agent Performance</TabsTrigger>
          <TabsTrigger value="recovery">Recovery</TabsTrigger>
          <TabsTrigger value="outstanding">Outstanding</TabsTrigger>
          <TabsTrigger value="village">Location Performance</TabsTrigger>
        </TabsList>

        <TabsContent value="daily">
          <Card>
            <CardContent className="pt-6">
              <CollectionReport branchId={branchId} period="daily" />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="weekly">
          <Card>
            <CardContent className="pt-6">
              <CollectionReport branchId={branchId} period="weekly" />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="monthly">
          <Card>
            <CardContent className="pt-6">
              <CollectionReport branchId={branchId} period="monthly" />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="agents">
          <Card>
            <CardContent className="pt-6">
              <AgentPerformanceReport branchId={branchId} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="recovery">
          <Card>
            <CardContent className="pt-6">
              <RecoveryReport branchId={branchId} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="outstanding">
          <Card>
            <CardContent className="pt-6">
              <OutstandingReport branchId={branchId} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="village">
          <Card>
            <CardContent className="pt-6">
              <LocationPerformanceReport branchId={branchId} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
