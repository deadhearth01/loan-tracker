import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft,
  User,
  MapPin,
  Calendar,
  ShieldAlert,
  Users,
  FileText,
  IndianRupee,
  Activity,
  FolderOpen,
  Search,
  Filter,
  Clock,
  AlertTriangle,
  Download,
  ExternalLink,
  Printer,
  FileSpreadsheet
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { formatCurrency, formatDate, isEmiOverdue, countOverdueEmis } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { TableSkeleton } from '@/components/ui/loading'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  PieChart,
  Pie,
  Cell,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Legend
} from 'recharts'
const getEmiStatusDetails = (emi: any) => {
  let color = 'bg-slate-700/60 hover:bg-slate-700 text-slate-300' // Upcoming/Grey
  let label = 'Upcoming'
  let dotColor = 'text-slate-400'
  let badgeVariant = 'outline'

  if (emi.status === 'PAID') {
    color = 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/30'
    label = 'Paid'
    dotColor = 'text-emerald-400'
    badgeVariant = 'success'
  } else if (emi.status === 'PARTIAL') {
    color = 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 border border-amber-500/30'
    label = 'Partial'
    dotColor = 'text-amber-400'
    badgeVariant = 'warning'
  } else if (isEmiOverdue(emi)) {
    color = 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 border border-rose-500/30'
    label = 'Due / Overdue'
    dotColor = 'text-rose-500'
    badgeVariant = 'destructive'
  }

  return { color, label, dotColor, badgeVariant }
}

