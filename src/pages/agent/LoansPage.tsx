import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { TableSkeleton } from '@/components/ui/loading'
import type { EmiSchedule, EmiStatus, Loan, LoanStatus } from '@/types/database'

const loanStatusVariant: Record<LoanStatus, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  ACTIVE: 'success',
  COMPLETED: 'secondary',
  DEFAULTED: 'destructive',
  CLOSED: 'secondary',
  OVERDUE: 'destructive',
}

const emiStatusVariant: Record<EmiStatus, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  PENDING: 'warning',
  PAID: 'success',
  OVERDUE: 'destructive',
  PARTIAL: 'secondary',
}

export default function AgentLoansPage() {
  const { agent } = useAuthStore()
  const [expandedLoanId, setExpandedLoanId] = useState<string | null>(null)

  const { data: loans, isLoading } = useQuery({
    queryKey: ['agent-loans', agent?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('loans')
        .select('*, borrower:borrowers(name, mobile)')
        .eq('agent_id', agent!.id)
        .order('created_at', { ascending: false })

      if (error) throw error
      return data as Loan[]
    },
    enabled: !!agent?.id,
  })

  const { data: schedules } = useQuery({
    queryKey: ['loan-schedules', expandedLoanId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('emi_schedule')
        .select('*')
        .eq('loan_id', expandedLoanId!)
        .order('installment_number')

      if (error) throw error
      return data as EmiSchedule[]
    },
    enabled: !!expandedLoanId,
  })

  if (!agent) {
    return <p className="text-muted-foreground">Agent profile not found.</p>
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Loans</h1>
        <p className="text-sm text-muted-foreground">Your assigned loans and EMI schedules</p>
      </div>

      <Card>
        <CardContent className="pt-6">
          {isLoading ? (
            <TableSkeleton />
          ) : !loans?.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No loans assigned.</p>
          ) : (
            <div className="space-y-3">
              {loans.map((loan) => {
                const isExpanded = expandedLoanId === loan.id

                return (
                  <div key={loan.id} className="rounded-xl border border-border/50">
                    <div className="flex flex-wrap items-center justify-between gap-4 p-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold">{loan.borrower?.name ?? '—'}</p>
                          <Badge variant={loanStatusVariant[loan.status]}>{loan.status}</Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">{loan.borrower?.mobile}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-6 text-sm">
                        <div className="text-right">
                          <p className="text-muted-foreground">Principal</p>
                          <p className="font-medium">{formatCurrency(Number(loan.principal_amount))}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-muted-foreground">Outstanding</p>
                          <p className="font-medium">{formatCurrency(Number(loan.outstanding_balance))}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-muted-foreground">
                            {loan.repayment_frequency === 'DAILY' ? 'Daily EMI' : loan.repayment_frequency === 'WEEKLY' ? 'Weekly EMI' : 'Monthly EMI'}
                          </p>
                          <p className="font-medium">{formatCurrency(Number(loan.installment_amount ?? loan.monthly_emi))}</p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setExpandedLoanId(isExpanded ? null : loan.id)}
                        >
                          {isExpanded ? (
                            <>
                              Hide Schedule <ChevronUp className="h-4 w-4" />
                            </>
                          ) : (
                            <>
                              EMI Schedule <ChevronDown className="h-4 w-4" />
                            </>
                          )}
                        </Button>
                      </div>
                    </div>

                    {isExpanded && schedules && (
                      <div className="border-t border-border/30 p-4">
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b border-border/50 text-left text-muted-foreground">
                                <th className="pb-2 font-medium">#</th>
                                <th className="pb-2 font-medium">Due Date</th>
                                <th className="pb-2 font-medium text-right">EMI</th>
                                <th className="pb-2 font-medium text-right">Paid</th>
                                <th className="pb-2 font-medium">Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {schedules.map((emi) => (
                                <tr key={emi.id} className="border-b border-border/20">
                                  <td className="py-2">{emi.installment_number}</td>
                                  <td className="py-2">{formatDate(emi.due_date)}</td>
                                  <td className="py-2 text-right">{formatCurrency(Number(emi.emi_amount))}</td>
                                  <td className="py-2 text-right">{formatCurrency(Number(emi.paid_amount))}</td>
                                  <td className="py-2">
                                    <Badge variant={emiStatusVariant[emi.status]}>{emi.status}</Badge>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
