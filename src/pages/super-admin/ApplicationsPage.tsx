import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { TableSkeleton } from '@/components/ui/loading'

const statusVariant: Record<string, 'warning' | 'success' | 'destructive' | 'secondary'> = {
  PENDING: 'warning',
  PENDING_APPROVAL: 'warning',
  CORRECTION_REQUIRED: 'warning',
  APPROVED: 'success',
  REJECTED: 'destructive',
}

export default function ApplicationsPage() {
  const { data: apps, isLoading } = useQuery({
    queryKey: ['super-admin-applications'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('loan_applications')
        .select('*, borrower:borrowers(name, mobile), branch:branches(name)')
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
  })

  if (isLoading) return <TableSkeleton rows={8} />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Loan Applications</h1>
        <p className="text-muted-foreground">All loan applications across branches</p>
      </div>
      <Card>
        <CardHeader><CardTitle>Applications ({apps?.length ?? 0})</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/50 text-left text-muted-foreground">
                  <th className="pb-3 pr-4">Borrower</th>
                  <th className="pb-3 pr-4">Amount</th>
                  <th className="pb-3 pr-4">Duration</th>
                  <th className="pb-3 pr-4">Branch</th>
                  <th className="pb-3 pr-4">Purpose</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3">Date</th>
                </tr>
              </thead>
              <tbody>
                {apps?.map((app) => (
                  <tr key={app.id} className="border-b border-border/30">
                    <td className="py-3 pr-4 font-medium">{(app.borrower as { name: string })?.name ?? '—'}</td>
                    <td className="py-3 pr-4">{formatCurrency(Number(app.loan_amount))}</td>
                    <td className="py-3 pr-4">{app.duration_value ? `${app.duration_value} ${app.duration_unit?.toLowerCase()}` : `${app.duration_months} months`}</td>
                    <td className="py-3 pr-4">{(app.branch as { name: string })?.name ?? '—'}</td>
                    <td className="py-3 pr-4">{app.purpose ?? '—'}</td>
                    <td className="py-3 pr-4">
                      <Badge variant={statusVariant[app.status] || 'secondary'}>
                        {app.status === 'PENDING_APPROVAL'
                          ? 'PENDING'
                          : app.status === 'CORRECTION_REQUIRED'
                          ? 'CORRECTION REQUIRED'
                          : app.status}
                      </Badge>
                    </td>
                    <td className="py-3">{formatDate(app.created_at)}</td>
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
