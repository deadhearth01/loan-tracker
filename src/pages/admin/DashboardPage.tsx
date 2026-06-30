import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Users,
  UserCheck,
  FileText,
  IndianRupee,
  Coins,
  TrendingDown,
} from 'lucide-react'
import { useAuthStore } from '@/stores/auth-store'
import { DashboardSkeleton } from '@/components/ui/loading'
import { formatCurrency, getTodayStr } from '@/lib/utils'
import { supabase } from '@/lib/supabase'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { getDailyCollections } from '@/services/dashboard'

export default function AdminDashboardPage() {
  const { admin } = useAuthStore()
  const branchId = admin?.branch_id

  // Toggle & Date Filter States
  const [dashboardMode, setDashboardMode] = useState<'daily' | 'weekly'>('daily')
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayStr())
  const [fromDate, setFromDate] = useState<string>(() => {
    const d = new Date(); d.setDate(d.getDate() - 6); return d.toISOString().split('T')[0]
  })
  const [toDate, setToDate] = useState<string>(() => getTodayStr())

  // Determine active date range based on filters
  const rangeStart = dashboardMode === 'daily' ? selectedDate : (fromDate || '1970-01-01')
  const rangeEnd = dashboardMode === 'daily' ? selectedDate : (toDate || '9999-12-31')

  // 1. Fetch Agents in Branch
  const { data: agents = [], isLoading: isAgentsLoading } = useQuery({
    queryKey: ['branch-agents', branchId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agents')
        .select('*, profile:profiles(*)')
        .eq('branch_id', branchId!)
      if (error) throw error
      return data
    },
    enabled: !!branchId,
  })

  // 2. Fetch Borrowers in Branch
  const { data: borrowers = [], isLoading: isBorrowersLoading } = useQuery({
    queryKey: ['branch-borrowers', branchId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('borrowers')
        .select('*')
        .eq('branch_id', branchId!)
      if (error) throw error
      return data
    },
    enabled: !!branchId,
  })

  // 3. Fetch Loans in Branch
  const { data: loans = [], isLoading: isLoansLoading } = useQuery({
    queryKey: ['branch-loans-with-schedules', branchId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('loans')
        .select('*, emi_schedule(*)')
        .eq('branch_id', branchId!)
      if (error) throw error
      return data
    },
    enabled: !!branchId,
  })

  // 5. Fetch Expenses in Branch
  const { data: expenses = [], isLoading: isExpensesLoading } = useQuery({
    queryKey: ['branch-expenses-list', branchId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agent_expenses')
        .select('*')
        .eq('branch_id', branchId!)
      if (error) throw error
      return data
    },
    enabled: !!branchId,
  })

  const { data: allTimeCollectionsData = [], isLoading: isAllTimeCollLoading } = useQuery({
    queryKey: ['branch-all-time-collections', branchId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('emi_collections')
        .select('amount, payment_date')
        .eq('branch_id', branchId!)
      if (error) throw error
      return data
    },
    enabled: !!branchId,
  })

  // Fetch daily collections using getDailyCollections service
  const { data: dailyCollectionsData, isLoading: isDailyCollLoading } = useQuery({
    queryKey: ['branch-daily-collections', branchId, selectedDate],
    queryFn: () => getDailyCollections(selectedDate, undefined, branchId || undefined),
    enabled: !!branchId && dashboardMode === 'daily',
  })

  if (!branchId) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <p className="text-muted-foreground">No branch assigned to your admin account.</p>
      </div>
    )
  }

  if (
    isAgentsLoading ||
    isLoansLoading ||
    isBorrowersLoading ||
    isExpensesLoading ||
    isAllTimeCollLoading ||
    (dashboardMode === 'daily' && isDailyCollLoading)
  ) {
    return <DashboardSkeleton />
  }

  // --- Branch Overview Calculations ---

  // A. Static / All-Time Branch Metrics
  const totalAgents = agents.length
  const totalCustomers = borrowers.length
  const totalActiveLoans = loans.filter((l: any) => l.status === 'ACTIVE').length
  const totalCompletedLoans = loans.filter((l: any) => l.status === 'COMPLETED').length
  const totalOutstanding = loans
    .filter((l: any) => l.status === 'ACTIVE')
    .reduce((sum: number, l: any) => sum + Number(l.outstanding_balance || 0), 0)

  // All-time collections (includes historical imports)
  const totalAllTimeCollections = allTimeCollectionsData
    .reduce((sum: number, c: any) => sum + Number(c.amount || 0), 0)

  // All-time principal disbursed across all loans (for recovery rate)
  const totalAllTimePrincipal = loans
    .reduce((sum: number, l: any) => sum + Number(l.principal_amount || l.total_amount || 0), 0)

  // Recovery Rate = (Total Collections / Total Principal) × 100
  const branchRecoveryRate = totalAllTimePrincipal > 0
    ? Math.round((totalAllTimeCollections / totalAllTimePrincipal) * 10000) / 100
    : 0

  // B. Range-Bound Branch Metrics (Daily vs Weekly)
  // Use getDailyCollections for daily mode and allTimeCollectionsData filtered for weekly mode
  const rangeCollections = dashboardMode === 'daily'
    ? (dailyCollectionsData?.total ?? 0)
    : allTimeCollectionsData
        .filter((c: any) => c.payment_date >= rangeStart && c.payment_date <= rangeEnd)
        .reduce((sum: number, c: any) => sum + Number(c.amount || 0), 0)

  const rangeExpenses = expenses
    .filter((e: any) => {
      const d = e.date
      return d >= rangeStart && d <= rangeEnd
    })
    .reduce((sum: number, e: any) => sum + Number(e.amount || 0), 0)

  return (
    <div className="space-y-6 bg-[#F8FCFF]">
      {/* Header */}
      <div className="bg-white p-6 rounded-[20px] shadow-[0_4px_15px_rgba(77,168,255,0.08)] flex justify-between items-center flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1565C0]">Branch Overview Dashboard</h1>
          <p className="text-sm text-[#64748B] mt-1">
            Corporate overview of active agents, customers, outstanding balances, and daily/weekly transactions.
          </p>
        </div>
      </div>

      {/* Toggle Daily / Weekly Dashboard */}
      <div className="flex gap-2 bg-white p-2 rounded-[15px] border border-[#DCEEFF] shadow-sm w-fit">
        <Button
          variant={dashboardMode === 'daily' ? 'default' : 'outline'}
          onClick={() => {
            setDashboardMode('daily')
            setSelectedDate(getTodayStr())
          }}
          className={dashboardMode === 'daily' ? 'bg-[#1565C0] hover:bg-[#1565C0]/90 text-white font-semibold rounded-xl text-xs px-4 py-2 h-auto' : 'rounded-xl border-[#DCEEFF] text-xs px-4 py-2 h-auto'}
        >
          Daily Dashboard
        </Button>
        <Button
          variant={dashboardMode === 'weekly' ? 'default' : 'outline'}
          onClick={() => {
            setDashboardMode('weekly')
            const today = getTodayStr()
            const sixDaysAgo = new Date(); sixDaysAgo.setDate(sixDaysAgo.getDate() - 6)
            setFromDate(sixDaysAgo.toISOString().split('T')[0])
            setToDate(today)
          }}
          className={dashboardMode === 'weekly' ? 'bg-[#1565C0] hover:bg-[#1565C0]/90 text-white font-semibold rounded-xl text-xs px-4 py-2 h-auto' : 'rounded-xl border-[#DCEEFF] text-xs px-4 py-2 h-auto'}
        >
          Weekly Dashboard
        </Button>
      </div>

      {/* Date Range Selectors */}
      <div className="bg-white p-5 rounded-[20px] border border-[#DCEEFF] shadow-sm grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
        {dashboardMode === 'daily' ? (
          <div className="space-y-1.5 md:col-span-1">
            <Label className="text-xs font-bold text-[#64748B] uppercase tracking-wider">Select Date</Label>
            <Input
              type="date"
              className="rounded-xl border-[#DCEEFF] text-[#0F172A]"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
          </div>
        ) : (
          <>
            <div className="space-y-1.5 md:col-span-1">
              <Label className="text-xs font-bold text-[#64748B] uppercase tracking-wider">From Date</Label>
              <Input
                type="date"
                className="rounded-xl border-[#DCEEFF] text-[#0F172A]"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 md:col-span-1">
              <Label className="text-xs font-bold text-[#64748B] uppercase tracking-wider">To Date</Label>
              <Input
                type="date"
                className="rounded-xl border-[#DCEEFF] text-[#0F172A]"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
          </>
        )}
      </div>

      {/* Exactly 8 Branch Overview Cards */}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {/* Total Agents */}
        <div className="bg-white p-6 rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div className="flex justify-between items-start">
            <div>
              <h4 className="text-[#64748B] text-xs font-bold uppercase tracking-wider">Total Agents</h4>
              <h2 className="mt-3 text-2xl sm:text-3xl font-extrabold text-[#1565C0]">{totalAgents}</h2>
            </div>
            <div className="p-3 rounded-xl border bg-blue-50 border-blue-100">
              <Users className="h-5 w-5 text-[#1565C0]" />
            </div>
          </div>
          <p className="mt-4 text-[#94A3B8] text-[11px] font-semibold uppercase">Active field agents in branch</p>
        </div>

        {/* Total Customers */}
        <div className="bg-white p-6 rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div className="flex justify-between items-start">
            <div>
              <h4 className="text-[#64748B] text-xs font-bold uppercase tracking-wider">Total Customers</h4>
              <h2 className="mt-3 text-2xl sm:text-3xl font-extrabold text-violet-600">{totalCustomers}</h2>
            </div>
            <div className="p-3 rounded-xl border bg-violet-50 border-violet-100">
              <UserCheck className="h-5 w-5 text-violet-600" />
            </div>
          </div>
          <p className="mt-4 text-[#94A3B8] text-[11px] font-semibold uppercase">Registered borrowers in branch</p>
        </div>

        {/* Total Active Loans */}
        <div className="bg-white p-6 rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div className="flex justify-between items-start">
            <div>
              <h4 className="text-[#64748B] text-xs font-bold uppercase tracking-wider">Total Active Loans</h4>
              <h2 className="mt-3 text-2xl sm:text-3xl font-extrabold text-sky-600">{totalActiveLoans}</h2>
            </div>
            <div className="p-3 rounded-xl border bg-sky-50 border-sky-100">
              <FileText className="h-5 w-5 text-sky-600" />
            </div>
          </div>
          <p className="mt-4 text-[#94A3B8] text-[11px] font-semibold uppercase">Outstanding active accounts</p>
        </div>

        {/* Total Outstanding */}
        <div className="bg-white p-6 rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div className="flex justify-between items-start">
            <div>
              <h4 className="text-[#64748B] text-xs font-bold uppercase tracking-wider">Total Outstanding</h4>
              <h2 className="mt-3 text-2xl sm:text-3xl font-extrabold text-rose-600">{formatCurrency(totalOutstanding)}</h2>
            </div>
            <div className="p-3 rounded-xl border bg-rose-50 border-rose-100">
              <IndianRupee className="h-5 w-5 text-rose-600" />
            </div>
          </div>
          <p className="mt-4 text-[#94A3B8] text-[11px] font-semibold uppercase">Total outstanding active loan balance</p>
        </div>

        {/* Range Collections */}
        <div className="bg-white p-6 rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div className="flex justify-between items-start">
            <div>
              <h4 className="text-[#64748B] text-xs font-bold uppercase tracking-wider">
                {dashboardMode === 'daily' ? "Today's Collections" : "Weekly Collections"}
              </h4>
              <h2 className="mt-3 text-2xl sm:text-3xl font-extrabold text-emerald-600">{formatCurrency(rangeCollections)}</h2>
            </div>
            <div className="p-3 rounded-xl border bg-emerald-50 border-emerald-100">
              <Coins className="h-5 w-5 text-emerald-600" />
            </div>
          </div>
          <p className="mt-4 text-[#94A3B8] text-[11px] font-semibold uppercase">
            {dashboardMode === 'daily' ? "EMI payments collected today" : "EMI payments collected this week"}
          </p>
        </div>

        {/* Range Expenses */}
        <div className="bg-white p-6 rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div className="flex justify-between items-start">
            <div>
              <h4 className="text-[#64748B] text-xs font-bold uppercase tracking-wider">
                {dashboardMode === 'daily' ? "Today's Expenses" : "Weekly Expenses"}
              </h4>
              <h2 className="mt-3 text-2xl sm:text-3xl font-extrabold text-amber-600">{formatCurrency(rangeExpenses)}</h2>
            </div>
            <div className="p-3 rounded-xl border bg-amber-50 border-amber-100">
              <TrendingDown className="h-5 w-5 text-amber-600" />
            </div>
          </div>
          <p className="mt-4 text-[#94A3B8] text-[11px] font-semibold uppercase">
            {dashboardMode === 'daily' ? "Agent expenses logged today" : "Agent expenses logged this week"}
          </p>
        </div>

        {/* All-Time Collections */}
        <div className="bg-white p-6 rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div className="flex justify-between items-start">
            <div>
              <h4 className="text-[#64748B] text-xs font-bold uppercase tracking-wider">Total EMI Collected</h4>
              <h2 className="mt-3 text-2xl sm:text-3xl font-extrabold text-indigo-600">{formatCurrency(totalAllTimeCollections)}</h2>
            </div>
            <div className="p-3 rounded-xl border bg-indigo-50 border-indigo-100">
              <Coins className="h-5 w-5 text-indigo-600" />
            </div>
          </div>
          <p className="mt-4 text-[#94A3B8] text-[11px] font-semibold uppercase">All-time incl. historical imports</p>
        </div>

        {/* Completed Loans */}
        <div className="bg-white p-6 rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div className="flex justify-between items-start">
            <div>
              <h4 className="text-[#64748B] text-xs font-bold uppercase tracking-wider">Completed Loans</h4>
              <h2 className="mt-3 text-2xl sm:text-3xl font-extrabold text-emerald-700">{totalCompletedLoans}</h2>
            </div>
            <div className="p-3 rounded-xl border bg-emerald-50 border-emerald-100">
              <UserCheck className="h-5 w-5 text-emerald-600" />
            </div>
          </div>
          <p className="mt-4 text-[#94A3B8] text-[11px] font-semibold uppercase">Fully repaid loan accounts</p>
        </div>

        {/* Recovery Rate */}
        <div className="bg-white p-6 rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div className="flex justify-between items-start">
            <div>
              <h4 className="text-[#64748B] text-xs font-bold uppercase tracking-wider">Recovery Rate</h4>
              <h2 className="mt-3 text-2xl sm:text-3xl font-extrabold text-violet-600">{branchRecoveryRate.toFixed(1)}%</h2>
            </div>
            <div className="p-3 rounded-xl border bg-violet-50 border-violet-100">
              <IndianRupee className="h-5 w-5 text-violet-600" />
            </div>
          </div>
          <p className="mt-4 text-[#94A3B8] text-[11px] font-semibold uppercase">Collections ÷ total principal</p>
        </div>
      </div>
    </div>
  )
}
