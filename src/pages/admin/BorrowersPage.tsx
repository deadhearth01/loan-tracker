import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { TableSkeleton } from '@/components/ui/loading'
import type { Borrower } from '@/types/database'

export default function AdminBorrowersPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const filterAgentId = searchParams.get('agent_id')
  const { admin } = useAuthStore()
  const branchId = admin?.branch_id

  const { data: borrowers, isLoading } = useQuery({
    queryKey: ['branch-borrowers', branchId, filterAgentId],
    queryFn: async () => {
      let query = supabase
        .from('borrowers')
        .select(`
          *,
          village:villages(village_name),
          agent:agents(employee_id, profile:profiles(full_name))
        `)
        .eq('branch_id', branchId!)

      if (filterAgentId) {
        query = query.eq('agent_id', filterAgentId)
      }

      const { data, error } = await query.order('created_at', { ascending: false })

      if (error) throw error
      return data as Borrower[]
    },
    enabled: !!branchId,
  })

  if (!branchId) {
    return <p className="text-muted-foreground">No company assigned.</p>
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Borrowers</h1>
        <p className="text-sm text-muted-foreground">All borrowers registered in your company</p>
      </div>

      <Card>
        <CardContent className="pt-6">
          {isLoading ? (
            <TableSkeleton />
          ) : !borrowers?.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No borrowers found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/50 text-left text-muted-foreground">
                    <th className="pb-3 font-medium">Name</th>
                    <th className="pb-3 font-medium">Mobile</th>
                    <th className="pb-3 font-medium">Location</th>
                    <th className="pb-3 font-medium">Agent</th>
                    <th className="pb-3 font-medium">Income</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium">Registered</th>
                  </tr>
                </thead>
                <tbody>
                  {borrowers.map((borrower) => (
                    <tr key={borrower.id} className="border-b border-border/30">
                      <td className="py-3 font-medium">
                        <button
                          type="button"
                          className="hover:underline text-violet-500 font-semibold text-left"
                          onClick={() => navigate(`/admin/borrowers/${borrower.id}`)}
                        >
                          {borrower.name}
                        </button>
                      </td>
                      <td className="py-3">{borrower.mobile}</td>
                      <td className="py-3">{borrower.village?.village_name ?? '—'}</td>
                      <td className="py-3">
                        {borrower.agent?.profile?.full_name ?? borrower.agent?.employee_id ?? '—'}
                      </td>
                      <td className="py-3">
                        {borrower.monthly_income ? formatCurrency(Number(borrower.monthly_income)) : '—'}
                      </td>
                      <td className="py-3">
                        <Badge variant={borrower.status === 'ACTIVE' ? 'success' : 'destructive'}>
                          {borrower.status}
                        </Badge>
                      </td>
                      <td className="py-3 text-muted-foreground">{formatDate(borrower.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
