import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { TableSkeleton } from '@/components/ui/loading'

const statusVariant: Record<string, 'default' | 'success' | 'destructive' | 'warning'> = {
  ACTIVE: 'default',
  COMPLETED: 'success',
  DEFAULTED: 'destructive',
  CLOSED: 'warning',
}

export default function LoansPage() {
  const { data: loans, isLoading } = useQuery({
    queryKey: ['super-admin-loans'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('loans')
        .select('*, borrower:borrowers(name), branch:branches(name)')
        .order('created_at', { ascending: false })
      if (error) throw error
      return data
    },
  })

  if (isLoading) return <TableSkeleton rows={8} />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">All Loans</h1>
        <p className="text-muted-foreground">Active and completed loans across all branches</p>
      </div>
      <Card>
        <CardHeader><CardTitle>Loans ({loans?.length ?? 0})</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/50 text-left text-muted-foreground">
                  <th className="pb-3 pr-4">Borrower</th>
                  <th className="pb-3 pr-4">Principal</th>
                  <th className="pb-3 pr-4">Total</th>
                  <th className="pb-3 pr-4">EMI</th>
                  <th className="pb-3 pr-4">Outstanding</th>
                  <th className="pb-3 pr-4">Branch</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3">Start</th>
                </tr>
              </thead>
              <tbody>
                {loans?.map((loan) => (
                  <tr key={loan.id} className="border-b border-border/30">
                    <td className="py-3 pr-4 font-medium">{(loan.borrower as { name: string })?.name ?? '—'}</td>
                    <td className="py-3 pr-4">{formatCurrency(Number(loan.principal_amount))}</td>
                    <td className="py-3 pr-4">{formatCurrency(Number(loan.total_amount))}</td>
                    <td className="py-3 pr-4">{formatCurrency(Number(loan.monthly_emi))}</td>
                    <td className="py-3 pr-4">{formatCurrency(Number(loan.outstanding_balance))}</td>
                    <td className="py-3 pr-4">{(loan.branch as { name: string })?.name ?? '—'}</td>
                    <td className="py-3 pr-4">
                      <Badge variant={statusVariant[loan.status]}>{loan.status}</Badge>
                    </td>
                    <td className="py-3">{formatDate(loan.start_date)}</td>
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
