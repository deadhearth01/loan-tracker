import { supabase } from '@/lib/supabase'
import type { DashboardStats } from '@/types/database'

export async function getDailyCollections(selectedDate: string, agentId?: string, branchId?: string) {
  let query = supabase
    .from('emi_collections')
    .select('id, amount, agent_id, branch_id, payment_date, loan_id, loans(borrower_id)')
    .eq('payment_date', selectedDate)

  if (agentId) query = query.eq('agent_id', agentId)
  if (branchId) query = query.eq('branch_id', branchId)

  const { data, error } = await query

  if (error) {
    console.error('Error in getDailyCollections:', error)
    throw error
  }

  const total = data?.reduce((sum, c) => sum + Number(c.amount), 0) ?? 0
  const count = data?.length ?? 0

  console.log('[getDailyCollections Debug] Info:', {
    selectedDate,
    recordsFound: count,
    totalCollectionAmount: total,
    agentId,
    branchId
  })

  return {
    data: data ?? [],
    total,
    count
  }
}

export async function fetchSuperAdminStats(): Promise<DashboardStats> {
  const today = new Date().toISOString().split('T')[0]
  const startOfToday = today + 'T00:00:00.000Z'
  const sevenDaysAgoDate = new Date()
  sevenDaysAgoDate.setDate(sevenDaysAgoDate.getDate() - 6)
  const sevenDaysAgo = sevenDaysAgoDate.toISOString().split('T')[0]

  const [
    branches,
    admins,
    agents,
    borrowers,
    loans,
    activeLoans,
    collections,
    pendingApps,
    overdueEmis,
    todayCollDetails,
    weeklyCollDetails,
    loansApprovedTodayData,
    weeklyLoanApprovalsData,
    newCustomersAddedTodayCount,
    weeklyNewCustomersCount,
    weeklyEmis,
  ] = await Promise.all([
    supabase.from('branches').select('id', { count: 'exact', head: true }),
    supabase.from('admins').select('id', { count: 'exact', head: true }),
    supabase.from('agents').select('id', { count: 'exact', head: true }),
    supabase.from('borrowers').select('id', { count: 'exact', head: true }),
    supabase.from('loans').select('id', { count: 'exact', head: true }),
    supabase.from('loans').select('id', { count: 'exact', head: true }).eq('status', 'ACTIVE'),
    supabase.from('emi_collections').select('amount'),
    supabase.from('loan_applications').select('id', { count: 'exact', head: true }).in('status', ['PENDING', 'PENDING_APPROVAL']),
    supabase.from('emi_schedule').select('id', { count: 'exact', head: true }).eq('status', 'OVERDUE'),
    getDailyCollections(today),
    supabase.from('emi_collections').select('amount').gte('payment_date', sevenDaysAgo),
    supabase.from('loans').select('id').eq('status', 'ACTIVE').eq('start_date', today),
    supabase.from('loans').select('id').eq('status', 'ACTIVE').gte('start_date', sevenDaysAgo),
    supabase.from('borrowers').select('id', { count: 'exact', head: true }).gte('created_at', startOfToday),
    supabase.from('borrowers').select('id', { count: 'exact', head: true }).gte('created_at', sevenDaysAgo + 'T00:00:00.000Z'),
    supabase.from('emi_schedule').select('emi_amount, paid_amount').gte('due_date', sevenDaysAgo).lte('due_date', today),
  ])

  const totalCollections = collections.data?.reduce((sum, c) => sum + Number(c.amount), 0) ?? 0

  const { data: loanTotals } = await supabase.from('loans').select('total_amount, amount_paid, outstanding_balance')
  const totalLoanAmount = loanTotals?.reduce((sum, l) => sum + Number(l.total_amount), 0) ?? 0
  const outstandingAmount = loanTotals?.reduce((sum, l) => sum + Number(l.outstanding_balance), 0) ?? 0
  const recoveryRate = totalLoanAmount > 0 ? (totalCollections / totalLoanAmount) * 100 : 0

  const todayCollections = todayCollDetails.total
  const uniqueBorrowersToday = new Set(
    todayCollDetails.data
      ?.map((c: any) => c.loans?.borrower_id)
      .filter(Boolean)
  )
  const customersCollectedToday = uniqueBorrowersToday.size

  const weeklyCollections = weeklyCollDetails.data?.reduce((sum, c) => sum + Number(c.amount), 0) ?? 0
  const loansApprovedToday = loansApprovedTodayData.data?.length ?? 0
  const weeklyLoanApprovals = weeklyLoanApprovalsData.data?.length ?? 0
  const newCustomersAddedToday = newCustomersAddedTodayCount.count ?? 0
  const weeklyNewCustomers = weeklyNewCustomersCount.count ?? 0

  const weeklyDue = weeklyEmis.data?.reduce((sum, e) => sum + Number(e.emi_amount), 0) ?? 0
  const weeklyPaid = weeklyEmis.data?.reduce((sum, e) => sum + Number(e.paid_amount), 0) ?? 0
  const weeklyRecoveryRate = weeklyDue > 0 ? (weeklyPaid / weeklyDue) * 100 : 0

  return {
    totalBranches: branches.count ?? 0,
    totalAdmins: admins.count ?? 0,
    totalAgents: agents.count ?? 0,
    totalBorrowers: borrowers.count ?? 0,
    totalLoans: loans.count ?? 0,
    activeLoans: activeLoans.count ?? 0,
    totalCollections,
    outstandingAmount,
    recoveryRate: Math.round(recoveryRate * 100) / 100,
    pendingApprovals: pendingApps.count ?? 0,
    todayCollections,
    overdueCount: overdueEmis.count ?? 0,
    weeklyCollections,
    customersCollectedToday,
    loansApprovedToday,
    newCustomersAddedToday,
    weeklyLoanApprovals,
    weeklyNewCustomers,
    weeklyRecoveryRate: Math.round(weeklyRecoveryRate * 100) / 100,
  }
}

