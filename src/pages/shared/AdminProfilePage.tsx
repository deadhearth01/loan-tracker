import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft,
  MapPin,
  Mail,
  Phone,
  Calendar,
  Building,
  TrendingUp,
  ShieldAlert,
  Activity,
  Search,
  Filter,
  AlertTriangle,
  Printer,
  FileSpreadsheet,
  Lock
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { formatCurrency, formatDate } from '@/lib/utils'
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

export default function AdminProfilePage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { profile } = useAuthStore()
  const userRole = profile?.role

  // Search/Filters states for sub-tables
  const [agentSearch, setAgentSearch] = useState('')
  const [borrowerSearch, setBorrowerSearch] = useState('')
  const [borrowerStatusFilter, setBorrowerStatusFilter] = useState('all')

  // Fetch Admin Profile Details
  const { data: adminUser, isLoading: isLoadingAdmin } = useQuery({
    queryKey: ['admin-details', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('admins')
        .select('*, branch:branches(*), profile:profiles(*)')
        .eq('id', id!)
        .single()
      if (error) throw error
      return data
    },
    enabled: !!id,
  })

  // Security Verification: Only Super Admin can view Admin Profiles
  const isAuthorized = userRole === 'SUPER_ADMIN'

  // Fetch branch agents
  const { data: branchAgents = [], isLoading: isLoadingAgents } = useQuery({
    queryKey: ['admin-branch-agents', adminUser?.branch_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agents')
        .select('*, profile:profiles(*)')
        .eq('branch_id', adminUser!.branch_id)
      if (error) throw error
      return data
    },
    enabled: !!adminUser?.branch_id,
  })

  // Fetch branch borrowers
  const { data: branchBorrowers = [], isLoading: isLoadingBorrowers } = useQuery({
    queryKey: ['admin-branch-borrowers', adminUser?.branch_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('borrowers')
        .select('*, village:villages(*)')
        .eq('branch_id', adminUser!.branch_id)
      if (error) throw error
      return data
    },
    enabled: !!adminUser?.branch_id,
  })

  // Fetch branch loans
  const { data: branchLoans = [], isLoading: isLoadingLoans } = useQuery({
    queryKey: ['admin-branch-loans', adminUser?.branch_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('loans')
        .select('*, emi_schedule(*)')
        .eq('branch_id', adminUser!.branch_id)
      if (error) throw error
      return data
    },
    enabled: !!adminUser?.branch_id,
  })

  // Fetch branch collections
  const { data: branchCollections = [], isLoading: isLoadingCollections } = useQuery({
    queryKey: ['admin-branch-collections', adminUser?.branch_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('emi_collections')
        .select('*')
        .eq('branch_id', adminUser!.branch_id)
      if (error) throw error
      return data
    },
    enabled: !!adminUser?.branch_id,
  })

  // Fetch branch villages
  const { data: branchVillages = [] } = useQuery({
    queryKey: ['admin-branch-villages', adminUser?.branch_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('villages')
        .select('*')
        .eq('branch_id', adminUser!.branch_id)
      if (error) throw error
      return data
    },
    enabled: !!adminUser?.branch_id,
  })

  // Fetch admin audit logs
  const { data: adminAudits = [], isLoading: isLoadingAudits } = useQuery({
    queryKey: ['admin-profile-audits', adminUser?.profile_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .eq('user_id', adminUser!.profile_id)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
    enabled: !!adminUser?.profile_id,
  })

  if (isLoadingAdmin || isLoadingAgents || isLoadingBorrowers || isLoadingLoans || isLoadingCollections || isLoadingAudits) {
    return <TableSkeleton rows={10} />
  }

  if (!adminUser) {
    return (
      <div className="p-8 text-center">
        <AlertTriangle className="h-12 w-12 text-destructive mx-auto" />
        <h2 className="text-xl font-bold mt-4">Admin Profile Not Found</h2>
        <Button onClick={() => navigate(-1)} className="mt-4">Go Back</Button>
      </div>
    )
  }

  if (!isAuthorized) {
    return (
      <div className="p-8 text-center space-y-4">
        <ShieldAlert className="h-12 w-12 text-destructive mx-auto" />
        <h2 className="text-xl font-bold">Unauthorized Access</h2>
        <p className="text-muted-foreground">Only Super Administrators have permission to view Admin Profile pages.</p>
        <Button onClick={() => navigate(-1)}>Go Back</Button>
      </div>
    )
  }

  // Calculations
  const totalDisbursed = branchLoans.reduce((sum, l) => sum + Number(l.principal_amount), 0)
  const outstandingBalance = branchLoans.filter(l => l.status === 'ACTIVE').reduce((sum, l) => sum + Number(l.outstanding_balance), 0)
  const totalCollected = branchCollections.reduce((sum, c) => sum + Number(c.amount), 0)

  // Recovery Rate
  let totalDueEMI = 0
  let totalPaidEMI = 0
  branchLoans.forEach((l) => {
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

  // Login Activity list
  const loginActivity = adminAudits.filter(
    (log) => log.action === 'LOGIN' || log.action === 'USER_LOGIN' || log.action?.toLowerCase().includes('login')
  )

  // Villages details
  const villageStats = branchVillages.map((v) => {
    const vBorrowers = branchBorrowers.filter((b) => b.village_id === v.id)
    const vBorrowerIds = vBorrowers.map(b => b.id)
    const vLoans = branchLoans.filter(l => vBorrowerIds.includes(l.borrower_id))
    const vCollections = branchCollections.filter(c => vLoans.map(l => l.id).includes(c.loan_id))

    return {
      ...v,
      borrowerCount: vBorrowers.length,
      loansCount: vLoans.length,
      collectionsSum: vCollections.reduce((sum, c) => sum + Number(c.amount), 0)
    }
  })

  // PDF Export Trigger
  const handleExportPDF = () => {
    window.print()
  }

  // Excel / CSV Export Trigger
  const handleExportExcel = () => {
    if (!adminUser) return

    const reportRows = [
      ['ADMIN PROFILE REPORT'],
      [],
      ['Admin Information'],
      ['Full Name', adminUser.profile?.full_name || '—'],
      ['Email', adminUser.profile?.email || '—'],
      ['Phone', adminUser.profile?.phone || '—'],
      ['Status', adminUser.profile?.status || '—'],
      ['Assigned Branch', adminUser.branch?.name || '—'],
      ['Branch Code', adminUser.branch?.code || '—'],
      ['Branch City', adminUser.branch?.city || '—'],
      [],
      ['Branch Wide Key Performance Indicators'],
      ['Metric', 'Value'],
      ['Total Agents Mapped', branchAgents.length],
      ['Total Borrowers Mapped', branchBorrowers.length],
      ['Total Loans Disbursed Count', branchLoans.length],
      ['Total Principal Disbursed', totalDisbursed],
      ['Total Outstanding Balance', outstandingBalance],
      ['Total Collections Received', totalCollected],
      ['Collection Recovery Rate (%)', recoveryRate.toFixed(1)],
      [],
      ['Field Agents list'],
      ['Agent ID', 'Employee ID', 'Name', 'Phone', 'Email', 'Fund Limit', 'Fund Used', 'Status'],
      ...branchAgents.map((a) => [
        a.id,
        a.employee_id,
        a.profile?.full_name || '—',
        a.profile?.phone || '—',
        a.profile?.email || '—',
        a.fund_limit,
        a.fund_used,
        a.profile?.status || '—'
      ]),
      [],
      ['Borrower Directory'],
      ['Borrower ID', 'Name', 'Mobile', 'Village', 'Status', 'Registered Date'],
      ...branchBorrowers.map((b) => [
        b.id,
        b.name,
        b.mobile,
        b.village?.village_name || '—',
        b.status,
        formatDate(b.created_at)
      ])
    ]

    const csvContent = reportRows
      .map((row) => row.map((val) => `"${String(val ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `Admin_${(adminUser.profile?.full_name ?? 'Report').replace(/\s+/g, '_')}_Profile.csv`)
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
            <h1 className="text-2xl font-bold tracking-tight">Admin Profile Dashboard</h1>
            <p className="text-sm text-muted-foreground">360° Management view of administrator performance</p>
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
              {/* Profile Avatar fallback */}
              <div className="h-20 w-20 rounded-2xl bg-gradient-to-br from-violet-600/30 to-indigo-600/30 border border-violet-500/20 flex items-center justify-center text-3xl font-extrabold text-violet-400 shadow-md">
                {adminUser.profile?.full_name ? adminUser.profile.full_name.split(' ').map((n: string) => n[0]).join('').substring(0, 2) : 'AD'}
              </div>

              {/* Demographics details */}
              <div className="text-center sm:text-left space-y-1">
                <div className="flex items-center gap-2.5 justify-center sm:justify-start">
                  <h2 className="text-xl font-bold">{adminUser.profile?.full_name || 'Administrator'}</h2>
                  <Badge variant={adminUser.profile?.status === 'ACTIVE' ? 'success' : 'destructive'}>
                    {adminUser.profile?.status}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground font-semibold">Role: Mapped Admin</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground pt-1.5 justify-center sm:justify-start">
                  <span className="flex items-center gap-1"><Mail className="h-3.5 w-3.5" /> {adminUser.profile?.email}</span>
                  <span className="flex items-center gap-1"><Phone className="h-3.5 w-3.5" /> {adminUser.profile?.phone ?? '—'}</span>
                  <span className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5" /> Joined: {formatDate(adminUser.created_at)}</span>
                </div>
              </div>
            </div>

            {/* Company assigned info box */}
            <div className="border-t md:border-t-0 md:border-l border-border/40 pt-4 md:pt-0 md:pl-6 flex flex-col justify-between w-full md:w-80">
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between font-semibold">
                  <span className="text-muted-foreground">Mapped Company</span>
                  <span className="text-foreground font-bold">{adminUser.branch?.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Company Code</span>
                  <span className="text-foreground font-mono">{adminUser.branch?.code}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Company City / State</span>
                  <span className="text-foreground">{adminUser.branch?.city || '—'}, {adminUser.branch?.state || '—'}</span>
                </div>
                <div className="flex justify-between items-center pt-1">
                  <span className="text-muted-foreground">Company Status</span>
                  <Badge variant={adminUser.branch?.status === 'ACTIVE' ? 'success' : 'secondary'}>
                    {adminUser.branch?.status}
                  </Badge>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main tabbed panel */}
      <Tabs defaultValue="overview" className="space-y-6">
        <TabsList className="bg-card/40 border border-border/50 p-1 rounded-xl w-full justify-start overflow-x-auto h-auto flex flex-wrap gap-1 no-print">
          <TabsTrigger value="overview" className="rounded-lg text-xs py-2 px-3">Performance KPIs</TabsTrigger>
          <TabsTrigger value="agents" className="rounded-lg text-xs py-2 px-3">Agents ({branchAgents.length})</TabsTrigger>
          <TabsTrigger value="borrowers" className="rounded-lg text-xs py-2 px-3">Borrowers Directory ({branchBorrowers.length})</TabsTrigger>
          <TabsTrigger value="villages" className="rounded-lg text-xs py-2 px-3">Villages ({branchVillages.length})</TabsTrigger>
          <TabsTrigger value="audits" className="rounded-lg text-xs py-2 px-3">Audit logs ({adminAudits.length})</TabsTrigger>
          <TabsTrigger value="logins" className="rounded-lg text-xs py-2 px-3">Login Activity ({loginActivity.length})</TabsTrigger>
        </TabsList>

        {/* Tab 1: Overview and KPIs */}
        <TabsContent value="overview" className="space-y-6 tabs-content-active">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border border-border/50 bg-card/20 text-center p-4">
              <span className="text-[10px] text-muted-foreground font-semibold uppercase">Total Agents</span>
              <p className="text-3xl font-extrabold mt-2 text-foreground">{branchAgents.length}</p>
            </Card>
            <Card className="border border-border/50 bg-card/20 text-center p-4">
              <span className="text-[10px] text-muted-foreground font-semibold uppercase">Disbursed Volume</span>
              <p className="text-2xl font-extrabold mt-2 text-violet-400">{formatCurrency(totalDisbursed)}</p>
            </Card>
            <Card className="border border-border/50 bg-card/20 text-center p-4">
              <span className="text-[10px] text-muted-foreground font-semibold uppercase">Outstanding Portfolio</span>
              <p className="text-2xl font-extrabold mt-2 text-rose-400">{formatCurrency(outstandingBalance)}</p>
            </Card>
            <Card className="border border-border/50 bg-card/20 text-center p-4">
              <span className="text-[10px] text-muted-foreground font-semibold uppercase">Recovery success rate</span>
              <p className="text-3xl font-extrabold mt-2 text-emerald-400">{recoveryRate.toFixed(1)}%</p>
            </Card>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* statistics box */}
            <Card className="border border-border/50 bg-card/30 md:col-span-2">
              <CardHeader className="py-4 border-b border-border/30">
                <CardTitle className="text-sm font-bold flex items-center gap-1.5 text-violet-400">
                  <TrendingUp className="h-4 w-4" /> Mapped Company Statistical Summary
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 grid grid-cols-2 gap-4 text-xs">
                <div className="border border-border/20 rounded-xl p-3 bg-muted/10">
                  <span className="text-muted-foreground font-semibold uppercase text-[9px]">Registered Borrowers</span>
                  <p className="text-lg font-bold mt-0.5">{branchBorrowers.length} Borrowers</p>
                </div>
                <div className="border border-border/20 rounded-xl p-3 bg-muted/10">
                  <span className="text-muted-foreground font-semibold uppercase text-[9px]">Loan Accounts Disbursed</span>
                  <p className="text-lg font-bold mt-0.5">{branchLoans.length} Loans</p>
                </div>
                <div className="border border-border/20 rounded-xl p-3 bg-muted/10">
                  <span className="text-muted-foreground font-semibold uppercase text-[9px]">Active Repaying Loans</span>
                  <p className="text-lg font-bold mt-0.5 text-emerald-400">{branchLoans.filter(l => l.status === 'ACTIVE').length} Accounts</p>
                </div>
                <div className="border border-border/20 rounded-xl p-3 bg-muted/10">
                  <span className="text-muted-foreground font-semibold uppercase text-[9px]">Defaulted Loans</span>
                  <p className="text-lg font-bold mt-0.5 text-rose-500">{branchLoans.filter(l => l.status === 'DEFAULTED').length} Accounts</p>
                </div>
                <div className="border border-border/20 rounded-xl p-3 bg-muted/10 col-span-2">
                  <span className="text-muted-foreground font-semibold uppercase text-[9px]">Total Collections Logged</span>
                  <p className="text-lg font-extrabold mt-0.5 text-violet-400">{formatCurrency(totalCollected)}</p>
                </div>
              </CardContent>
            </Card>

            {/* Branch details */}
            <Card className="border border-border/50 bg-card/30">
              <CardHeader className="py-4 border-b border-border/30">
                <CardTitle className="text-sm font-bold flex items-center gap-1.5 text-violet-400">
                  <Building className="h-4 w-4" /> Mapped Company Address details
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-3.5 text-xs">
                <div>
                  <span className="text-muted-foreground font-semibold block">Office Address</span>
                  <span className="font-medium text-foreground">{adminUser.branch?.address || '—'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground font-semibold block">City / Pincode</span>
                  <span className="font-medium text-foreground">{adminUser.branch?.city || '—'} - {adminUser.branch?.pincode || '—'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground font-semibold block">State</span>
                  <span className="font-medium text-foreground">{adminUser.branch?.state || '—'}</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tab 2: Agents */}
        <TabsContent value="agents" className="space-y-4 tabs-content-active">
          <Card className="border border-border/50 bg-card/30">
            <CardContent className="pt-6 space-y-4">
              <div className="flex gap-4 items-center justify-between no-print">
                <div className="relative w-full sm:w-80">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search agents by employee ID or name..."
                    className="pl-9"
                    value={agentSearch}
                    onChange={(e) => setAgentSearch(e.target.value)}
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/50 text-left text-muted-foreground font-semibold">
                      <th className="pb-3">Employee ID</th>
                      <th className="pb-3">Name</th>
                      <th className="pb-3">Email</th>
                      <th className="pb-3">Phone</th>
                      <th className="pb-3">Fund Limit</th>
                      <th className="pb-3">Fund Used</th>
                      <th className="pb-3">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {branchAgents
                      .filter((a) => {
                        const nameMatches = (a.profile?.full_name || '').toLowerCase().includes(agentSearch.toLowerCase())
                        const idMatches = (a.employee_id || '').toLowerCase().includes(agentSearch.toLowerCase())
                        return nameMatches || idMatches
                      })
                      .map((a) => (
                        <tr key={a.id} className="border-b border-border/30 last:border-0">
                          <td className="py-3 font-mono text-xs">{a.employee_id}</td>
                          <td className="py-3 font-semibold text-foreground">{a.profile?.full_name || '—'}</td>
                          <td className="py-3">{a.profile?.email}</td>
                          <td className="py-3">{a.profile?.phone ?? '—'}</td>
                          <td className="py-3 font-medium">{formatCurrency(Number(a.fund_limit))}</td>
                          <td className="py-3 font-medium text-amber-500">{formatCurrency(Number(a.fund_used))}</td>
                          <td className="py-3">
                            <Badge variant={a.profile?.status === 'ACTIVE' ? 'success' : 'destructive'}>
                              {a.profile?.status}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    {branchAgents.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-muted-foreground">
                          No field agents mapped to this company.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Borrowers */}
        <TabsContent value="borrowers" className="space-y-4 tabs-content-active">
          <Card className="border border-border/50 bg-card/30">
            <CardContent className="pt-6 space-y-4">
              <div className="flex flex-col sm:flex-row gap-4 items-center justify-between no-print">
                <div className="relative w-full sm:w-80">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search borrowers by name..."
                    className="pl-9"
                    value={borrowerSearch}
                    onChange={(e) => setBorrowerSearch(e.target.value)}
                  />
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <Filter className="h-4 w-4 text-muted-foreground" />
                  <Select value={borrowerStatusFilter} onValueChange={setBorrowerStatusFilter}>
                    <SelectTrigger className="w-full sm:w-40">
                      <SelectValue placeholder="All Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Borrowers</SelectItem>
                      <SelectItem value="ACTIVE">Active</SelectItem>
                      <SelectItem value="INACTIVE">Inactive</SelectItem>
                      <SelectItem value="SUSPENDED">Suspended</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/50 text-left text-muted-foreground font-semibold">
                      <th className="pb-3">Name</th>
                      <th className="pb-3">Mobile</th>
                      <th className="pb-3">Village Area</th>
                      <th className="pb-3">Status</th>
                      <th className="pb-3">Date Registered</th>
                    </tr>
                  </thead>
                  <tbody>
                    {branchBorrowers
                      .filter((b) => {
                        const nameMatches = b.name.toLowerCase().includes(borrowerSearch.toLowerCase())
                        const statusMatches = borrowerStatusFilter === 'all' || b.status === borrowerStatusFilter
                        return nameMatches && statusMatches
                      })
                      .map((b) => (
                        <tr key={b.id} className="border-b border-border/30 last:border-0">
                          <td className="py-3 font-semibold text-foreground">{b.name}</td>
                          <td className="py-3">{b.mobile}</td>
                          <td className="py-3">{b.village?.village_name ?? '—'}</td>
                          <td className="py-3">
                            <Badge variant={b.status === 'ACTIVE' ? 'success' : 'destructive'}>
                              {b.status}
                            </Badge>
                          </td>
                          <td className="py-3 text-muted-foreground">{formatDate(b.created_at)}</td>
                        </tr>
                      ))}
                    {branchBorrowers.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-muted-foreground">
                           No borrowers registered in this company.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: Villages */}
        <TabsContent value="villages" className="space-y-4 tabs-content-active">
          <Card className="border border-border/50 bg-card/30">
            <CardHeader className="py-4 border-b border-border/30">
              <CardTitle className="text-sm font-bold flex items-center gap-1.5 text-violet-400">
                <MapPin className="h-4 w-4" /> Village Territories Breakdown
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/50 text-left text-muted-foreground font-semibold">
                      <th className="pb-3">Village Name</th>
                      <th className="pb-3">Mandal</th>
                      <th className="pb-3">District</th>
                      <th className="pb-3">Registered Borrowers</th>
                      <th className="pb-3">Loan accounts</th>
                      <th className="pb-3">Collections Cumulative</th>
                    </tr>
                  </thead>
                  <tbody>
                    {villageStats.map((v) => (
                      <tr key={v.id} className="border-b border-border/30 last:border-0">
                        <td className="py-3 font-semibold text-foreground">{v.village_name}</td>
                        <td className="py-3 text-muted-foreground">{v.mandal ?? '—'}</td>
                        <td className="py-3 text-muted-foreground">{v.district ?? '—'}</td>
                        <td className="py-3 font-medium">{v.borrowerCount} Borrowers</td>
                        <td className="py-3">{v.loansCount} Loans</td>
                        <td className="py-3 text-emerald-400 font-bold">{formatCurrency(v.collectionsSum)}</td>
                      </tr>
                    ))}
                    {villageStats.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-muted-foreground">
                           No village areas mapped to this company.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 5: Audit logs */}
        <TabsContent value="audits" className="space-y-4 tabs-content-active">
          <Card className="border border-border/50 bg-card/30">
            <CardHeader className="py-4 border-b border-border/30">
              <CardTitle className="text-sm font-bold flex items-center gap-1.5 text-violet-400">
                <Activity className="h-4 w-4" /> Audit log interactions
              </CardTitle>
              <CardDescription>Administrative changes recorded by this administrator</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border/50 text-left text-muted-foreground font-semibold">
                      <th className="pb-2">Action</th>
                      <th className="pb-2">Target Table</th>
                      <th className="pb-2">Details / Notes</th>
                      <th className="pb-2">Executed On</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminAudits.map((log) => (
                      <tr key={log.id} className="border-b border-border/20 last:border-0">
                        <td className="py-2.5 font-bold text-foreground">{log.action.replace(/_/g, ' ')}</td>
                        <td className="py-2.5 font-mono text-muted-foreground">{log.entity_type || '—'}</td>
                        <td className="py-2.5 max-w-xs truncate text-muted-foreground">
                          {JSON.stringify(log.details ?? {})}
                        </td>
                        <td className="py-2.5 text-muted-foreground">{formatDate(log.created_at)}</td>
                      </tr>
                    ))}
                    {adminAudits.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-muted-foreground">
                          No audits logged for this admin profile.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 6: Login Activity */}
        <TabsContent value="logins" className="space-y-4 tabs-content-active">
          <Card className="border border-border/50 bg-card/30">
            <CardHeader className="py-4 border-b border-border/30">
              <CardTitle className="text-sm font-bold flex items-center gap-1.5 text-violet-400">
                <Lock className="h-4 w-4" /> Authentications & Logins History
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/50 text-left text-muted-foreground font-semibold">
                      <th className="pb-3">Action Description</th>
                      <th className="pb-3">IP Address / Performer Mapped</th>
                      <th className="pb-3">Login Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loginActivity.map((log) => (
                      <tr key={log.id} className="border-b border-border/30 last:border-0">
                        <td className="py-3 font-semibold text-emerald-400">Successful Account Login</td>
                        <td className="py-3 text-muted-foreground font-mono text-xs">
                          Performer: {(log.details as any)?.performer?.name || 'Administrator'}
                        </td>
                        <td className="py-3 text-muted-foreground">{formatDate(log.created_at)}</td>
                      </tr>
                    ))}
                    {loginActivity.length === 0 && (
                      <tr>
                        <td colSpan={3} className="py-8 text-center text-muted-foreground">
                          No login records captured in audits.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
