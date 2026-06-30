import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { TableSkeleton } from '@/components/ui/loading'

export default function FundsPage() {
  const { data: allocations, isLoading } = useQuery({
    queryKey: ['super-admin-funds'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('fund_allocations')
        .select('*, agent:agents(employee_id, profile:profiles(full_name)), branch:branches(name), allocator:profiles!fund_allocations_allocated_by_fkey(full_name)')
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
  })

  const total = allocations?.reduce((s, a) => s + Number(a.amount), 0) ?? 0

  if (isLoading) return <TableSkeleton rows={8} />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Fund Allocations</h1>
        <p className="text-muted-foreground">All fund allocations across branches — Total: {formatCurrency(total)}</p>
      </div>
      <Card>
        <CardHeader><CardTitle>Allocation History</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/50 text-left text-muted-foreground">
                  <th className="pb-3 pr-4">Agent</th>
                  <th className="pb-3 pr-4">Branch</th>
                  <th className="pb-3 pr-4">Amount</th>
                  <th className="pb-3 pr-4">Allocated By</th>
                  <th className="pb-3 pr-4">Notes</th>
                  <th className="pb-3">Date</th>
                </tr>
              </thead>
              <tbody>
                {allocations?.map((a) => (
                  <tr key={a.id} className="border-b border-border/30">
                    <td className="py-3 pr-4">{(a.agent as { profile: { full_name: string } })?.profile?.full_name ?? '—'}</td>
                    <td className="py-3 pr-4">{(a.branch as { name: string })?.name ?? '—'}</td>
                    <td className="py-3 pr-4 font-medium">{formatCurrency(Number(a.amount))}</td>
                    <td className="py-3 pr-4">{(a.allocator as { full_name: string })?.full_name ?? '—'}</td>
                    <td className="py-3 pr-4">{a.notes ?? '—'}</td>
                    <td className="py-3">{formatDate(a.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