export async function fetchBranchAdminStats(branchId: string): Promise<DashboardStats> {
  const today = new Date().toISOString().split('T')[0]
  const startOfToday = today + 'T00:00:00.000Z'
  const sevenDaysAgoDate = new Date()
  sevenDaysAgoDate.setDate(sevenDaysAgoDate.getDate() - 6)
  const sevenDaysAgo = sevenDaysAgoDate.toISOString().split('T')[0]

  const [
    agents,
    borrowers,
    loans,
    activeLoans,
    collections,
    pendingApps,
    overdueEmis,
    todayCollDetails,
    weeklyCollDetails,
    loansApprovedTodayData,
    weeklyLoanApprovalsData,
    newCustomersAddedTodayCount,
    weeklyNewCustomersCount,
    weeklyEmis,
  ] = await Promise.all([
    supabase.from('agents').select('id', { count: 'exact', head: true }).eq('branch_id', branchId),
    supabase.from('borrowers').select('id', { count: 'exact', head: true }).eq('branch_id', branchId),
    supabase.from('loans').select('id', { count: 'exact', head: true }).eq('branch_id', branchId),
    supabase.from('loans').select('id', { count: 'exact', head: true }).eq('branch_id', branchId).eq('status', 'ACTIVE'),
    supabase.from('emi_collections').select('amount').eq('branch_id', branchId),
    supabase.from('loan_applications').select('id', { count: 'exact', head: true }).eq('branch_id', branchId).in('status', ['PENDING', 'PENDING_APPROVAL']),
    supabase.from('emi_schedule').select('id, loan_id, loans!inner(branch_id)', { count: 'exact', head: true }).eq('status', 'OVERDUE').eq('loans.branch_id', branchId),
    getDailyCollections(today, undefined, branchId),
    supabase.from('emi_collections').select('amount').eq('branch_id', branchId).gte('payment_date', sevenDaysAgo),
    supabase.from('loans').select('id').eq('branch_id', branchId).eq('status', 'ACTIVE').eq('start_date', today),
    supabase.from('loans').select('id').eq('branch_id', branchId).eq('status', 'ACTIVE').gte('start_date', sevenDaysAgo),
    supabase.from('borrowers').select('id', { count: 'exact', head: true }).eq('branch_id', branchId).gte('created_at', startOfToday),
    supabase.from('borrowers').select('id', { count: 'exact', head: true }).eq('branch_id', branchId).gte('created_at', sevenDaysAgo + 'T00:00:00.000Z'),
    supabase.from('emi_schedule').select('emi_amount, paid_amount, loans!inner(branch_id)').eq('loans.branch_id', branchId).gte('due_date', sevenDaysAgo).lte('due_date', today),
  ])

  const totalCollections = collections.data?.reduce((sum, c) => sum + Number(c.amount), 0) ?? 0
  const { data: loanTotals } = await supabase.from('loans').select('total_amount, outstanding_balance').eq('branch_id', branchId)
  const totalLoanAmount = loanTotals?.reduce((sum, l) => sum + Number(l.total_amount), 0) ?? 0
  const outstandingAmount = loanTotals?.reduce((sum, l) => sum + Number(l.outstanding_balance), 0) ?? 0
  const recoveryRate = totalLoanAmount > 0 ? (totalCollections / totalLoanAmount) * 100 : 0

  const todayCollections = todayCollDetails.total
  const uniqueBorrowersToday = new Set(
    todayCollDetails.data
      ?.map((c: any) => c.loans?.borrower_id)
      .filter(Boolean)
  )
  const customersCollectedToday = uniqueBorrowersToday.size

  const weeklyCollections = weeklyCollDetails.data?.reduce((sum, c) => sum + Number(c.amount), 0) ?? 0
  const loansApprovedToday = loansApprovedTodayData.data?.length ?? 0
  const weeklyLoanApprovals = weeklyLoanApprovalsData.data?.length ?? 0
  const newCustomersAddedToday = newCustomersAddedTodayCount.count ?? 0
  const weeklyNewCustomers = weeklyNewCustomersCount.count ?? 0

  const weeklyDue = weeklyEmis.data?.reduce((sum, e) => sum + Number(e.emi_amount), 0) ?? 0
  const weeklyPaid = weeklyEmis.data?.reduce((sum, e) => sum + Number(e.paid_amount), 0) ?? 0
  const weeklyRecoveryRate = weeklyDue > 0 ? (weeklyPaid / weeklyDue) * 100 : 0

  return {
    totalBranches: 1,
    totalAdmins: 0,
    totalAgents: agents.count ?? 0,
    totalBorrowers: borrowers.count ?? 0,
    totalLoans: loans.count ?? 0,
    activeLoans: activeLoans.count ?? 0,
    totalCollections,
    outstandingAmount,
    recoveryRate: Math.round(recoveryRate * 100) / 100,
    pendingApprovals: pendingApps.count ?? 0,
    todayCollections,
    overdueCount: overdueEmis.count ?? 0,
    weeklyCollections,
    customersCollectedToday,
    loansApprovedToday,
    newCustomersAddedToday,
    weeklyLoanApprovals,
    weeklyNewCustomers,
    weeklyRecoveryRate: Math.round(weeklyRecoveryRate * 100) / 100,
  }
}

