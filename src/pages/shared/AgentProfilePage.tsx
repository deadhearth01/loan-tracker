import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  User,
  Mail,
  Phone,
  Calendar,
  Building,
  TrendingUp,
  ShieldAlert,
  Users,
  FileText,
  IndianRupee,
  Activity,
  AlertTriangle,
  Coins,
  MapPin,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { formatCurrency, formatDate } from '@/lib/utils'
import { logAudit } from '@/lib/audit'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { TableSkeleton } from '@/components/ui/loading'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'

export default function AgentProfilePage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { profile, admin } = useAuthStore()
  const userRole = profile?.role
  const userBranchId = admin?.branch_id

  const [activeLoanTab, setActiveLoanTab] = useState<'active' | 'closed'>('active')

  // Money Handover Form State
  const [receivePaymentOpen, setReceivePaymentOpen] = useState(false)
  const [handoverAmount, setHandoverAmount] = useState('')
  const [handoverDate, setHandoverDate] = useState(new Date().toISOString().split('T')[0])
  const [handoverNotes, setHandoverNotes] = useState('')
  const [submittingHandover, setSubmittingHandover] = useState(false)

  // Fetch Agent Details (with profile and branch)
  const { data: agent, isLoading: isLoadingAgent } = useQuery({
    queryKey: ['agent-profile', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agents')
        .select('*, profile:profiles(*), branch:branches(*)')
        .eq('id', id!)
        .single()
      if (error) throw error
      return data
    },
    enabled: !!id,
  })

  // Security Verification: Branch Admin can only view their branch's agents
  const isAdmin = userRole === 'ADMIN' || userRole === 'SUPER_ADMIN'
  const isAuthorized =
    userRole === 'SUPER_ADMIN' ||
    (userRole === 'ADMIN' && agent?.branch_id === userBranchId)

  // Fetch Agent Cash Transactions
  const { data: cashTransactions = [], refetch: refetchCashTransactions } = useQuery({
    queryKey: ['agent-cash-transactions', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agent_wallet_transactions')
        .select('*, collector:profiles(full_name)')
        .eq('agent_id', id!)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
    enabled: !!id && !!agent,
  })

  // Fetch Borrowers under this Agent
  const { data: borrowers = [] } = useQuery({
    queryKey: ['agent-borrowers-list', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('borrowers')
        .select('*, village:villages(*), guarantors(*), loans(*)')
        .eq('agent_id', id!)
        .order('name')
      if (error) throw error
      return data
    },
    enabled: !!id && !!agent,
  })

  // Fetch Loan Applications under this Agent
  const { data: applications = [] } = useQuery({
    queryKey: ['agent-applications-list', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('loan_applications')
        .select('*, borrower:borrowers(name, mobile)')
        .eq('agent_id', id!)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
    enabled: !!id && !!agent,
  })

  // Fetch Loans under this Agent
  const { data: loans = [] } = useQuery({
    queryKey: ['agent-loans-list', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('loans')
        .select('*, borrower:borrowers(name, mobile), emi_schedule(*)')
        .eq('agent_id', id!)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
    enabled: !!id && !!agent,
  })

  // Fetch EMI collections collected by this Agent
  const { data: collections = [] } = useQuery({
    queryKey: ['agent-collections-list', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('emi_collections')
        .select('*, loan:loans(principal_amount), borrower:borrowers(name)')
        .eq('agent_id', id!)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
    enabled: !!id && !!agent,
  })

  // Fetch assigned villages for this agent
  const { data: assignedVillages = [] } = useQuery({
    queryKey: ['agent-assigned-villages-list', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agent_villages')
        .select('*, village:villages(*)')
        .eq('agent_id', id!)
      if (error) throw error
      return data.map((r) => r.village).filter(Boolean) as any[]
    },
    enabled: !!id && !!agent,
  })

  if (isLoadingAgent) return <TableSkeleton rows={10} />

  if (!agent) {
    return (
      <div className="p-8 text-center">
        <AlertTriangle className="h-12 w-12 text-destructive mx-auto" />
        <h2 className="text-xl font-bold mt-4">Agent Profile Not Found</h2>
        <Button onClick={() => navigate(-1)} className="mt-4">Go Back</Button>
      </div>
    )
  }

  if (agent && !isAuthorized) {
    return (
      <div className="p-8 text-center space-y-4">
        <ShieldAlert className="h-12 w-12 text-destructive mx-auto" />
        <h2 className="text-xl font-bold">Unauthorized Access</h2>
        <p className="text-muted-foreground">You do not have permission to view agents outside your assigned company.</p>
        <Button onClick={() => navigate(-1)}>Go Back</Button>
      </div>
    )
  }

  // Basic info helper
  const agentProfile = agent.profile

  // Calculations for Performance
  const activeLoansList = loans.filter((l) => l.status === 'ACTIVE')
  const completedLoansList = loans.filter((l) => l.status === 'COMPLETED' || l.status === 'CLOSED')

  // Recovery Rate calculation
  let totalDueEMI = 0
  let totalPaidEMI = 0
  loans.forEach((l) => {
    l.emi_schedule?.forEach((e: any) => {
      if (e.status === 'PAID') {
        totalPaidEMI += Number(e.emi_amount)
        totalDueEMI += Number(e.emi_amount)
      } else if (e.status === 'OVERDUE') {
        totalDueEMI += Number(e.emi_amount)
      } else if (e.status === 'PARTIAL') {
        totalPaidEMI += Number(e.paid_amount)
        totalDueEMI += Number(e.emi_amount)
      }
    })
  })
  const recoveryRate = totalDueEMI > 0 ? (totalPaidEMI / totalDueEMI) * 100 : 0

  // Today's & Weekly collections
  const todayStr = new Date().toISOString().split('T')[0]
  const sevenDaysAgoDate = new Date()
  sevenDaysAgoDate.setDate(sevenDaysAgoDate.getDate() - 6)
  const sevenDaysAgoStr = sevenDaysAgoDate.toISOString().split('T')[0]

  const todayCollections = collections
    .filter((c) => c.payment_date === todayStr)
    .reduce((sum, c) => sum + Number(c.amount), 0)

  const weeklyCollections = collections
    .filter((c) => c.payment_date >= sevenDaysAgoStr)
    .reduce((sum, c) => sum + Number(c.amount), 0)

  // Cash Transactions Calculations
  const totalFundAllocated = cashTransactions
    .filter((tx: any) => tx.transaction_type === 'FUND_ALLOCATED')
    .reduce((sum: number, tx: any) => sum + Number(tx.amount), 0)

  const totalLoansDisbursed = cashTransactions
    .filter((tx: any) => tx.transaction_type === 'LOAN_DISBURSED')
    .reduce((sum: number, tx: any) => sum + Number(tx.amount), 0)

  const totalEmiCollected = cashTransactions
    .filter((tx: any) => tx.transaction_type === 'EMI_COLLECTION')
    .reduce((sum: number, tx: any) => sum + Number(tx.amount), 0)

  const totalExpenses = cashTransactions
    .filter((tx: any) => tx.transaction_type === 'EXPENSE')
    .reduce((sum: number, tx: any) => sum + Number(tx.amount), 0)

  const totalCashSubmitted = cashTransactions
    .filter((tx: any) => tx.transaction_type === 'ADMIN_COLLECTION')
    .reduce((sum: number, tx: any) => sum + Number(tx.amount), 0)

  const currentAvailableBalance = agent?.available_balance ?? 0

  const cashCollectionsHistory = cashTransactions.filter(
    (tx: any) => tx.transaction_type === 'ADMIN_COLLECTION'
  )

  // Handover Submission handler (now Collect Cash)
  const handleReceivePayment = async () => {
    if (!handoverAmount || Number(handoverAmount) <= 0) {
      toast.error('Please enter a valid amount')
      return
    }
    setSubmittingHandover(true)
    try {
      const { error } = await supabase.from('agent_wallet_transactions').insert({
        agent_id: agent.id,
        transaction_type: 'ADMIN_COLLECTION',
        amount: Number(handoverAmount),
        notes: handoverNotes || 'Cash collected by admin',
        collected_by: profile!.id,
        created_at: new Date(handoverDate).toISOString(),
      })
      if (error) throw error

      await logAudit(
        'RECEIVE_AGENT_CASH_HANDOVER',
        'agents',
        agent.id,
        {
          amount: Number(handoverAmount),
          notes: handoverNotes,
        }
      )

      toast.success('Cash collected from agent successfully!')
      setReceivePaymentOpen(false)
      setHandoverAmount('')
      setHandoverNotes('')
      refetchCashTransactions()
      queryClient.invalidateQueries({ queryKey: ['agent-profile', id] })
    } catch (err: any) {
      toast.error('Failed to record cash collection: ' + err.message)
    } finally {
      setSubmittingHandover(false)
    }
  }

  // SECTION 6: Chronological Activity Timeline Events
  const customerEvents = borrowers.map(b => ({
    date: b.created_at,
    type: 'CUSTOMER_ADDED',
    title: 'Customer Added',
    desc: `Registered borrower ${b.name} (${b.mobile})`
  }))

  const applicationEvents = applications.map(a => ({
    date: a.created_at,
    type: 'LOAN_APPLIED',
    title: 'Loan Application Submitted',
    desc: `Applied for loan of ${formatCurrency(Number(a.loan_amount))} for ${a.borrower?.name}`
  }))

  const collectionEvents = collections.map(c => ({
    date: c.created_at,
    type: 'COLLECTION_RECEIVED',
    title: 'Collection Received',
    desc: `Collected ${formatCurrency(Number(c.amount))} from ${c.borrower?.name} via ${c.payment_method}`
  }))

  const loanEvents = loans.map(l => ({
    date: l.created_at,
    type: 'LOAN_APPROVED',
    title: 'Loan Approved & Active',
    desc: `Loan of ${formatCurrency(Number(l.principal_amount))} approved for ${l.borrower?.name}`
  }))

  const activityTimeline = [
    ...customerEvents,
    ...applicationEvents,
    ...collectionEvents,
    ...loanEvents,
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

  const getBorrowerLink = (borrowerId: string) => isAdmin ? `/admin/borrowers/${borrowerId}` : `/agent/borrowers/${borrowerId}`

  return (
    <div className="space-y-8 pb-16">
      {/* Header Back Button */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" className="rounded-xl border" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Agent Profile Details</h1>
            <Badge variant={agentProfile?.status === 'ACTIVE' ? 'success' : 'destructive'}>
              {agentProfile?.status || 'UNKNOWN'}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">360° view of field operations and history</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3 items-start">
        {/* LEFT COLUMN: Section 1 & Section 2 stacked */}
        <div className="lg:col-span-1 space-y-6">
          {/* SECTION 1: Basic Information */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
            <CardHeader className="border-b border-border/10 pb-4">
              <CardTitle className="text-base font-bold text-violet-400 flex items-center gap-2">
                <User className="h-4 w-4" /> Basic Information
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6 space-y-4">
              {/* Photo */}
              <div className="flex justify-center pb-2">
                {agentProfile?.profile_photo_url || agentProfile?.avatar_url || agent.profile_photo_url ? (
                  <img
                    src={agentProfile?.profile_photo_url || agentProfile?.avatar_url || agent.profile_photo_url || ''}
                    className="h-32 w-32 rounded-2xl object-cover border-2 border-violet-500/20 shadow-md"
                    alt={agentProfile.full_name ?? ''}
                  />
                ) : (
                  <div className="h-32 w-32 rounded-2xl bg-gradient-to-br from-violet-600/30 to-indigo-600/30 border border-violet-500/20 flex items-center justify-center text-4xl font-extrabold text-violet-400 shadow-md">
                    {agentProfile?.full_name ? agentProfile.full_name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase() : 'A'}
                  </div>
                )}
              </div>

              <div className="space-y-3.5 text-sm">
                <div>
                  <span className="text-muted-foreground text-xs block font-semibold">Agent Name</span>
                  <span className="font-bold text-foreground">{agentProfile?.full_name}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block font-semibold">Employee ID</span>
                  <span className="font-mono text-foreground font-semibold">{agent.employee_id}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block font-semibold">Mobile Number</span>
                  <span className="font-medium text-foreground flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-muted-foreground/60" /> {agentProfile?.phone ?? '—'}
                  </span>
                </div>
                {agentProfile?.alternate_mobile && (
                  <div>
                    <span className="text-muted-foreground text-xs block font-semibold">Alternate Mobile</span>
                    <span className="font-medium text-foreground flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-muted-foreground/60" /> {agentProfile.alternate_mobile}
                    </span>
                  </div>
                )}
                <div>
                  <span className="text-muted-foreground text-xs block font-semibold">Email Address</span>
                  <span className="font-medium text-foreground flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-muted-foreground/60" /> {agentProfile?.email}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block font-semibold">Aadhaar Number</span>
                  <span className="font-mono text-foreground font-semibold">{agentProfile?.aadhaar_number ?? '—'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block font-semibold">Present Address</span>
                  <span className="font-medium text-foreground">{agentProfile?.present_address ?? '—'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block font-semibold">Permanent Address</span>
                  <span className="font-medium text-foreground">{agentProfile?.permanent_address ?? '—'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block font-semibold">Joining Date</span>
                  <span className="font-medium text-foreground flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-muted-foreground/60" /> {formatDate(agent.created_at)}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block font-semibold">Company branch</span>
                  <span className="font-medium text-foreground flex items-center gap-1.5">
                    <Building className="h-3.5 w-3.5 text-muted-foreground/60" /> {agent.branch?.name ?? 'Head Office'}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* SECTION 2: Performance Overview & Money Handover */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
            <CardHeader className="border-b border-border/10 pb-4">
              <CardTitle className="text-base font-bold text-violet-400 flex items-center gap-2">
                <TrendingUp className="h-4 w-4" /> Performance Overview
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div className="p-3 border rounded-xl bg-card/10">
                  <span className="text-muted-foreground text-[10px] uppercase font-bold tracking-wider">Total Customers</span>
                  <p className="text-xl font-bold text-foreground mt-1">{borrowers.length}</p>
                </div>
                <div className="p-3 border rounded-xl bg-card/10">
                  <span className="text-muted-foreground text-[10px] uppercase font-bold tracking-wider">Active Loans</span>
                  <p className="text-xl font-bold text-foreground mt-1">{activeLoansList.length}</p>
                </div>
                <div className="p-3 border rounded-xl bg-card/10">
                  <span className="text-muted-foreground text-[10px] uppercase font-bold tracking-wider">Closed Loans</span>
                  <p className="text-xl font-bold text-foreground mt-1">{completedLoansList.length}</p>
                </div>
                <div className="p-3 border rounded-xl bg-card/10">
                  <span className="text-muted-foreground text-[10px] uppercase font-bold tracking-wider">Recovery Rate</span>
                  <p className="text-xl font-bold text-emerald-400 mt-1">{recoveryRate.toFixed(1)}%</p>
                </div>
                <div className="p-3 border rounded-xl bg-card/10">
                  <span className="text-muted-foreground text-[10px] uppercase font-bold tracking-wider">Today's Collection</span>
                  <p className="text-xl font-bold text-foreground mt-1">{formatCurrency(todayCollections)}</p>
                </div>
                <div className="p-3 border rounded-xl bg-card/10">
                  <span className="text-muted-foreground text-[10px] uppercase font-bold tracking-wider">Weekly Collection</span>
                  <p className="text-xl font-bold text-foreground mt-1">{formatCurrency(weeklyCollections)}</p>
                </div>
              </div>

              {/* CASH COLLECTION BUTTON */}
              <div className="border-t border-border/10 pt-4 mt-2">
                {isAdmin && (
                  <Button
                    onClick={() => {
                      setHandoverAmount('')
                      setHandoverDate(new Date().toISOString().split('T')[0])
                      setHandoverNotes('')
                      setReceivePaymentOpen(true)
                    }}
                    className="w-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 font-semibold"
                  >
                    <Coins className="h-4 w-4 mr-1.5" /> Collect Cash
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* FINANCIAL SUMMARY CARD */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl mt-6">
            <CardHeader className="border-b border-border/10 pb-4">
              <CardTitle className="text-base font-bold text-violet-400 flex items-center gap-2">
                <IndianRupee className="h-4 w-4" /> Financial Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6 space-y-4 text-xs font-semibold">
              <div className="flex justify-between items-center py-1.5 border-b border-border/5">
                <span className="text-muted-foreground font-medium">Total Funds Received</span>
                <span className="text-foreground">{formatCurrency(totalFundAllocated)}</span>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-border/5">
                <span className="text-muted-foreground font-medium">Total Loans Issued</span>
                <span className="text-foreground">{formatCurrency(totalLoansDisbursed)}</span>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-border/5">
                <span className="text-muted-foreground font-medium">Total EMI Collected</span>
                <span className="text-foreground">{formatCurrency(totalEmiCollected)}</span>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-border/5">
                <span className="text-muted-foreground font-medium">Total Expenses</span>
                <span className="text-foreground">{formatCurrency(totalExpenses)}</span>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-border/5">
                <span className="text-muted-foreground font-medium">Total Cash Submitted To Admin</span>
                <span className="text-foreground">{formatCurrency(totalCashSubmitted)}</span>
              </div>
              <div className="flex justify-between items-center pt-2 text-sm font-bold">
                <span className="text-violet-400">Current Wallet Balance</span>
                <span className={currentAvailableBalance >= 0 ? 'text-emerald-400' : 'text-rose-500'}>
                  {formatCurrency(currentAvailableBalance)}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* RIGHT COLUMN: Sections 3, 4, 5, 6 stacked */}
        <div className="lg:col-span-2 space-y-6">
          {/* SECTION 7: Assigned Locations */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
            <CardHeader className="border-b border-border/10 pb-4 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-violet-400 flex items-center gap-2">
                  <MapPin className="h-4 w-4" /> Assigned Locations
                </CardTitle>
                <CardDescription>Operational locations mapped to this agent</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              {!assignedVillages?.length ? (
                <p className="text-sm text-center text-muted-foreground py-6">No locations assigned yet.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {assignedVillages.map((v) => (
                    <div key={v.id} className="p-3 border rounded-xl bg-card/10 flex items-start gap-2.5">
                      <MapPin className="h-4 w-4 text-violet-400 mt-0.5 shrink-0" />
                      <div className="text-xs space-y-0.5">
                        <p className="font-bold text-foreground">{v.village_name}</p>
                        {v.village_code && <p className="text-[10px] text-muted-foreground font-mono">{v.village_code}</p>}
                        <p className="text-[10px] text-muted-foreground">Mandal: {v.mandal || '—'}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* SECTION 3: Customers */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
            <CardHeader className="border-b border-border/10 pb-4">
              <CardTitle className="text-base font-bold text-violet-400 flex items-center gap-2">
                <Users className="h-4 w-4" /> Customers
              </CardTitle>
              <CardDescription>All borrowers registered under this agent</CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              {!borrowers?.length ? (
                <p className="text-sm text-center text-muted-foreground py-6">No customers assigned yet.</p>
              ) : (
                <div className="max-h-[500px] overflow-y-auto pr-1 flex flex-col gap-4">
                  {borrowers.map((b) => {
                    const activeLoan = b.loans?.find((l: any) => l.status === 'ACTIVE')
                    const loanAmount = activeLoan ? Number(activeLoan.principal_amount) : 0
                    const paidAmount = activeLoan ? Number(activeLoan.amount_paid ?? 0) : 0
                    const pendingAmount = activeLoan ? Number(activeLoan.outstanding_balance) : 0

                    let statusText = 'No Active Loan'
                    let statusClass = 'text-xs font-semibold px-3 py-1.5 rounded-[10px] bg-slate-100 text-slate-600 self-start sm:self-center'
                    if (activeLoan) {
                      if (paidAmount > 0 && pendingAmount > 0) {
                        statusText = '🟡 Partial Payment'
                        statusClass = 'text-xs font-semibold px-3.5 py-2 rounded-[10px] bg-[#FEF9C3] text-[#CA8A04] self-start sm:self-center'
                      } else if (paidAmount === 0 && pendingAmount > 0) {
                        statusText = '🔴 Pending Payment'
                        statusClass = 'text-xs font-semibold px-3.5 py-2 rounded-[10px] bg-[#FEE2E2] text-[#DC2626] self-start sm:self-center'
                      } else if (pendingAmount === 0) {
                        statusText = '🟢 Closed Loan'
                        statusClass = 'text-xs font-semibold px-3.5 py-2 rounded-[10px] bg-[#DCFCE7] text-[#15803D] self-start sm:self-center'
                      }
                    }

                    return (
                      <div key={b.id} className="bg-white p-[15px] rounded-[15px] border border-[#DCEEFF] flex items-center justify-between shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex-wrap sm:flex-nowrap gap-4">
                        <div className="flex items-center gap-[15px]">
                          {b.photo_url ? (
                            <img src={b.photo_url} className="w-[65px] h-[65px] rounded-full object-cover border border-[#DCEEFF]" alt={b.name} />
                          ) : (
                            <div className="w-[65px] h-[65px] rounded-full bg-[#EAF4FF] flex items-center justify-center font-extrabold text-[#1565C0] text-lg border border-[#DCEEFF]">
                              {b.name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="space-y-1 text-xs">
                            <button
                              type="button"
                              onClick={() => navigate(getBorrowerLink(b.id))}
                              className="text-[#1565C0] font-bold text-base hover:underline text-left"
                            >
                              {b.name}
                            </button>
                            <p className="text-[#475569]">Loan : {formatCurrency(loanAmount)}</p>
                            <p className="text-[#475569]">Paid : {formatCurrency(paidAmount)}</p>
                            <p className="text-[#475569]">Pending : {formatCurrency(pendingAmount)}</p>
                          </div>
                        </div>

                        <div className={statusClass}>
                          {statusText}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* SECTION 4: Loans */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
            <CardHeader className="border-b border-border/10 pb-2 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
              <div>
                <CardTitle className="text-base font-bold text-violet-400 flex items-center gap-2">
                  <FileText className="h-4 w-4" /> Loans Portfolio
                </CardTitle>
                <CardDescription>Applications and disbursals history</CardDescription>
              </div>
              <div className="flex border rounded-lg overflow-hidden text-xs bg-muted/20">
                <button
                  onClick={() => setActiveLoanTab('active')}
                  className={`px-3 py-1.5 font-medium ${activeLoanTab === 'active' ? 'bg-violet-600 text-white' : 'text-muted-foreground hover:bg-muted/30'}`}
                >
                  Active ({activeLoansList.length})
                </button>
                <button
                  onClick={() => setActiveLoanTab('closed')}
                  className={`px-3 py-1.5 font-medium ${activeLoanTab === 'closed' ? 'bg-violet-600 text-white' : 'text-muted-foreground hover:bg-muted/30'}`}
                >
                  Closed ({completedLoansList.length})
                </button>
              </div>
            </CardHeader>
            <CardContent className="pt-4">

              {activeLoanTab === 'active' && (
                <div className="max-h-60 overflow-y-auto">
                  {!activeLoansList.length ? (
                    <p className="text-sm text-center text-muted-foreground py-6">No active loans found.</p>
                  ) : (
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border/10 text-left text-muted-foreground pb-2">
                          <th className="pb-2">Borrower</th>
                          <th className="pb-2">Disbursed Amount</th>
                          <th className="pb-2">Paid</th>
                          <th className="pb-2 text-right">Outstanding</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeLoansList.map((loan) => (
                          <tr key={loan.id} className="border-b border-border/5 last:border-0 hover:bg-muted/5">
                            <td className="py-2.5 font-semibold text-foreground">{loan.borrower?.name}</td>
                            <td className="py-2.5 font-medium">{formatCurrency(Number(loan.principal_amount))}</td>
                            <td className="py-2.5 text-emerald-400 font-bold">{formatCurrency(Number(loan.amount_paid))}</td>
                            <td className="py-2.5 text-right text-rose-400 font-bold">{formatCurrency(Number(loan.outstanding_balance))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {activeLoanTab === 'closed' && (
                <div className="max-h-60 overflow-y-auto">
                  {!completedLoansList.length ? (
                    <p className="text-sm text-center text-muted-foreground py-6">No closed/completed loans found.</p>
                  ) : (
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border/10 text-left text-muted-foreground pb-2">
                          <th className="pb-2">Borrower</th>
                          <th className="pb-2">Principal</th>
                          <th className="pb-2">Interest</th>
                          <th className="pb-2 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {completedLoansList.map((loan) => (
                          <tr key={loan.id} className="border-b border-border/5 last:border-0 hover:bg-muted/5">
                            <td className="py-2.5 font-semibold text-foreground">{loan.borrower?.name}</td>
                            <td className="py-2.5 font-medium">{formatCurrency(Number(loan.principal_amount))}</td>
                            <td className="py-2.5">{formatCurrency(Number(loan.interest_amount))}</td>
                            <td className="py-2.5 text-right">
                              <Badge variant="secondary" className="text-[10px]">{loan.status}</Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* SECTION 5: Collections */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
            <CardHeader className="border-b border-border/10 pb-4">
              <CardTitle className="text-base font-bold text-violet-400 flex items-center gap-2">
                <IndianRupee className="h-4 w-4" /> Collections History
              </CardTitle>
              <CardDescription>Daily Collections & Complete Logs</CardDescription>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div className="grid grid-cols-2 gap-4 text-xs font-semibold pb-2 border-b">
                <div>
                  <span className="text-muted-foreground">Collected Today:</span>
                  <span className="text-emerald-400 font-bold block text-sm mt-1">{formatCurrency(todayCollections)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Collected This Week:</span>
                  <span className="text-violet-400 font-bold block text-sm mt-1">{formatCurrency(weeklyCollections)}</span>
                </div>
              </div>

              {!collections?.length ? (
                <p className="text-sm text-center text-muted-foreground py-6">No collection history recorded yet.</p>
              ) : (
                <div className="max-h-60 overflow-y-auto pr-1">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border/10 text-left text-muted-foreground pb-2">
                        <th className="pb-2">Customer</th>
                        <th className="pb-2">Paid Date</th>
                        <th className="pb-2">Method</th>
                        <th className="pb-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {collections.slice(0, 50).map((c) => (
                        <tr key={c.id} className="border-b border-border/5 last:border-0 hover:bg-muted/5">
                          <td className="py-2">{c.borrower?.name}</td>
                          <td className="py-2 text-muted-foreground">{formatDate(c.payment_date)}</td>
                          <td className="py-2">
                            <Badge variant="outline" className="text-[10px] border-border">{c.payment_method}</Badge>
                          </td>
                          <td className="py-2 text-right font-bold text-emerald-400">{formatCurrency(Number(c.amount))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* CASH COLLECTION HISTORY SECTION */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl mb-6">
            <CardHeader className="border-b border-border/10 pb-4">
              <CardTitle className="text-base font-bold text-violet-400 flex items-center gap-2">
                <Coins className="h-4 w-4" /> Cash Collection History
              </CardTitle>
              <CardDescription>History of cash collected from agent by admins</CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              {!cashCollectionsHistory?.length ? (
                <p className="text-sm text-center text-muted-foreground py-6">No cash collections recorded yet.</p>
              ) : (
                <div className="max-h-60 overflow-y-auto pr-1">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border/10 text-left text-muted-foreground pb-2">
                        <th className="pb-2">Date</th>
                        <th className="pb-2">Agent</th>
                        <th className="pb-2">Amount</th>
                        <th className="pb-2">Collected By</th>
                        <th className="pb-2">Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cashCollectionsHistory.map((tx: any) => (
                        <tr key={tx.id} className="border-b border-border/5 last:border-0 hover:bg-muted/5">
                          <td className="py-2.5 text-muted-foreground">{formatDate(tx.created_at)}</td>
                          <td className="py-2.5 font-semibold text-foreground">{agentProfile?.full_name}</td>
                          <td className="py-2.5 font-bold text-rose-500">{formatCurrency(Number(tx.amount))}</td>
                          <td className="py-2.5 text-foreground">{tx.collector?.full_name || 'Admin'}</td>
                          <td className="py-2.5 text-muted-foreground max-w-[150px] truncate" title={tx.notes || ''}>
                            {tx.notes || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* SECTION 6: Agent Activity Timeline */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
            <CardHeader className="border-b border-border/10 pb-4">
              <CardTitle className="text-base font-bold text-violet-400 flex items-center gap-2">
                <Activity className="h-4 w-4" /> Agent Activity Timeline
              </CardTitle>
              <CardDescription>Chronological field operations logging feed</CardDescription>
            </CardHeader>
            <CardContent className="pt-6">
              {!activityTimeline.length ? (
                <p className="text-sm text-center text-muted-foreground py-6">No activities recorded yet.</p>
              ) : (
                <div className="max-h-96 overflow-y-auto pr-1 relative pl-4 border-l border-border/40 space-y-6">
                  {activityTimeline.slice(0, 50).map((event, index) => {
                    let iconBg = 'bg-violet-500/20 text-violet-400'
                    if (event.type === 'CUSTOMER_ADDED') iconBg = 'bg-sky-500/20 text-sky-400'
                    if (event.type === 'COLLECTION_RECEIVED') iconBg = 'bg-emerald-500/20 text-emerald-400'
                    if (event.type === 'LOAN_APPROVED') iconBg = 'bg-emerald-600/30 text-emerald-400'

                    return (
                      <div key={index} className="relative group text-xs space-y-1">
                        {/* Timeline dot */}
                        <div className={`absolute -left-[23px] top-0.5 h-3 w-3 rounded-full border border-background ${iconBg.split(' ')[0]}`} />
                        <div className="flex items-center justify-between gap-4">
                          <span className="font-bold text-foreground text-sm">{event.title}</span>
                          <span className="text-[10px] text-muted-foreground font-mono">{formatDate(event.date)}</span>
                        </div>
                        <p className="text-muted-foreground leading-relaxed">{event.desc}</p>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Cash Collection Dialog */}
      <Dialog open={receivePaymentOpen} onOpenChange={setReceivePaymentOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Collect Cash</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label htmlFor="agentName">Agent Name</Label>
              <Input
                id="agentName"
                type="text"
                value={agentProfile?.full_name || ''}
                disabled
                className="bg-muted"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="handoverAmount">Amount *</Label>
              <Input
                id="handoverAmount"
                type="number"
                value={handoverAmount}
                onChange={(e) => setHandoverAmount(e.target.value)}
                placeholder="Enter amount (e.g. 10000)"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="handoverDate">Collection Date *</Label>
              <Input
                id="handoverDate"
                type="date"
                value={handoverDate}
                onChange={(e) => setHandoverDate(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="handoverNotes">Remarks</Label>
              <Textarea
                id="handoverNotes"
                value={handoverNotes}
                onChange={(e) => setHandoverNotes(e.target.value)}
                placeholder="Enter remarks/notes"
                rows={3}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t mt-4">
              <Button type="button" variant="outline" onClick={() => setReceivePaymentOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                className="bg-violet-600 hover:bg-violet-700"
                disabled={submittingHandover || !handoverAmount}
                onClick={handleReceivePayment}
              >
                {submittingHandover ? 'Processing...' : 'Collect Cash'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
