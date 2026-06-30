import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { TableSkeleton } from '@/components/ui/loading'
import type { EmiCollection, PaymentMethod } from '@/types/database'

export default function AdminCollectionsPage() {
  const [searchParams] = useSearchParams()
  const filterAgentId = searchParams.get('agent_id')
  const { admin } = useAuthStore()
  const branchId = admin?.branch_id

  const { data: collections, isLoading } = useQuery({
    queryKey: ['branch-collections', branchId, filterAgentId],
    queryFn: async () => {
      let query = supabase
        .from('emi_collections')
        .select(`
          *,
          loan:loans(borrower:borrowers(name)),
          agent:agents(employee_id, profile:profiles(full_name))
        `)
        .eq('branch_id', branchId!)

      if (filterAgentId) {
        query = query.eq('agent_id', filterAgentId)
      }

      const { data, error } = await query.order('payment_date', { ascending: false })

      if (error) throw error
      return data as EmiCollection[]
    },
    enabled: !!branchId,
  })

  const totalCollected = collections?.reduce((s, c) => s + Number(c.amount), 0) ?? 0

  if (!branchId) {
    return <p className="text-muted-foreground">No company assigned.</p>
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Collections</h1>
          <p className="text-sm text-muted-foreground">EMI collections recorded in your company</p>
        </div>
        <div className="text-right">
          <p className="text-sm text-muted-foreground">Total collected</p>
          <p className="text-xl font-bold">{formatCurrency(totalCollected)}</p>
        </div>
      </div>

      <Card>
        <CardContent className="pt-6">
          {isLoading ? (
            <TableSkeleton />
          ) : !collections?.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No collections recorded.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/50 text-left text-muted-foreground">
                    <th className="pb-3 font-medium">Date</th>
                    <th className="pb-3 font-medium">Borrower</th>
                    <th className="pb-3 font-medium">Agent</th>
                    <th className="pb-3 font-medium text-right">Amount</th>
                    <th className="pb-3 font-medium">Method</th>
                    <th className="pb-3 font-medium">Receipt</th>
                  </tr>
                </thead>
                <tbody>
                  {collections.map((collection) => (
                    <tr key={collection.id} className="border-b border-border/30">
                      <td className="py-3">{formatDate(collection.payment_date)}</td>
                      <td className="py-3 font-medium">
                        {(collection.loan as { borrower?: { name: string } })?.borrower?.name ?? '—'}
                      </td>
                      <td className="py-3">
                        {collection.agent?.profile?.full_name ?? collection.agent?.employee_id ?? '—'}
                      </td>
                      <td className="py-3 text-right font-medium">
                        {formatCurrency(Number(collection.amount))}
                      </td>
                      <td className="py-3">
                        <Badge variant="outline">{collection.payment_method as PaymentMethod}</Badge>
                      </td>
                      <td className="py-3 text-muted-foreground">
                        {collection.receipt_number ?? '—'}
                      </td>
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