export async function fetchAgentStats(agentId: string, _branchId: string): Promise<DashboardStats> {
  const today = new Date().toISOString().split('T')[0]
  const startOfToday = today + 'T00:00:00.000Z'
  const sevenDaysAgoDate = new Date()
  sevenDaysAgoDate.setDate(sevenDaysAgoDate.getDate() - 6)
  const sevenDaysAgo = sevenDaysAgoDate.toISOString().split('T')[0]

  const [borrowers, loans, activeLoans, collections, overdueEmis] = await Promise.all([
    supabase.from('borrowers').select('id', { count: 'exact', head: true }).eq('agent_id', agentId),
    supabase.from('loans').select('id', { count: 'exact', head: true }).eq('agent_id', agentId),
    supabase.from('loans').select('id', { count: 'exact', head: true }).eq('agent_id', agentId).eq('status', 'ACTIVE'),
    supabase.from('emi_collections').select('amount').eq('agent_id', agentId),
    supabase.from('emi_schedule').select('id, loan_id, loans!inner(agent_id)', { count: 'exact', head: true }).eq('status', 'OVERDUE').eq('loans.agent_id', agentId),
  ])

  const totalCollections = collections.data?.reduce((sum, c) => sum + Number(c.amount), 0) ?? 0
  const { data: loanTotals } = await supabase.from('loans').select('total_amount, outstanding_balance').eq('agent_id', agentId)
  const totalLoanAmount = loanTotals?.reduce((sum, l) => sum + Number(l.total_amount), 0) ?? 0
  const outstandingAmount = loanTotals?.reduce((sum, l) => sum + Number(l.outstanding_balance), 0) ?? 0
  const recoveryRate = totalLoanAmount > 0 ? (totalCollections / totalLoanAmount) * 100 : 0

  // Fetch agent's profile_id to query audit logs
  const { data: agentData } = await supabase.from('agents').select('profile_id').eq('id', agentId).single()
  const profileId = agentData?.profile_id

  const [
    weeklyColl,
    overdueEmisDetails,
    auditLogsToday,
    auditLogsWeekly,
    todayCollDetails,
    weeklyEmis,
  ] = await Promise.all([
    supabase.from('emi_collections').select('amount').eq('agent_id', agentId).gte('payment_date', sevenDaysAgo),
    supabase.from('emi_schedule').select('emi_amount, paid_amount, loans!inner(agent_id)').eq('loans.agent_id', agentId).eq('status', 'OVERDUE'),
    supabase.from('audit_logs').select('action, created_at').eq('user_id', profileId).gte('created_at', startOfToday),
    supabase.from('audit_logs').select('action, created_at').eq('user_id', profileId).gte('created_at', sevenDaysAgo + 'T00:00:00.000Z'),
    getDailyCollections(today, agentId),
    supabase.from('emi_schedule').select('emi_amount, paid_amount, loans!inner(agent_id)').eq('loans.agent_id', agentId).gte('due_date', sevenDaysAgo).lte('due_date', today),
  ])

  const todayCollections = todayCollDetails.total

  const weeklyCollections = weeklyColl.data?.reduce((sum, c) => sum + Number(c.amount), 0) ?? 0
  const pendingDues = overdueEmisDetails.data?.reduce((sum, e) => sum + (Number(e.emi_amount) - Number(e.paid_amount)), 0) ?? 0

  const todayVisits = auditLogsToday.data?.filter(
    (log) => log.action === 'RECOVERY_VISIT_COMPLETED' || log.action?.toLowerCase().includes('visit')
  ).length ?? 0
  const weeklyVisits = auditLogsWeekly.data?.filter(
    (log) => log.action === 'RECOVERY_VISIT_COMPLETED' || log.action?.toLowerCase().includes('visit')
  ).length ?? 0

  const todayEmiCollectionsCount = todayCollDetails.count

  const weeklyDue = weeklyEmis.data?.reduce((sum, e) => sum + Number(e.emi_amount), 0) ?? 0
  const weeklyPaid = weeklyEmis.data?.reduce((sum, e) => sum + Number(e.paid_amount), 0) ?? 0
  const weeklyRecoveryRate = weeklyDue > 0 ? (weeklyPaid / weeklyDue) * 100 : 0

  return {
    totalBranches: 0,
    totalAdmins: 0,
    totalAgents: 0,
    totalBorrowers: borrowers.count ?? 0,
    totalLoans: loans.count ?? 0,
    activeLoans: activeLoans.count ?? 0,
    totalCollections,
    outstandingAmount,
    recoveryRate: Math.round(recoveryRate * 100) / 100,
    pendingApprovals: 0,
    todayCollections,
    overdueCount: overdueEmis.count ?? 0,
    weeklyCollections,
    pendingDues,
    todayVisits,
    todayEmiCollectionsCount,
    weeklyVisits,
    weeklyRecoveryRate: Math.round(weeklyRecoveryRate * 100) / 100,
  }
}

