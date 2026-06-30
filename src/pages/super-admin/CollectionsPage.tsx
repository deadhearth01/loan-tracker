import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { StatCard } from '@/components/dashboard/StatCard'
import { TableSkeleton } from '@/components/ui/loading'
import { IndianRupee } from 'lucide-react'

export default function CollectionsPage() {
  const { data: collections, isLoading } = useQuery({
    queryKey: ['super-admin-collections'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('emi_collections')
        .select('*, loan:loans(borrower:borrowers(name)), branch:branches(name)')
        .order('payment_date', { ascending: false })
        .limit(100)
      if (error) throw error
      return data
    },
  })

  const total = collections?.reduce((s, c) => s + Number(c.amount), 0) ?? 0

  if (isLoading) return <TableSkeleton rows={8} />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">All Collections</h1>
        <p className="text-muted-foreground">EMI collections across all branches</p>
      </div>
      <StatCard title="Total Collections" value={total} icon={IndianRupee} isCurrency />
      <Card>
        <CardHeader><CardTitle>Recent Collections</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/50 text-left text-muted-foreground">
                  <th className="pb-3 pr-4">Receipt</th>
                  <th className="pb-3 pr-4">Borrower</th>
                  <th className="pb-3 pr-4">Amount</th>
                  <th className="pb-3 pr-4">Method</th>
                  <th className="pb-3 pr-4">Branch</th>
                  <th className="pb-3">Date</th>
                </tr>
              </thead>
              <tbody>
                {collections?.map((c) => (
                  <tr key={c.id} className="border-b border-border/30">
                    <td className="py-3 pr-4 font-mono text-xs">{c.receipt_number ?? '—'}</td>
                    <td className="py-3 pr-4">{(c.loan as { borrower: { name: string } })?.borrower?.name ?? '—'}</td>
                    <td className="py-3 pr-4 font-medium">{formatCurrency(Number(c.amount))}</td>
                    <td className="py-3 pr-4">{c.payment_method}</td>
                    <td className="py-3 pr-4">{(c.branch as { name: string })?.name ?? '—'}</td>
                    <td className="py-3">{formatDate(c.payment_date)}</td>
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