export default function BorrowerProfilePage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { profile, admin, agent } = useAuthStore()
  const userRole = profile?.role
  const branchId = admin?.branch_id
  const agentId = agent?.id

  // Search & Filter states for sub-tables
  const [loanSearch, setLoanSearch] = useState('')
  const [loanFilter, setLoanFilter] = useState('all')

  const [collSearch, setCollSearch] = useState('')
  const [collFilter, setCollFilter] = useState('all')

  // Fetch Borrower profile details
  const { data: borrower, isLoading: isLoadingBorrower } = useQuery({
    queryKey: ['borrower-details', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('borrowers')
        .select('*, village:villages(*), agent:agents(employee_id, profile:profiles(full_name))')
        .eq('id', id!)
        .single()
      if (error) throw error
      return data
    },
    enabled: !!id,
  })

  // Security Verification: Branch Admin can only view their branch's borrowers, Agent can only view their assigned borrowers
  const isAuthorized =
    userRole === 'SUPER_ADMIN' ||
    (userRole === 'ADMIN' && borrower?.branch_id === branchId) ||
    (userRole === 'AGENT' && borrower?.agent_id === agentId)

  // Fetch Guarantor Information
  const { data: guarantors = [], isLoading: isLoadingGuarantors } = useQuery({
    queryKey: ['borrower-guarantors', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('guarantors')
        .select('*')
        .eq('borrower_id', id!)
      if (error) throw error
      return data
    },
    enabled: !!id && !!borrower,
  })

  // Fetch Loan History & EMI schedule
  const { data: loans = [], isLoading: isLoadingLoans } = useQuery({
    queryKey: ['borrower-loans', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('loans')
        .select('*, emi_schedule(*)')
        .eq('borrower_id', id!)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
    enabled: !!id && !!borrower,
  })

  // Fetch EMI Collections mapping
  const { data: collections = [] } = useQuery({
    queryKey: ['borrower-collections', id, loans.length],
    queryFn: async () => {
      if (loans.length === 0) return []
      const loanIds = loans.map((l) => l.id)
      const { data, error } = await supabase
        .from('emi_collections')
        .select('*, loan:loans(principal_amount, status), agent:agents(employee_id, profile:profiles(full_name))')
        .in('loan_id', loanIds)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
    enabled: !!id && !!borrower && loans.length > 0,
  })

  // Fetch Audit Logs for this Borrower
  const { data: auditLogs = [], isLoading: isLoadingAudits } = useQuery({
    queryKey: ['borrower-audit-logs', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .eq('entity_id', id!)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
    enabled: !!id && !!borrower,
  })

  if (isLoadingBorrower || isLoadingGuarantors || isLoadingLoans || isLoadingAudits) {
    return <TableSkeleton rows={10} />
  }

  if (!borrower) {
    return (
      <div className="p-8 text-center">
        <AlertTriangle className="h-12 w-12 text-destructive mx-auto" />
        <h2 className="text-xl font-bold mt-4">Borrower Profile Not Found</h2>
        <Button onClick={() => navigate(-1)} className="mt-4">Go Back</Button>
      </div>
    )
  }

  if (borrower && !isAuthorized) {
    return (
      <div className="p-8 text-center space-y-4">
        <ShieldAlert className="h-12 w-12 text-destructive mx-auto" />
        <h2 className="text-xl font-bold">Unauthorized Access</h2>
        <p className="text-muted-foreground">You do not have permission to view borrowers outside your assigned company.</p>
        <Button onClick={() => navigate(-1)}>Go Back</Button>
      </div>
    )
  }

  // Calculate stats
  const activeLoans = loans.filter((l) => l.status === 'ACTIVE')
  const totalLoanAmount = loans.reduce((sum, l) => sum + Number(l.principal_amount), 0)
  const outstandingBalance = activeLoans.reduce((sum, l) => sum + Number(l.outstanding_balance), 0)
  const totalPaidAmount = collections.reduce((sum, c) => sum + Number(c.amount), 0)

  // Accumulate all EMIs from active loans
  const allEMIs = activeLoans.flatMap((l) =>
    (l.emi_schedule ?? []).map((e: any) => ({
      ...e,
      borrower: borrower,
      loan_principal: l.principal_amount,
      loan_id: l.id
    }))
  )
  const overdueCount = countOverdueEmis(allEMIs)

  // Find active or latest loan and its sorted EMI schedule
  const activeOrLatestLoan = loans.find((l) => l.status === 'ACTIVE') || loans[0]
  const emiSchedule = activeOrLatestLoan?.emi_schedule 
    ? [...activeOrLatestLoan.emi_schedule].sort((a, b) => a.installment_number - b.installment_number)
    : []

  const paidCount = emiSchedule.filter((e) => e.status === 'PAID').length
  const partialCount = emiSchedule.filter((e) => e.status === 'PARTIAL').length
  const overdueCountCurrent = countOverdueEmis(emiSchedule)
  const upcomingCount = emiSchedule.filter((e) => e.status === 'PENDING' && !isEmiOverdue(e)).length

  const chartData = [
    { name: 'Paid Installments', value: paidCount, color: '#10B981' },
    { name: 'Partial Installments', value: partialCount, color: '#F59E0B' },
    { name: 'Overdue Installments', value: overdueCountCurrent, color: '#EF4444' },
    { name: 'Upcoming Installments', value: upcomingCount, color: '#64748B' },
  ].filter((d) => d.value > 0)

  const totalDueAmount = emiSchedule.reduce((sum, e) => sum + Number(e.emi_amount), 0)
  const totalPaidEmiAmount = emiSchedule.reduce((sum, e) => sum + Number(e.paid_amount), 0)
  const recoveryRate = totalDueAmount > 0 ? (totalPaidEmiAmount / totalDueAmount) * 100 : 0

  // Compile timeline events
  const timelineEvents: any[] = [
    {
      id: 'registration',
      date: borrower.created_at,
      title: 'Borrower Registered',
      desc: `Registered in system by agent ${borrower.agent?.profile?.full_name ?? borrower.agent?.employee_id ?? '—'}.`,
      icon: User,
      color: 'bg-violet-500',
    }
  ]

  loans.forEach((l) => {
    timelineEvents.push({
      id: `loan-${l.id}`,
      date: l.start_date || l.created_at,
      title: `Loan Disbursed - ${l.status}`,
      desc: `Disbursed loan of amount ${formatCurrency(Number(l.principal_amount))} (Outstanding: ${formatCurrency(Number(l.outstanding_balance))}).`,
      icon: FileText,
      color: l.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-slate-500',
    })
  })

  collections.forEach((c) => {
    timelineEvents.push({
      id: `coll-${c.id}`,
      date: c.created_at,
      title: 'EMI Payment Received',
      desc: `Collected ${formatCurrency(Number(c.amount))} via ${c.payment_method} (Receipt: ${c.receipt_number ?? '—'}).`,
      icon: IndianRupee,
      color: 'bg-amber-500',
    })
  })

  auditLogs.forEach((log) => {
    if (log.action !== 'CREATE_BORROWER' && log.action !== 'UPDATE_BORROWER') {
      timelineEvents.push({
        id: `audit-${log.id}`,
        date: log.created_at,
        title: log.action.replace(/_/g, ' '),
        desc: `Action performed by ${(log.details as any)?.performer?.name || 'Admin'}.`,
        icon: Activity,
        color: 'bg-blue-500',
      })
    }
  })

  const sortedTimeline = timelineEvents.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  )

  // Document Vault compiling
  const documentVault: any[] = []
  if (borrower.photo_url) {
    documentVault.push({
      name: `${borrower.name} - Profile Photo`,
      type: 'Borrower Photo',
      url: borrower.photo_url,
      date: borrower.created_at
    })
  }
  if (borrower.aadhaar_front_url) {
    documentVault.push({
      name: `${borrower.name} - Aadhaar Card Front`,
      type: 'KYC Document',
      url: borrower.aadhaar_front_url,
      date: borrower.created_at
    })
  }
  if (borrower.aadhaar_back_url) {
    documentVault.push({
      name: `${borrower.name} - Aadhaar Card Back`,
      type: 'KYC Document',
      url: borrower.aadhaar_back_url,
      date: borrower.created_at
    })
  }
  guarantors.forEach((g) => {
    if (g.photo_url) {
      documentVault.push({
        name: `Guarantor ${g.name} - Photo`,
        type: 'Guarantor Photo',
        url: g.photo_url,
        date: borrower.created_at
      })
    }
  })
  collections.forEach((c) => {
    if (c.proof_url) {
      documentVault.push({
        name: `Receipt Proof - ${formatCurrency(Number(c.amount))}`,
        type: 'Payment Receipt',
        url: c.proof_url,
        date: c.created_at
      })
    }
  })

  // Export PDF Handler
  const handleExportPDF = () => {
    window.print()
  }

  // Export Excel / CSV Handler
  const handleExportExcel = () => {
    if (!borrower) return

    const personalRows = [
      ['BORROWER DETAILS PROFILE REPORT'],
      [],
      ['Personal Information'],
      ['Full Name', borrower.name],
      ['Father\'s Name', borrower.father_name || '—'],
      ['Gender', borrower.gender || '—'],
      ['DOB', borrower.dob ? formatDate(borrower.dob) : '—'],
      ['Mobile Phone', borrower.mobile],
      ['Alternate Mobile', borrower.alternate_mobile || '—'],
      ['Aadhaar Number', borrower.aadhaar || '—'],
      ['Occupation', borrower.occupation || '—'],
      ['Monthly Income', borrower.monthly_income ? String(borrower.monthly_income) : '—'],
      ['Status', borrower.status],
      ['Location', borrower.village?.village_name || '—'],
      ['Mandal', borrower.village?.mandal || '—'],
      ['District', borrower.village?.district || '—'],
      ['Permanent Address', borrower.address || '—'],
      [],
      ['Guarantor Information'],
      ['Name', guarantors[0]?.name || '—'],
      ['Mobile', guarantors[0]?.mobile || '—'],
      ['Aadhaar', guarantors[0]?.aadhaar || '—'],
      [],
      ['Loan Accounts Summary'],
      ['Loan ID', 'Principal Disbursed', 'Interest Amount', 'Total Repayable', 'Amount Paid', 'Outstanding Balance', 'Status', 'Start Date', 'End Date'],
      ...loans.map((l) => [
        l.id,
        l.principal_amount,
        l.interest_amount,
        l.total_amount,
        l.amount_paid,
        l.outstanding_balance,
        l.status,
        formatDate(l.start_date),
        formatDate(l.end_date)
      ]),
      [],
      ['EMI Installments Schedule (Active Loans)'],
      ['Installment #', 'Due Date', 'EMI Amount', 'Paid Amount', 'Paid Date', 'Status'],
      ...allEMIs.map((e) => [
        e.installment_number,
        formatDate(e.due_date),
        e.emi_amount,
        e.paid_amount,
        e.paid_at ? formatDate(e.paid_at) : '—',
        e.status
      ]),
      [],
      ['Collections Logs'],
      ['Collection ID', 'Amount Collected', 'Payment Method', 'Receipt Number', 'Collected On'],
      ...collections.map((c) => [
        c.id,
        c.amount,
        c.payment_method,
        c.receipt_number || '—',
        formatDate(c.created_at)
      ])
    ]

    const csvContent = personalRows
      .map((row) => row.map((val) => `"${String(val ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `Borrower_${borrower.name.replace(/\s+/g, '_')}_Profile.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <div className="space-y-6 pb-16">
      {/* Stylesheet injector for print optimization */}
      <style>{`
        @media print {
          .no-print {
            display: none !important;
          }
          body {
            background: white !important;
            color: black !important;
          }
          .card {
            border: 1px solid #cbd5e1 !important;
            box-shadow: none !important;
            background: white !important;
            color: black !important;
          }
          .tabs-content-active {
            display: block !important;
          }
        }
      `}</style>

      {/* Header back & exports */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 no-print">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" className="rounded-xl border" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Borrower CRM Profile</h1>
            <p className="text-sm text-muted-foreground">Comprehensive overview of account and loan history</p>
          </div>
        </div>

        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="rounded-xl flex items-center gap-1.5" onClick={handleExportPDF}>
            <Printer className="h-4 w-4" /> Export PDF
          </Button>
          <Button variant="outline" size="sm" className="rounded-xl flex items-center gap-1.5" onClick={handleExportExcel}>
            <FileSpreadsheet className="h-4 w-4" /> Export Excel
          </Button>
        </div>
      </div>

      {/* Profile Header Card */}
      <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
        <CardContent className="pt-6">
          <div className="flex flex-col md:flex-row justify-between gap-6">
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
              {/* Borrower Avatar Photo or Placeholder */}
              {borrower.photo_url ? (
                <img
                  src={borrower.photo_url}
                  className="h-20 w-20 rounded-2xl border object-cover shadow-sm"
                  alt="Borrower"
                />
              ) : (
                <div className="h-20 w-20 rounded-2xl bg-gradient-to-br from-violet-600/30 to-indigo-600/30 border border-violet-500/20 flex items-center justify-center text-3xl font-extrabold text-violet-400 shadow-md">
                  {borrower.name.split(' ').map((n: string) => n[0]).join('').substring(0, 2)}
                </div>
              )}

              {/* Main credentials */}
              <div className="text-center sm:text-left space-y-1">
                <div className="flex items-center gap-2.5 justify-center sm:justify-start">
                  <h2 className="text-xl font-bold">{borrower.name}</h2>
                  <Badge variant={borrower.status === 'ACTIVE' ? 'success' : 'destructive'}>
                    {borrower.status}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground pt-1.5">
                  <span className="font-semibold text-foreground">Mobile:</span> {borrower.mobile} |{' '}
                  <span className="font-semibold text-foreground">Location:</span> {borrower.village?.village_name ?? '—'}
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground pt-1 justify-center sm:justify-start">
                  <span className="flex items-center gap-1"><User className="h-3.5 w-3.5" /> Father's Name: {borrower.father_name ?? '—'}</span>
                  <span className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5" /> DOB: {borrower.dob ? formatDate(borrower.dob) : '—'}</span>
                  <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> Mandal: {borrower.village?.mandal ?? '—'}</span>
                </div>
              </div>
            </div>

            {/* Outstanding Summary Widget */}
            <div className="border-t md:border-t-0 md:border-l border-border/40 pt-4 md:pt-0 md:pl-6 flex flex-col justify-between w-full md:w-80">
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground font-semibold">Active Loan Account(s)</span>
                  <span className="text-foreground font-bold">{activeLoans.length} Active</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground font-semibold">Disbursed Total</span>
                  <span className="text-foreground font-bold">{formatCurrency(totalLoanAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground font-semibold">Outstanding Balance</span>
                  <span className="text-rose-400 font-bold text-sm">{formatCurrency(outstandingBalance)}</span>
                </div>
                {overdueCount > 0 && (
                  <div className="flex justify-between items-center text-rose-500 font-bold">
                    <span>Overdue Installments</span>
                    <Badge variant="destructive" className="h-5 px-1.5 font-bold animate-pulse">{overdueCount} Overdue</Badge>
                  </div>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Tabbed Sections */}
      <Tabs defaultValue="overview" className="space-y-6">
        <TabsList className="bg-card/40 border border-border/50 p-1 rounded-xl w-full justify-start overflow-x-auto h-auto flex flex-wrap gap-1 no-print">
          <TabsTrigger value="overview" className="rounded-lg text-xs py-2 px-3">Overview</TabsTrigger>
          <TabsTrigger value="loans" className="rounded-lg text-xs py-2 px-3">Loans ({loans.length})</TabsTrigger>
          <TabsTrigger value="emis" className="rounded-lg text-xs py-2 px-3">EMI Repayment Schedule</TabsTrigger>
          <TabsTrigger value="collections" className="rounded-lg text-xs py-2 px-3">Collection History</TabsTrigger>
          <TabsTrigger value="documents" className="rounded-lg text-xs py-2 px-3">Documents ({documentVault.length})</TabsTrigger>
          <TabsTrigger value="timeline" className="rounded-lg text-xs py-2 px-3">Timeline & Audits</TabsTrigger>
        </TabsList>

        {/* Tab 1: Overview */}
        <TabsContent value="overview" className="space-y-6 tabs-content-active">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="border border-border/50 bg-card/20 text-center p-4">
              <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Total Loans</p>
              <p className="text-3xl font-extrabold mt-2">{loans.length}</p>
            </Card>
            <Card className="border border-border/50 bg-card/20 text-center p-4">
              <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Outstanding Balance</p>
              <p className="text-3xl font-extrabold mt-2 text-rose-400">{formatCurrency(outstandingBalance)}</p>
            </Card>
            <Card className="border border-border/50 bg-card/20 text-center p-4">
              <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Total Repaid</p>
              <p className="text-3xl font-extrabold mt-2 text-emerald-400">{formatCurrency(totalPaidAmount)}</p>
            </Card>
            <Card className="border border-border/50 bg-card/20 text-center p-4">
              <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Overdue EMIs</p>
              <p className={`text-3xl font-extrabold mt-2 ${overdueCount > 0 ? 'text-rose-500' : 'text-slate-400'}`}>{overdueCount}</p>
            </Card>
          </div>

          {/* Payment Tracking Report Section */}
          {activeOrLatestLoan && (
            <Card className="border border-border/50 bg-card/30">
              <CardHeader className="py-4 border-b border-border/30">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                  <div>
                    <CardTitle className="text-base font-bold text-violet-400">Payment Tracking Report</CardTitle>
                    <CardDescription>
                      Real-time payment tracking blocks and metrics for Loan ID: <span className="font-mono text-xs">{activeOrLatestLoan.id.substring(0, 8)}...</span> ({activeOrLatestLoan.repayment_frequency || 'WEEKLY'})
                    </CardDescription>
                  </div>
                  <Badge variant="outline" className="text-xs uppercase bg-slate-900/60 border-violet-500/20 text-violet-300">
                    {activeOrLatestLoan.repayment_frequency || 'WEEKLY'} LOAN
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="pt-6 space-y-6">
                <div>
                  <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-3">Timeline Tracker</h4>
                  {(activeOrLatestLoan.repayment_frequency === 'DAILY' || activeOrLatestLoan.repayment_frequency === 'DAILY_COLLECTION') ? (
                    // Daily calendar blocks grid
                    <div className="overflow-x-auto pb-2 flex gap-2">
                      <div className="grid grid-flow-col grid-rows-5 gap-2 min-w-max">
                        {emiSchedule.map((emi) => {
                          const details = getEmiStatusDetails(emi);
                          const matchingColl = collections.find(c => c.emi_schedule_id === emi.id);
                          const agentName = matchingColl?.agent?.profile?.full_name || matchingColl?.agent?.employee_id || '—';
                          return (
                            <div key={emi.id} className="relative group">
                              <div className={`w-10 h-10 rounded-lg flex flex-col items-center justify-center cursor-pointer transition-all duration-200 border border-white/5 ${details.color} shadow-sm`}>
                                <span className="text-[8px] opacity-75 font-semibold">D{emi.installment_number}</span>
                                <span className="text-xs">
                                  {emi.status === 'PAID' ? '🟢' : emi.status === 'PARTIAL' ? '🟡' : isEmiOverdue(emi) ? '🔴' : '⚪'}
                                </span>
                              </div>
                              {/* Tooltip */}
                              <div className="absolute z-50 bottom-full left-1/2 transform -translate-x-1/2 mb-2 hidden group-hover:block w-52 bg-slate-950 border border-slate-800 rounded-xl p-3 shadow-2xl backdrop-blur-md text-[11px] text-slate-200 space-y-1">
                                <p className="font-bold text-xs text-white border-b border-slate-800 pb-1 mb-1">Day {emi.installment_number} Details</p>
                                <div className="flex justify-between">
                                  <span className="text-slate-400">Due Amount:</span>
                                  <span className="font-semibold text-white">{formatCurrency(emi.emi_amount)}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-slate-400">Paid Amount:</span>
                                  <span className="font-semibold text-emerald-400">{formatCurrency(emi.paid_amount)}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-slate-400">Due Date:</span>
                                  <span className="font-semibold text-white">{formatDate(emi.due_date)}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-slate-400">Collection Date:</span>
                                  <span className="font-semibold text-white">{emi.paid_at ? formatDate(emi.paid_at) : '—'}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-slate-400">Agent:</span>
                                  <span className="font-semibold text-white truncate max-w-[120px]">{agentName}</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    // Weekly blocks flex
                    <div className="flex flex-wrap gap-2.5">
                      {emiSchedule.map((emi) => {
                        const details = getEmiStatusDetails(emi);
                        const matchingColl = collections.find(c => c.emi_schedule_id === emi.id);
                        const agentName = matchingColl?.agent?.profile?.full_name || matchingColl?.agent?.employee_id || '—';
                        return (
                          <div key={emi.id} className="relative group">
                            <div className={`w-14 h-14 rounded-xl flex flex-col items-center justify-center cursor-pointer transition-all duration-200 border border-white/5 ${details.color} shadow-sm`}>
                              <span className="text-[10px] opacity-75 font-semibold">W{emi.installment_number}</span>
                              <span className="text-xs">
                                {emi.status === 'PAID' ? '🟢' : emi.status === 'PARTIAL' ? '🟡' : isEmiOverdue(emi) ? '🔴' : '⚪'}
                              </span>
                            </div>
                            {/* Tooltip */}
                            <div className="absolute z-50 bottom-full left-1/2 transform -translate-x-1/2 mb-2 hidden group-hover:block w-52 bg-slate-950 border border-slate-800 rounded-xl p-3 shadow-2xl backdrop-blur-md text-[11px] text-slate-200 space-y-1">
                              <p className="font-bold text-xs text-white border-b border-slate-800 pb-1 mb-1">Week {emi.installment_number} Details</p>
                              <div className="flex justify-between">
                                <span className="text-slate-400">Due Amount:</span>
                                <span className="font-semibold text-white">{formatCurrency(emi.emi_amount)}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-slate-400">Paid Amount:</span>
                                <span className="font-semibold text-emerald-400">{formatCurrency(emi.paid_amount)}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-slate-400">Due Date:</span>
                                <span className="font-semibold text-white">{formatDate(emi.due_date)}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-slate-400">Collection Date:</span>
                                <span className="font-semibold text-white">{emi.paid_at ? formatDate(emi.paid_at) : '—'}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-slate-400">Agent:</span>
                                <span className="font-semibold text-white truncate max-w-[120px]">{agentName}</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Individual Customer Pie Chart & Analytics */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-border/20">
                  {/* Pie Chart */}
                  <div className="bg-slate-950/40 p-4 rounded-xl border border-slate-800/40">
                    <h5 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-4">Customer Payment Performance</h5>
                    <div className="h-56">
                      {chartData.length === 0 ? (
                        <div className="h-full flex items-center justify-center text-xs text-slate-500">
                          No installments recorded.
                        </div>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={chartData}
                              cx="50%"
                              cy="50%"
                              innerRadius={50}
                              outerRadius={70}
                              paddingAngle={5}
                              dataKey="value"
                            >
                              {chartData.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={entry.color} />
                              ))}
                            </Pie>
                            <RechartsTooltip 
                              contentStyle={{ background: '#090d16', borderColor: '#1e293b', borderRadius: '8px' }}
                              itemStyle={{ color: '#f8fafc' }}
                            />
                            <Legend verticalAlign="bottom" height={36} iconType="circle" wrapperStyle={{ fontSize: '10px', color: '#94a3b8' }} />
                          </PieChart>
                        </ResponsiveContainer>
                      )}
                    </div>
                  </div>

                  {/* Analytics Grid */}
                  <div className="bg-slate-950/40 p-4 rounded-xl border border-slate-800/40 flex flex-col justify-between">
                    <h5 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-4">Individual Customer Analytics</h5>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-slate-900/50 p-3 rounded-lg border border-slate-800/50">
                        <p className="text-[9px] text-slate-400 font-semibold uppercase">Total Installments</p>
                        <p className="text-lg font-bold mt-0.5 text-white">{emiSchedule.length}</p>
                      </div>
                      <div className="bg-slate-900/50 p-3 rounded-lg border border-slate-800/50">
                        <p className="text-[9px] text-slate-400 font-semibold uppercase">Paid Installments</p>
                        <p className="text-lg font-bold mt-0.5 text-emerald-400">{paidCount}</p>
                      </div>
                      <div className="bg-slate-900/50 p-3 rounded-lg border border-slate-800/50">
                        <p className="text-[9px] text-slate-400 font-semibold uppercase">Partial Installments</p>
                        <p className="text-lg font-bold mt-0.5 text-amber-400">{partialCount}</p>
                      </div>
                      <div className="bg-slate-900/50 p-3 rounded-lg border border-slate-800/50">
                        <p className="text-[9px] text-slate-400 font-semibold uppercase">Overdue Installments</p>
                        <p className="text-lg font-bold mt-0.5 text-rose-500">{overdueCountCurrent}</p>
                      </div>
                      <div className="bg-slate-900/50 p-3 rounded-lg border border-slate-800/50">
                        <p className="text-[9px] text-slate-400 font-semibold uppercase">Recovery %</p>
                        <p className="text-lg font-bold mt-0.5 text-sky-400">{recoveryRate.toFixed(1)}%</p>
                      </div>
                      <div className="bg-slate-900/50 p-3 rounded-lg border border-slate-800/50">
                        <p className="text-[9px] text-slate-400 font-semibold uppercase">Outstanding Amount</p>
                        <p className="text-lg font-bold mt-0.5 text-rose-400">
                          {formatCurrency(activeOrLatestLoan?.outstanding_balance || 0)}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Payment History Table inside report */}
                <div className="pt-4 border-t border-border/20">
                  <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-3">Repayment & Status History</h4>
                  <div className="overflow-x-auto border border-border/10 rounded-xl">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-slate-950/30 border-b border-border/10 text-left text-muted-foreground font-semibold">
                          <th className="p-3">Date</th>
                          <th className="p-3">Amount Due</th>
                          <th className="p-3">Amount Paid</th>
                          <th className="p-3">Remaining Balance</th>
                          <th className="p-3">Status</th>
                          <th className="p-3">Collected By</th>
                        </tr>
                      </thead>
                      <tbody>
                        {emiSchedule.map((emi, idx) => {
                          const details = getEmiStatusDetails(emi);
                          const matchingColl = collections.find(c => c.emi_schedule_id === emi.id);
                          const agentName = matchingColl?.agent?.profile?.full_name || matchingColl?.agent?.employee_id || '—';
                          return (
                            <tr key={idx} className="border-b border-border/5 last:border-0 hover:bg-slate-800/10 transition-colors">
                              <td className="p-3 text-muted-foreground">{formatDate(emi.due_date)}</td>
                              <td className="p-3 font-semibold">{formatCurrency(emi.emi_amount)}</td>
                              <td className="p-3 text-emerald-400 font-bold">{formatCurrency(emi.paid_amount)}</td>
                              <td className="p-3 text-rose-400 font-semibold">{formatCurrency(emi.emi_amount - emi.paid_amount)}</td>
                              <td className="p-3">
                                <Badge variant={details.badgeVariant as any} className="text-[10px] px-2 py-0.5">
                                  {details.label}
                                </Badge>
                              </td>
                              <td className="p-3 text-muted-foreground">{agentName}</td>
                            </tr>
                          );
                        })}
                        {emiSchedule.length === 0 && (
                          <tr>
                            <td colSpan={6} className="p-8 text-center text-slate-500">
                              No payment history entries found.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Personal Details */}
            <Card className="border border-border/50 bg-card/30">
              <CardHeader className="py-4 border-b border-border/30">
                <CardTitle className="text-sm font-bold flex items-center gap-1.5 text-violet-400">
                  <User className="h-4 w-4" /> Personal & Demographic Information
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 grid grid-cols-2 gap-y-3.5 text-xs">
                <div>
                  <span className="text-muted-foreground font-semibold block">Full Name</span>
                  <span className="font-medium text-foreground">{borrower.name}</span>
                </div>
                <div>
                  <span className="text-muted-foreground font-semibold block">Father's Name</span>
                  <span className="font-medium text-foreground">{borrower.father_name ?? '—'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground font-semibold block">Mobile Number</span>
                  <span className="font-medium text-foreground">{borrower.mobile}</span>
                </div>
                <div>
                  <span className="text-muted-foreground font-semibold block">Alternate Mobile</span>
                  <span className="font-medium text-foreground">{borrower.alternate_mobile ?? '—'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground font-semibold block">Aadhaar (Masked)</span>
                  <span className="font-medium font-mono text-foreground">
                    {borrower.aadhaar ? `XXXX-XXXX-${borrower.aadhaar.substring(borrower.aadhaar.length - 4)}` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground font-semibold block">Gender / DOB</span>
                  <span className="font-medium text-foreground">
                    {borrower.gender ?? '—'} / {borrower.dob ? formatDate(borrower.dob) : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground font-semibold block">Occupation</span>
                  <span className="font-medium text-foreground">{borrower.occupation ?? '—'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground font-semibold block">Monthly Income</span>
                  <span className="font-medium text-emerald-400 font-bold">
                    {borrower.monthly_income ? formatCurrency(Number(borrower.monthly_income)) : '—'}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="text-muted-foreground font-semibold block">Permanent Address</span>
                  <span className="font-medium text-foreground leading-relaxed">{borrower.address ?? '—'}</span>
                </div>
              </CardContent>
            </Card>

            {/* Guarantor Details */}
            <Card className="border border-border/50 bg-card/30">
              <CardHeader className="py-4 border-b border-border/30">
                <CardTitle className="text-sm font-bold flex items-center gap-1.5 text-violet-400">
                  <Users className="h-4 w-4" /> Guarantor Reference Information
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                {guarantors.map((g: any) => (
                  <div key={g.id} className="flex gap-4 items-start border-b border-border/20 pb-4 last:border-0 last:pb-0">
                    {g.photo_url ? (
                      <img src={g.photo_url} className="h-16 w-16 rounded-xl object-cover border" alt="Guarantor" />
                    ) : (
                      <div className="h-16 w-16 rounded-xl bg-muted flex items-center justify-center text-xs text-muted-foreground font-bold border">
                        No Photo
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs flex-1">
                      <div className="col-span-2">
                        <span className="text-muted-foreground font-semibold block">Guarantor Name</span>
                        <span className="font-bold text-foreground text-sm">{g.name}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground font-semibold block">Phone</span>
                        <span className="font-medium text-foreground">{g.mobile ?? '—'}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground font-semibold block">Aadhaar</span>
                        <span className="font-medium font-mono text-foreground">{g.aadhaar ?? '—'}</span>
                      </div>
                    </div>
                  </div>
                ))}
                {guarantors.length === 0 && (
                  <p className="text-xs text-muted-foreground text-center py-12">No guarantor listed for this borrower.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tab 2: Loans */}
        <TabsContent value="loans" className="space-y-4 tabs-content-active">
          <Card className="border border-border/50 bg-card/30">
            <CardContent className="pt-6 space-y-4">
              <div className="flex flex-col sm:flex-row gap-4 items-center justify-between no-print">
                <div className="relative w-full sm:w-80">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search loans by status..."
                    className="pl-9"
                    value={loanSearch}
                    onChange={(e) => setLoanSearch(e.target.value)}
                  />
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <Filter className="h-4 w-4 text-muted-foreground" />
                  <Select value={loanFilter} onValueChange={setLoanFilter}>
                    <SelectTrigger className="w-full sm:w-40">
                      <SelectValue placeholder="All Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Loans</SelectItem>
                      <SelectItem value="ACTIVE">Active</SelectItem>
                      <SelectItem value="COMPLETED">Completed</SelectItem>
                      <SelectItem value="DEFAULTED">Defaulted</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/50 text-left text-muted-foreground font-semibold">
                      <th className="pb-3">Loan ID</th>
                      <th className="pb-3">Principal Amount</th>
                      <th className="pb-3">Interest Amount</th>
                      <th className="pb-3">Total Amount</th>
                      <th className="pb-3">Amount Paid</th>
                      <th className="pb-3">Outstanding Balance</th>
                      <th className="pb-3">Status</th>
                      <th className="pb-3">Start Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loans
                      .filter((l) => {
                        const matchesSearch = l.status.toLowerCase().includes(loanSearch.toLowerCase())
                        const matchesFilter = loanFilter === 'all' || l.status === loanFilter
                        return matchesSearch && matchesFilter
                      })
                      .map((l) => (
                        <tr key={l.id} className="border-b border-border/30 last:border-0">
                          <td className="py-3 font-mono text-xs">{l.id.substring(0, 8)}...</td>
                          <td className="py-3 font-medium">{formatCurrency(Number(l.principal_amount))}</td>
                          <td className="py-3">{formatCurrency(Number(l.interest_amount))}</td>
                          <td className="py-3 font-semibold">{formatCurrency(Number(l.total_amount))}</td>
                          <td className="py-3 text-emerald-400 font-bold">{formatCurrency(Number(l.amount_paid))}</td>
                          <td className="py-3 text-rose-400 font-bold">{formatCurrency(Number(l.outstanding_balance))}</td>
                          <td className="py-3">
                            <Badge
                              variant={
                                l.status === 'ACTIVE'
                                  ? 'success'
                                  : l.status === 'COMPLETED'
                                  ? 'secondary'
                                  : 'destructive'
                              }
                            >
                              {l.status}
                            </Badge>
                          </td>
                          <td className="py-3 text-muted-foreground">{formatDate(l.start_date)}</td>
                        </tr>
                      ))}
                    {loans.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-muted-foreground">
                          No loan accounts registered.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: EMIs */}
        <TabsContent value="emis" className="space-y-4 tabs-content-active">
          <Card className="border border-border/50 bg-card/30">
            <CardHeader className="py-4 border-b border-border/30">
              <CardTitle className="text-sm font-bold flex items-center gap-1.5 text-violet-400">
                <Clock className="h-4 w-4" /> Installment Repayment Schedule (Active Loans)
              </CardTitle>
              <CardDescription>Scheduled EMI entries across all active disbursals</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/50 text-left text-muted-foreground font-semibold">
                      <th className="pb-3">Loan Principal</th>
                      <th className="pb-3">Installment #</th>
                      <th className="pb-3">Due Date</th>
                      <th className="pb-3">EMI Amount</th>
                      <th className="pb-3">Paid Amount</th>
                      <th className="pb-3">Paid Date</th>
                      <th className="pb-3">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allEMIs
                      .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())
                      .map((e, idx) => (
                        <tr key={idx} className="border-b border-border/30 last:border-0">
                          <td className="py-3 font-semibold">{formatCurrency(Number(e.loan_principal))}</td>
                          <td className="py-3 font-medium">Installment {e.installment_number}</td>
                          <td className="py-3 text-muted-foreground">{formatDate(e.due_date)}</td>
                          <td className="py-3 font-bold text-foreground">{formatCurrency(Number(e.emi_amount))}</td>
                          <td className="py-3 text-emerald-400 font-semibold">{formatCurrency(Number(e.paid_amount))}</td>
                          <td className="py-3 text-muted-foreground">{e.paid_at ? formatDate(e.paid_at) : '—'}</td>
                          <td className="py-3">
                            <Badge
                              variant={
                                e.status === 'PAID'
                                  ? 'success'
                                  : e.status === 'PENDING'
                                  ? 'outline'
                                  : e.status === 'PARTIAL'
                                  ? 'warning'
                                  : 'destructive'
                              }
                            >
                              {e.status}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    {allEMIs.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-muted-foreground">
                          No active loan EMIs found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: Collection History */}
        <TabsContent value="collections" className="space-y-4 tabs-content-active">
          <Card className="border border-border/50 bg-card/30">
            <CardContent className="pt-6 space-y-4">
              <div className="flex flex-col sm:flex-row gap-4 items-center justify-between no-print">
                <div className="relative w-full sm:w-80">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search collections by method..."
                    className="pl-9"
                    value={collSearch}
                    onChange={(e) => setCollSearch(e.target.value)}
                  />
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <Filter className="h-4 w-4 text-muted-foreground" />
                  <Select value={collFilter} onValueChange={setCollFilter}>
                    <SelectTrigger className="w-full sm:w-40">
                      <SelectValue placeholder="All Methods" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Methods</SelectItem>
                      <SelectItem value="CASH">Cash</SelectItem>
                      <SelectItem value="UPI">UPI</SelectItem>
                      <SelectItem value="BANK_TRANSFER">Bank Transfer</SelectItem>
                      <SelectItem value="CHEQUE">Cheque</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/50 text-left text-muted-foreground font-semibold">
                      <th className="pb-3">Loan Principal</th>
                      <th className="pb-3">Amount Collected</th>
                      <th className="pb-3">Method</th>
                      <th className="pb-3">Receipt Number</th>
                      <th className="pb-3">Collected By</th>
                      <th className="pb-3">Payment Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {collections
                      .filter((c) => {
                        const matchesSearch = c.payment_method.toLowerCase().includes(collSearch.toLowerCase())
                        const matchesFilter = collFilter === 'all' || c.payment_method === collFilter
                        return matchesSearch && matchesFilter
                      })
                      .map((c) => (
                        <tr key={c.id} className="border-b border-border/30 last:border-0">
                          <td className="py-3 font-semibold">{formatCurrency(Number(c.loan?.principal_amount))}</td>
                          <td className="py-3 text-emerald-400 font-bold">{formatCurrency(Number(c.amount))}</td>
                          <td className="py-3 font-medium">{c.payment_method}</td>
                          <td className="py-3 font-mono">{c.receipt_number ?? '—'}</td>
                          <td className="py-3 text-muted-foreground">{c.agent?.profile?.full_name ?? c.agent?.employee_id ?? '—'}</td>
                          <td className="py-3 text-muted-foreground">{formatDate(c.created_at)}</td>
                        </tr>
                      ))}
                    {collections.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-muted-foreground">
                          No collections history recorded.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 5: Documents */}
        <TabsContent value="documents" className="space-y-4 tabs-content-active">
          <Card className="border border-border/50 bg-card/30">
            <CardHeader className="py-4 border-b border-border/30">
              <CardTitle className="text-sm font-bold flex items-center gap-1.5 text-violet-400">
                <FolderOpen className="h-4 w-4" /> Document & Photograph Vault
              </CardTitle>
              <CardDescription>Direct downloadable attachments for KYC validation</CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {documentVault.map((doc, idx) => (
                  <Card key={idx} className="border border-border/40 bg-card/20 flex flex-col justify-between p-3.5">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold text-muted-foreground uppercase">{doc.type}</span>
                        <span className="text-[9px] text-muted-foreground">{formatDate(doc.date)}</span>
                      </div>
                      <p className="font-semibold text-xs text-foreground truncate">{doc.name}</p>
                    </div>

                    <div className="flex gap-2 mt-4 pt-2 border-t no-print">
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-xs rounded-xl flex-1 py-1 h-auto"
                        onClick={() => window.open(doc.url, '_blank')}
                      >
                        <ExternalLink className="h-3 w-3 mr-1" /> View Link
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-xs rounded-xl flex-1 py-1 h-auto"
                        onClick={() => {
                          fetch(doc.url)
                            .then((res) => res.blob())
                            .then((blob) => {
                              const link = document.createElement('a')
                              link.href = URL.createObjectURL(blob)
                              link.download = doc.name.replace(/\s+/g, '_') + '.jpg'
                              document.body.appendChild(link)
                              link.click()
                              document.body.removeChild(link)
                            })
                            .catch(() => window.open(doc.url, '_blank'))
                        }}
                      >
                        <Download className="h-3 w-3 mr-1" /> Save
                      </Button>
                    </div>
                  </Card>
                ))}
                {documentVault.length === 0 && (
                  <p className="text-xs text-muted-foreground text-center py-12 col-span-full">No documents found in vault.</p>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 6: Timeline & Audits */}
        <TabsContent value="timeline" className="space-y-4 tabs-content-active">
          <Card className="border border-border/50 bg-card/30">
            <CardHeader className="py-4 border-b border-border/30">
              <CardTitle className="text-sm font-bold flex items-center gap-1.5 text-violet-400">
                <Activity className="h-4 w-4" /> Activity History Log & Audits
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="relative pl-6 border-l border-border/55 space-y-6 pt-2 ml-2">
                {sortedTimeline.map((evt, idx) => (
                  <div key={idx} className="relative">
                    {/* timeline node icon */}
                    <div className={`absolute -left-[32px] top-1 p-1.5 rounded-full ${evt.color} text-white shadow-sm flex items-center justify-center`}>
                      <evt.icon className="h-3.5 w-3.5" />
                    </div>
                    <div>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <h4 className="font-semibold text-sm text-foreground">{evt.title}</h4>
                        <span className="text-[10px] font-medium text-muted-foreground">{formatDate(evt.date)}</span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">{evt.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
