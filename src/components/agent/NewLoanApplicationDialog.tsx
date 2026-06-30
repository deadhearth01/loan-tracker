import { useState, useEffect, useRef, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Save,
  Check,
  AlertCircle,
  Upload,
  Loader2,
  User,
  Map,
  DollarSign,
  CheckCircle2,
  Camera,
  Trash2
} from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { uploadFile, buildStoragePath } from '@/lib/storage'
import { notifyBranchAdmins } from '@/lib/notifications'
import { logAudit } from '@/lib/audit'
import { formatCurrency } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import type { Village } from '@/types/database'

interface WizardData {
  name: string
  father_name: string
  gender: string
  dob: string
  mobile: string
  alternate_mobile: string
  aadhaar: string
  present_address: string
  permanent_address: string
  village_name: string
  village_id: string
  loan_amount: string
  purpose: string
  loan_type: string
  duration_months: string
  repayment_frequency: string
  duration_value: string
  duration_unit: string
  interest_rate: string
  repayment_type: string
  start_date: string
  photo_url: string | null
  aadhaar_front_url: string | null
  aadhaar_back_url: string | null
}

interface WizardFiles {
  photo_file: File | null
  aadhaar_front_file: File | null
  aadhaar_back_file: File | null
}

const initialFormData: WizardData = {
  name: '',
  father_name: '',
  gender: '',
  dob: '',
  mobile: '',
  alternate_mobile: '',
  aadhaar: '',
  present_address: '',
  permanent_address: '',
  village_name: '',
  village_id: '',
  loan_amount: '',
  purpose: '',
  loan_type: 'DAILY',
  duration_months: '4',
  repayment_frequency: 'DAILY',
  duration_value: '120',
  duration_unit: 'DAYS',
  interest_rate: '20',
  repayment_type: 'Daily EMI',
  start_date: new Date().toISOString().split('T')[0],
  photo_url: null,
  aadhaar_front_url: null,
  aadhaar_back_url: null,
}

const initialFilesData: WizardFiles = {
  photo_file: null,
  aadhaar_front_file: null,
  aadhaar_back_file: null,
}

interface NewLoanApplicationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: () => void
}

