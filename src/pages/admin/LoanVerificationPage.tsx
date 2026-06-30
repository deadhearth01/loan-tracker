import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Download,
  User,
  Shield,
  FileText,
  Clock,
  Check,
  RefreshCw
} from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { logAudit } from '@/lib/audit'
import { createNotification } from '@/lib/notifications'
import { formatCurrency, formatDate } from '@/lib/utils'
import { calculateSimpleInterest } from '@/lib/loan-calculations'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { TableSkeleton } from '@/components/ui/loading'

// Helper to get device metadata
const getDeviceInfo = () => {
  const ua = navigator.userAgent
  if (/Android/i.test(ua)) return 'Android App'
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS App'
  return 'Web Browser (' + navigator.platform + ')'
}

// Address parser helper
function parseAddress(address: string | null) {
  if (!address) return { houseNumber: '—', street: '—', village: '—', mandal: '—', district: '—', state: '—', pincode: '—' }
  
  const houseNumber = address.match(/House No:\s*(.*?),/)?.[1] || '—'
  const street = address.match(/House No:.*?,([^,]+),/)?.[1]?.trim() || '—'
  const village = address.match(/Village\/Area:\s*(.*?),/)?.[1] || '—'
  const mandal = address.match(/Mandal:\s*(.*?),/)?.[1] || '—'
  const district = address.match(/District:\s*(.*?),/)?.[1] || '—'
  const state = address.match(/State:\s*(.*?)(?:\s*-\s*\d{6}|\s*$)/)?.[1] || '—'
  const pincode = address.match(/-\s*(\d{6})/)?.[1] || '—'

  return { houseNumber, street, village, mandal, district, state, pincode }
}

