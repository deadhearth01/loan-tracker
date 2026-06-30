import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { IndianRupee } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { uploadFile, buildStoragePath } from '@/lib/storage'
import { logAudit } from '@/lib/audit'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { TableSkeleton } from '@/components/ui/loading'
import type { EmiCollection, Loan, PaymentMethod } from '@/types/database'

const paymentMethods: PaymentMethod[] = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE']

export default function AgentCollectionsPage() {
  const { agent } = useAuthStore()
  const queryClient = useQueryClient()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [loanId, setLoanId] = useState('')
  const [amount, setAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH')
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split('T')[0])
  const [notes, setNotes] = useState('')
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [autoAllocate, setAutoAllocate] = useState(false)

  // Auto-restore draft on mount
  useEffect(() => {
    if (agent?.id) {
      const draft = localStorage.getItem(`collection_draft_agent_${agent.id}`)
      if (draft) {
        try {
          const parsed = JSON.parse(draft)
          setLoanId(parsed.loanId)
          setAmount(parsed.amount)
          setPaymentMethod(parsed.paymentMethod)
          setPaymentDate(parsed.paymentDate)
          setNotes(parsed.notes)
          setDialogOpen(true)
          toast.success('Restored incomplete collection draft!')
        } catch (err) {
          console.error('Failed to parse collection draft:', err)
        }
      }
    }
  }, [agent?.id])

  // Periodic draft auto-save
  useEffect(() => {
    if (!dialogOpen || !agent?.id) return

    const interval = setInterval(() => {
      if (loanId || amount || notes) {
        localStorage.setItem(
          `collection_draft_agent_${agent.id}`,
          JSON.stringify({
            loanId,
            amount,
            paymentMethod,
            paymentDate,
            notes,
            savedAt: new Date().toISOString()
          })
        )
      }
    }, 3000)

    return () => clearInterval(interval)
  }, [dialogOpen, loanId, amount, paymentMethod, paymentDate, notes, agent?.id])

  // Background pause auto-save
  useEffect(() => {
    if (!dialogOpen || !agent?.id) return

    const handleAppPause = () => {
      if (loanId || amount || notes) {
        localStorage.setItem(
          `collection_draft_agent_${agent.id}`,
          JSON.stringify({
            loanId,
            amount,
            paymentMethod,
            paymentDate,
            notes,
            savedAt: new Date().toISOString()
          })
        )
      }
    }

    window.addEventListener('app-pause', handleAppPause)
    return () => window.removeEventListener('app-pause', handleAppPause)
  }, [dialogOpen, loanId, amount, paymentMethod, paymentDate, notes, agent?.id])

  const { data: activeLoans } = useQuery({
    queryKey: ['agent-active-loans', agent?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('loans')
        .select('id, monthly_emi, outstanding_balance, repayment_frequency, installment_amount, borrower:borrowers(name)')
        .eq('agent_id', agent!.id)
        .eq('status', 'ACTIVE')
        .order('created_at', { ascending: false })

      if (error) throw error
      return data as unknown as (Pick<Loan, 'id' | 'monthly_emi' | 'outstanding_balance' | 'repayment_frequency' | 'installment_amount'> & {
        borrower: { name: string }
      })[]
    },
    enabled: !!agent?.id,
  })

  const { data: collections, isLoading } = useQuery({
    queryKey: ['agent-collections', agent?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('emi_collections')
        .select('*, loan:loans(borrower:borrowers(name))')
        .eq('agent_id', agent!.id)
        .order('payment_date', { ascending: false })

      if (error) throw error
      return data as EmiCollection[]
    },
    enabled: !!agent?.id,
  })

  const collectMutation = useMutation({
    mutationFn: async () => {
      let proofUrl: string | null = null

      if (proofFile) {
        proofUrl = await uploadFile(
          'payment-proofs',
          buildStoragePath(`collections/${loanId}`, proofFile.name),
          proofFile
        )
      }

      const { data: collectionId, error } = await supabase.rpc('record_emi_collection', {
        p_loan_id: loanId,
        p_agent_id: agent!.id,
        p_branch_id: agent!.branch_id,
        p_amount: Number(amount),
        p_payment_method: paymentMethod,
        p_proof_url: proofUrl,
        p_notes: notes || null,
        p_payment_date: paymentDate,
        p_auto_allocate: autoAllocate,
      })

      if (error) throw error

      await logAudit('RECORD_EMI_COLLECTION', 'emi_collections', collectionId, {
        loan_id: loanId,
        amount: Number(amount),
        payment_method: paymentMethod,
      })

      return collectionId
    },
    onSuccess: () => {
      toast.success('EMI collection recorded')
      setDialogOpen(false)
      resetForm()
      queryClient.invalidateQueries({ queryKey: ['agent-collections'] })
      queryClient.invalidateQueries({ queryKey: ['agent-active-loans'] })
      queryClient.invalidateQueries({ queryKey: ['agent-stats'] })
    },
    onError: (err: Error) => {
      console.error('EMI Collection Error', err)
      toast.error(err.message)
    },
  })

  function resetForm() {
    setLoanId('')
    setAmount('')
    setPaymentMethod('CASH')
    setPaymentDate(new Date().toISOString().split('T')[0])
    setNotes('')
    setProofFile(null)
    setAutoAllocate(false)
    if (agent?.id) {
      localStorage.removeItem(`collection_draft_agent_${agent.id}`)
    }
  }

  function selectLoan(id: string) {
    setLoanId(id)
    const loan = activeLoans?.find((l) => l.id === id)
    if (loan) setAmount(String(loan.installment_amount ?? loan.monthly_emi))
  }

  if (!agent) {
    return <p className="text-muted-foreground">Agent profile not found.</p>
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Collections</h1>
          <p className="text-sm text-muted-foreground">Record EMI payments from borrowers</p>
        </div>
        <Button onClick={() => setDialogOpen(true)}>
          <IndianRupee className="h-4 w-4" />
          Collect EMI
        </Button>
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
                    <th className="pb-3 font-medium text-right">Amount</th>
                    <th className="pb-3 font-medium">Method</th>
                    <th className="pb-3 font-medium">Receipt</th>
                    <th className="pb-3 font-medium">Proof</th>
                  </tr>
                </thead>
                <tbody>
                  {collections.map((collection) => (
                    <tr key={collection.id} className="border-b border-border/30">
                      <td className="py-3">{formatDate(collection.payment_date)}</td>
                      <td className="py-3 font-medium">
                        {(collection.loan as { borrower?: { name: string } })?.borrower?.name ?? '—'}
                      </td>
                      <td className="py-3 text-right font-medium">
                        {formatCurrency(Number(collection.amount))}
                      </td>
                      <td className="py-3">
                        <Badge variant="outline">{collection.payment_method}</Badge>
                      </td>
                      <td className="py-3 text-muted-foreground">{collection.receipt_number ?? '—'}</td>
                      <td className="py-3">
                        {collection.proof_url ? (
                          <a
                            href={collection.proof_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary hover:underline"
                          >
                            View
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Collect EMI</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Loan / Borrower</Label>
              <Select value={loanId} onValueChange={selectLoan}>
                <SelectTrigger>
                  <SelectValue placeholder="Select active loan" />
                </SelectTrigger>
                <SelectContent>
                  {activeLoans?.map((loan) => (
                    <SelectItem key={loan.id} value={loan.id}>
                      {loan.borrower?.name} — Outstanding:{' '}
                      {formatCurrency(Number(loan.outstanding_balance))} (
                      {loan.repayment_frequency === 'DAILY' ? 'Daily' : loan.repayment_frequency === 'WEEKLY' ? 'Weekly' : 'Monthly'} EMI:{' '}
                      {formatCurrency(Number(loan.installment_amount ?? loan.monthly_emi))})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {loanId && (
              <div className="p-3 bg-muted/40 rounded-xl text-xs space-y-1.5 border border-border/50">
                <p className="font-semibold text-primary">Loan Repayment Settings:</p>
                <p>
                  <span className="text-muted-foreground font-medium">Collection Frequency:</span>{' '}
                  <span className="font-bold">
                    {(() => {
                      const loan = activeLoans?.find((l) => l.id === loanId)
                      if (loan?.repayment_frequency === 'DAILY') return 'Collect Daily'
                      if (loan?.repayment_frequency === 'WEEKLY') return 'Collect Weekly'
                      return 'Collect Monthly'
                    })()}
                  </span>
                </p>
                <p>
                  <span className="text-muted-foreground font-medium">Expected EMI Amount:</span>{' '}
                  <span className="font-bold">
                    {(() => {
                      const loan = activeLoans?.find((l) => l.id === loanId)
                      return formatCurrency(Number(loan?.installment_amount ?? loan?.monthly_emi ?? 0))
                    })()}
                  </span>
                </p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="amount">Amount</Label>
                <Input
                  id="amount"
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="payment_date">Payment Date</Label>
                <Input
                  id="payment_date"
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Payment Method</Label>
              <Select value={paymentMethod} onValueChange={(v) => setPaymentMethod(v as PaymentMethod)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {paymentMethods.map((method) => (
                    <SelectItem key={method} value={method}>
                      {method.replace('_', ' ')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="proof">Payment Proof (optional)</Label>
              <Input
                id="proof"
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="notes">Notes</Label>
              <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
            </div>
            <div className="flex items-center space-x-2 py-1.5">
              <input
                type="checkbox"
                id="auto_allocate"
                checked={autoAllocate}
                onChange={(e) => setAutoAllocate(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
              />
              <Label htmlFor="auto_allocate" className="cursor-pointer text-sm font-medium">
                Auto Allocate (Sequential allocation to oldest due EMIs)
              </Label>
            </div>
            <Button
              className="w-full"
              onClick={() => collectMutation.mutate()}
              disabled={!loanId || !amount || collectMutation.isPending}
            >
              Record Collection
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
