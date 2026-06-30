import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Coins,
  Users,
  Wallet,
  TrendingDown,
  FileText,
  Plus,
  Trash2
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis
} from 'recharts'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { formatCurrency, getTodayStr, formatDate } from '@/lib/utils'
import { getDailyCollections } from '@/services/dashboard'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { logAudit } from '@/lib/audit'
import { DashboardSkeleton } from '@/components/ui/loading'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

const EXPENSE_TYPES = [
  'Petrol',
  'Food',
  'Travel',
  'Vehicle Service',
  'Mobile Recharge',
  'Miscellaneous'
]

export function AgentDashboardView({ agentId, hideToggle = false, hideFundRequests = false }: { agentId: string; hideToggle?: boolean; hideFundRequests?: boolean }) {
  const queryClient = useQueryClient()

  // Filter States
  const [dashboardMode, setDashboardMode] = useState<'daily' | 'weekly'>('daily')
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayStr())
  const [fromDate, setFromDate] = useState<string>(() => {
    const d = new Date(); d.setDate(d.getDate() - 6); return d.toISOString().split('T')[0]
  })
  const [toDate, setToDate] = useState<string>(() => getTodayStr())

  // Expense Logger Form States
  const [expenseType, setExpenseType] = useState<string>('Petrol')
  const [expenseAmount, setExpenseAmount] = useState<string>('')
  const [expenseDescription, setExpenseDescription] = useState<string>('')
  const [expenseDate, setExpenseDate] = useState<string>(() => getTodayStr())

  // Fund Request Form States
  const [requestFundsOpen, setRequestFundsOpen] = useState(false)
  const [requestAmount, setRequestAmount] = useState('')
  const [requestReason, setRequestReason] = useState('')
  const [requestRemarks, setRequestRemarks] = useState('')

  // Determine active date range based on mode
  const rangeStart = dashboardMode === 'daily' ? selectedDate : (fromDate || '1970-01-01')
  const rangeEnd = dashboardMode === 'daily' ? selectedDate : (toDate || '9999-12-31')

  // Queries
  const { data: agentProfile, isLoading: isAgentLoading } = useQuery({
    queryKey: ['agent-profile', agentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agents')
        .select('*, profile:profiles(*)')
        .eq('id', agentId)
        .single()
      if (error) throw error
      return data
    },
    enabled: !!agentId,
  })

  const { data: transactions = [], isLoading: isTransactionsLoading } = useQuery({
    queryKey: ['agent-cash-transactions', agentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agent_wallet_transactions')
        .select('*')
        .eq('agent_id', agentId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
    enabled: !!agentId,
  })

  const { data: loans = [], isLoading: isLoansLoading } = useQuery({
    queryKey: ['agent-loans', agentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('loans')
        .select('*, emi_schedule(*)')
        .eq('agent_id', agentId)
      if (error) throw error
      return data
    },
    enabled: !!agentId,
  })

  // Fetch ALL emi_collections for this agent (includes historical imports)
  const { data: allCollections = [], isLoading: isCollectionsLoading } = useQuery({
    queryKey: ['agent-all-collections', agentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('emi_collections')
        .select('amount, payment_date')
        .eq('agent_id', agentId)
      if (error) throw error
      return data
    },
    enabled: !!agentId,
  })

  const { data: expenses = [], isLoading: isExpensesLoading } = useQuery({
    queryKey: ['agent-expenses', agentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agent_expenses')
        .select('*')
        .eq('agent_id', agentId)
        .order('date', { ascending: false })
      if (error) throw error
      return data
    },
    enabled: !!agentId,
  })

  const { data: balanceHistoryRecord } = useQuery({
    queryKey: ['agent-balance-history-day', agentId, selectedDate],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agent_balance_history')
        .select('*')
        .eq('agent_id', agentId)
        .eq('date', selectedDate)
        .maybeSingle()
      if (error) throw error
      return data
    },
    enabled: !!agentId && dashboardMode === 'daily',
  })

  // Fetch daily collections using getDailyCollections service
  const { data: dailyCollectionsData, isLoading: isDailyCollLoading } = useQuery({
    queryKey: ['agent-daily-collections', agentId, selectedDate],
    queryFn: () => getDailyCollections(selectedDate, agentId),
    enabled: !!agentId && dashboardMode === 'daily',
  })

  const { data: weeklyStartBalanceRecord } = useQuery({
    queryKey: ['agent-balance-history-week-start', agentId, rangeStart],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agent_balance_history')
        .select('*')
        .eq('agent_id', agentId)
        .eq('date', rangeStart)
        .maybeSingle()
      if (error) throw error
      return data
    },
    enabled: !!agentId && dashboardMode === 'weekly',
  })

  const { data: fundRequests = [], refetch: refetchFundRequests } = useQuery({
    queryKey: ['agent-fund-requests', agentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('fund_requests')
        .select('*')
        .eq('agent_id', agentId)
        .order('requested_at', { ascending: false })
      if (error) throw error
      return data
    },
    enabled: !!agentId,
  })

  const requestFundsMutation = useMutation({
    mutationFn: async () => {
      const amt = Number(requestAmount)
      if (isNaN(amt) || amt <= 0) throw new Error('Amount must be greater than zero')
      if (!requestReason.trim()) throw new Error('Reason/Purpose is required')

      const { error } = await supabase.from('fund_requests').insert({
        agent_id: agentId,
        amount: amt,
        reason: requestReason.trim(),
        remarks: requestRemarks.trim() || null,
        status: 'PENDING'
      })
      if (error) throw error

      await logAudit('CREATE_FUND_REQUEST', 'fund_requests', 'new', {
        amount: amt,
        reason: requestReason.trim(),
      })
    },
    onSuccess: () => {
      toast.success('Fund request submitted successfully!')
      setRequestFundsOpen(false)
      setRequestAmount('')
      setRequestReason('')
      setRequestRemarks('')
      refetchFundRequests()
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to submit fund request')
    }
  })

  // Mutations
  const addExpenseMutation = useMutation({
    mutationFn: async (newExpense: {
      expense_type: string
      amount: number
      description: string
      date: string
    }) => {
      if (!agentProfile?.branch_id) throw new Error('Agent branch ID not loaded')
      const { data, error } = await supabase
        .from('agent_expenses')
        .insert({
          agent_id: agentId,
          branch_id: agentProfile.branch_id,
          expense_type: newExpense.expense_type,
          amount: newExpense.amount,
          description: newExpense.description,
          date: newExpense.date,
        })
        .select()
        .single()
      if (error) throw error

      await logAudit('ADD_AGENT_EXPENSE', 'agent_expenses', data.id, {
        expense_type: newExpense.expense_type,
        amount: newExpense.amount,
        date: newExpense.date,
      })
      return data
    },
    onSuccess: () => {
      toast.success('Expense added successfully')
      queryClient.invalidateQueries({ queryKey: ['agent-expenses', agentId] })
      queryClient.invalidateQueries({ queryKey: ['agent-cash-transactions', agentId] })
      queryClient.invalidateQueries({ queryKey: ['agent-profile', agentId] })
      queryClient.invalidateQueries({ queryKey: ['agent-balance-history-day'] })
      queryClient.invalidateQueries({ queryKey: ['agent-balance-history-week-start'] })
      setExpenseAmount('')
      setExpenseDescription('')
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to add expense')
    }
  })

  const deleteExpenseMutation = useMutation({
    mutationFn: async (expenseId: string) => {
      const { error } = await supabase
        .from('agent_expenses')
        .delete()
        .eq('id', expenseId)
      if (error) throw error
      await logAudit('DELETE_AGENT_EXPENSE', 'agent_expenses', expenseId, {})
    },
    onSuccess: () => {
      toast.success('Expense deleted successfully')
      queryClient.invalidateQueries({ queryKey: ['agent-expenses', agentId] })
      queryClient.invalidateQueries({ queryKey: ['agent-cash-transactions', agentId] })
      queryClient.invalidateQueries({ queryKey: ['agent-profile', agentId] })
      queryClient.invalidateQueries({ queryKey: ['agent-balance-history-day'] })
      queryClient.invalidateQueries({ queryKey: ['agent-balance-history-week-start'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to delete expense')
    }
  })

  if (
    isAgentLoading ||
    isTransactionsLoading ||
    isLoansLoading ||
    isCollectionsLoading ||
    isExpensesLoading ||
    (dashboardMode === 'daily' && isDailyCollLoading)
  ) {
    return <DashboardSkeleton />
  }

  // --- Calculations ---

  // 1. Available Wallet Balance (cash currently in agent's hand — wallet txns only, no imports)
  const availableBalance = Number(agentProfile?.available_balance ?? 0)

  // Fund Requests calculations
  const pendingRequestsCount = fundRequests.filter((r: any) => r.status === 'PENDING').length
  const approvedRequestsCount = fundRequests.filter((r: any) => r.status === 'APPROVED').length
  const rejectedRequestsCount = fundRequests.filter((r: any) => r.status === 'REJECTED').length

  const pendingRequestsTotal = fundRequests.filter((r: any) => r.status === 'PENDING').reduce((sum: number, r: any) => sum + Number(r.amount), 0)
  const approvedRequestsTotal = fundRequests.filter((r: any) => r.status === 'APPROVED').reduce((sum: number, r: any) => sum + Number(r.amount), 0)
  const rejectedRequestsTotal = fundRequests.filter((r: any) => r.status === 'REJECTED').reduce((sum: number, r: any) => sum + Number(r.amount), 0)

  // 2. All-time metric sources:
  //    - Loans / Collections tables include historical imports ✅
  //    - Wallet transactions exclude imports (imported=true trigger skip) ✅

  // Total User Amount = SUM of outstanding_balance across ALL loans (ACTIVE = real outstanding, COMPLETED = 0)
  const totalUserAmount = loans
    .reduce((sum: number, l: any) => sum + Number(l.outstanding_balance || 0), 0)

  // Total all-time collections from emi_collections table (includes imported historical payments)
  const allTimeCollectedFromTable = allCollections
    .reduce((sum: number, c: any) => sum + Number(c.amount), 0)

  // Total all-time principal across all loans (for recovery rate)
  const allTimePrincipal = loans
    .reduce((sum: number, l: any) => sum + Number(l.principal_amount || l.total_amount || 0), 0)

  // Recovery Rate = (Total Collections / Total Principal) * 100
  const recoveryRate = allTimePrincipal > 0 ? (allTimeCollectedFromTable / allTimePrincipal) * 100 : 0

  // 3. Range-bound wallet transaction calculations (CASH SUMMARY — excludes imports)
  const totalLoansDisbursed = transactions
    .filter((tx: any) => 
      tx.transaction_type === 'LOAN_DISBURSED' &&
      tx.created_at.split('T')[0] >= rangeStart &&
      tx.created_at.split('T')[0] <= rangeEnd
    )
    .reduce((sum: number, tx: any) => sum + Number(tx.amount), 0)

  // Total EMI Collections in selected range — from emi_collections table (includes imports)
  const totalEmiCollections = dashboardMode === 'daily'
    ? (dailyCollectionsData?.total ?? 0)
    : allCollections
        .filter((c: any) => c.payment_date >= rangeStart && c.payment_date <= rangeEnd)
        .reduce((sum: number, c: any) => sum + Number(c.amount), 0)

  const totalExpenses = transactions
    .filter((tx: any) => 
      tx.transaction_type === 'EXPENSE' &&
      tx.created_at.split('T')[0] >= rangeStart &&
      tx.created_at.split('T')[0] <= rangeEnd
    )
    .reduce((sum: number, tx: any) => sum + Number(tx.amount), 0)

  const cashSubmittedToAdmin = transactions
    .filter((tx: any) => 
      tx.transaction_type === 'ADMIN_COLLECTION' &&
      tx.created_at.split('T')[0] >= rangeStart &&
      tx.created_at.split('T')[0] <= rangeEnd
    )
    .reduce((sum: number, tx: any) => sum + Number(tx.amount), 0)

  // 4. Outstanding Loans — from loans table directly (includes imported completed loans as ₹0)
  const outstandingLoans = loans
    .filter((l: any) => l.status === 'ACTIVE')
    .reduce((sum: number, l: any) => sum + Number(l.outstanding_balance || 0), 0)

  // --- Cash Summary Calculations ---
  // Opening Balance carry-forward
  const snapshotOpeningBalance = dashboardMode === 'daily' 
    ? balanceHistoryRecord?.opening_balance 
    : weeklyStartBalanceRecord?.opening_balance
  
  const txBefore = transactions.filter((tx: any) => tx.created_at.split('T')[0] < rangeStart)
  const calculatedOpeningBalance = txBefore.reduce((sum: number, tx: any) => {
    if (['FUND_ALLOCATED', 'EMI_COLLECTION', 'BALANCE_ADJUSTMENT'].includes(tx.transaction_type)) {
      return sum + Number(tx.amount)
    } else {
      return sum - Number(tx.amount)
    }
  }, 0)

  const openingBalance = snapshotOpeningBalance !== undefined && snapshotOpeningBalance !== null
    ? Number(snapshotOpeningBalance)
    : calculatedOpeningBalance

  const summaryEmiCollections = totalEmiCollections
  const summaryLoanDisbursements = totalLoansDisbursed
  const summaryExpenses = totalExpenses
  const summaryCashSubmitted = cashSubmittedToAdmin

  const summaryBalanceAdjustments = transactions
    .filter((tx: any) => tx.transaction_type === 'BALANCE_ADJUSTMENT' && tx.created_at.split('T')[0] >= rangeStart && tx.created_at.split('T')[0] <= rangeEnd)
    .reduce((sum: number, tx: any) => sum + Number(tx.amount), 0)

  const summaryAllocations = transactions
    .filter((tx: any) => tx.transaction_type === 'FUND_ALLOCATED' && tx.created_at.split('T')[0] >= rangeStart && tx.created_at.split('T')[0] <= rangeEnd)
    .reduce((sum: number, tx: any) => sum + Number(tx.amount), 0)

  const computedClosingBalance = openingBalance + summaryAllocations + summaryEmiCollections + summaryBalanceAdjustments - summaryLoanDisbursements - summaryExpenses - summaryCashSubmitted

  // --- Collection Trend Charts Data ---
  // Both trend charts use allCollections (includes historical imports) filtered by payment_date
  const dailyTrend = (() => {
    const trend = []
    const endDateObj = new Date(rangeEnd)
    for (let i = 6; i >= 0; i--) {
      const d = new Date(endDateObj.getTime() - i * 24 * 60 * 60 * 1000)
      const dateStr = d.toISOString().split('T')[0]
      const label = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })
      const amount = allCollections
        .filter((c: any) => c.payment_date === dateStr)
        .reduce((sum: number, c: any) => sum + Number(c.amount), 0)
      trend.push({ label, amount, date: dateStr })
    }
    return trend
  })()

  const weeklyTrend = (() => {
    const trend = []
    const endDateObj = new Date(rangeEnd)
    for (let i = 11; i >= 0; i--) {
      const startOfWeek = new Date(endDateObj.getTime() - (i * 7 + 6) * 24 * 60 * 60 * 1000)
      const endOfWeek = new Date(endDateObj.getTime() - (i * 7) * 24 * 60 * 60 * 1000)
      const startStr = startOfWeek.toISOString().split('T')[0]
      const endStr = endOfWeek.toISOString().split('T')[0]
      const label = `Wk -${i}`
      const amount = allCollections
        .filter((c: any) => c.payment_date >= startStr && c.payment_date <= endStr)
        .reduce((sum: number, c: any) => sum + Number(c.amount), 0)
      trend.push({ label, amount })
    }
    return trend
  })()

  // Filtered expenses list
  const filteredExpensesList = expenses.filter((e: any) => e.date >= rangeStart && e.date <= rangeEnd)

  const handleSubmitExpense = (e: React.FormEvent) => {
    e.preventDefault()
    const amt = Number(expenseAmount)
    if (isNaN(amt) || amt <= 0) {
      toast.error('Please enter a valid amount')
      return
    }
    addExpenseMutation.mutate({
      expense_type: expenseType,
      amount: amt,
      description: expenseDescription,
      date: expenseDate,
    })
  }

  return (
    <div className="space-y-6 bg-[#F8FCFF]">
      {/* Welcome Header */}
      <div className="bg-white p-6 rounded-[20px] shadow-[0_4px_15px_rgba(77,168,255,0.08)] flex justify-between items-center flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1565C0]">Welcome back, {agentProfile?.profile?.full_name || 'Agent'}!</h1>
          <p className="text-sm text-[#64748B] mt-1">
            Track your wallet, collections, and log daily expenses for field operations.
          </p>
        </div>
      </div>

      {/* Daily / Weekly Dashboard Toggle */}
      {!hideToggle && (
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
      )}

      {/* Dynamic Date Range Filter Bar */}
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

      {/* 7 Dashboard Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 animate-in fade-in slide-in-from-bottom-2 duration-300">
        {/* Available Wallet Balance */}
        <div className={`p-[15px] rounded-[20px] border flex flex-col justify-between shadow-[0_5px_15px_rgba(77,168,255,0.08)] transition-all duration-300 ${
          availableBalance >= 0 
            ? 'bg-emerald-50 border-emerald-300 text-emerald-950' 
            : 'bg-rose-50 border-rose-300 text-rose-950'
        }`}>
          <div>
            <h4 className="text-[#64748B] text-[10px] font-bold uppercase tracking-wider">Available Wallet Balance</h4>
            <h2 className={`mt-2 text-[20px] font-bold flex items-center gap-1 ${availableBalance >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              <Wallet className="h-4.5 w-4.5" /> {formatCurrency(availableBalance)}
            </h2>
          </div>
          <p className="mt-3 text-[#94A3B8] text-[9px] font-semibold uppercase">Current Wallet Balance</p>
        </div>

        {/* Total User Amount */}
        <div className="bg-white p-[15px] rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div>
            <h4 className="text-[#64748B] text-[10px] font-bold uppercase tracking-wider">Total User Amount</h4>
            <h2 className="mt-2 text-[20px] font-bold text-[#1565C0] flex items-center gap-1">
              <Coins className="h-4.5 w-4.5 text-[#1565C0]" /> {formatCurrency(totalUserAmount)}
            </h2>
          </div>
          <p className="mt-3 text-[#94A3B8] text-[9px] font-semibold uppercase">Outstanding with borrowers</p>
        </div>

        {/* Total EMI Collections */}
        <div className="bg-white p-[15px] rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div>
            <h4 className="text-[#64748B] text-[10px] font-bold uppercase tracking-wider">Total EMI Collections</h4>
            <h2 className="mt-2 text-[20px] font-bold text-emerald-600 flex items-center gap-1">
              <Coins className="h-4.5 w-4.5 text-emerald-500" /> {formatCurrency(totalEmiCollections)}
            </h2>
          </div>
          <p className="mt-3 text-[#94A3B8] text-[9px] font-semibold uppercase">
            {dashboardMode === 'daily'
              ? `${dailyCollectionsData?.count ?? 0} Collection(s) on this day`
              : 'EMI Collections in range'}
          </p>
        </div>

        {/* Total Expenses */}
        <div className="bg-white p-[15px] rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div>
            <h4 className="text-[#64748B] text-[10px] font-bold uppercase tracking-wider">Total Expenses</h4>
            <h2 className="mt-2 text-[20px] font-bold text-amber-600 flex items-center gap-1">
              <TrendingDown className="h-4.5 w-4.5 text-amber-500" /> {formatCurrency(totalExpenses)}
            </h2>
          </div>
          <p className="mt-3 text-[#94A3B8] text-[9px] font-semibold uppercase">Expenses logged in range</p>
        </div>

        {/* Cash Submitted to Admin */}
        <div className="bg-white p-[15px] rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div>
            <h4 className="text-[#64748B] text-[10px] font-bold uppercase tracking-wider">Submitted to Admin</h4>
            <h2 className="mt-2 text-[20px] font-bold text-rose-600 flex items-center gap-1">
              <Wallet className="h-4.5 w-4.5 text-rose-500" /> {formatCurrency(cashSubmittedToAdmin)}
            </h2>
          </div>
          <p className="mt-3 text-[#94A3B8] text-[9px] font-semibold uppercase">Handovers in range</p>
        </div>

        {/* Outstanding Loans */}
        <div className="bg-white p-[15px] rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div>
            <h4 className="text-[#64748B] text-[10px] font-bold uppercase tracking-wider">Outstanding Loans</h4>
            <h2 className="mt-2 text-[20px] font-bold text-rose-600 flex items-center gap-1">
              <Coins className="h-4.5 w-4.5 text-rose-500" /> {formatCurrency(outstandingLoans)}
            </h2>
          </div>
          <p className="mt-3 text-[#94A3B8] text-[9px] font-semibold uppercase">Overdue / outstanding EMIs</p>
        </div>

        {/* Recovery Rate */}
        <div className="bg-white p-[15px] rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:shadow-md transition-all">
          <div>
            <h4 className="text-[#64748B] text-[10px] font-bold uppercase tracking-wider">Recovery Rate</h4>
            <h2 className="mt-2 text-[20px] font-bold text-indigo-600 flex items-center gap-1">
              <Users className="h-4.5 w-4.5 text-indigo-500" /> {recoveryRate.toFixed(1)}%
            </h2>
          </div>
          <p className="mt-3 text-[#94A3B8] text-[9px] font-semibold uppercase">Total collected vs disbursals</p>
        </div>
      </div>

      {/* Cash Summary & Collection Trends */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* AGENT CASH SUMMARY */}
        <div className="bg-[#EAF4FF] p-[25px] rounded-[25px] space-y-4">
          <h2 className="text-[#1565C0] text-lg font-bold flex items-center gap-2">
            <FileText className="h-5 w-5 text-[#1565C0]" /> {dashboardMode === 'daily' ? 'DAILY CASH SUMMARY' : 'WEEKLY CASH SUMMARY'}
          </h2>
          <p className="text-xs text-[#64748B] -mt-2">Balance log for: {dashboardMode === 'daily' ? selectedDate : `${rangeStart} to ${rangeEnd}`}</p>
          <div className="space-y-2.5">
            <div className="bg-white p-4 rounded-[15px] border border-[#DCEEFF] flex justify-between items-center shadow-sm">
              <span className="text-[#64748B] text-sm font-semibold">Opening Balance</span>
              <span className="font-bold text-[#0F172A] text-base">{formatCurrency(openingBalance)}</span>
            </div>
            {summaryAllocations > 0 && (
              <div className="bg-white p-4 rounded-[15px] border border-[#DCEEFF] flex justify-between items-center shadow-sm animate-in fade-in">
                <span className="text-[#64748B] text-sm font-semibold text-emerald-600">Funds Allocated By Admin (+)</span>
                <span className="font-bold text-emerald-600 text-base">+{formatCurrency(summaryAllocations)}</span>
              </div>
            )}
            <div className="bg-white p-4 rounded-[15px] border border-[#DCEEFF] flex justify-between items-center shadow-sm">
              <span className="text-[#64748B] text-sm font-semibold text-emerald-600">EMI Collections (+)</span>
              <span className="font-bold text-emerald-600 text-base">+{formatCurrency(summaryEmiCollections)}</span>
            </div>
            <div className="bg-white p-4 rounded-[15px] border border-[#DCEEFF] flex justify-between items-center shadow-sm">
              <span className="text-[#64748B] text-sm font-semibold text-rose-500">Loan Disbursements (-)</span>
              <span className="font-bold text-rose-500 text-base">-{formatCurrency(summaryLoanDisbursements)}</span>
            </div>
            <div className="bg-white p-4 rounded-[15px] border border-[#DCEEFF] flex justify-between items-center shadow-sm">
              <span className="text-[#64748B] text-sm font-semibold text-rose-500">Expenses (-)</span>
              <span className="font-bold text-rose-500 text-base">-{formatCurrency(summaryExpenses)}</span>
            </div>
            <div className="bg-white p-4 rounded-[15px] border border-[#DCEEFF] flex justify-between items-center shadow-sm">
              <span className="text-[#64748B] text-sm font-semibold text-rose-500">Cash Submitted To Admin (-)</span>
              <span className="font-bold text-rose-500 text-base">-{formatCurrency(summaryCashSubmitted)}</span>
            </div>
            {summaryBalanceAdjustments !== 0 && (
              <div className="bg-white p-4 rounded-[15px] border border-[#DCEEFF] flex justify-between items-center shadow-sm">
                <span className="text-[#64748B] text-sm font-semibold text-indigo-600">Balance Adjustment (+/-)</span>
                <span className={`font-bold text-base ${summaryBalanceAdjustments >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                  {summaryBalanceAdjustments >= 0 ? '+' : ''}{formatCurrency(summaryBalanceAdjustments)}
                </span>
              </div>
            )}
            <div className="bg-white p-4 rounded-[15px] border border-[#DCEEFF] flex justify-between items-center shadow-sm">
              <span className="text-[#64748B] text-sm font-semibold block font-bold text-[#1565C0]">Closing Balance</span>
              <span className={`font-extrabold text-lg ${computedClosingBalance >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                {formatCurrency(computedClosingBalance)}
              </span>
            </div>
            <div className="bg-[#1565C0]/5 p-4 rounded-[15px] border border-[#1565C0]/20 flex justify-between items-center shadow-sm">
              <span className="text-[#1565C0] text-sm font-bold block">Total User Amount</span>
              <span className="font-extrabold text-lg text-[#1565C0]">
                {formatCurrency(totalUserAmount)}
              </span>
            </div>
          </div>
        </div>

        {/* Collection Trend Chart */}
        <div className="bg-[#EAF4FF] p-[25px] rounded-[25px] space-y-4">
          <h2 className="text-[#1565C0] text-lg font-bold flex items-center gap-2">
            📈 {dashboardMode === 'daily' ? 'Daily Collection Trend' : 'Weekly Collection Trend'}
          </h2>
          <p className="text-xs text-[#64748B] -mt-2">
            {dashboardMode === 'daily' ? 'EMI collections over the last 7 days' : 'EMI collections over the last 12 weeks'}
          </p>
          <div className="bg-white p-5 rounded-[20px] border border-[#DCEEFF] shadow-sm h-[320px] flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dashboardMode === 'daily' ? dailyTrend : weeklyTrend}>
                <defs>
                  <linearGradient id="agentCollectionGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1565C0" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#1565C0" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `₹${v}`}
                />
                <RechartsTooltip
                  formatter={(value) => formatCurrency(Number(value ?? 0))}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #DCEEFF',
                    background: '#FFFFFF',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="amount"
                  stroke="#1565C0"
                  fill="url(#agentCollectionGradient)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Fund Request Workflow System */}
      {!hideFundRequests && (
        <div className="bg-[#EAF4FF] p-[25px] rounded-[25px] space-y-6">
          <div className="flex justify-between items-center flex-wrap gap-4">
          <div>
            <h2 className="text-xl font-bold text-[#1565C0] flex items-center gap-2">
              💼 AGENT FUND REQUEST WORKFLOW
            </h2>
            <p className="text-xs text-[#64748B] mt-1">Submit new fund requests and track status history</p>
          </div>
          <Button onClick={() => setRequestFundsOpen(true)} className="bg-[#1565C0] hover:bg-[#1565C0]/90 text-white font-semibold rounded-xl text-xs px-4 py-2 h-auto shadow-sm">
            <Plus className="h-4 w-4 mr-1.5" /> Request Funds
          </Button>
        </div>

        {/* Request Stats Grid */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="bg-white p-4 rounded-[15px] border border-[#DCEEFF] shadow-sm flex flex-col justify-between">
            <span className="text-[#64748B] text-xs font-bold uppercase tracking-wider">Pending Requests</span>
            <div className="flex justify-between items-baseline mt-2">
              <span className="text-xl font-bold text-amber-600">{formatCurrency(pendingRequestsTotal)}</span>
              <span className="text-xs font-semibold text-muted-foreground">{pendingRequestsCount} request(s)</span>
            </div>
          </div>
          <div className="bg-white p-4 rounded-[15px] border border-[#DCEEFF] shadow-sm flex flex-col justify-between">
            <span className="text-[#64748B] text-xs font-bold uppercase tracking-wider">Approved Requests</span>
            <div className="flex justify-between items-baseline mt-2">
              <span className="text-xl font-bold text-emerald-600">{formatCurrency(approvedRequestsTotal)}</span>
              <span className="text-xs font-semibold text-muted-foreground">{approvedRequestsCount} request(s)</span>
            </div>
          </div>
          <div className="bg-white p-4 rounded-[15px] border border-[#DCEEFF] shadow-sm flex flex-col justify-between">
            <span className="text-[#64748B] text-xs font-bold uppercase tracking-wider">Rejected Requests</span>
            <div className="flex justify-between items-baseline mt-2">
              <span className="text-xl font-bold text-rose-600">{formatCurrency(rejectedRequestsTotal)}</span>
              <span className="text-xs font-semibold text-muted-foreground">{rejectedRequestsCount} request(s)</span>
            </div>
          </div>
        </div>

        {/* Requests History Table */}
        <div className="bg-white p-6 rounded-[20px] border border-[#DCEEFF] shadow-sm space-y-4">
          <h3 className="text-base font-bold text-[#1565C0]">Requests History</h3>
          <div className="overflow-x-auto border border-[#DCEEFF]/40 rounded-xl max-h-[300px]">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F8FCFF] border-b border-[#DCEEFF]/40 text-left text-muted-foreground font-semibold">
                  <th className="p-3">Requested At</th>
                  <th className="p-3 text-right">Amount</th>
                  <th className="p-3">Reason</th>
                  <th className="p-3">Remarks</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3">Admin Remarks</th>
                </tr>
              </thead>
              <tbody>
                {fundRequests.map((req: any) => (
                  <tr key={req.id} className="border-b border-[#DCEEFF]/20 last:border-0 hover:bg-[#F8FCFF]/50 transition-colors">
                    <td className="p-3 text-slate-600 whitespace-nowrap">{formatDate(req.requested_at)}</td>
                    <td className="p-3 font-bold text-right text-slate-800">{formatCurrency(Number(req.amount))}</td>
                    <td className="p-3 text-slate-700 max-w-[200px] truncate" title={req.reason}>{req.reason}</td>
                    <td className="p-3 text-slate-600 max-w-[150px] truncate" title={req.remarks || ''}>{req.remarks || '—'}</td>
                    <td className="p-3 text-center">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                        req.status === 'PENDING'
                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : req.status === 'APPROVED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}>
                        {req.status}
                      </span>
                    </td>
                    <td className="p-3 text-slate-600 max-w-[200px] truncate" title={req.admin_remarks || ''}>{req.admin_remarks || '—'}</td>
                  </tr>
                ))}
                {fundRequests.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400">
                      No fund requests submitted yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      )}

      {/* Expense Management System */}
      <div className="bg-[#EAF4FF] p-[25px] rounded-[25px] space-y-6">
        <h2 className="text-xl font-bold text-[#1565C0] flex items-center gap-2">
          💸 AGENT EXPENSE MANAGEMENT
        </h2>
        <p className="text-xs text-[#64748B] -mt-4">Log daily field operation expenses and track historical logs</p>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Add Expense Form */}
          <div className="bg-white p-6 rounded-[20px] border border-[#DCEEFF] shadow-sm lg:col-span-1 space-y-4">
            <h3 className="text-base font-bold text-[#1565C0] flex items-center gap-1.5">
              <Plus className="h-5 w-5" /> Add Expense
            </h3>
            <form onSubmit={handleSubmitExpense} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="expense_type" className="text-xs font-bold text-[#64748B]">Expense Type</Label>
                <Select value={expenseType} onValueChange={setExpenseType}>
                  <SelectTrigger id="expense_type" className="rounded-xl border-[#DCEEFF]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPENSE_TYPES.map((type) => (
                      <SelectItem key={type} value={type}>
                        {type}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="expense_amount" className="text-xs font-bold text-[#64748B]">Amount (₹)</Label>
                <Input
                  id="expense_amount"
                  type="number"
                  placeholder="e.g. 300"
                  className="rounded-xl border-[#DCEEFF]"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="expense_date" className="text-xs font-bold text-[#64748B]">Date</Label>
                <Input
                  id="expense_date"
                  type="date"
                  className="rounded-xl border-[#DCEEFF]"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="expense_desc" className="text-xs font-bold text-[#64748B]">Description / Remarks</Label>
                <Textarea
                  id="expense_desc"
                  placeholder="e.g. Fuel for village collection visit"
                  className="rounded-xl border-[#DCEEFF] resize-none"
                  rows={3}
                  value={expenseDescription}
                  onChange={(e) => setExpenseDescription(e.target.value)}
                />
              </div>

              <Button
                type="submit"
                className="w-full bg-[#1565C0] hover:bg-[#1565C0]/90 text-white font-semibold rounded-xl"
                disabled={addExpenseMutation.isPending}
              >
                {addExpenseMutation.isPending ? 'Adding...' : 'Add Expense'}
              </Button>
            </form>
          </div>

          {/* Expense Log Table */}
          <div className="bg-white p-6 rounded-[20px] border border-[#DCEEFF] shadow-sm lg:col-span-2 space-y-4">
            <h3 className="text-base font-bold text-[#1565C0]">Daily Expenses Log</h3>
            <div className="overflow-x-auto border border-[#DCEEFF]/40 rounded-xl">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#F8FCFF] border-b border-[#DCEEFF]/40 text-left text-muted-foreground font-semibold">
                    <th className="p-3">Date</th>
                    <th className="p-3">Expense Type</th>
                    <th className="p-3">Amount</th>
                    <th className="p-3">Description</th>
                    <th className="p-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredExpensesList.map((exp: any) => (
                    <tr key={exp.id} className="border-b border-[#DCEEFF]/20 last:border-0 hover:bg-[#F8FCFF]/50 transition-colors">
                      <td className="p-3 text-slate-600 whitespace-nowrap">{formatDate(exp.date)}</td>
                      <td className="p-3 font-semibold text-slate-800">{exp.expense_type}</td>
                      <td className="p-3 font-bold text-rose-500">{formatCurrency(Number(exp.amount))}</td>
                      <td className="p-3 text-slate-600 max-w-[200px] truncate" title={exp.description || ''}>
                        {exp.description || '—'}
                      </td>
                      <td className="p-3 text-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            if (confirm('Are you sure you want to delete this expense?')) {
                              deleteExpenseMutation.mutate(exp.id)
                            }
                          }}
                          className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg h-7 w-7"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {filteredExpensesList.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-400">
                        No expenses logged for the selected date range.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Request Funds Dialog */}
      <Dialog open={requestFundsOpen} onOpenChange={setRequestFundsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[#1565C0]">Request Funds</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label htmlFor="req_amount" className="text-xs font-bold text-[#64748B]">Requested Amount (₹) *</Label>
              <Input
                id="req_amount"
                type="number"
                placeholder="e.g. 50000"
                value={requestAmount}
                onChange={(e) => setRequestAmount(e.target.value)}
                className="rounded-xl border-[#DCEEFF]"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="req_reason" className="text-xs font-bold text-[#64748B]">Reason / Purpose *</Label>
              <Input
                id="req_reason"
                placeholder="e.g. Disbursing new loans in Shivaji Nagar"
                value={requestReason}
                onChange={(e) => setRequestReason(e.target.value)}
                className="rounded-xl border-[#DCEEFF]"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="req_remarks" className="text-xs font-bold text-[#64748B]">Remarks / Notes (optional)</Label>
              <Textarea
                id="req_remarks"
                placeholder="Additional notes for admin..."
                value={requestRemarks}
                onChange={(e) => setRequestRemarks(e.target.value)}
                className="rounded-xl border-[#DCEEFF] resize-none"
                rows={3}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                className="rounded-xl border-[#DCEEFF]"
                onClick={() => setRequestFundsOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className="bg-[#1565C0] hover:bg-[#1565C0]/90 text-white font-semibold rounded-xl"
                onClick={() => {
                  if (!requestAmount || Number(requestAmount) <= 0) {
                    toast.error('Please enter a valid amount')
                    return
                  }
                  if (!requestReason.trim()) {
                    toast.error('Please enter a reason/purpose')
                    return
                  }
                  requestFundsMutation.mutate()
                }}
                disabled={requestFundsMutation.isPending}
              >
                {requestFundsMutation.isPending ? 'Submitting...' : 'Submit Request'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default function AgentDashboardPage() {
  const { agent } = useAuthStore()

  if (!agent) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <p className="text-muted-foreground">Agent profile not found.</p>
      </div>
    )
  }

  return <AgentDashboardView agentId={agent.id} />
}