export default function AdminLoanVerificationPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { profile } = useAuthStore()

  // State for image interactions
  const [activeImage, setActiveImage] = useState<string | null>(null)
  const [imageTitle, setImageTitle] = useState('')
  const [zoom, setZoom] = useState(1)
  const [rotate, setRotate] = useState(0)

  // Dialogs
  const [rejectOpen, setRejectOpen] = useState(false)
  const [requestDocsOpen, setRequestDocsOpen] = useState(false)
  const [customComment, setCustomComment] = useState('')
  const [docsReason, setDocsReason] = useState('')
  const [clientIp, setClientIp] = useState('—')

  useEffect(() => {
    fetch('https://api.ipify.org?format=json')
      .then(res => res.json())
      .then(data => setClientIp(data.ip || '—'))
      .catch(() => setClientIp('127.0.0.1'))
  }, [])

  // Verification Checklist state (8 items)
  const [checklist, setChecklist] = useState({
    identity: false,
    aadhaar: false,
    guarantor: false,
    address: false,
    income: false,
    documents: false,
    gps: false,
    loanAmount: false
  })

  // Fetch single application details
  const { data: app, isLoading, error } = useQuery({
    queryKey: ['application-details', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('loan_applications')
        .select(`
          *,
          borrower:borrowers(
            *,
            village:villages(village_name),
            guarantors(*)
          ),
          agent:agents(
            *,
            profile:profiles(*)
          )
        `)
        .eq('id', id!)
        .single()
      if (error) throw error
      return data
    },
    enabled: !!id
  })

  // Mutate: Approve Loan
  const approveMutation = useMutation({
    mutationFn: async () => {
      if (!app || !profile) return

      const { data: loanId, error } = await supabase.rpc('approve_loan_application', {
        app_id: app.id,
        reviewer_id: profile.id
      })
      if (error) throw error

      // Audit Log
      await logAudit('APPROVE_LOAN', 'loan_applications', app.id, {
        loan_id: loanId,
        ip_address: clientIp,
        device: getDeviceInfo()
      })

      // Notify Agent
      if (app.agent?.profile?.id) {
        await createNotification(
          app.agent.profile.id,
          'Loan Approved',
          `Loan application for ${app.borrower?.name} of ${formatCurrency(Number(app.loan_amount))} has been approved.`,
          'LOAN_APPROVED',
          'loan_applications',
          app.id
        )
      }
      return loanId
    },
    onSuccess: () => {
      toast.success('Loan application approved successfully!')
      queryClient.invalidateQueries({ queryKey: ['branch-applications'] })
      queryClient.invalidateQueries({ queryKey: ['application-details', id] })
      navigate('/admin/applications')
    },
    onError: (err: Error) => {
      toast.error('Approval failed: ' + err.message)
    }
  })

  // Mutate: Reject Loan
  const rejectMutation = useMutation({
    mutationFn: async (reason: string) => {
      if (!app || !profile) return

      const { error } = await supabase
        .from('loan_applications')
        .update({
          status: 'REJECTED',
          reviewed_by: profile.id,
          reviewed_at: new Date().toISOString(),
          rejection_reason: reason
        })
        .eq('id', app.id)

      if (error) throw error

      // Audit Log
      await logAudit('REJECT_LOAN', 'loan_applications', app.id, {
        reason,
        ip_address: clientIp,
        device: getDeviceInfo()
      })

      // Notify Agent
      if (app.agent?.profile?.id) {
        await createNotification(
          app.agent.profile.id,
          'Loan Application Rejected',
          `Loan application for ${app.borrower?.name} was rejected: ${reason}`,
          'LOAN_REJECTED',
          'loan_applications',
          app.id
        )
      }
    },
    onSuccess: () => {
      toast.success('Loan application rejected.')
      queryClient.invalidateQueries({ queryKey: ['branch-applications'] })
      queryClient.invalidateQueries({ queryKey: ['application-details', id] })
      setRejectOpen(false)
      navigate('/admin/applications')
    },
    onError: (err: Error) => {
      toast.error('Rejection failed: ' + err.message)
    }
  })

  // Mutate: Request Documents (Correction Required)
  const requestDocsMutation = useMutation({
    mutationFn: async (reason: string) => {
      if (!app || !profile) return

      const { error } = await supabase
        .from('loan_applications')
        .update({
          status: 'CORRECTION_REQUIRED',
          reviewed_by: profile.id,
          reviewed_at: new Date().toISOString(),
          rejection_reason: reason
        })
        .eq('id', app.id)

      if (error) throw error

      // Audit Log
      await logAudit('REQUEST_DOCUMENTS_CORRECTION', 'loan_applications', app.id, {
        reason,
        ip_address: clientIp,
        device: getDeviceInfo()
      })

      // Notify Agent
      if (app.agent?.profile?.id) {
        await createNotification(
          app.agent.profile.id,
          'Documents Correction Required',
          `Loan application for ${app.borrower?.name} requires documents correction: ${reason}`,
          'LOAN_REJECTED',
          'loan_applications',
          app.id
        )
      }
    },
    onSuccess: () => {
      toast.success('Request for documents correction submitted successfully.')
      queryClient.invalidateQueries({ queryKey: ['branch-applications'] })
      queryClient.invalidateQueries({ queryKey: ['application-details', id] })
      setRequestDocsOpen(false)
      navigate('/admin/applications')
    },
    onError: (err: Error) => {
      toast.error('Submission failed: ' + err.message)
    }
  })

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold">Loading Verification Details...</h1>
          </div>
        </div>
        <TableSkeleton rows={10} />
      </div>
    )
  }

  if (error || !app) {
    return (
      <div className="p-6 text-center space-y-4">
        <AlertTriangle className="h-12 w-12 text-destructive mx-auto" />
        <h2 className="text-xl font-bold">Application Not Found</h2>
        <p className="text-muted-foreground">The loan application details could not be loaded or do not exist.</p>
        <Button onClick={() => navigate(-1)}>Go Back</Button>
      </div>
    )
  }

  const borrower = app.borrower
  const guarantor = borrower?.guarantors?.[0]
  const agent = app.agent
  const addr = parseAddress(borrower?.address)

  const remarks = app.remarks || ''
  const guarantorRelationship = remarks.match(/Guarantor Relationship:\s*(.*?)(?:\s*\||$)/)?.[1] || '—'
  const guarantorAddress = remarks.match(/Guarantor Address:\s*(.*?)(?:\s*\||$)/)?.[1] || '—'

  console.log('TEMPORARY: Fetched application value (guarantor photo_url):', guarantor?.photo_url)

  // Calculations
  const simpleInterest = calculateSimpleInterest(
    Number(app.loan_amount),
    Number(app.interest_rate),
    Number(app.duration_value || app.duration_months)
  )

  // Double check all checkboxes ticked
  const allVerified = Object.values(checklist).every(v => v === true)

  const openImageModal = (url: string, title: string) => {
    setActiveImage(url)
    setImageTitle(title)
    setZoom(1)
    setRotate(0)
  }

  const downloadImage = (url: string, filename: string) => {
    fetch(url)
      .then(res => res.blob())
      .then(blob => {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(blob)
        link.download = filename
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
      })
      .catch(() => {
        window.open(url, '_blank')
      })
  }

  const toggleChecklist = (key: keyof typeof checklist) => {
    setChecklist(prev => ({ ...prev, [key]: !prev[key] }))
  }

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/50 pb-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" className="rounded-xl border" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">{borrower?.name}</h1>
              <Badge variant={
                app.status === 'PENDING' || app.status === 'PENDING_APPROVAL' || app.status === 'CORRECTION_REQUIRED'
                  ? 'warning'
                  : app.status === 'APPROVED'
                  ? 'success'
                  : 'secondary'
              }>
                {app.status === 'PENDING_APPROVAL'
                  ? 'PENDING'
                  : app.status === 'CORRECTION_REQUIRED'
                  ? 'CORRECTION REQUIRED'
                  : app.status}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              Verification Review for Application #{app.id.substring(0, 8)}
            </p>
          </div>
        </div>
        
        <div className="flex items-center gap-2 text-sm text-muted-foreground bg-card/40 border border-border/50 px-3 py-1.5 rounded-xl">
          <Clock className="h-4 w-4 text-violet-400" />
          <span>Submitted {formatDate(app.created_at)}</span>
        </div>
      </div>

      {/* Main Layout Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left Columns - Detailed Information Sections */}
        <div className="lg:col-span-2 space-y-6">
          {/* SECTION 1 - CUSTOMER DETAILS */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
            <CardHeader className="border-b border-border/30 py-4">
              <CardTitle className="text-lg font-bold flex items-center gap-2 text-violet-400">
                <User className="h-5 w-5" /> SECTION 1 - CUSTOMER DETAILS
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 pt-4">
              <div>
                <Label className="text-xs text-muted-foreground">Full Name</Label>
                <p className="text-sm font-semibold">{borrower?.name || '—'}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Father/Husband Name</Label>
                <p className="text-sm font-semibold">{borrower?.father_name || '—'}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Mobile Number</Label>
                <p className="text-sm font-semibold">{borrower?.mobile || '—'}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Aadhaar Number</Label>
                <p className="text-sm font-mono font-semibold">
                  {borrower?.aadhaar || '—'}
                </p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Gender</Label>
                <p className="text-sm font-semibold">{borrower?.gender || '—'}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Date Of Birth</Label>
                <p className="text-sm font-semibold">{borrower?.dob ? formatDate(borrower.dob) : '—'}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Occupation</Label>
                <p className="text-sm font-semibold">{borrower?.occupation || '—'}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Location</Label>
                <p className="text-sm font-semibold">{borrower?.village?.village_name || addr.village}</p>
              </div>
              <div className="md:col-span-2 border-t border-border/20 pt-3">
                <Label className="text-xs text-muted-foreground">Address</Label>
                <p className="text-sm text-foreground/90 leading-relaxed">{borrower?.address || '—'}</p>
              </div>
            </CardContent>
          </Card>

          {/* SECTION 2 - LOAN DETAILS */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
            <CardHeader className="border-b border-border/30 py-4">
              <CardTitle className="text-lg font-bold flex items-center gap-2 text-violet-400">
                <FileText className="h-5 w-5" /> SECTION 2 - LOAN DETAILS
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 pt-4">
              <div>
                <Label className="text-xs text-muted-foreground">Loan Amount</Label>
                <p className="text-lg font-bold text-violet-400">{formatCurrency(Number(app.loan_amount))}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Interest Rate</Label>
                <p className="text-sm font-semibold">{app.interest_rate}% Per Annum (Simple)</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Repayment Type</Label>
                <p className="text-sm font-semibold capitalize">
                  {app.repayment_frequency?.toLowerCase() || '—'}
                </p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Duration</Label>
                <p className="text-sm font-semibold">{app.duration_value || app.duration_months} {app.duration_unit?.toLowerCase() || 'months'}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Loan Start Date</Label>
                <p className="text-sm font-semibold">{app.start_date ? formatDate(app.start_date) : '—'}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Loan End Date <span className="text-[10px] text-muted-foreground font-normal">(Auto Calculated)</span></Label>
                <p className="text-sm font-semibold text-emerald-400">
                  {(() => {
                    if (!app.start_date || !app.duration_value) return '—'
                    const val = Number(app.duration_value || app.duration_months)
                    const unit = app.duration_unit || 'MONTHS'
                    const start = new Date(app.start_date)
                    const end = new Date(start)
                    if (unit === 'DAYS') end.setDate(end.getDate() + val)
                    else if (unit === 'WEEKS') end.setDate(end.getDate() + val * 7)
                    else end.setMonth(end.getMonth() + val)
                    return formatDate(end.toISOString().split('T')[0])
                  })()}
                </p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Interest Amount</Label>
                <p className="text-sm font-semibold text-foreground">
                  {formatCurrency(Number(app.loan_amount) * (Number(app.interest_rate) / 100))}
                </p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Total Repayment Amount</Label>
                <p className="text-sm font-semibold text-foreground">
                  {formatCurrency(Number(app.loan_amount) + Number(app.loan_amount) * (Number(app.interest_rate) / 100))}
                </p>
              </div>
              <div className="md:col-span-2 border-t border-border/20 pt-3">
                <Label className="text-xs text-muted-foreground">Installment Amount</Label>
                <p className="text-sm font-bold text-emerald-400">
                  {formatCurrency(app.installment_amount || simpleInterest.monthlyEmi)} / {app.repayment_frequency === 'DAILY' ? 'day' : app.repayment_frequency === 'WEEKLY' ? 'week' : 'month'}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* GUARANTOR DETAILS */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
            <CardHeader className="border-b border-border/30 py-4">
              <CardTitle className="text-lg font-bold flex items-center gap-2 text-violet-400">
                <User className="h-5 w-5" /> GUARANTOR DETAILS
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 pt-4">
              <div>
                <Label className="text-xs text-muted-foreground">Guarantor Name</Label>
                <p className="text-sm font-semibold">{guarantor?.name || '—'}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Relation to Borrower</Label>
                <p className="text-sm font-semibold">{guarantorRelationship}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Mobile Number</Label>
                <p className="text-sm font-semibold">{guarantor?.mobile || '—'}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Aadhaar Number</Label>
                <p className="text-sm font-mono font-semibold">{guarantor?.aadhaar || '—'}</p>
              </div>
              <div className="md:col-span-2 border-t border-border/20 pt-3">
                <Label className="text-xs text-muted-foreground">Address</Label>
                <p className="text-sm text-foreground/90 leading-relaxed">{guarantorAddress}</p>
              </div>
            </CardContent>
          </Card>

          {/* SECTION 3 - AGENT DETAILS */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
            <CardHeader className="border-b border-border/30 py-4">
              <CardTitle className="text-lg font-bold flex items-center gap-2 text-violet-400">
                <User className="h-5 w-5" /> SECTION 3 - AGENT DETAILS
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 pt-4">
              <div>
                <Label className="text-xs text-muted-foreground">Agent Name</Label>
                <p className="text-sm font-semibold">{agent?.profile?.full_name || '—'}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Agent ID</Label>
                <p className="text-sm font-mono font-semibold">{agent?.employee_id || '—'}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Mobile Number</Label>
                <p className="text-sm font-semibold">{agent?.profile?.phone || '—'}</p>
              </div>
            </CardContent>
          </Card>

          {/* SECTION 4 - DOCUMENT VERIFICATION */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
            <CardHeader className="border-b border-border/30 py-4">
              <CardTitle className="text-lg font-bold flex items-center gap-2 text-violet-400">
                <FileText className="h-5 w-5" /> SECTION 4 - DOCUMENT VERIFICATION
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Customer Photo */}
                <div className="border border-border/50 rounded-xl p-3 bg-card/40 flex flex-col justify-between">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-foreground/80">Customer Photo</Label>
                    {borrower?.photo_url ? (
                      <div
                        className="relative aspect-video rounded overflow-hidden bg-black/10 border cursor-zoom-in group"
                        onClick={() => openImageModal(borrower.photo_url!, 'Customer Photo')}
                      >
                        <img src={borrower.photo_url} className="w-full h-full object-cover transition-transform group-hover:scale-105" alt="Customer Photo" />
                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Maximize2 className="text-white h-5 w-5" />
                        </div>
                      </div>
                    ) : (
                      <div className="aspect-video rounded bg-muted flex items-center justify-center text-xs text-muted-foreground">
                        Not Uploaded
                      </div>
                    )}
                  </div>
                  {borrower?.photo_url && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full mt-3 text-xs"
                      onClick={() => downloadImage(borrower.photo_url!, 'customer_photo.jpg')}
                    >
                      <Download className="h-3 w-3 mr-1" /> Download
                    </Button>
                  )}
                </div>

                {/* Aadhaar Front */}
                <div className="border border-border/50 rounded-xl p-3 bg-card/40 flex flex-col justify-between">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-foreground/80">Aadhaar Front</Label>
                    {borrower?.aadhaar_front_url ? (
                      <div
                        className="relative aspect-video rounded overflow-hidden bg-black/10 border cursor-zoom-in group"
                        onClick={() => openImageModal(borrower.aadhaar_front_url!, 'Aadhaar Front')}
                      >
                        <img src={borrower.aadhaar_front_url} className="w-full h-full object-cover transition-transform group-hover:scale-105" alt="Aadhaar Front" />
                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Maximize2 className="text-white h-5 w-5" />
                        </div>
                      </div>
                    ) : (
                      <div className="aspect-video rounded bg-muted flex items-center justify-center text-xs text-muted-foreground">
                        Not Uploaded
                      </div>
                    )}
                  </div>
                  {borrower?.aadhaar_front_url && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full mt-3 text-xs"
                      onClick={() => downloadImage(borrower.aadhaar_front_url!, 'aadhaar_front.jpg')}
                    >
                      <Download className="h-3 w-3 mr-1" /> Download
                    </Button>
                  )}
                </div>

                {/* Aadhaar Back */}
                <div className="border border-border/50 rounded-xl p-3 bg-card/40 flex flex-col justify-between">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-foreground/80">Aadhaar Back</Label>
                    {borrower?.aadhaar_back_url ? (
                      <div
                        className="relative aspect-video rounded overflow-hidden bg-black/10 border cursor-zoom-in group"
                        onClick={() => openImageModal(borrower.aadhaar_back_url!, 'Aadhaar Back')}
                      >
                        <img src={borrower.aadhaar_back_url} className="w-full h-full object-cover transition-transform group-hover:scale-105" alt="Aadhaar Back" />
                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Maximize2 className="text-white h-5 w-5" />
                        </div>
                      </div>
                    ) : (
                      <div className="aspect-video rounded bg-muted flex items-center justify-center text-xs text-muted-foreground">
                        Not Uploaded
                      </div>
                    )}
                  </div>
                  {borrower?.aadhaar_back_url && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full mt-3 text-xs"
                      onClick={() => downloadImage(borrower.aadhaar_back_url!, 'aadhaar_back.jpg')}
                    >
                      <Download className="h-3 w-3 mr-1" /> Download
                    </Button>
                  )}
                </div>

                {/* Guarantor Photo */}
                <div className="border border-border/50 rounded-xl p-3 bg-card/40 flex flex-col justify-between">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-foreground/80">Guarantor Photo</Label>
                    {guarantor?.photo_url && guarantor.photo_url.trim() !== '' ? (
                      <div
                        className="relative aspect-video rounded overflow-hidden bg-black/10 border cursor-zoom-in group"
                        onClick={() => openImageModal(guarantor.photo_url!, 'Guarantor Photo')}
                      >
                        <img src={guarantor.photo_url} className="w-full h-full object-cover transition-transform group-hover:scale-105" alt="Guarantor Photo" />
                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <Maximize2 className="text-white h-5 w-5" />
                        </div>
                      </div>
                    ) : (
                      <div className="aspect-video rounded bg-muted flex items-center justify-center text-xs text-muted-foreground">
                        No Guarantor Photo Uploaded
                      </div>
                    )}
                  </div>
                  {guarantor?.photo_url && guarantor.photo_url.trim() !== '' && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full mt-3 text-xs"
                      onClick={() => downloadImage(guarantor.photo_url!, 'guarantor_photo.jpg')}
                    >
                      <Download className="h-3 w-3 mr-1" /> Download
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Sticky Sidebar Column */}
        <div className="space-y-6 lg:sticky lg:top-20">
          {/* Document Verification Checklist */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
            <CardHeader className="py-4 border-b border-border/30">
              <CardTitle className="text-sm font-bold flex items-center gap-1.5 text-violet-400">
                <CheckCircle2 className="h-4 w-4" /> DOCUMENT VERIFICATION CHECKLIST
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-3">
              <p className="text-xs text-muted-foreground pb-2 border-b border-border/20">
                Admin must verify all documents and check all elements below before the loan application can be approved.
              </p>
              
              <div className="space-y-2.5">
                {[
                  { key: 'identity', label: 'Identity verified' },
                  { key: 'aadhaar', label: 'Aadhaar matches borrower' },
                  { key: 'guarantor', label: 'Guarantor verified' },
                  { key: 'address', label: 'Address verified' },
                  { key: 'income', label: 'Income verified' },
                  { key: 'documents', label: 'Documents verified' },
                  { key: 'gps', label: 'GPS verified' },
                  { key: 'loanAmount', label: 'Loan amount verified' }
                ].map((item) => {
                  const val = checklist[item.key as keyof typeof checklist]
                  return (
                    <button
                      key={item.key}
                      onClick={() => toggleChecklist(item.key as keyof typeof checklist)}
                      className={`flex w-full items-center justify-between p-2.5 rounded-xl border transition-all text-xs font-medium ${
                        val
                          ? 'border-emerald-500/40 bg-emerald-500/5 text-emerald-400'
                          : 'border-border/60 hover:bg-accent/40 text-muted-foreground'
                      }`}
                    >
                      <span>{item.label}</span>
                      <div className={`h-4.5 w-4.5 rounded-md border flex items-center justify-center shrink-0 ${
                        val ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-muted-foreground/60'
                      }`}>
                        {val && <Check className="h-3 w-3 stroke-[3]" />}
                      </div>
                    </button>
                  )
                })}
              </div>
            </CardContent>
          </Card>

          {/* Approval Actions */}
          <Card className="border border-border/50 bg-card/30 backdrop-blur-xl">
            <CardHeader className="py-4 border-b border-border/30">
              <CardTitle className="text-sm font-bold flex items-center gap-1.5 text-violet-400">
                <Shield className="h-4 w-4" /> ACTION BUTTONS
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-3">
              {app.status === 'PENDING' || app.status === 'PENDING_APPROVAL' ? (
                <>
                  <Button
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs shadow-lg shadow-emerald-500/25 disabled:opacity-50"
                    disabled={!allVerified || approveMutation.isPending}
                    onClick={() => approveMutation.mutate()}
                  >
                    {approveMutation.isPending ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Approving...
                      </>
                    ) : (
                      'APPROVE LOAN'
                    )}
                  </Button>

                  <Button
                    variant="outline"
                    className="w-full border-amber-500/40 hover:bg-amber-500/10 text-amber-400 font-semibold rounded-xl text-xs"
                    onClick={() => {
                      setDocsReason('')
                      setRequestDocsOpen(true)
                    }}
                  >
                    REQUEST DOCUMENTS
                  </Button>

                  <Button
                    variant="outline"
                    className="w-full border-rose-500/40 hover:bg-rose-500/10 text-rose-500 font-semibold rounded-xl text-xs"
                    onClick={() => {
                      setCustomComment('')
                      setRejectOpen(true)
                    }}
                  >
                    REJECT LOAN
                  </Button>
                </>
              ) : (
                <div className="text-center p-4 border rounded-xl bg-muted/20 text-xs text-muted-foreground font-semibold">
                  This application was reviewed on {app.reviewed_at ? formatDate(app.reviewed_at) : '—'}
                  {app.status === 'REJECTED' && app.rejection_reason && (
                    <div className="mt-2 text-rose-400 text-left border-t pt-2 border-border/10">
                      <strong>Rejection Reason:</strong> {app.rejection_reason}
                    </div>
                  )}
                  {app.status === 'CORRECTION_REQUIRED' && app.rejection_reason && (
                    <div className="mt-2 text-amber-400 text-left border-t pt-2 border-border/10">
                      <strong>Correction Details:</strong> {app.rejection_reason}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Interactive Image Viewer Overlay Dialog */}
      <Dialog open={!!activeImage} onOpenChange={() => setActiveImage(null)}>
        <DialogContent className="max-w-4xl w-[92vw] h-[80vh] flex flex-col p-0 overflow-hidden bg-zinc-950 border-zinc-800">
          <DialogHeader className="p-4 border-b border-zinc-800 flex flex-row items-center justify-between text-zinc-100">
            <DialogTitle className="text-sm font-bold truncate max-w-[70%]">{imageTitle}</DialogTitle>
            <div className="flex gap-2 items-center mr-8">
              <Button
                variant="ghost"
                size="icon"
                className="text-zinc-400 hover:text-white"
                onClick={() => setZoom(z => Math.min(3, z + 0.25))}
                title="Zoom In"
              >
                <ZoomIn className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="text-zinc-400 hover:text-white"
                onClick={() => setZoom(z => Math.max(0.5, z - 0.25))}
                title="Zoom Out"
              >
                <ZoomOut className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="text-zinc-400 hover:text-white"
                onClick={() => setRotate(r => r + 90)}
                title="Rotate Clockwise"
              >
                <RotateCw className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="text-zinc-400 hover:text-white"
                onClick={() => downloadImage(activeImage!, `${imageTitle.toLowerCase().replace(' ', '_')}.jpg`)}
                title="Download"
              >
                <Download className="h-4 w-4" />
              </Button>
            </div>
          </DialogHeader>
          <div className="flex-1 overflow-auto flex items-center justify-center p-6 bg-zinc-900/50">
            {activeImage && (
              <img
                src={activeImage}
                style={{
                  transform: `scale(${zoom}) rotate(${rotate}deg)`,
                  transition: 'transform 0.15s ease-out',
                  maxHeight: '62vh',
                  maxWidth: '100%',
                  objectFit: 'contain'
                }}
                alt={imageTitle}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Rejection Dialog */}
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject Loan Application</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <p className="text-xs text-muted-foreground">
              Select a standard rejection reason or enter specific comments. This action is final and marks the application as <strong>REJECTED</strong>.
            </p>

            <div className="flex flex-wrap gap-2">
              {[
                'Documents mismatch',
                'Income insufficient',
                'Verification failed',
                'Duplicate application'
              ].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setCustomComment(r)}
                  className="text-xs px-2.5 py-1.5 border rounded-lg hover:bg-accent/40 font-medium transition-colors text-foreground/80"
                >
                  {r}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <Label htmlFor="r-reason">Rejection Reason</Label>
              <Textarea
                id="r-reason"
                value={customComment}
                onChange={(e) => setCustomComment(e.target.value)}
                placeholder="Provide details about why the loan is being rejected..."
                rows={4}
              />
            </div>

            <Button
              className="w-full bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl text-xs"
              onClick={() => rejectMutation.mutate(customComment)}
              disabled={!customComment.trim() || rejectMutation.isPending}
            >
              Confirm Rejection
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Request Documents Dialog */}
      <Dialog open={requestDocsOpen} onOpenChange={setRequestDocsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Request Documents / Correction</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <p className="text-xs text-muted-foreground">
              Select a standard correction request or enter specific comments. The application status will be set to <strong>CORRECTION REQUIRED</strong>.
            </p>

            <div className="flex flex-wrap gap-2">
              {[
                'Clearer Aadhaar Front photo required',
                'Clearer Aadhaar Back photo required',
                'Clearer Customer Photo required',
                'Clearer Guarantor Photo required',
                'Incorrect Address details',
                'Incorrect Guarantor details'
              ].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setDocsReason(r)}
                  className="text-xs px-2.5 py-1.5 border rounded-lg hover:bg-accent/40 font-medium transition-colors text-foreground/80"
                >
                  {r}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <Label htmlFor="d-reason">Required Corrections</Label>
              <Textarea
                id="d-reason"
                value={docsReason}
                onChange={(e) => setDocsReason(e.target.value)}
                placeholder="Provide details about what corrections or documents are required..."
                rows={4}
              />
            </div>

            <Button
              className="w-full bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-xl text-xs"
              onClick={() => requestDocsMutation.mutate(docsReason)}
              disabled={!docsReason.trim() || requestDocsMutation.isPending}
            >
              {requestDocsMutation.isPending ? 'Submitting...' : 'Confirm Request'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
