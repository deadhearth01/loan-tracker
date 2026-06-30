import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { TableSkeleton } from '@/components/ui/loading'
import type { Loan, LoanStatus } from '@/types/database'

const statusVariant: Record<LoanStatus, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  ACTIVE: 'success',
  COMPLETED: 'secondary',
  DEFAULTED: 'destructive',
  CLOSED: 'secondary',
  OVERDUE: 'destructive',
}

export default function AdminLoansPage() {
  const { admin } = useAuthStore()
  const branchId = admin?.branch_id

  const { data: loans, isLoading } = useQuery({
    queryKey: ['branch-loans', branchId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('loans')
        .select(`
          *,
          borrower:borrowers(name, mobile),
          agent:agents(employee_id, profile:profiles(full_name))
        `)
        .eq('branch_id', branchId!)
        .order('created_at', { ascending: false })

      if (error) throw error
      return data as Loan[]
    },
    enabled: !!branchId,
  })

  if (!branchId) {
    return <p className="text-muted-foreground">No company assigned.</p>
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Loans</h1>
        <p className="text-sm text-muted-foreground">All loans disbursed in your company</p>
      </div>

      <Card>
        <CardContent className="pt-6">
          {isLoading ? (
            <TableSkeleton />
          ) : !loans?.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No loans found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/50 text-left text-muted-foreground">
                    <th className="pb-3 font-medium">Borrower</th>
                    <th className="pb-3 font-medium">Agent</th>
                    <th className="pb-3 font-medium text-right">Principal</th>
                    <th className="pb-3 font-medium text-right">Total</th>
                    <th className="pb-3 font-medium text-right">Paid</th>
                    <th className="pb-3 font-medium text-right">Outstanding</th>
                    <th className="pb-3 font-medium text-right">EMI</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium">Start Date</th>
                  </tr>
                </thead>
                <tbody>
                  {loans.map((loan) => (
                    <tr key={loan.id} className="border-b border-border/30">
                      <td className="py-3 font-medium">{loan.borrower?.name ?? '—'}</td>
                      <td className="py-3">
                        {loan.agent?.profile?.full_name ?? loan.agent?.employee_id ?? '—'}
                      </td>
                      <td className="py-3 text-right">{formatCurrency(Number(loan.principal_amount))}</td>
                      <td className="py-3 text-right">{formatCurrency(Number(loan.total_amount))}</td>
                      <td className="py-3 text-right">{formatCurrency(Number(loan.amount_paid))}</td>
                      <td className="py-3 text-right font-medium">
                        {formatCurrency(Number(loan.outstanding_balance))}
                      </td>
                      <td className="py-3 text-right">
                        {formatCurrency(Number(loan.installment_amount ?? loan.monthly_emi))}
                        <span className="text-[10px] text-muted-foreground block">
                          /{loan.repayment_frequency === 'DAILY' ? 'day' : loan.repayment_frequency === 'WEEKLY' ? 'wk' : 'mo'}
                        </span>
                      </td>
                      <td className="py-3">
                        <Badge variant={statusVariant[loan.status]}>{loan.status}</Badge>
                      </td>
                      <td className="py-3 text-muted-foreground">{formatDate(loan.start_date)}</td>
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