export async function fetchDailyCollectionTrend(branchId?: string, agentId?: string) {
  const sevenDaysAgoDate = new Date()
  sevenDaysAgoDate.setDate(sevenDaysAgoDate.getDate() - 6)
  const startStr = sevenDaysAgoDate.toISOString().split('T')[0]
  
  let query = supabase
    .from('emi_collections')
    .select('amount, payment_date')
    .gte('payment_date', startStr)
    
  if (branchId) query = query.eq('branch_id', branchId)
  if (agentId) query = query.eq('agent_id', agentId)
  
  const { data } = await query
  
  const dailyTrend = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    const dStr = d.toISOString().split('T')[0]
    
    const total = data
      ?.filter(c => c.payment_date === dStr)
      .reduce((sum, c) => sum + Number(c.amount), 0) ?? 0
      
    dailyTrend.push({
      date: dStr,
      label: d.toLocaleDateString(undefined, { weekday: 'short' }),
      amount: total
    })
  }
  
  return dailyTrend
}

export async function fetchWeeklyCollectionTrend(branchId?: string, agentId?: string) {
  const current = new Date()
  const day = current.getDay()
  const diff = current.getDate() - day + (day === 0 ? -6 : 1)
  const currentMonday = new Date(current.setDate(diff))
  
  const twelveWeeksAgo = new Date(currentMonday)
  twelveWeeksAgo.setDate(twelveWeeksAgo.getDate() - 11 * 7)
  const startStr = twelveWeeksAgo.toISOString().split('T')[0]
  
  let query = supabase
    .from('emi_collections')
    .select('amount, payment_date')
    .gte('payment_date', startStr)
    
  if (branchId) query = query.eq('branch_id', branchId)
  if (agentId) query = query.eq('agent_id', agentId)
  
  const { data } = await query
  
  const weeklyTrend = []
  for (let i = 11; i >= 0; i--) {
    const monday = new Date(currentMonday)
    monday.setDate(monday.getDate() - i * 7)
    const sunday = new Date(monday)
    sunday.setDate(sunday.getDate() + 6)
    
    const mStr = monday.toISOString().split('T')[0]
    const sStr = sunday.toISOString().split('T')[0]
    
    const total = data
      ?.filter(c => c.payment_date >= mStr && c.payment_date <= sStr)
      .reduce((sum, c) => sum + Number(c.amount), 0) ?? 0
      
    weeklyTrend.push({
      label: `${monday.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
      amount: total
    })
  }
  
  return weeklyTrend
}

export async function fetchCollectionTrend(branchId?: string, days = 30) {
  const startDate = new Date()
  startDate.setDate(startDate.getDate() - days)
  const start = startDate.toISOString().split('T')[0]

  let query = supabase
    .from('emi_collections')
    .select('amount, payment_date')
    .gte('payment_date', start)
    .order('payment_date')

  if (branchId) query = query.eq('branch_id', branchId)

  const { data } = await query
  const grouped: Record<string, number> = {}

  data?.forEach((c) => {
    grouped[c.payment_date] = (grouped[c.payment_date] ?? 0) + Number(c.amount)
  })

  return Object.entries(grouped).map(([date, amount]) => ({ date, amount }))
}

export async function fetchAgentPerformance(branchId?: string) {
  let query = supabase
    .from('agents')
    .select(`
      id,
      employee_id,
      profile:profiles(full_name),
      emi_collections(amount)
    `)

  if (branchId) query = query.eq('branch_id', branchId)

  const { data } = await query

  return (data ?? []).map((agent) => ({
    name: (agent.profile as unknown as { full_name: string | null })?.full_name ?? agent.employee_id,
    collections: (agent.emi_collections as { amount: number }[])?.reduce((s, c) => s + Number(c.amount), 0) ?? 0,
  }))
}
