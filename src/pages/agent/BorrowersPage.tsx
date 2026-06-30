import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Pencil, Eye, Coins, Phone, MapPin, CreditCard, Wallet, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { uploadFile, buildStoragePath } from '@/lib/storage'
import { logAudit } from '@/lib/audit'
import { formatCurrency, countOverdueEmis } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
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
import type { Borrower, Village } from '@/types/database'
import { NewLoanApplicationDialog } from '@/components/agent/NewLoanApplicationDialog'

interface BorrowerForm {
  name: string
  father_name: string
  mobile: string
  alternate_mobile: string
  aadhaar: string
  gender: string
  dob: string
  occupation: string
  monthly_income: string
  address: string
  village_id: string
}

const emptyForm: BorrowerForm = {
  name: '',
  father_name: '',
  mobile: '',
  alternate_mobile: '',
  aadhaar: '',
  gender: '',
  dob: '',
  occupation: '',
  monthly_income: '',
  address: '',
  village_id: '',
}

export default function AgentBorrowersPage() {
  const { agent } = useAuthStore()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingBorrower, setEditingBorrower] = useState<Borrower | null>(null)
  const [form, setForm] = useState<BorrowerForm>(emptyForm)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [aadhaarFrontFile, setAadhaarFrontFile] = useState<File | null>(null)
  const [aadhaarBackFile, setAadhaarBackFile] = useState<File | null>(null)

  // Collect EMI Dialog State
  const [collectDialogOpen, setCollectDialogOpen] = useState(false)
  const [collectingBorrower, setCollectingBorrower] = useState<any>(null)
  const [collectAmount, setCollectAmount] = useState('')
  const [collectDate, setCollectDate] = useState(new Date().toISOString().split('T')[0])
  const [collectNotes, setCollectNotes] = useState('')
  const [collectProofFile, setCollectProofFile] = useState<File | null>(null)
  const [submittingCollection, setSubmittingCollection] = useState(false)
  const [collectAutoAllocate, setCollectAutoAllocate] = useState(false)
  const [newAppOpen, setNewAppOpen] = useState(false)



  const { data: villages } = useQuery({
    queryKey: ['agent-villages-list', agent?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agent_villages')
        .select('village:villages(*)')
        .eq('agent_id', agent!.id)

      if (error) throw error
      return (data?.map((r: any) => r.village).filter((v: any) => v && v.status === 'ACTIVE') ?? []) as Village[]
    },
    enabled: !!agent?.id,
  })

  const { data: borrowers, isLoading } = useQuery({
    queryKey: ['agent-borrowers', agent?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('borrowers')
        .select(`
          *, 
          village:villages(village_name),
          loans(
            id,
            principal_amount,
            outstanding_balance,
            status,
            installment_amount,
            repayment_frequency,
            number_of_installments,
            emi_schedule(id, status)
          )
        `)
        .eq('agent_id', agent!.id)
        .order('created_at', { ascending: false })

      if (error) throw error
      return data as any[]
    },
    enabled: !!agent?.id,
  })

  const saveMutation = useMutation({
    mutationFn: async () => {
      let photoUrl = editingBorrower?.photo_url ?? null
      let aadhaarFrontUrl = editingBorrower?.aadhaar_front_url ?? null
      let aadhaarBackUrl = editingBorrower?.aadhaar_back_url ?? null

      const prefix = editingBorrower!.id

      if (photoFile) {
        photoUrl = await uploadFile('borrower-photos', buildStoragePath(prefix, photoFile.name), photoFile)
      }
      if (aadhaarFrontFile) {
        aadhaarFrontUrl = await uploadFile(
          'aadhaar-documents',
          buildStoragePath(`${prefix}/front`, aadhaarFrontFile.name),
          aadhaarFrontFile
        )
      }
      if (aadhaarBackFile) {
        aadhaarBackUrl = await uploadFile(
          'aadhaar-documents',
          buildStoragePath(`${prefix}/back`, aadhaarBackFile.name),
          aadhaarBackFile
        )
      }

      const payload = {
        name: form.name,
        father_name: form.father_name || null,
        mobile: form.mobile,
        alternate_mobile: form.alternate_mobile || null,
        aadhaar: form.aadhaar || null,
        gender: form.gender || null,
        dob: form.dob || null,
        occupation: form.occupation || null,
        monthly_income: form.monthly_income ? Number(form.monthly_income) : null,
        address: form.address || null,
        village_id: form.village_id || null,
        photo_url: photoUrl,
        aadhaar_front_url: aadhaarFrontUrl,
        aadhaar_back_url: aadhaarBackUrl,
      }

      if (editingBorrower) {
        const { error } = await supabase.from('borrowers').update(payload).eq('id', editingBorrower.id)
        if (error) throw error
        await logAudit('UPDATE_BORROWER', 'borrowers', editingBorrower.id, payload)
      }
    },
    onSuccess: () => {
      toast.success('Borrower profile updated')
      queryClient.invalidateQueries({ queryKey: ['agent-borrowers'] })
      closeDialog()
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const deleteMutation = useMutation({
    mutationFn: async (borrowerId: string) => {
      const { error } = await supabase
        .from('borrowers')
        .delete()
        .eq('id', borrowerId)
      if (error) throw error
      await logAudit('DELETE_BORROWER', 'borrowers', borrowerId, {})
    },
    onSuccess: () => {
      toast.success('Customer deleted successfully')
      queryClient.invalidateQueries({ queryKey: ['agent-borrowers'] })
      queryClient.invalidateQueries({ queryKey: ['agent-stats'] })
    },
    onError: (err: Error) => toast.error(err.message),
  })

  // Submit collected EMI
  const handleCollectSubmit = async () => {
    const activeLoan = collectingBorrower?.loans?.find((l: any) => l.status === 'ACTIVE')
    if (!activeLoan) return

    setSubmittingCollection(true)
    try {
      let proofUrl = null
      if (collectProofFile) {
        proofUrl = await uploadFile(
          'payment-proofs',
          buildStoragePath(`collections/${activeLoan.id}`, collectProofFile.name),
          collectProofFile
        )
      }

      const { data: collectionId, error } = await supabase.rpc('record_emi_collection', {
        p_loan_id: activeLoan.id,
        p_agent_id: agent!.id,
        p_branch_id: agent!.branch_id,
        p_amount: Number(collectAmount),
        p_payment_method: 'CASH',
        p_proof_url: proofUrl,
        p_notes: collectNotes || null,
        p_payment_date: collectDate,
        p_auto_allocate: collectAutoAllocate,
      })

      if (error) throw error

      await logAudit('RECORD_EMI_COLLECTION', 'emi_collections', collectionId, {
        loan_id: activeLoan.id,
        amount: Number(collectAmount),
        payment_method: 'CASH',
      })

      toast.success('Collection recorded successfully!')
      setCollectDialogOpen(false)
      setCollectingBorrower(null)
      setCollectAmount('')
      setCollectNotes('')
      setCollectProofFile(null)
      setCollectAutoAllocate(false)
      queryClient.invalidateQueries({ queryKey: ['agent-borrowers'] })
      queryClient.invalidateQueries({ queryKey: ['agent-stats'] })
    } catch (err: any) {
      console.error('EMI Collection Error', err)
      toast.error('Collection failed: ' + err.message)
    } finally {
      setSubmittingCollection(false)
    }
  }

  function openEdit(borrower: Borrower) {
    setEditingBorrower(borrower)
    setForm({
      name: borrower.name,
      father_name: borrower.father_name ?? '',
      mobile: borrower.mobile,
      alternate_mobile: borrower.alternate_mobile ?? '',
      aadhaar: borrower.aadhaar ?? '',
      gender: borrower.gender ?? '',
      dob: borrower.dob ?? '',
      occupation: borrower.occupation ?? '',
      monthly_income: borrower.monthly_income ? String(borrower.monthly_income) : '',
      address: borrower.address ?? '',
      village_id: borrower.village_id ?? '',
    })
    setPhotoFile(null)
    setAadhaarFrontFile(null)
    setAadhaarBackFile(null)
    setDialogOpen(true)
  }

  function openCollectAmount(borrower: any) {
    const activeLoan = borrower.loans?.find((l: any) => l.status === 'ACTIVE')
    if (!activeLoan) return
    setCollectingBorrower(borrower)
    setCollectAmount(String(activeLoan.installment_amount || ''))
    setCollectDate(new Date().toISOString().split('T')[0])
    setCollectNotes('')
    setCollectProofFile(null)
    setCollectDialogOpen(true)
  }

  function closeDialog() {
    setDialogOpen(false)
    setEditingBorrower(null)
    setForm(emptyForm)
  }

  if (!agent) {
    return <p className="text-muted-foreground">Agent profile not found.</p>
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Customers</h1>
          <p className="text-sm text-muted-foreground">Manage your registered borrowers and collections</p>
        </div>
        <Button onClick={() => setNewAppOpen(true)} className="bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 shadow-md">
          <Plus className="mr-1.5 h-4 w-4" />
          New Loan Application
        </Button>
      </div>

      {isLoading ? (
        <TableSkeleton rows={4} />
      ) : !borrowers?.length ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No registered customers found.
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {borrowers.map((borrower) => {
            const activeLoan = borrower.loans?.find((l: any) => l.status === 'ACTIVE')
            const activeOrLatestLoan = activeLoan || borrower.loans?.[0]
            const loanAmount = activeOrLatestLoan ? activeOrLatestLoan.principal_amount : 0
            const outstandingAmount = activeOrLatestLoan ? activeOrLatestLoan.outstanding_balance : 0
            const loanStatus = activeOrLatestLoan ? activeOrLatestLoan.status : 'No Active Loan'

            const schedule = activeOrLatestLoan?.emi_schedule || []
            const totalInstallments = activeOrLatestLoan?.number_of_installments || schedule.length || 0
            const paidInstallments = schedule.filter((e: any) => e.status === 'PAID').length
            const partialInstallments = schedule.filter((e: any) => e.status === 'PARTIAL').length
            const overdueInstallments = countOverdueEmis(schedule)
            const totalDueAmount = schedule.reduce((sum: number, e: any) => sum + Number(e.emi_amount), 0)
            const totalPaidEmiAmount = schedule.reduce((sum: number, e: any) => sum + Number(e.paid_amount), 0)
            const recoveryRate = totalDueAmount > 0 ? (totalPaidEmiAmount / totalDueAmount) * 100 : 0
            const progressPercent = totalInstallments > 0 ? (paidInstallments / totalInstallments) * 100 : 0

            const isDaily = activeOrLatestLoan?.repayment_frequency?.toLowerCase() === 'daily' || activeOrLatestLoan?.repayment_frequency?.toLowerCase() === 'daily_collection'
            const unit = isDaily ? 'Days' : 'Weeks'

            let barColor = 'bg-rose-500' // Red
            if (progressPercent === 100) {
              barColor = 'bg-emerald-500' // Green
            } else if (progressPercent > 70) {
              barColor = 'bg-sky-500' // Blue
            } else if (progressPercent >= 30) {
              barColor = 'bg-amber-500' // Yellow
            }

            return (
              <div key={borrower.id} className="border border-[#DCEEFF] bg-white rounded-[20px] shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between overflow-hidden transition-all hover:scale-[1.01] hover:shadow-md">
                <div className="p-5 pb-3 border-b border-[#DCEEFF]/60">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3">
                      {/* Photo / Avatar */}
                      {borrower.photo_url ? (
                        <img src={borrower.photo_url} className="h-12 w-12 rounded-xl object-cover border border-[#DCEEFF]" alt={borrower.name} />
                      ) : (
                        <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-violet-600/20 to-indigo-600/20 border border-violet-500/20 flex items-center justify-center font-extrabold text-violet-400">
                          {borrower.name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <h3 className="font-bold text-[#1565C0] text-base line-clamp-1">{borrower.name}</h3>
                        <p className="text-xs text-muted-foreground flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-muted-foreground/60" /> {borrower.village?.village_name ?? '—'}
                        </p>
                      </div>
                    </div>
                    <Badge variant={loanStatus === 'ACTIVE' || loanStatus === 'COMPLETED' ? 'success' : 'secondary'} className="text-[10px]">
                      {loanStatus}
                    </Badge>
                  </div>
                </div>
                <div className="pt-4 pb-4 px-5 grid grid-cols-2 gap-y-3.5 gap-x-2 text-xs border-b border-[#DCEEFF]/60 bg-[#F8FCFF]/50">
                  <div className="flex items-center gap-1.5 col-span-2 text-muted-foreground border-b border-[#DCEEFF]/60 pb-2 mb-1">
                    <Phone className="h-3.5 w-3.5 text-muted-foreground/60" />
                    <span className="font-semibold text-foreground">{borrower.mobile}</span>
                  </div>

                  <div className="space-y-1">
                    <span className="text-muted-foreground font-medium block">Loan Amount</span>
                    <span className="font-semibold text-foreground text-sm flex items-center gap-1">
                      <CreditCard className="h-3.5 w-3.5 text-indigo-400" /> {formatCurrency(loanAmount)}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <span className="text-muted-foreground font-medium block">Outstanding Balance</span>
                    <span className="font-bold text-rose-500 text-sm flex items-center gap-1">
                      <Wallet className="h-3.5 w-3.5 text-rose-400" /> {formatCurrency(outstandingAmount)}
                    </span>
                  </div>
                  {activeLoan && (
                    <div className="col-span-2 pt-1.5 flex justify-between items-center bg-[#EAF4FF]/40 p-2 rounded-lg border border-[#DCEEFF] text-[11px] text-muted-foreground">
                      <span>Expected EMI:</span>
                      <span className="font-bold text-foreground flex items-center gap-0.5">
                        {formatCurrency(activeLoan.installment_amount)} / {activeLoan.repayment_frequency?.toLowerCase() === 'daily' ? 'day' : activeLoan.repayment_frequency?.toLowerCase() === 'weekly' ? 'week' : 'month'}
                      </span>
                    </div>
                  )}

                  {activeOrLatestLoan && (
                    <div className="col-span-2 mt-2 pt-2 border-t border-[#DCEEFF]/60 space-y-2">
                      <div className="grid grid-cols-2 gap-y-1.5 gap-x-2 text-[10px]">
                        <div className="flex justify-between items-center bg-emerald-50 text-emerald-950 px-1.5 py-0.5 rounded border border-emerald-200">
                          <span className="text-muted-foreground font-semibold">Paid:</span>
                          <span className="font-bold text-emerald-600">{paidInstallments}</span>
                        </div>
                        <div className="flex justify-between items-center bg-amber-50 text-amber-950 px-1.5 py-0.5 rounded border border-amber-200">
                          <span className="text-muted-foreground font-semibold">Partial:</span>
                          <span className="font-bold text-amber-600">{partialInstallments}</span>
                        </div>
                        <div className="flex justify-between items-center bg-rose-50 text-rose-950 px-1.5 py-0.5 rounded border border-rose-200">
                          <span className="text-muted-foreground font-semibold">Overdue:</span>
                          <span className="font-bold text-rose-600">{overdueInstallments}</span>
                        </div>
                        <div className="flex justify-between items-center bg-sky-50 text-sky-950 px-1.5 py-0.5 rounded border border-sky-200">
                          <span className="text-muted-foreground font-semibold">Recovery:</span>
                          <span className="font-bold text-sky-600">{recoveryRate.toFixed(0)}%</span>
                        </div>
                      </div>

                      <div className="flex justify-between items-center text-[10px] mt-1">
                        <span className="text-muted-foreground font-semibold">Repayment Progress</span>
                        <span className="font-bold text-foreground">
                          {paidInstallments} / {totalInstallments} {unit} Paid
                          {paidInstallments === totalInstallments && <span className="text-emerald-500 font-bold ml-0.5">✓</span>}
                        </span>
                      </div>
                      <div className="w-full bg-[#EAF4FF] rounded-full h-1.5 overflow-hidden border border-[#DCEEFF]/40">
                        <div 
                          className={`h-full rounded-full transition-all duration-300 ${barColor}`} 
                          style={{ width: `${progressPercent}%` }}
                        ></div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Customer Action Buttons */}
                <div className="p-3.5 bg-[#F8FCFF]/80 flex gap-2 justify-between items-center">
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="h-8 text-xs font-semibold" onClick={() => navigate(`/agent/borrowers/${borrower.id}`)}>
                      <Eye className="h-3.5 w-3.5 mr-1" /> View Details
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-violet-500/10 hover:text-violet-400" title="Edit Profile" onClick={() => openEdit(borrower)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-rose-500 hover:text-rose-600 hover:bg-rose-50"
                      title="Delete Customer"
                      onClick={() => {
                        if (confirm(`Are you sure you want to delete ${borrower.name}? This will delete all their loans, schedules, collections, and cannot be undone.`)) {
                          deleteMutation.mutate(borrower.id)
                        }
                      }}
                      disabled={deleteMutation.isPending}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  {activeLoan && (
                    <Button size="sm" className="h-8 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => openCollectAmount(borrower)}>
                      <Coins className="h-3.5 w-3.5 mr-1" /> Collect Amount
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Edit Borrower Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Customer Details</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="name">Full Name *</Label>
              <Input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="father_name">Father's Name</Label>
              <Input
                id="father_name"
                value={form.father_name}
                onChange={(e) => setForm({ ...form, father_name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mobile">Mobile *</Label>
              <Input id="mobile" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="aadhaar">Aadhaar</Label>
              <Input id="aadhaar" value={form.aadhaar} onChange={(e) => setForm({ ...form, aadhaar: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="occupation">Occupation</Label>
              <Input
                id="occupation"
                value={form.occupation}
                onChange={(e) => setForm({ ...form, occupation: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="monthly_income">Monthly Income</Label>
              <Input
                id="monthly_income"
                type="number"
                value={form.monthly_income}
                onChange={(e) => setForm({ ...form, monthly_income: e.target.value })}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="address">Address</Label>
              <Input id="address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Village *</Label>
              <Select value={form.village_id} onValueChange={(v) => setForm({ ...form, village_id: v })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select village" />
                </SelectTrigger>
                <SelectContent>
                  {villages?.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.village_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="photo">Photo</Label>
              <Input id="photo" type="file" accept="image/*" onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="aadhaar_front">Aadhaar Front</Label>
              <Input
                id="aadhaar_front"
                type="file"
                accept="image/*"
                onChange={(e) => setAadhaarFrontFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="aadhaar_back">Aadhaar Back</Label>
              <Input
                id="aadhaar_back"
                type="file"
                accept="image/*"
                onChange={(e) => setAadhaarBackFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div className="sm:col-span-2">
              <Button
                className="w-full bg-violet-600 hover:bg-violet-700"
                onClick={() => {
                  if (!form.village_id) {
                    toast.error('Please select a village')
                    return
                  }
                  saveMutation.mutate()
                }}
                disabled={!form.name || !form.mobile || !form.village_id || saveMutation.isPending}
              >
                Update Customer
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Collect Amount Dialog */}
      <Dialog open={collectDialogOpen} onOpenChange={setCollectDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Collect EMI Payment</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-4 text-xs font-semibold pb-3 border-b">
              <div>
                <span className="text-muted-foreground">Borrower Name:</span>
                <span className="text-foreground block mt-0.5">{collectingBorrower?.name}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Mobile Number:</span>
                <span className="text-foreground block mt-0.5">{collectingBorrower?.mobile}</span>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="collectAmount">Collection Amount (Cash) *</Label>
              <Input
                id="collectAmount"
                type="number"
                value={collectAmount}
                onChange={(e) => setCollectAmount(e.target.value)}
                placeholder="Enter amount (e.g. 100)"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="collectDate">Collection Date *</Label>
              <Input
                id="collectDate"
                type="date"
                value={collectDate}
                onChange={(e) => setCollectDate(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="collectNotes">Notes / Remarks</Label>
              <Textarea
                id="collectNotes"
                value={collectNotes}
                onChange={(e) => setCollectNotes(e.target.value)}
                placeholder="e.g. Daily collection cash payment received"
                rows={3}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="collectProof">Proof Photo (Optional)</Label>
              <Input
                id="collectProof"
                type="file"
                accept="image/*"
                onChange={(e) => setCollectProofFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div className="flex items-center space-x-2 py-1.5">
              <input
                type="checkbox"
                id="collect_auto_allocate"
                checked={collectAutoAllocate}
                onChange={(e) => setCollectAutoAllocate(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
              />
              <Label htmlFor="collect_auto_allocate" className="cursor-pointer text-sm font-medium">
                Auto Allocate (Sequential allocation to oldest due EMIs)
              </Label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t mt-4">
              <Button type="button" variant="outline" onClick={() => setCollectDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                disabled={submittingCollection || !collectAmount}
                onClick={handleCollectSubmit}
              >
                {submittingCollection ? 'Submitting...' : 'Record Collection'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <NewLoanApplicationDialog
        open={newAppOpen}
        onOpenChange={setNewAppOpen}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['agent-borrowers'] })
        }}
      />
    </div>
  )
}
