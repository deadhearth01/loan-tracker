import { useQuery } from '@tanstack/react-query'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  TrendingUp,
  Users,
} from 'lucide-react'
import { fetchCollectionTrend, fetchSuperAdminStats } from '@/services/dashboard'
import { supabase } from '@/lib/supabase'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { DashboardSkeleton } from '@/components/ui/loading'

interface AdminPerformance {
  id: string
  name: string
  email: string
  status: string
  collections: number
  activeLoans: number
  agents: number
}

async function fetchAdminPerformance(): Promise<AdminPerformance[]> {
  const { data, error } = await supabase
    .from('admins')
    .select(`
      id,
      profile:profiles(full_name, email, status),
      branch:branches(
        id,
        emi_collections(amount),
        loans(id, status),
        agents(id)
      )
    `)
    .order('created_at', { ascending: false })

  if (error) throw error

  return (data as any[] ?? []).map((admin) => {
    const branch = admin.branch;
    const collections =
      (branch?.emi_collections as { amount: number }[])?.reduce(
        (sum, c) => sum + Number(c.amount),
        0
      ) ?? 0
    const activeLoans =
      (branch?.loans as { id: string; status: string }[])?.filter((l) => l.status === 'ACTIVE')
        .length ?? 0
    const agents = (branch?.agents as { id: string }[])?.length ?? 0

    return {
      id: admin.id,
      name: admin.profile?.full_name ?? admin.profile?.email ?? 'N/A',
      email: admin.profile?.email ?? 'N/A',
      status: admin.profile?.status ?? 'ACTIVE',
      collections,
      activeLoans,
      agents,
    }
  })
}

export default function DashboardPage() {
  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['super-admin-stats'],
    queryFn: fetchSuperAdminStats,
  })

  const { data: trend = [], isLoading: trendLoading } = useQuery({
    queryKey: ['collection-trend'],
    queryFn: () => fetchCollectionTrend(undefined, 30),
  })

  const { data: adminPerformance = [], isLoading: adminsLoading } = useQuery({
    queryKey: ['admin-performance'],
    queryFn: fetchAdminPerformance,
  })

  if (statsLoading || trendLoading || adminsLoading) {
    return <DashboardSkeleton />
  }

  const chartData = trend.map((point) => ({
    ...point,
    label: formatDate(point.date),
  }))

  return (
    <div className="space-y-6 bg-[#F8FCFF]">
      <div className="bg-white p-6 rounded-[20px] shadow-[0_4px_15px_rgba(77,168,255,0.08)] flex justify-between items-center flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#1565C0]">Super Admin Dashboard</h1>
          <p className="text-sm text-[#64748B] mt-1">Platform-wide overview and admin performance</p>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-white p-[25px] rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)]">
          <h4 className="text-[#64748B] text-xs font-bold uppercase tracking-wider">Total Admins</h4>
          <h2 className="mt-2.5 text-[28px] sm:text-[32px] font-bold text-[#0F172A]">{stats?.totalAdmins ?? 0}</h2>
          <p className="mt-2.5 text-[#94A3B8] text-xs font-semibold">Active Admins</p>
        </div>

        <div className="bg-white p-[25px] rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)]">
          <h4 className="text-[#64748B] text-xs font-bold uppercase tracking-wider">Field Agents</h4>
          <h2 className="mt-2.5 text-[28px] sm:text-[32px] font-bold text-[#0F172A]">{stats?.totalAgents ?? 0}</h2>
          <p className="mt-2.5 text-[#94A3B8] text-xs font-semibold">On-field Staff</p>
        </div>

        <div className="bg-white p-[25px] rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)]">
          <h4 className="text-[#64748B] text-xs font-bold uppercase tracking-wider">Borrowers</h4>
          <h2 className="mt-2.5 text-[28px] sm:text-[32px] font-bold text-[#0F172A]">{stats?.totalBorrowers ?? 0}</h2>
          <p className="mt-2.5 text-[#94A3B8] text-xs font-semibold">Total Borrowers</p>
        </div>

        <div className="bg-white p-[25px] rounded-[20px] border border-[#DCEEFF] shadow-[0_5px_15px_rgba(77,168,255,0.08)]">
          <h4 className="text-[#64748B] text-xs font-bold uppercase tracking-wider">Total Collections</h4>
          <h2 className="mt-2.5 text-[28px] sm:text-[32px] font-bold text-emerald-600">{formatCurrency(stats?.totalCollections ?? 0)}</h2>
          <p className="mt-2.5 text-[#94A3B8] text-xs font-semibold">Lifetime Collections</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Trend Graph */}
        <div className="bg-[#EAF4FF] p-[25px] rounded-[25px] space-y-4">
          <h2 className="text-[#1565C0] text-lg font-bold flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-[#1565C0]" /> Collection Trend
          </h2>
          <div className="bg-white p-6 rounded-[20px] border border-[#DCEEFF] shadow-sm">
            {chartData.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">
                No collection data for this period
              </p>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="collectionGradient" x1="0" y1="0" x2="0" y2="1">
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
                    tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`}
                  />
                  <Tooltip
                    formatter={(value) => formatCurrency(Number(value ?? 0))}
                    labelFormatter={(_, payload) => {
                      const date = payload?.[0]?.payload?.date as string | undefined
                      return date ? formatDate(date) : ''
                    }}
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
                    fill="url(#collectionGradient)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Admin Performance */}
        <div className="bg-[#EAF4FF] p-[25px] rounded-[25px] space-y-4">
          <h2 className="text-[#1565C0] text-lg font-bold flex items-center gap-2">
            <Users className="h-5 w-5 text-[#1565C0]" /> Admin Performance
          </h2>
          <div className="space-y-3 overflow-y-auto max-h-[320px] pr-1">
            {adminPerformance.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground bg-white rounded-[20px] border border-[#DCEEFF]">
                No admins found
              </p>
            ) : (
              adminPerformance.map((admin) => (
                <div
                  key={admin.id}
                  className="flex items-center justify-between rounded-[20px] border border-[#DCEEFF] bg-white p-4 shadow-sm"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-[#0F172A]">{admin.name}</p>
                      <Badge variant={admin.status === 'ACTIVE' ? 'success' : 'secondary'}>
                        {admin.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-[#64748B]">{admin.email}</p>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-right text-xs">
                    <div>
                      <p className="text-[10px] text-[#94A3B8] font-bold uppercase">Collections</p>
                      <p className="font-semibold text-emerald-600 mt-0.5">{formatCurrency(admin.collections)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#94A3B8] font-bold uppercase">Loans</p>
                      <p className="font-semibold text-[#0F172A] mt-0.5">{admin.activeLoans}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#94A3B8] font-bold uppercase">Agents</p>
                      <p className="font-semibold text-[#0F172A] mt-0.5">{admin.agents}</p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