export function NewLoanApplicationDialog({ open, onOpenChange, onSuccess }: NewLoanApplicationDialogProps) {
  const { agent } = useAuthStore()

  // State
  const [showDraftPrompt, setShowDraftPrompt] = useState(false)
  const [formData, setFormData] = useState<WizardData>(initialFormData)
  const [files, setFiles] = useState<WizardFiles>(initialFilesData)
  const [isUploading, setIsUploading] = useState(false)
  const [submissionProgress, setSubmissionProgress] = useState<string[]>([])
  const [submissionError, setSubmissionError] = useState<string | null>(null)
  const [submitSuccess, setSubmitSuccess] = useState(false)

  // Camera State
  const [cameraOpen, setCameraOpen] = useState(false)
  const [activeCaptureField, setActiveCaptureField] = useState<'photo' | 'aadhaar_front' | 'aadhaar_back' | null>(null)
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null)
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user')

  // Refs
  const videoRef = useRef<HTMLVideoElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const aadhaarFrontInputRef = useRef<HTMLInputElement>(null)
  const aadhaarBackInputRef = useRef<HTMLInputElement>(null)

  // Queries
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
    enabled: !!agent?.id && open,
  })

  const { data: branchSettings } = useQuery({
    queryKey: ['branch-settings', agent?.branch_id],
    queryFn: async () => {
      if (!agent?.branch_id) return null
      const { data, error } = await supabase
        .from('branch_settings')
        .select('*')
        .eq('branch_id', agent.branch_id)
        .maybeSingle()

      if (error) throw error
      return data
    },
    enabled: !!agent?.branch_id && open,
  })

  // Detect opening and check draft
  useEffect(() => {
    if (open && agent?.id) {
      const draft = localStorage.getItem(`loan_tracker_draft_agent_${agent.id}`)
      if (draft) {
        setShowDraftPrompt(true)
      } else {
        startNewApplication()
      }
    }
  }, [open, agent?.id])

  // Periodic draft auto-save
  useEffect(() => {
    if (!open || !agent?.id || submitSuccess || showDraftPrompt) return

    const interval = setInterval(() => {
      if (formData.name || formData.loan_amount) {
        const draftPayload = {
          formData,
          savedAt: new Date().toISOString(),
        }
        localStorage.setItem(`loan_tracker_draft_agent_${agent.id}`, JSON.stringify(draftPayload))
      }
    }, 5000)

    return () => clearInterval(interval)
  }, [open, formData, agent?.id, showDraftPrompt, submitSuccess])

  // Background pause auto-save
  useEffect(() => {
    if (!open || !agent?.id || submitSuccess || showDraftPrompt) return

    const handleAppPause = () => {
      if (formData.name || formData.loan_amount) {
        const draftPayload = {
          formData,
          savedAt: new Date().toISOString(),
        }
        localStorage.setItem(`loan_tracker_draft_agent_${agent.id}`, JSON.stringify(draftPayload))
      }
    }

    window.addEventListener('app-pause', handleAppPause)
    return () => window.removeEventListener('app-pause', handleAppPause)
  }, [open, formData, agent?.id, showDraftPrompt, submitSuccess])

  // Camera Stream Hook
  useEffect(() => {
    if (cameraOpen && videoStream && videoRef.current) {
      videoRef.current.srcObject = videoStream
      videoRef.current.play().catch(err => console.error("Error playing video:", err))
    }
  }, [cameraOpen, videoStream])

  // Sync branch settings defaults to form on start
  useEffect(() => {
    if (branchSettings && open) {
      setFormData((prev) => {
        const isDefault = prev.interest_rate === '20' && prev.loan_amount === ''
        if (isDefault) {
          return {
            ...prev,
            interest_rate: String(branchSettings.interest_rate),
          }
        }
        return prev
      })
    }
  }, [branchSettings, open])

  // Auto-calculate end date from start_date + duration
  const computedEndDate = useMemo(() => {
    if (!formData.start_date || !formData.duration_value) return null
    const val = Number(formData.duration_value)
    if (!val || val <= 0) return null
    const start = new Date(formData.start_date)
    const end = new Date(start)
    if (formData.duration_unit === 'DAYS') {
      end.setDate(end.getDate() + val)
    } else if (formData.duration_unit === 'WEEKS') {
      end.setDate(end.getDate() + val * 7)
    } else {
      end.setMonth(end.getMonth() + val)
    }
    return end
  }, [formData.start_date, formData.duration_value, formData.duration_unit])

  const formatDateDisplay = (date: Date | null) => {
    if (!date) return '—'
    const d = date.getDate().toString().padStart(2, '0')
    const m = (date.getMonth() + 1).toString().padStart(2, '0')
    const y = date.getFullYear()
    return `${d}-${m}-${y}`
  }


  // Calculations

  const previewCalculation = (() => {
    if (!formData.loan_amount) return null
    const principal = Number(formData.loan_amount)
    const rate = Number(formData.interest_rate || '20')
    const frequency = formData.repayment_frequency || 'MONTHLY'
    const durationVal = Number(formData.duration_value || '12')
    const durationUnit = formData.duration_unit || 'MONTHS'

    const interestAmount = principal * (rate / 100)
    const totalRepayment = principal + interestAmount

    let numberOfInstallments = 1
    if (durationUnit === 'DAYS') {
      if (frequency === 'DAILY') {
        numberOfInstallments = durationVal
      } else if (frequency === 'WEEKLY') {
        numberOfInstallments = Math.floor(durationVal / 7)
      } else if (frequency === 'MONTHLY') {
        numberOfInstallments = Math.floor(durationVal / 30)
      }
    } else if (durationUnit === 'WEEKS') {
      if (frequency === 'DAILY') {
        numberOfInstallments = durationVal * 7
      } else if (frequency === 'WEEKLY') {
        numberOfInstallments = durationVal
      } else if (frequency === 'MONTHLY') {
        numberOfInstallments = Math.floor(durationVal / 4)
      }
    } else if (durationUnit === 'MONTHS') {
      if (frequency === 'DAILY') {
        numberOfInstallments = durationVal * 30
      } else if (frequency === 'WEEKLY') {
        numberOfInstallments = durationVal * 4
      } else if (frequency === 'MONTHLY') {
        numberOfInstallments = durationVal
      }
    }

    numberOfInstallments = Math.max(1, numberOfInstallments)
    const installmentAmount = Math.round((totalRepayment / numberOfInstallments) * 100) / 100

    return {
      interestAmount,
      totalAmount: totalRepayment,
      installmentAmount,
      numberOfInstallments,
      monthlyEmi: installmentAmount,
    }
  })()

  // Camera Actions
  const openCamera = async (field: 'photo' | 'aadhaar_front' | 'aadhaar_back') => {
    setActiveCaptureField(field)
    const initialMode = field.startsWith('aadhaar') ? 'environment' : 'user'
    setFacingMode(initialMode)
    setCameraOpen(true)

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: initialMode }
      })
      setVideoStream(stream)
    } catch (err) {
      console.error('Camera access error:', err)
      toast.error('Failed to access camera. Please check device permissions.')
      setCameraOpen(false)
      setActiveCaptureField(null)
    }
  }

  const closeCamera = () => {
    if (videoStream) {
      videoStream.getTracks().forEach((track) => track.stop())
    }
    setVideoStream(null)
    setCameraOpen(false)
    setActiveCaptureField(null)
  }

  const toggleCamera = async () => {
    if (!activeCaptureField) return
    const nextMode = facingMode === 'user' ? 'environment' : 'user'
    setFacingMode(nextMode)

    if (videoStream) {
      videoStream.getTracks().forEach((track) => track.stop())
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextMode }
      })
      setVideoStream(stream)
    } catch (err) {
      console.error('Error switching camera:', err)
      toast.error('Failed to switch camera mode.')
    }
  }

  const capturePhoto = () => {
    const video = videoRef.current
    if (!video || !activeCaptureField) return

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 640
    canvas.height = video.videoHeight || 480
    const ctx = canvas.getContext('2d')

    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      canvas.toBlob(
        (blob) => {
          if (blob) {
            const fileName = `${activeCaptureField}-${Date.now()}.jpg`
            const file = new File([blob], fileName, { type: 'image/jpeg' })

            if (activeCaptureField === 'photo') {
              setFiles((prev) => ({ ...prev, photo_file: file }))
            } else if (activeCaptureField === 'aadhaar_front') {
              setFiles((prev) => ({ ...prev, aadhaar_front_file: file }))
            } else if (activeCaptureField === 'aadhaar_back') {
              setFiles((prev) => ({ ...prev, aadhaar_back_file: file }))
            }

            toast.success('Photo captured successfully!')
            closeCamera()
          }
        },
        'image/jpeg',
        0.9
      )
    }
  }

  const clearFile = (field: 'photo' | 'aadhaar_front' | 'aadhaar_back') => {
    if (field === 'photo') {
      setFiles((prev) => ({ ...prev, photo_file: null }))
      setFormData((prev) => ({ ...prev, photo_url: null }))
    } else if (field === 'aadhaar_front') {
      setFiles((prev) => ({ ...prev, aadhaar_front_file: null }))
      setFormData((prev) => ({ ...prev, aadhaar_front_url: null }))
    } else if (field === 'aadhaar_back') {
      setFiles((prev) => ({ ...prev, aadhaar_back_file: null }))
      setFormData((prev) => ({ ...prev, aadhaar_back_url: null }))
    }
    toast.info('File cleared')
  }

  const uploadSelectedFiles = async (customPrefix?: string) => {
    setIsUploading(true)
    const prefix = customPrefix || `draft-${agent?.id}-${Date.now()}`
    const updatedData = { ...formData }

    try {
      if (files.photo_file) {
        toast.info('Uploading Borrower Photo...')
        const url = await uploadFile(
          'borrower-photos',
          buildStoragePath(prefix, files.photo_file.name),
          files.photo_file
        )
        if (url) {
          updatedData.photo_url = url
          setFiles((prev) => ({ ...prev, photo_file: null }))
        }
      }

      if (files.aadhaar_front_file) {
        toast.info('Uploading Aadhaar Front Document...')
        const url = await uploadFile(
          'aadhaar-documents',
          buildStoragePath(`${prefix}/front`, files.aadhaar_front_file.name),
          files.aadhaar_front_file
        )
        if (url) {
          updatedData.aadhaar_front_url = url
          setFiles((prev) => ({ ...prev, aadhaar_front_file: null }))
        }
      }

      if (files.aadhaar_back_file) {
        toast.info('Uploading Aadhaar Back Document...')
        const url = await uploadFile(
          'aadhaar-documents',
          buildStoragePath(`${prefix}/back`, files.aadhaar_back_file.name),
          files.aadhaar_back_file
        )
        if (url) {
          updatedData.aadhaar_back_url = url
          setFiles((prev) => ({ ...prev, aadhaar_back_file: null }))
        }
      }

      setFormData(updatedData)
      return updatedData
    } catch (err) {
      console.error('Error uploading files:', err)
      toast.error('File upload failed. Please verify internet connection.')
      throw err
    } finally {
      setIsUploading(false)
    }
  }

  // Draft Actions
  const handleSaveDraft = async () => {
    if (!agent?.id) return
    try {
      const updated = await uploadSelectedFiles()
      const draftPayload = {
        formData: updated,
        savedAt: new Date().toISOString(),
      }
      localStorage.setItem(
        `loan_tracker_draft_agent_${agent.id}`,
        JSON.stringify(draftPayload)
      )
      toast.success('Draft saved successfully!')
      onOpenChange(false)
      resetWizard()
    } catch (err) {
      toast.error('Failed to save draft.')
    }
  }

  const handleResumeDraft = () => {
    if (!agent?.id) return
    const draft = localStorage.getItem(`loan_tracker_draft_agent_${agent.id}`)
    if (draft) {
      try {
        const parsed = JSON.parse(draft)
        setFormData(parsed.formData)
        toast.success('Draft restored!')
      } catch (err) {
        toast.error('Failed to restore draft.')
      }
    }
    setShowDraftPrompt(false)
  }

  const handleDiscardDraft = () => {
    if (agent?.id) {
      localStorage.removeItem(`loan_tracker_draft_agent_${agent.id}`)
    }
    setShowDraftPrompt(false)
    resetWizard()
  }

  const resetWizard = () => {
    setFormData(initialFormData)
    setFiles(initialFilesData)
    setSubmitSuccess(false)
    setSubmissionError(null)
    setSubmissionProgress([])
  }

  const startNewApplication = () => {
    resetWizard()
    setFormData((prev) => ({
      ...prev,
      loan_type: 'DAILY',
      interest_rate: '20',
      duration_value: '120',
      duration_unit: 'DAYS',
      repayment_frequency: 'DAILY',
      repayment_type: 'Daily EMI',
      duration_months: '4',
    }))
  }

  const validateForm = () => {
    if (!formData.name.trim()) return 'Borrower Name is required'
    if (!formData.father_name.trim()) return 'Father / Husband Name is required'
    if (!formData.gender) return 'Gender is required'
    if (!formData.dob) return 'Date of Birth is required'
    if (formData.mobile.replace(/\D/g, '').length !== 10) return 'Mobile Number must be exactly 10 digits'
    if (formData.aadhaar.replace(/\D/g, '').length !== 12) return 'Aadhaar Number must be exactly 12 digits'
    if (!formData.present_address.trim()) return 'Present Address is required'
    if (!formData.permanent_address.trim()) return 'Permanent Address is required'
    if (!formData.village_id) return 'Assigned Location / Village is required'
    if (!formData.loan_amount || Number(formData.loan_amount) <= 0) return 'Loan Amount must be greater than zero'
    if (!formData.duration_value || Number(formData.duration_value) <= 0) return 'Loan Duration is required'
    if (!formData.interest_rate || Number(formData.interest_rate) < 0) return 'Interest Rate is required'
    if (!formData.purpose.trim()) return 'Loan Purpose is required'
    if (!formData.start_date) return 'Loan Start Date is required'
    if (!computedEndDate) return 'Loan End Date could not be calculated — check duration'
    if (computedEndDate <= new Date(formData.start_date)) return 'Loan End Date must be after the Start Date'

    const hasPhoto = !!files.photo_file || !!formData.photo_url
    const hasFront = !!files.aadhaar_front_file || !!formData.aadhaar_front_url
    const hasBack = !!files.aadhaar_back_file || !!formData.aadhaar_back_url

    if (!hasPhoto) return 'Borrower Photo is required'
    if (!hasFront) return 'Aadhaar Front Document is required'
    if (!hasBack) return 'Aadhaar Back Document is required'

    return null
  }

  const submitApplication = async () => {
    const errorMsg = validateForm()
    if (errorMsg) {
      toast.error(errorMsg)
      return
    }

    setSubmissionError(null)
    setSubmitSuccess(false)
    setSubmissionProgress([])

    const addProgress = (msg: string) => {
      setSubmissionProgress((prev) => [...prev, msg])
    }

    try {
      addProgress('Checking agent fund limits...')
      const amount = Number(formData.loan_amount)
      if (amount <= 0) throw new Error('Loan amount must be greater than zero')

      // Fetch the latest agent limit and totals from the database
      const [agentRes, activeLoansRes, collectionsRes, expensesRes] = await Promise.all([
        supabase.from('agents').select('fund_limit, available_balance').eq('id', agent!.id).single(),
        supabase.from('loans').select('principal_amount').eq('agent_id', agent!.id).eq('status', 'ACTIVE'),
        supabase.from('emi_collections').select('amount').eq('agent_id', agent!.id),
        supabase.from('agent_expenses').select('amount').eq('agent_id', agent!.id)
      ])

      if (agentRes.error) throw new Error('Failed to retrieve agent limit: ' + agentRes.error.message)

      const fundLimit = Number(agentRes.data.fund_limit ?? 0)
      const currentAvailable = Number(agentRes.data.available_balance ?? 0)
      const activeLoansTotal = activeLoansRes.data?.reduce((sum, l) => sum + Number(l.principal_amount), 0) ?? 0
      const collectionsTotal = collectionsRes.data?.reduce((sum, c) => sum + Number(c.amount), 0) ?? 0
      const expensesTotal = expensesRes.data?.reduce((sum, e) => sum + Number(e.amount), 0) ?? 0
      const finalAvailable = currentAvailable - amount

      // DEBUG CHECK Log these values before submission
      console.log('Agent Fund Limit:', fundLimit)
      console.log('Current Available Balance:', currentAvailable)
      console.log('Active Loans Total:', activeLoansTotal)
      console.log('Collections Total:', collectionsTotal)
      console.log('Expenses Total:', expensesTotal)
      console.log('Requested Loan Amount:', amount)
      console.log('Final Available Balance:', finalAvailable)

      // VALIDATION RULE
      if (amount > currentAvailable) {
        throw new Error('Insufficient Agent Wallet Balance')
      }

      addProgress('Uploading remaining documents...')
      const finalData = await uploadSelectedFiles()

      addProgress('Creating borrower profile...')
      const combinedAddress = `Present: ${finalData.present_address} | Permanent: ${finalData.permanent_address}`

      const { data: borrower, error: borrowerError } = await supabase
        .from('borrowers')
        .insert({
          branch_id: agent!.branch_id,
          agent_id: agent!.id,
          name: finalData.name,
          father_name: finalData.father_name,
          gender: finalData.gender,
          dob: finalData.dob,
          mobile: finalData.mobile,
          alternate_mobile: finalData.alternate_mobile || null,
          aadhaar: finalData.aadhaar,
          address: combinedAddress,
          village_id: finalData.village_id,
          photo_url: finalData.photo_url,
          aadhaar_front_url: finalData.aadhaar_front_url,
          aadhaar_back_url: finalData.aadhaar_back_url,
          status: 'ACTIVE',
        })
        .select()
        .single()

      if (borrowerError) throw borrowerError

      addProgress('Registering loan application...')
      const formattedRemarks = [
        `Repayment Type: ${finalData.repayment_type}`,
      ].join(' | ')

      const { data: loanApp, error: loanAppError } = await supabase
        .from('loan_applications')
        .insert({
          borrower_id: borrower.id,
          agent_id: agent!.id,
          branch_id: agent!.branch_id,
          loan_amount: Number(finalData.loan_amount),
          interest_rate: Number(finalData.interest_rate),
          duration_months: (() => {
            const val = Number(finalData.duration_value)
            const unit = finalData.duration_unit
            if (unit === 'DAYS') return Math.ceil(val / 30)
            if (unit === 'WEEKS') return Math.ceil(val / 4)
            return val
          })(),
          repayment_frequency: finalData.repayment_frequency,
          duration_value: Number(finalData.duration_value),
          duration_unit: finalData.duration_unit,
          installment_amount: previewCalculation?.installmentAmount ?? null,
          number_of_installments: previewCalculation?.numberOfInstallments ?? null,
          purpose: finalData.purpose,
          remarks: formattedRemarks,
          start_date: finalData.start_date || new Date().toISOString().split('T')[0],
          status: 'PENDING',
        })
        .select()
        .single()

      if (loanAppError) throw loanAppError

      addProgress('Auto-approving and disbursing loan...')
      const { data: loanId, error: approveError } = await supabase.rpc('approve_loan_application', {
        app_id: loanApp.id,
        reviewer_id: agent!.profile_id
      })
      if (approveError) throw approveError

      addProgress('Recording activity log...')
      await logAudit('SUBMIT_LOAN_APPLICATION', 'loan_applications', loanApp.id, {
        loan_id: loanId,
        loan_amount: Number(finalData.loan_amount),
        duration_months: Number(finalData.duration_value),
        repayment_frequency: finalData.repayment_frequency,
        duration_value: Number(finalData.duration_value),
        duration_unit: finalData.duration_unit,
        installment_amount: previewCalculation?.installmentAmount ?? null,
        number_of_installments: previewCalculation?.numberOfInstallments ?? null,
        borrower_id: borrower.id,
        borrower_details: {
          name: finalData.name,
          father_name: finalData.father_name,
          dob: finalData.dob,
          gender: finalData.gender,
          mobile: finalData.mobile,
          alternate_mobile: finalData.alternate_mobile,
          aadhaar: finalData.aadhaar,
          address_details: {
            present: finalData.present_address,
            permanent: finalData.permanent_address,
            village_name: finalData.village_name,
          },
        },
      })

      addProgress('Notifying administrators...')
      await notifyBranchAdmins(
        agent!.branch_id,
        'Loan Auto-Approved',
        `A new loan of ${formatCurrency(Number(finalData.loan_amount))} for ${finalData.name} has been auto-approved and disbursed.`,
        'LOAN_APPROVED',
        'loans',
        loanId
      )

      addProgress('Success!')
      setSubmitSuccess(true)
      localStorage.removeItem(`loan_tracker_draft_agent_${agent!.id}`)
      if (onSuccess) onSuccess()
    } catch (err: any) {
      console.error('Submission error:', err)
      setSubmissionError(err.message || 'An unexpected error occurred during submission.')
    }
  }

  const getFilePreviewSrc = (file: File | null, url: string | null) => {
    if (file) {
      return URL.createObjectURL(file)
    }
    return url || ''
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && !submitSuccess) {
      handleSaveDraft()
    } else {
      onOpenChange(nextOpen)
    }
  }

  if (!agent) return null

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-w-[850px] w-full max-h-[92vh] flex flex-col p-0 overflow-hidden bg-background">
          {/* Wizard Header */}
          <DialogHeader className="px-6 py-4 border-b border-border/50 flex flex-row justify-between items-center bg-muted/10 shrink-0">
            <div>
              <DialogTitle className="text-xl font-bold text-foreground">New Loan Application</DialogTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Disburse loan instantly by submitting borrower and loan details.
              </p>
            </div>
            {!submitSuccess && !showDraftPrompt && (
              <Button variant="outline" size="sm" onClick={handleSaveDraft} disabled={isUploading} className="text-xs">
                <Save className="h-3.5 w-3.5 mr-1" />
                Save Draft
              </Button>
            )}
          </DialogHeader>

          {/* Draft Prompt Overlay */}
          {showDraftPrompt ? (
            <div className="p-10 flex flex-col items-center justify-center space-y-4 text-center">
              <AlertCircle className="h-12 w-12 text-amber-500 animate-bounce" />
              <div>
                <h3 className="text-lg font-bold">Draft Application Found</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  You have an incomplete application saved. Would you like to resume it?
                </p>
              </div>
              <div className="flex gap-4">
                <Button onClick={handleResumeDraft} className="bg-violet-600 hover:bg-violet-700">
                  Resume Draft
                </Button>
                <Button variant="destructive" onClick={handleDiscardDraft}>
                  Discard & Start Fresh
                </Button>
              </div>
            </div>
          ) : submitSuccess ? (
            <div className="p-10 flex flex-col items-center justify-center space-y-4 text-center">
              <CheckCircle2 className="h-16 w-16 text-emerald-500" />
              <div>
                <h3 className="text-xl font-bold text-foreground">Loan Created & Disbursed!</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Borrower profile has been saved, the loan is active, and repayments schedules are active immediately.
                </p>
              </div>
              <Button onClick={() => { onOpenChange(false); resetWizard(); }} className="bg-violet-600 hover:bg-violet-700 px-6">
                Done
              </Button>
            </div>
          ) : (
            <>
              {/* Form Content Body (Scrollable) */}
              <div className="flex-1 p-6 overflow-y-auto space-y-8">
                {submissionProgress.length > 0 && !submissionError && !submitSuccess && (
                  <div className="p-4 border rounded-xl bg-violet-500/5 border-violet-500/20 space-y-2">
                    <p className="text-xs font-bold text-violet-400 flex items-center gap-2">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Processing Application Submission...
                    </p>
                    <div className="text-[11px] font-mono text-muted-foreground pl-5 space-y-0.5">
                      {submissionProgress.map((msg, i) => (
                        <p key={i} className={i === submissionProgress.length - 1 ? "text-violet-400 font-bold" : ""}>
                          ✓ {msg}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {submissionError && (
                  <div className="p-4 border rounded-xl bg-destructive/5 border-destructive/20 space-y-2">
                    <p className="text-xs font-bold text-destructive flex items-center gap-2">
                      <AlertCircle className="h-4 w-4" /> Submission Failed
                    </p>
                    <p className="text-xs text-muted-foreground pl-6">{submissionError}</p>
                    <div className="pl-6 pt-1">
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={submitApplication}>
                        Retry Submission
                      </Button>
                    </div>
                  </div>
                )}

                {/* Section 1: Borrower Information */}
                <div className="space-y-4">
                  <h3 className="text-base font-bold flex items-center gap-2 text-violet-400 border-b pb-2">
                    <User className="h-4.5 w-4.5" /> Borrower Information
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="name">Full Name <span className="text-destructive">*</span></Label>
                      <Input
                        id="name"
                        value={formData.name}
                        placeholder="Enter borrower full name"
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="father_name">Father / Husband Name <span className="text-destructive">*</span></Label>
                      <Input
                        id="father_name"
                        value={formData.father_name}
                        placeholder="Enter father or husband name"
                        onChange={(e) => setFormData({ ...formData, father_name: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Gender <span className="text-destructive">*</span></Label>
                      <Select value={formData.gender} onValueChange={(val) => setFormData({ ...formData, gender: val })}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select gender" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="MALE">Male</SelectItem>
                          <SelectItem value="FEMALE">Female</SelectItem>
                          <SelectItem value="OTHER">Other</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="dob">Date of Birth <span className="text-destructive">*</span></Label>
                      <Input
                        id="dob"
                        type="date"
                        value={formData.dob}
                        onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="mobile">Mobile Number (10 digits) <span className="text-destructive">*</span></Label>
                      <Input
                        id="mobile"
                        type="tel"
                        maxLength={10}
                        placeholder="10-digit mobile number"
                        value={formData.mobile}
                        onChange={(e) => setFormData({ ...formData, mobile: e.target.value.replace(/\D/g, '') })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="alternate_mobile">Alternate Mobile Number</Label>
                      <Input
                        id="alternate_mobile"
                        type="tel"
                        maxLength={10}
                        placeholder="Optional alternate mobile"
                        value={formData.alternate_mobile}
                        onChange={(e) => setFormData({ ...formData, alternate_mobile: e.target.value.replace(/\D/g, '') })}
                      />
                    </div>
                    <div className="space-y-2 md:col-span-2">
                      <Label htmlFor="aadhaar">Aadhaar Number (12 digits) <span className="text-destructive">*</span></Label>
                      <Input
                        id="aadhaar"
                        type="text"
                        maxLength={12}
                        placeholder="12-digit Aadhaar number"
                        value={formData.aadhaar}
                        onChange={(e) => setFormData({ ...formData, aadhaar: e.target.value.replace(/\D/g, '') })}
                      />
                    </div>
                  </div>
                </div>

                {/* Section 2: Address Information */}
                <div className="space-y-4 pt-2">
                  <h3 className="text-base font-bold flex items-center gap-2 text-violet-400 border-b pb-2">
                    <Map className="h-4.5 w-4.5" /> Address Details & Location
                  </h3>
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="present_address">Present Address <span className="text-destructive">*</span></Label>
                        <Textarea
                          id="present_address"
                          rows={3}
                          placeholder="Borrower's current residential address"
                          value={formData.present_address}
                          onChange={(e) => setFormData({ ...formData, present_address: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="permanent_address">Permanent Address <span className="text-destructive">*</span></Label>
                        <Textarea
                          id="permanent_address"
                          rows={3}
                          placeholder="Borrower's permanent residential address"
                          value={formData.permanent_address}
                          onChange={(e) => setFormData({ ...formData, permanent_address: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label>Assigned Location / Village <span className="text-destructive">*</span></Label>
                      <Select
                        value={formData.village_id}
                        onValueChange={(val) => {
                          const selectedVillage = villages?.find((v) => v.id === val)
                          if (selectedVillage) {
                            setFormData((prev) => ({
                              ...prev,
                              village_id: val,
                              village_name: selectedVillage.village_name,
                            }))
                          }
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Choose borrower operational location" />
                        </SelectTrigger>
                        <SelectContent>
                          {villages?.map((v) => (
                            <SelectItem key={v.id} value={v.id}>
                              {v.village_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-[11px] text-muted-foreground">
                        Only active operational locations assigned to your agent account are available for selection.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Section 3: Loan Information */}
                <div className="space-y-4 pt-2">
                  <h3 className="text-base font-bold flex items-center gap-2 text-violet-400 border-b pb-2">
                    <DollarSign className="h-4.5 w-4.5" /> Loan Settings & Purpose
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="l_amount">Loan Amount (INR) <span className="text-destructive">*</span></Label>
                      <Input
                        id="l_amount"
                        type="number"
                        placeholder="e.g. 50000"
                        value={formData.loan_amount}
                        onChange={(e) => setFormData({ ...formData, loan_amount: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="l_purpose">Loan Purpose <span className="text-destructive">*</span></Label>
                      <Input
                        id="l_purpose"
                        placeholder="e.g. Business inventory, Dairy development"
                        value={formData.purpose}
                        onChange={(e) => setFormData({ ...formData, purpose: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2 md:col-span-2">
                      <Label>Loan Repayment Type <span className="text-destructive">*</span></Label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {[
                          {
                            id: 'DAILY',
                            name: 'Daily Loan',
                            details: '120 Days Plan @ 20% Interest',
                            inst: '120 Daily Installments'
                          },
                          {
                            id: 'WEEKLY',
                            name: 'Weekly Loan',
                            details: '12 Weeks Plan @ 20% Interest',
                            inst: '12 Weekly Installments'
                          },
                          {
                            id: 'MONTHLY',
                            name: 'Monthly Loan',
                            details: '12 Months Plan @ 20% Interest',
                            inst: '12 Monthly Installments'
                          }
                        ].map((plan) => {
                          const isSelected = formData.loan_type === plan.id || (!formData.loan_type && formData.repayment_frequency === plan.id)
                          return (
                            <button
                              key={plan.id}
                              type="button"
                              onClick={() => {
                                setFormData((prev) => ({
                                  ...prev,
                                  loan_type: plan.id,
                                  interest_rate: '20',
                                  duration_value: plan.id === 'DAILY' ? '120' : '12',
                                  duration_unit: plan.id === 'DAILY' ? 'DAYS' : plan.id === 'WEEKLY' ? 'WEEKS' : 'MONTHS',
                                  repayment_frequency: plan.id,
                                  repayment_type: plan.id === 'DAILY' ? 'Daily EMI' : plan.id === 'WEEKLY' ? 'Weekly EMI' : 'Monthly EMI',
                                  duration_months: plan.id === 'DAILY' ? '4' : plan.id === 'WEEKLY' ? '3' : '12',
                                }))
                              }}
                              className={`flex flex-col text-left p-3.5 rounded-xl border transition-all duration-200 cursor-pointer ${
                                isSelected
                                  ? 'border-violet-600 bg-violet-600/10 shadow-sm ring-1 ring-violet-600'
                                  : 'border-border bg-card/20 hover:border-violet-500/30 hover:bg-card/40'
                              }`}
                            >
                              <div className="flex items-center justify-between w-full">
                                <span className="font-bold text-sm text-foreground">{plan.name}</span>
                                <div className={`h-4.5 w-4.5 rounded-full border flex items-center justify-center ${
                                  isSelected ? 'border-violet-600 bg-violet-600 text-white' : 'border-muted-foreground/60'
                                }`}>
                                  {isSelected && <Check className="h-3 w-3" />}
                                </div>
                              </div>
                              <span className="text-[11px] text-muted-foreground mt-1.5">{plan.details}</span>
                              <span className="text-[10px] text-violet-400 font-semibold mt-0.5">{plan.inst}</span>
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 md:col-span-2">
                      <div className="space-y-2">
                        <Label htmlFor="l_interest_rate">Interest Rate (%) <span className="text-destructive">*</span></Label>
                        <Input
                          id="l_interest_rate"
                          type="number"
                          placeholder="e.g. 20"
                          value={formData.interest_rate}
                          onChange={(e) => setFormData({ ...formData, interest_rate: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="l_duration">
                          {formData.repayment_frequency === 'DAILY'
                            ? 'Duration (Days)'
                            : formData.repayment_frequency === 'WEEKLY'
                            ? 'Duration (Weeks)'
                            : 'Duration (Months)'}{' '}
                          <span className="text-destructive">*</span>
                        </Label>
                        <Input
                          id="l_duration"
                          type="number"
                          placeholder={formData.repayment_frequency === 'DAILY' ? '120' : '12'}
                          value={formData.duration_value}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormData((prev) => ({
                              ...prev,
                              duration_value: val,
                              duration_months: (() => {
                                const numVal = Number(val)
                                if (prev.duration_unit === 'DAYS') return String(Math.ceil(numVal / 30))
                                if (prev.duration_unit === 'WEEKS') return String(Math.ceil(numVal / 4))
                                return val
                              })()
                            }))
                          }}
                        />
                      </div>
                    </div>

                    {/* Loan Date Fields */}
                    <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                      {/* Start Date Picker */}
                      <div className="space-y-2">
                        <Label htmlFor="loan_start_date">
                          Loan Start Date <span className="text-destructive">*</span>
                        </Label>
                        <Input
                          id="loan_start_date"
                          type="date"
                          value={formData.start_date}
                          onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                        />
                        <p className="text-[11px] text-muted-foreground">The date from which the loan repayment schedule begins.</p>
                      </div>

                      {/* End Date (Read-only) */}
                      <div className="space-y-2">
                        <Label htmlFor="loan_end_date">Loan End Date <span className="text-xs text-muted-foreground font-normal">(Auto Calculated)</span></Label>
                        <div
                          id="loan_end_date"
                          className={`flex h-10 w-full items-center rounded-md border px-3 py-2 text-sm font-semibold ${
                            computedEndDate
                              ? 'border-emerald-500/40 bg-emerald-500/5 text-emerald-400'
                              : 'border-border/50 bg-muted/20 text-muted-foreground'
                          }`}
                        >
                          {computedEndDate ? formatDateDisplay(computedEndDate) : 'Select start date & duration'}
                        </div>
                        <p className="text-[11px] text-muted-foreground">Automatically calculated. Cannot be edited manually.</p>
                      </div>
                    </div>

                    {/* Date Summary Panel */}
                    {formData.start_date && computedEndDate && (
                      <div className="md:col-span-2 rounded-xl border border-violet-500/20 bg-violet-500/5 p-4 space-y-2">
                        <p className="text-xs font-bold text-violet-400 flex items-center gap-1.5">
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/></svg>
                          Loan Date Summary
                        </p>
                        <div className="grid grid-cols-3 gap-3 text-[11px]">
                          <div className="space-y-0.5">
                            <p className="text-muted-foreground">Start Date</p>
                            <p className="font-bold text-foreground">{formatDateDisplay(new Date(formData.start_date))}</p>
                          </div>
                          <div className="space-y-0.5">
                            <p className="text-muted-foreground">End Date</p>
                            <p className="font-bold text-emerald-400">{formatDateDisplay(computedEndDate)}</p>
                          </div>
                          <div className="space-y-0.5">
                            <p className="text-muted-foreground">Duration</p>
                            <p className="font-bold text-foreground">
                              {formData.duration_value} {formData.duration_unit === 'DAYS' ? 'Days' : formData.duration_unit === 'WEEKS' ? 'Weeks' : 'Months'}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Calculations summary preview */}
                  {previewCalculation && (
                    <div className="mt-4 p-4 rounded-xl border border-violet-500/20 bg-violet-500/5 space-y-2">
                      <p className="font-semibold text-violet-400 text-xs flex items-center gap-1.5">
                        <DollarSign className="h-4 w-4" /> Calculated Repayment Schedule Preview
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-[11px] pt-1">
                        <div>
                          <p className="text-muted-foreground">Interest Amount ({formData.interest_rate}%)</p>
                          <p className="font-bold text-sm text-foreground">{formatCurrency(previewCalculation.interestAmount)}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Duration</p>
                          <p className="font-bold text-sm text-foreground">
                            {formData.duration_value} {formData.duration_unit?.toLowerCase()}
                          </p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Total Repayable</p>
                          <p className="font-bold text-sm text-foreground">{formatCurrency(previewCalculation.totalAmount)}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground font-semibold">
                            {formData.repayment_frequency === 'DAILY' ? 'Daily EMI Amount' : formData.repayment_frequency === 'WEEKLY' ? 'Weekly EMI Amount' : 'Monthly EMI Amount'}
                          </p>
                          <p className="font-bold text-sm text-violet-400">
                            {formatCurrency(previewCalculation.installmentAmount)}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Section 4: Documents Upload */}
                <div className="space-y-4 pt-2">
                  <h3 className="text-base font-bold flex items-center gap-2 text-violet-400 border-b pb-2">
                    <Upload className="h-4.5 w-4.5" /> Required Documents Upload
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                    {/* Borrower Photo */}
                    <div className="space-y-2.5">
                      <Label className="text-xs font-semibold">Borrower Photo *</Label>
                      <div className="border border-dashed rounded-xl p-3 flex flex-col items-center gap-3 bg-muted/5 min-h-[190px] justify-between">
                        {getFilePreviewSrc(files.photo_file, formData.photo_url) ? (
                          <img src={getFilePreviewSrc(files.photo_file, formData.photo_url)} className="h-24 w-full object-cover rounded-lg border border-violet-500/20" alt="Borrower Preview" />
                        ) : (
                          <div className="h-24 w-full rounded-lg bg-violet-500/5 border border-violet-500/10 flex items-center justify-center text-[10px] text-muted-foreground text-center px-2">No photo selected</div>
                        )}
                        <div className="flex gap-1.5 w-full">
                          <Button type="button" variant="outline" size="sm" className="h-7 text-[10px] flex-1 px-1.5" onClick={() => openCamera('photo')}>
                            <Camera className="h-3 w-3 mr-1 text-violet-400" /> Camera
                          </Button>
                          <Button type="button" variant="outline" size="sm" className="h-7 text-[10px] flex-1 px-1.5" onClick={() => photoInputRef.current?.click()}>
                            <Upload className="h-3 w-3 mr-1 text-violet-400" /> Upload
                          </Button>
                          {getFilePreviewSrc(files.photo_file, formData.photo_url) && (
                            <Button type="button" variant="destructive" size="icon" className="h-7 w-7 text-xs shrink-0" onClick={() => clearFile('photo')}>
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          )}
                        </div>
                        <input type="file" ref={photoInputRef} accept="image/*" className="hidden" onChange={(e) => setFiles({ ...files, photo_file: e.target.files?.[0] || null })} />
                      </div>
                    </div>

                    {/* Aadhaar Front */}
                    <div className="space-y-2.5">
                      <Label className="text-xs font-semibold">Aadhaar Front Document *</Label>
                      <div className="border border-dashed rounded-xl p-3 flex flex-col items-center gap-3 bg-muted/5 min-h-[190px] justify-between">
                        {getFilePreviewSrc(files.aadhaar_front_file, formData.aadhaar_front_url) ? (
                          <img src={getFilePreviewSrc(files.aadhaar_front_file, formData.aadhaar_front_url)} className="h-24 w-full object-cover rounded-lg border border-violet-500/20" alt="Aadhaar Front Preview" />
                        ) : (
                          <div className="h-24 w-full rounded-lg bg-violet-500/5 border border-violet-500/10 flex items-center justify-center text-[10px] text-muted-foreground text-center px-2">No front document</div>
                        )}
                        <div className="flex gap-1.5 w-full">
                          <Button type="button" variant="outline" size="sm" className="h-7 text-[10px] flex-1 px-1.5" onClick={() => openCamera('aadhaar_front')}>
                            <Camera className="h-3 w-3 mr-1 text-violet-400" /> Camera
                          </Button>
                          <Button type="button" variant="outline" size="sm" className="h-7 text-[10px] flex-1 px-1.5" onClick={() => aadhaarFrontInputRef.current?.click()}>
                            <Upload className="h-3 w-3 mr-1 text-violet-400" /> Upload
                          </Button>
                          {getFilePreviewSrc(files.aadhaar_front_file, formData.aadhaar_front_url) && (
                            <Button type="button" variant="destructive" size="icon" className="h-7 w-7 text-xs shrink-0" onClick={() => clearFile('aadhaar_front')}>
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          )}
                        </div>
                        <input type="file" ref={aadhaarFrontInputRef} accept="image/*" className="hidden" onChange={(e) => setFiles({ ...files, aadhaar_front_file: e.target.files?.[0] || null })} />
                      </div>
                    </div>

                    {/* Aadhaar Back */}
                    <div className="space-y-2.5">
                      <Label className="text-xs font-semibold">Aadhaar Back Document *</Label>
                      <div className="border border-dashed rounded-xl p-3 flex flex-col items-center gap-3 bg-muted/5 min-h-[190px] justify-between">
                        {getFilePreviewSrc(files.aadhaar_back_file, formData.aadhaar_back_url) ? (
                          <img src={getFilePreviewSrc(files.aadhaar_back_file, formData.aadhaar_back_url)} className="h-24 w-full object-cover rounded-lg border border-violet-500/20" alt="Aadhaar Back Preview" />
                        ) : (
                          <div className="h-24 w-full rounded-lg bg-violet-500/5 border border-violet-500/10 flex items-center justify-center text-[10px] text-muted-foreground text-center px-2">No back document</div>
                        )}
                        <div className="flex gap-1.5 w-full">
                          <Button type="button" variant="outline" size="sm" className="h-7 text-[10px] flex-1 px-1.5" onClick={() => openCamera('aadhaar_back')}>
                            <Camera className="h-3 w-3 mr-1 text-violet-400" /> Camera
                          </Button>
                          <Button type="button" variant="outline" size="sm" className="h-7 text-[10px] flex-1 px-1.5" onClick={() => aadhaarBackInputRef.current?.click()}>
                            <Upload className="h-3 w-3 mr-1 text-violet-400" /> Upload
                          </Button>
                          {getFilePreviewSrc(files.aadhaar_back_file, formData.aadhaar_back_url) && (
                            <Button type="button" variant="destructive" size="icon" className="h-7 w-7 text-xs shrink-0" onClick={() => clearFile('aadhaar_back')}>
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          )}
                        </div>
                        <input type="file" ref={aadhaarBackInputRef} accept="image/*" className="hidden" onChange={(e) => setFiles({ ...files, aadhaar_back_file: e.target.files?.[0] || null })} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Sticky Action Footer */}
              <div className="px-6 py-4 border-t border-border/50 bg-card shrink-0 flex gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => handleOpenChange(false)}
                  disabled={isUploading}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  className="flex-1 bg-violet-600 hover:bg-violet-700"
                  onClick={submitApplication}
                  disabled={isUploading}
                >
                  {isUploading ? 'Uploading Docs...' : 'Submit Loan'}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Live Webcam Dialog for Desktop */}
      <Dialog open={cameraOpen} onOpenChange={(open) => { if (!open) closeCamera() }}>
        <DialogContent className="max-w-md bg-background">
          <DialogHeader>
            <DialogTitle className="text-foreground">Take Live Photo</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="relative aspect-video rounded-xl overflow-hidden bg-black border border-border/50">
              <video ref={videoRef} className="w-full h-full object-cover" playsInline muted />
            </div>
            <div className="flex justify-between items-center pt-2 border-t">
              <Button type="button" variant="outline" size="sm" onClick={toggleCamera}>
                Flip Camera
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={closeCamera}>
                  Cancel
                </Button>
                <Button type="button" className="bg-violet-600 hover:bg-violet-700 size-sm text-white" onClick={capturePhoto}>
                  Capture Photo
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
