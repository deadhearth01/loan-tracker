import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { TableSkeleton } from '@/components/ui/loading'

export default function BorrowersPage() {
  const { data: borrowers, isLoading } = useQuery({
    queryKey: ['super-admin-borrowers'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('borrowers')
        .select('*, village:villages(village_name), agent:agents(employee_id, profile:profiles(full_name)), branch:branches(name)')
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
  })

  if (isLoading) return <TableSkeleton rows={8} />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">All Borrowers</h1>
        <p className="text-muted-foreground">View borrowers across all branches</p>
      </div>
      <Card>
        <CardHeader><CardTitle>Borrowers ({borrowers?.length ?? 0})</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/50 text-left text-muted-foreground">
                  <th className="pb-3 pr-4">Name</th>
                  <th className="pb-3 pr-4">Mobile</th>
                  <th className="pb-3 pr-4">Village</th>
                  <th className="pb-3 pr-4">Agent</th>
                  <th className="pb-3 pr-4">Branch</th>
                  <th className="pb-3 pr-4">Income</th>
                  <th className="pb-3">Joined</th>
                </tr>
              </thead>
              <tbody>
                {borrowers?.map((b) => (
                  <tr key={b.id} className="border-b border-border/30">
                    <td className="py-3 pr-4 font-medium">{b.name}</td>
                    <td className="py-3 pr-4">{b.mobile}</td>
                    <td className="py-3 pr-4">{(b.village as { village_name: string })?.village_name ?? '—'}</td>
                    <td className="py-3 pr-4">{(b.agent as { profile: { full_name: string } })?.profile?.full_name ?? '—'}</td>
                    <td className="py-3 pr-4">{(b.branch as { name: string })?.name ?? '—'}</td>
                    <td className="py-3 pr-4">{b.monthly_income ? formatCurrency(Number(b.monthly_income)) : '—'}</td>
                    <td className="py-3">{formatDate(b.created_at)}</td>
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
