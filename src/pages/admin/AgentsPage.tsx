import { useState, useEffect, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Pencil, Ban, MapPin, Key, Eye, Trash2, Loader2, RefreshCw, Camera, Upload, X, ChevronDown, Check, Search, Coins } from 'lucide-react'
import { uploadFile, buildStoragePath } from '@/lib/storage'
import { capturePhoto } from '@/hooks/useCapacitor'
import { Capacitor } from '@capacitor/core'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import { useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { ChangePasswordDialog } from '@/components/layout/ChangePasswordDialog'
import { useAuthStore } from '@/stores/auth-store'
import { logAudit } from '@/lib/audit'
import { generateEmployeeId, formatCurrency, cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { TableSkeleton } from '@/components/ui/loading'
import type { Agent, Village } from '@/types/database'

interface AgentForm {
  email: string
  full_name: string
  phone: string
  alternate_mobile: string
  present_address: string
  permanent_address: string
  aadhaar_number: string
  employee_id: string
  fund_limit: string
  password?: string
  confirm_password?: string
}

const emptyForm: AgentForm = {
  email: '',
  full_name: '',
  phone: '',
  alternate_mobile: '',
  present_address: '',
  permanent_address: '',
  aadhaar_number: '',
  employee_id: '',
  fund_limit: '0',
  password: '',
  confirm_password: '',
}

export default function AdminAgentsPage() {
  const { admin } = useAuthStore()
  const branchId = admin?.branch_id
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null)
  const [form, setForm] = useState<AgentForm>(emptyForm)
  const [selectedLocations, setSelectedLocations] = useState<string[]>([])
  const [isDropdownOpen, setIsDropdownOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const dropdownRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false)
        setSearchQuery('')
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  useEffect(() => {
    if (isDropdownOpen && searchInputRef.current) {
      searchInputRef.current.focus()
    }
  }, [isDropdownOpen])

  const [changePasswordOpen, setChangePasswordOpen] = useState(false)
  const [selectedAgentForPassword, setSelectedAgentForPassword] = useState<Agent | null>(null)

  // Collect Cash States
  const [collectDialogOpen, setCollectDialogOpen] = useState(false)
  const [selectedAgentForCollection, setSelectedAgentForCollection] = useState<Agent | null>(null)
  const [collectAmount, setCollectAmount] = useState('')
  const [collectReason, setCollectReason] = useState('')
  const [collectNotes, setCollectNotes] = useState('')

  // Profile photo states
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Webcam states for desktop
  const [cameraOpen, setCameraOpen] = useState(false)
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)

  const openCamera = async () => {
    setCameraOpen(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' }
      })
      setVideoStream(stream)
    } catch (err) {
      console.error('Camera access error:', err)
      toast.error('Failed to access camera. Please check device permissions.')
      setCameraOpen(false)
    }
  }

  const closeCamera = () => {
    if (videoStream) {
      videoStream.getTracks().forEach((track) => track.stop())
    }
    setVideoStream(null)
    setCameraOpen(false)
  }

  const handleCapture = () => {
    const video = videoRef.current
    if (!video) return

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 640
    canvas.height = video.videoHeight || 480
    const ctx = canvas.getContext('2d')

    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      canvas.toBlob(
        (blob) => {
          if (blob) {
            const fileName = `agent-photo-${Date.now()}.jpg`
            const file = new File([blob], fileName, { type: 'image/jpeg' })
            setSelectedPhotoFile(file)
            setPhotoPreviewUrl(URL.createObjectURL(file))
            toast.success('Photo captured successfully!')
            closeCamera()
          }
        },
        'image/jpeg',
        0.9
      )
    }
  }

  useEffect(() => {
    if (cameraOpen && videoStream && videoRef.current) {
      videoRef.current.srcObject = videoStream
      videoRef.current.play().catch(err => console.error("Error playing video:", err))
    }
  }, [cameraOpen, videoStream])

  useEffect(() => {
    return () => {
      if (videoStream) {
        videoStream.getTracks().forEach((track) => track.stop())
      }
    }
  }, [videoStream])

  // Transfer state
  const [transferDialogOpen, setTransferDialogOpen] = useState(false)
  const [agentToTransfer, setAgentToTransfer] = useState<Agent | null>(null)
  const [transferTargetId, setTransferTargetId] = useState('')
  const [manageVillagesOpen, setManageVillagesOpen] = useState(false)

  // Delete state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [agentToDelete, setAgentToDelete] = useState<Agent | null>(null)
  const [counts, setCounts] = useState<{
    borrower_count: number
    application_count: number
    active_loan_count: number
    collection_count: number
    recovery_task_count: number
  } | null>(null)
  const [loadingCounts, setLoadingCounts] = useState(false)
  const [deleteOption, setDeleteOption] = useState<'transfer' | 'delete_if_empty'>('transfer')
  const [transferTargetAgentId, setTransferTargetAgentId] = useState<string>('')

  useEffect(() => {
    if (agentToDelete) {
      setLoadingCounts(true)
      setCounts(null)
      supabase.rpc('get_agent_record_counts', { p_agent_id: agentToDelete.id })
        .then(({ data, error }) => {
          if (error) {
            console.error(error)
            toast.error('Failed to load agent record counts')
          } else if (data && data.length > 0) {
            const row = data[0] as any
            setCounts({
              borrower_count: Number(row.borrower_count),
              application_count: Number(row.application_count),
              active_loan_count: Number(row.active_loan_count),
              collection_count: Number(row.collection_count),
              recovery_task_count: Number(row.recovery_task_count),
            })
          }
          setLoadingCounts(false)
        })
    }
  }, [agentToDelete])

  function openChangePassword(agent: Agent) {
    setSelectedAgentForPassword(agent)
    setChangePasswordOpen(true)
  }

  const { data: agents, isLoading } = useQuery({
    queryKey: ['branch-agents-details', branchId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('agents')
        .select(`
          *, 
          profile:profiles(*),
          borrowers:borrowers(id),
          loans:loans(id, status, total_amount, outstanding_balance),
          emi_collections(amount),
          agent_villages(village:villages(id, village_name))
        `)
        .eq('branch_id', branchId!)
        .order('created_at', { ascending: false })

      if (error) throw error
      return data as any[]
    },
    enabled: !!branchId,
  })

  const { data: villages } = useQuery({
    queryKey: ['branch-villages', branchId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('villages')
        .select('*')
        .eq('branch_id', branchId!)
        .eq('status', 'ACTIVE')
        .order('village_name')

      if (error) throw error
      return data as Village[]
    },
    enabled: !!branchId,
  })

  const filteredLocations = (villages ?? []).filter((v) =>
    v.village_name.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const saveMutation = useMutation({
    mutationFn: async () => {
      let photoUrl = editingAgent?.profile?.profile_photo_url || editingAgent?.profile_photo_url || null

      if (selectedPhotoFile) {
        try {
          const path = buildStoragePath('agent-photos/' + (form.employee_id || 'temp'), selectedPhotoFile.name)
          const uploadedUrl = await uploadFile('borrower-photos', path, selectedPhotoFile)
          if (uploadedUrl) {
            photoUrl = uploadedUrl
          }
        } catch (uploadErr: any) {
          console.error('Profile photo upload failure:', uploadErr)
          throw new Error(`Failed to upload profile photo: ${uploadErr.message}`)
        }
      }

      if (!selectedLocations || selectedLocations.length === 0) {
        throw new Error('At least one operational location must be assigned to the agent')
      }

      if (!form.full_name.trim()) {
        throw new Error('Full Name is required')
      }
      if (!form.phone.trim()) {
        throw new Error('Mobile Number is required')
      }
      if (!form.aadhaar_number.trim()) {
        throw new Error('Aadhaar Number is required')
      }
      const aadhaarRegex = /^\d{12}$/
      if (!aadhaarRegex.test(form.aadhaar_number.trim())) {
        throw new Error('Aadhaar Number must be exactly 12 digits')
      }
      if (!form.employee_id.trim()) {
        throw new Error('Employee ID is required')
      }

      if (editingAgent) {
        const { error: profileError } = await supabase
          .from('profiles')
          .update({ 
            full_name: form.full_name, 
            phone: form.phone,
            alternate_mobile: form.alternate_mobile || null,
            present_address: form.present_address || null,
            permanent_address: form.permanent_address || null,
            aadhaar_number: form.aadhaar_number || null,
            profile_photo_url: photoUrl,
            avatar_url: photoUrl
          })
          .eq('id', editingAgent.profile_id)

        if (profileError) {
          console.error('Failed to save agent profile in profiles:', profileError)
          throw new Error(`Failed to save agent profile: ${profileError.message}`)
        }

        const { error } = await supabase
          .from('agents')
          .update({
            employee_id: form.employee_id,
            fund_limit: Number(form.fund_limit),
            profile_photo_url: photoUrl
          })
          .eq('id', editingAgent.id)

        if (error) {
          console.error('Failed to save agent profile in agents:', error)
          throw new Error(`Failed to save agent profile: ${error.message}`)
        }

        // Delete existing location mappings
        const { error: delErr } = await supabase
          .from('agent_villages')
          .delete()
          .eq('agent_id', editingAgent.id)
        if (delErr) {
          console.error('Failed to delete old agent location mappings:', delErr)
          throw new Error(`Failed to update assigned locations: ${delErr.message}`)
        }

        // Insert new location mappings
        if (selectedLocations.length > 0) {
          const { error: insErr } = await supabase
            .from('agent_villages')
            .insert(
              selectedLocations.map((vId) => ({
                agent_id: editingAgent.id,
                village_id: vId
              }))
            )
          if (insErr) {
            console.error('Failed to insert new agent location mappings:', insErr)
            throw new Error(`Failed to update assigned locations: ${insErr.message}`)
          }
        }

        await logAudit('UPDATE_AGENT', 'agents', editingAgent.id, { ...form, profile_photo_url: photoUrl })
        return null
      } else {
        if (!selectedPhotoFile && !photoPreviewUrl) {
          throw new Error('Agent Profile Photo is required')
        }
        if (!form.email.trim()) {
          throw new Error('Email is required')
        }
        if (!form.password || !form.confirm_password) {
          throw new Error('Password and Confirm Password are required')
        }
        if (form.password !== form.confirm_password) {
          throw new Error('Passwords do not match')
        }

        const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/
        if (!passwordRegex.test(form.password)) {
          throw new Error('Password must be at least 8 characters and contain uppercase, lowercase, number, and special character.')
        }

        const { data, error } = await supabase.functions.invoke('create-agent', {
          body: {
            email: form.email,
            full_name: form.full_name,
            phone: form.phone,
            employee_id: form.employee_id || generateEmployeeId(),
            fund_limit: form.fund_limit,
            password: form.password,
          }
        })

        if (error) {
          let errorMessage = 'Failed to create agent'
          try {
            if (error.context) {
              const body = await error.context.json()
              errorMessage = body?.error || error.message || errorMessage
            } else {
              errorMessage = error.message || errorMessage
            }
          } catch (e) {
            errorMessage = error.message || errorMessage
          }

          // Map to user-friendly messages
          const lowerError = errorMessage.toLowerCase()
          if (lowerError.includes('email already exists') || lowerError.includes('already registered')) {
            errorMessage = 'Email already exists'
          } else if (lowerError.includes('password does not meet') || lowerError.includes('complexity')) {
            errorMessage = 'Password must be at least 8 characters and contain uppercase, lowercase, number, and special character.'
          } else if (lowerError.includes('unauthorized') || lowerError.includes('jwt')) {
            errorMessage = 'Failed to create auth account: Unauthorized access'
          } else if (lowerError.includes('permission denied') || lowerError.includes('policy')) {
            errorMessage = 'Database permission error: You do not have permissions to perform this action'
          }

          console.error('Agent creation Edge Function failing step detail:', error, errorMessage)
          throw new Error(errorMessage)
        }

        if (data && data.success) {
          // Update the agent/profile record with photo URL and other fields on client side
          const { data: agentRecord, error: fetchErr } = await supabase
            .from('agents')
            .select('profile_id')
            .eq('id', data.agent_id)
            .single()

          if (fetchErr) {
            console.error('Agent profile lookup failed:', fetchErr)
            throw new Error(`Failed to save agent profile: ${fetchErr.message}`)
          }

          if (agentRecord) {
            const { error: profUpErr } = await supabase
              .from('profiles')
              .update({ 
                profile_photo_url: photoUrl, 
                avatar_url: photoUrl,
                alternate_mobile: form.alternate_mobile || null,
                present_address: form.present_address || null,
                permanent_address: form.permanent_address || null,
                aadhaar_number: form.aadhaar_number || null
              })
              .eq('id', agentRecord.profile_id)
            if (profUpErr) {
              console.error('Profile photo URL and fields mapping failed:', profUpErr)
              throw new Error(`Failed to upload profile photo and details: ${profUpErr.message}`)
            }

            const { error: agUpErr } = await supabase
              .from('agents')
              .update({ profile_photo_url: photoUrl })
              .eq('id', data.agent_id)
            if (agUpErr) {
              console.error('Agent photo URL mapping failed:', agUpErr)
              throw new Error(`Failed to upload profile photo: ${agUpErr.message}`)
            }

            // Insert location mappings for the new agent
            if (selectedLocations.length > 0) {
              const { error: insErr } = await supabase
                .from('agent_villages')
                .insert(
                  selectedLocations.map((vId) => ({
                    agent_id: data.agent_id,
                    village_id: vId
                  }))
                )
              if (insErr) {
                console.error('Failed to insert agent location mappings:', insErr)
                throw new Error(`Failed to map assigned locations: ${insErr.message}`)
              }
            }
          }

          const { data: branchData, error: branchError } = await supabase
            .from('branches')
            .select('name')
            .eq('id', branchId!)
            .limit(1)
            .maybeSingle()

          if (branchError) {
            console.error('Agent Creation Audit branch lookup failed', branchError)
          }

          let newAgentRecord = null
          const { data: agentRecordData, error: agentRecordError } = await supabase
            .from('agents')
            .select('profile_id, profile:profiles(email, full_name)')
            .eq('id', data.agent_id)
            .limit(1)
            .maybeSingle()

          if (agentRecordError) {
            console.error('Agent Creation Audit agent lookup failed', agentRecordError)
          } else {
            newAgentRecord = agentRecordData as any
          }

          if (newAgentRecord) {
            await logAudit('Agent Created', 'agents', data.agent_id, {
              target: {
                id: newAgentRecord.profile_id,
                name: newAgentRecord.profile?.full_name || newAgentRecord.profile?.email,
                email: newAgentRecord.profile?.email,
                role: 'AGENT',
                profile_photo_url: photoUrl
              },
              branch: {
                id: branchId,
                name: branchData?.name || 'N/A',
              },
            })
          }
          return null
        } else {
          throw new Error(data?.error || 'Failed to create agent')
        }
      }
    },
    onSuccess: () => {
      toast.success(editingAgent ? 'Agent updated' : 'Agent created')
      queryClient.invalidateQueries({ queryKey: ['branch-agents'] })
      queryClient.invalidateQueries({ queryKey: ['branch-agents-details'] })
      closeDialog()
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const suspendMutation = useMutation({
    mutationFn: async (agent: Agent) => {
      const newStatus = agent.profile?.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED'
      const { data, error } = await supabase
        .from('profiles')
        .update({ status: newStatus })
        .eq('id', agent.profile_id)
        .select()

      if (error) {
        throw new Error(error.message || 'Database update failed')
      }

      if (!data || data.length === 0) {
        throw new Error('Failed to update agent status: Agent not found or permission denied')
      }

      const { data: branchData, error: branchError } = await supabase
        .from('branches')
        .select('name')
        .eq('id', agent.branch_id)
        .limit(1)
        .maybeSingle()

      if (branchError) {
        console.error('Agent Suspend Audit branch lookup failed', branchError)
      }

      await logAudit(
        newStatus === 'SUSPENDED' ? 'Agent Suspended' : 'Agent Activated',
        'agents',
        agent.id,
        {
          target: {
            id: agent.profile_id,
            name: agent.profile?.full_name || agent.profile?.email,
            email: agent.profile?.email,
            role: 'AGENT',
          },
          branch: {
            id: agent.branch_id,
            name: branchData?.name || 'N/A',
          },
        }
      )
      return newStatus
    },
    onSuccess: (newStatus) => {
      if (newStatus === 'SUSPENDED') {
        toast.success('Agent suspended successfully')
      } else {
        toast.success('Agent activated successfully')
      }
      queryClient.invalidateQueries({ queryKey: ['branch-agents'] })
      queryClient.invalidateQueries({ queryKey: ['branch-agents-details'] })
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const deleteMutation = useMutation({
    mutationFn: async ({ agent, option, targetAgentId }: { agent: Agent; option: 'transfer' | 'delete_if_empty'; targetAgentId?: string }) => {
      const { data, error } = await supabase.functions.invoke('delete-user', {
        body: {
          target_profile_id: agent.profile_id,
          delete_option: option,
          transfer_target_id: targetAgentId,
        },
      })

      if (error) {
        let errorMessage = 'Failed to delete agent'
        try {
          if (error.context) {
            const body = await error.context.json()
            errorMessage = body?.error || error.message || errorMessage
          } else {
            errorMessage = error.message || errorMessage
          }
        } catch (e) {
          errorMessage = error.message || errorMessage
        }
        throw new Error(errorMessage)
      }

      if (data && !data.success) {
        throw new Error(data.error || 'Failed to delete agent')
      }
    },
    onSuccess: async (_, variables) => {
      const { agent, option, targetAgentId } = variables
      toast.success('Agent deleted successfully')
      setDeleteDialogOpen(false)
      setAgentToDelete(null)
      setTransferTargetAgentId('')
      queryClient.invalidateQueries({ queryKey: ['branch-agents'] })
      queryClient.invalidateQueries({ queryKey: ['branch-agents-details'] })

      const oldName = agent.profile?.full_name ?? agent.profile?.email ?? 'Unknown'
      if (option === 'transfer' && targetAgentId) {
        const targetAgent = agents?.find(a => a.id === targetAgentId)
        const targetName = targetAgent?.profile?.full_name ?? targetAgent?.profile?.email ?? 'Unknown'
        await logAudit(
          `Agent ${oldName} deleted. All records transferred to ${targetName}.`,
          'agents',
          agent.id
        )
      } else {
        await logAudit(
          `Agent ${oldName} deleted.`,
          'agents',
          agent.id
        )
      }
    },
    onError: (err: Error) => toast.error(err.message),
  })

  // Independent transfer mutation
  const transferMutation = useMutation({
    mutationFn: async () => {
      if (!agentToTransfer || !transferTargetId) return
      const { error } = await supabase.rpc('transfer_agent_data', {
        p_old_agent_id: agentToTransfer.id,
        p_new_agent_id: transferTargetId,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      const oldName = agentToTransfer?.profile?.full_name ?? 'Agent'
      const targetAgent = agents?.find(a => a.id === transferTargetId)
      const targetName = targetAgent?.profile?.full_name ?? 'Target Agent'
      
      await logAudit(`Transferred all records of Agent ${oldName} to ${targetName}.`, 'agents', agentToTransfer!.id)
      
      toast.success('Agent data transferred successfully!')
      setTransferDialogOpen(false)
      setAgentToTransfer(null)
      setTransferTargetId('')
      queryClient.invalidateQueries({ queryKey: ['branch-agents'] })
      queryClient.invalidateQueries({ queryKey: ['branch-agents-details'] })
    },
    onError: (err: Error) => {
      toast.error('Transfer failed: ' + err.message)
    }
  })



  const [villageForm, setVillageForm] = useState({
    id: '',
    village_name: '',
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE'
  })
  const [villageSearch, setVillageSearch] = useState('')

  // Query to fetch villages list with agent and loan metrics
  const { data: villagesList = [], isLoading: isLoadingVillages, refetch: refetchVillages } = useQuery({
    queryKey: ['branch-villages-list-agents', branchId],
    queryFn: async () => {
      if (!branchId) return []
      
      const { data, error } = await supabase
        .from('villages')
        .select(`
          *,
          agent_villages(
            agent:agents(
              id,
              profile:profiles(full_name)
            )
          ),
          borrowers(
            id,
            loans(
              id,
              status,
              emi_collections(amount)
            )
          )
        `)
        .eq('branch_id', branchId)
        .order('village_name')

      if (error) throw error

      return data.map((v: any) => {
        const borrowersCount = v.borrowers?.length ?? 0
        let activeLoansCount = 0
        let collectionAmount = 0

        v.borrowers?.forEach((b: any) => {
          b.loans?.forEach((l: any) => {
            if (l.status === 'ACTIVE') {
              activeLoansCount++
            }
            l.emi_collections?.forEach((c: any) => {
              collectionAmount += Number(c.amount)
            })
          })
        })

        const assignedAgents = v.agent_villages
          ?.map((av: any) => av.agent?.profile?.full_name)
          .filter(Boolean)
          .join(', ') || 'Unassigned'

        return {
          ...v,
          borrowersCount,
          activeLoansCount,
          collectionAmount,
          assignedAgents
        }
      })
    },
    enabled: !!branchId && manageVillagesOpen,
  })

  const saveVillageMutation = useMutation({
    mutationFn: async (payload: typeof villageForm) => {
      if (!branchId) throw new Error('No branch assigned')
      if (!payload.village_name.trim()) throw new Error('Location Name is required')

      // Check for duplicate names in local list
      const lowercaseName = payload.village_name.trim().toLowerCase()

      const duplicateName = villagesList.find((v: any) =>
        v.village_name.toLowerCase() === lowercaseName && v.id !== payload.id
      )
      if (duplicateName) {
        throw new Error('A location with this name already exists')
      }

      const recordPayload = {
        branch_id: branchId,
        village_name: payload.village_name.trim(),
        status: payload.status
      }

      if (payload.id) {
        const { error } = await supabase
          .from('villages')
          .update(recordPayload)
          .eq('id', payload.id)

        if (error) throw error
        await logAudit('UPDATE_LOCATION', 'villages', payload.id, recordPayload)
      } else {
        const { error } = await supabase
          .from('villages')
          .insert(recordPayload)

        if (error) throw error
        await logAudit('CREATE_LOCATION', 'villages', 'new', recordPayload)
      }
    },
    onSuccess: () => {
      toast.success(villageForm.id ? 'Location updated successfully' : 'Location created successfully')
      refetchVillages()
      setVillageForm({
        id: '',
        village_name: '',
        status: 'ACTIVE'
      })
    },
    onError: (err: Error) => {
      toast.error(err.message)
    }
  })

  const toggleVillageStatusMutation = useMutation({
    mutationFn: async (village: any) => {
      const newStatus = village.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
      const { error } = await supabase
        .from('villages')
        .update({ status: newStatus })
        .eq('id', village.id)

      if (error) throw error
      await logAudit('TOGGLE_LOCATION_STATUS', 'villages', village.id, { status: newStatus, village_name: village.village_name })
    },
    onSuccess: () => {
      toast.success('Location status updated')
      refetchVillages()
    },
    onError: (err: Error) => {
      toast.error(err.message)
    }
  })


  const collectFundsMutation = useMutation({
    mutationFn: async (newCollection: {
      agent_id: string
      amount: number
      notes: string
    }) => {
      const { data, error } = await supabase
        .from('fund_allocations')
        .insert({
          branch_id: branchId,
          agent_id: newCollection.agent_id,
          amount: newCollection.amount,
          allocated_by: admin!.profile_id,
          notes: `[HANDOVER] ${newCollection.notes}`
        })
        .select()
        .single()
      if (error) throw error

      await logAudit('CASH_COLLECTION', 'fund_allocations', data.id, {
        agent_id: newCollection.agent_id,
        amount: newCollection.amount,
        notes: newCollection.notes
      })
      return data
    },
    onSuccess: () => {
      toast.success('Cash collected successfully')
      setCollectDialogOpen(false)
      setCollectAmount('')
      setCollectReason('')
      setCollectNotes('')
      queryClient.invalidateQueries({ queryKey: ['branch-agents', branchId] })
      queryClient.invalidateQueries({ queryKey: ['branch-agents-details', branchId] })
      queryClient.invalidateQueries({ queryKey: ['branch-stats', branchId] })
      queryClient.invalidateQueries({ queryKey: ['branch-cash-transactions'] })
      queryClient.invalidateQueries({ queryKey: ['agent-cash-transactions'] })
      queryClient.invalidateQueries({ queryKey: ['agent-profile'] })
    },
    onError: (err: any, variables) => {
      console.error('[ERROR COLLECTING CASH] Debug Info:', {
        admin_id: admin?.id,
        agent_id: variables?.agent_id,
        allocated_by: admin?.profile_id,
        allocation_amount: variables?.amount
      })
      toast.error(err.message || 'Failed to collect cash')
    }
  })

  function openCollectFunds(agent: Agent) {
    setSelectedAgentForCollection(agent)
    setCollectAmount('')
    setCollectReason('')
    setCollectNotes('')
    setCollectDialogOpen(true)
  }

  function openCreate() {
    setEditingAgent(null)
    setForm({ ...emptyForm, employee_id: generateEmployeeId() })
    setSelectedLocations([])
    setDialogOpen(true)
  }

  function openEdit(agent: Agent) {
    setEditingAgent(agent)
    setForm({
      email: agent.profile?.email ?? '',
      full_name: agent.profile?.full_name ?? '',
      phone: agent.profile?.phone ?? '',
      alternate_mobile: agent.profile?.alternate_mobile ?? '',
      present_address: agent.profile?.present_address ?? '',
      permanent_address: agent.profile?.permanent_address ?? '',
      aadhaar_number: agent.profile?.aadhaar_number ?? '',
      employee_id: agent.employee_id,
      fund_limit: String(agent.fund_limit),
    })
    setSelectedPhotoFile(null)
    setPhotoPreviewUrl(agent.profile?.profile_photo_url || agent.profile_photo_url || null)
    
    const mappedIds = (agent as any).agent_villages?.map((av: any) => av.village?.id).filter(Boolean) || []
    setSelectedLocations(mappedIds)
    
    setDialogOpen(true)
  }

  function openTransferData(agent: Agent) {
    setAgentToTransfer(agent)
    setTransferTargetId('')
    setTransferDialogOpen(true)
  }

  function closeDialog() {
    setDialogOpen(false)
    setEditingAgent(null)
    setForm(emptyForm)
    setSelectedPhotoFile(null)
    setPhotoPreviewUrl(null)
    setSelectedLocations([])
  }

  if (!branchId) {
    return <p className="text-muted-foreground">No company branch assigned.</p>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Agents</h1>
          <p className="text-sm text-muted-foreground">Manage company field agents and performance</p>
        </div>
        <div className="flex items-center gap-2 self-end sm:self-auto">
          <Button onClick={() => setManageVillagesOpen(true)} variant="outline" className="border-violet-500/20 hover:bg-violet-500/10">
            <MapPin className="mr-1.5 h-4 w-4 text-violet-400" />
            Add Location
          </Button>
          <Button onClick={openCreate} className="bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 shadow-md">
            <Plus className="mr-1.5 h-4 w-4" />
            Add Agent
          </Button>
        </div>
      </div>

      {isLoading ? (
        <TableSkeleton rows={4} />
      ) : !agents?.length ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No agents found in this company.
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => {
            const totalCustomers = agent.borrowers?.length ?? 0
            const assignedVillagesList = agent.agent_villages?.map((av: any) => av.village?.village_name).filter(Boolean).join(', ') || 'None'

            return (
              <div key={agent.id} className={cn(
                "border border-[#DCEEFF] bg-white p-[25px] rounded-[25px] text-center shadow-[0_5px_15px_rgba(77,168,255,0.08)] flex flex-col justify-between hover:-translate-y-1 transition-all duration-300 relative",
                agent.profile?.status === 'SUSPENDED' && "opacity-75 border-red-500/20 bg-red-50/50"
              )}>
                <div>
                  {/* Avatar */}
                  {agent.profile?.profile_photo_url || agent.profile_photo_url ? (
                    <img
                      src={agent.profile?.profile_photo_url || agent.profile_photo_url || ''}
                      className="h-[100px] w-[100px] rounded-full mx-auto object-cover border border-[#DCEEFF] shadow-sm"
                      alt="Agent"
                    />
                  ) : (
                    <div className="h-[100px] w-[100px] rounded-full bg-[#EAF4FF] mx-auto flex items-center justify-center text-[40px] text-[#1565C0] font-bold border border-[#DCEEFF]">
                      👨
                    </div>
                  )}

                  {/* Name & ID */}
                  <h3 className="text-[#1565C0] font-bold text-lg mt-[15px] line-clamp-1">{agent.profile?.full_name}</h3>
                  <p className="text-xs text-[#64748B] mt-1 font-semibold">
                    {agent.profile?.phone ?? 'No Phone'} • <span className="font-mono">{agent.employee_id}</span>
                  </p>

                  {/* Available Wallet Balance */}
                  <div className="text-[#0F172A] text-[28px] font-bold mt-[15px]">{formatCurrency(agent.available_balance ?? 0)}</div>
                  <div className="text-[#64748B] text-xs font-semibold mt-1">Available Wallet Balance</div>

                  {/* Collections / Customers count */}
                  <div className="mt-[15px]">
                    <span className="py-2 px-4 rounded-[10px] bg-[#DCFCE7] text-[#15803D] font-bold text-xs inline-block">
                      {totalCustomers} Customers
                    </span>
                  </div>

                  {/* Assigned Villages */}
                  <div className="mt-3.5 text-xs text-[#64748B] font-medium flex items-center justify-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[#1565C0]/60 shrink-0" />
                    <span className="truncate max-w-[220px]" title={assignedVillagesList}>
                      {assignedVillagesList}
                    </span>
                  </div>
                </div>

                {/* Agent Action Buttons */}
                <div className="mt-5 pt-4 border-t border-[#DCEEFF] flex flex-wrap gap-1.5 justify-center items-center">
                  <div className="flex flex-wrap justify-center gap-1">
                    <Button variant="outline" size="sm" className="h-8 text-xs font-semibold" onClick={() => navigate(`/admin/agents/${agent.id}`)}>
                      <Eye className="h-3.5 w-3.5 mr-1" /> Profile
                    </Button>

                    <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-rose-500/10 hover:text-rose-500 text-rose-600" title="Collect Cash" onClick={() => openCollectFunds(agent)}>
                      <Coins className="h-3.5 w-3.5 text-rose-500 rotate-180" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-violet-500/10 hover:text-violet-400" title="Edit Agent" onClick={() => openEdit(agent)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-amber-500/10 hover:text-amber-400" title="Change Password" onClick={() => openChangePassword(agent)}>
                      <Key className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-sky-500/10 hover:text-sky-400" title="Transfer Agent Data" onClick={() => openTransferData(agent)}>
                      <RefreshCw className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <div className="flex gap-1 mt-1 justify-center w-full">
                    {agent.profile?.status === 'SUSPENDED' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs font-semibold border-emerald-500/20 text-emerald-500 hover:bg-emerald-500/10 hover:text-emerald-400 px-2.5"
                        title="Activate / Unsuspend"
                        onClick={() => suspendMutation.mutate(agent)}
                        disabled={suspendMutation.isPending}
                      >
                        Activate / Unsuspend
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 hover:bg-amber-500/10 hover:text-amber-400"
                        title="Suspend Agent"
                        onClick={() => suspendMutation.mutate(agent)}
                        disabled={suspendMutation.isPending}
                      >
                        <Ban className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Delete Agent"
                      className="h-8 w-8 text-rose-500 hover:text-rose-600 hover:bg-rose-500/10"
                      onClick={() => {
                        setAgentToDelete(agent)
                        setDeleteDialogOpen(true)
                      }}
                      disabled={deleteMutation.isPending}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Add / Edit Agent dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md max-h-[90vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-6 pb-4 border-b border-border/40">
            <DialogTitle>{editingAgent ? 'Edit Agent' : 'Add Agent'}</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {/* ROW 1: Full Name */}
            <div className="space-y-2">
              <Label htmlFor="full_name">Full Name *</Label>
              <Input
                id="full_name"
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="John Doe"
              />
            </div>

            {/* ROW 2: Email (only on create) */}
            {!editingAgent && (
              <div className="space-y-2">
                <Label htmlFor="email">Agent Email *</Label>
                <Input
                  id="email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="agent@example.com"
                />
              </div>
            )}

            {/* ROW 3: Password & Confirm Password (only on create) */}
            {!editingAgent && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="password">Password *</Label>
                  <Input
                    id="password"
                    type="password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder="••••••••"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm_password">Confirm Password *</Label>
                  <Input
                    id="confirm_password"
                    type="password"
                    value={form.confirm_password}
                    onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
                    placeholder="••••••••"
                  />
                </div>
              </div>
            )}

            {/* ROW 4: Mobile Number & Alternate Mobile */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="phone">Mobile Number *</Label>
                <Input
                  id="phone"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="10 digit number"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="alternate_mobile">Alternate Mobile</Label>
                <Input
                  id="alternate_mobile"
                  value={form.alternate_mobile}
                  onChange={(e) => setForm({ ...form, alternate_mobile: e.target.value })}
                  placeholder="Optional"
                />
              </div>
            </div>

            {/* ROW 5: Present Address */}
            <div className="space-y-2">
              <Label htmlFor="present_address">Present Address</Label>
              <Textarea
                id="present_address"
                value={form.present_address}
                onChange={(e) => setForm({ ...form, present_address: e.target.value })}
                placeholder="Enter present address"
                rows={2}
              />
            </div>

            {/* ROW 6: Permanent Address */}
            <div className="space-y-2">
              <Label htmlFor="permanent_address">Permanent Address</Label>
              <Textarea
                id="permanent_address"
                value={form.permanent_address}
                onChange={(e) => setForm({ ...form, permanent_address: e.target.value })}
                placeholder="Enter permanent address"
                rows={2}
              />
            </div>

            {/* ROW 7: Aadhaar Number */}
            <div className="space-y-2">
              <Label htmlFor="aadhaar_number">Aadhaar Number *</Label>
              <Input
                id="aadhaar_number"
                value={form.aadhaar_number}
                onChange={(e) => setForm({ ...form, aadhaar_number: e.target.value })}
                placeholder="12 digit Aadhaar number"
              />
            </div>

            {/* ROW 8: Employee ID */}
            <div className="space-y-2">
              <Label htmlFor="employee_id">Employee ID *</Label>
              <Input
                id="employee_id"
                value={form.employee_id}
                onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
                placeholder="e.g. EMP001"
              />
            </div>

            {/* ROW 9: Fund Limit */}
            <div className="space-y-2">
              <Label htmlFor="fund_limit">Fund Limit</Label>
              <Input
                id="fund_limit"
                type="number"
                value={form.fund_limit}
                onChange={(e) => setForm({ ...form, fund_limit: e.target.value })}
                placeholder="0"
              />
            </div>

            {/* ROW 12: Assigned Locations / Villages */}
            <div className="space-y-2">
              <Label className="text-sm font-semibold">Assigned Locations / Villages *</Label>
              
              {/* Selected locations chips */}
              <div className="flex flex-wrap gap-1.5 min-h-[32px] p-2 border rounded-xl bg-muted/5 items-center">
                {selectedLocations.map((id) => {
                  const location = villages?.find((v) => v.id === id)
                  if (!location) return null
                  return (
                    <Badge
                      key={id}
                      variant="secondary"
                      className="flex items-center gap-1 bg-violet-500/10 text-violet-400 border border-violet-500/20 px-2 py-0.5 rounded-full text-[11px] font-medium"
                    >
                      <span>{location.village_name}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedLocations(selectedLocations.filter((item) => item !== id))}
                        className="hover:bg-violet-500/20 rounded-full p-0.5 transition-colors focus:outline-none cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  )
                })}
                {selectedLocations.length === 0 && (
                  <span className="text-xs text-muted-foreground italic pl-1">No locations assigned yet.</span>
                )}
              </div>

              {/* Searchable Dropdown */}
              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  className="flex items-center justify-between w-full border rounded-xl px-3 py-2 bg-background cursor-pointer hover:border-violet-500/40 transition-colors text-sm text-left focus:outline-none"
                  onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                >
                  <span className="text-muted-foreground text-xs select-none">
                    Search and select locations...
                  </span>
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                </button>

                {isDropdownOpen && (
                  <div className="absolute z-50 w-full mt-1.5 bg-card border border-border/60 rounded-xl shadow-lg p-2.5 space-y-2.5 backdrop-blur-xl bg-background/95">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/60" />
                      <Input
                        ref={searchInputRef}
                        type="text"
                        placeholder="Search locations..."
                        className="pl-8.5 h-8 text-xs focus:ring-1 focus:ring-violet-500"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                    </div>
                    
                    <div className="max-h-[150px] overflow-y-auto space-y-1 pr-0.5">
                      {filteredLocations.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground text-center py-4">No active locations matching query</p>
                      ) : (
                        filteredLocations.map((village) => {
                          const isSelected = selectedLocations.includes(village.id)
                          return (
                            <button
                              key={village.id}
                              type="button"
                              onClick={() => {
                                if (isSelected) {
                                  setSelectedLocations(selectedLocations.filter((id) => id !== village.id))
                                } else {
                                  setSelectedLocations([...selectedLocations, village.id])
                                }
                              }}
                              className={cn(
                                "flex items-center justify-between w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                                isSelected
                                  ? "bg-violet-500/10 text-violet-400"
                                  : "hover:bg-accent/40 text-muted-foreground hover:text-foreground"
                              )}
                            >
                              <span>{village.village_name}</span>
                              <div className="flex items-center justify-center shrink-0">
                                {isSelected ? (
                                  <Check className="h-3.5 w-3.5 text-violet-400 stroke-[3]" />
                                ) : (
                                  <div className="h-3.5 w-3.5 border rounded-sm border-muted-foreground/30" />
                                )}
                              </div>
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ROW 13: Agent Profile Photo */}
            <div className="space-y-2.5">
              <Label>Agent Profile Photo *</Label>
              <div className="flex items-center gap-4 border border-dashed rounded-xl p-3 bg-muted/5">
                {photoPreviewUrl ? (
                  <img src={photoPreviewUrl} className="h-16 w-16 rounded-xl object-cover border-2 border-violet-500/20" alt="Preview" />
                ) : (
                  <div className="h-16 w-16 rounded-xl bg-violet-600/10 border border-violet-500/20 flex items-center justify-center text-xs font-bold text-violet-400">
                    No Photo
                  </div>
                )}
                <div className="flex flex-col gap-2 flex-1">
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs flex-1"
                      onClick={async () => {
                        if (Capacitor.isNativePlatform()) {
                          const file = await capturePhoto();
                          if (file) {
                            setSelectedPhotoFile(file);
                            setPhotoPreviewUrl(URL.createObjectURL(file));
                          }
                        } else {
                          openCamera();
                        }
                      }}
                    >
                      <Camera className="h-3.5 w-3.5 mr-1 text-violet-400" />
                      {photoPreviewUrl ? 'Retake Photo' : 'Live Photo'}
                    </Button>
                    {photoPreviewUrl ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="h-8 text-xs flex-1"
                        onClick={() => {
                          setSelectedPhotoFile(null);
                          setPhotoPreviewUrl(null);
                          if (fileInputRef.current) {
                            fileInputRef.current.value = '';
                          }
                        }}
                      >
                        Remove Photo
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs flex-1"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload className="h-3.5 w-3.5 mr-1 text-violet-400" /> Upload File
                      </Button>
                    )}
                  </div>
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setSelectedPhotoFile(file);
                        setPhotoPreviewUrl(URL.createObjectURL(file));
                      }
                    }}
                  />
                  <p className="text-[10px] text-muted-foreground">Supported formats: JPG, PNG, WEBP</p>
                </div>
              </div>
            </div>
          </div>
          <div className="p-6 pt-4 border-t border-border/40 bg-card sticky bottom-0 z-10 flex gap-3">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={closeDialog}
            >
              Cancel
            </Button>
            <Button
              className="flex-1 bg-violet-600 hover:bg-violet-700"
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending}
            >
              {saveMutation.isPending ? 'Processing...' : (editingAgent ? 'Update Agent' : 'Create Agent')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Live Webcam Dialog for Desktop */}
      <Dialog open={cameraOpen} onOpenChange={(open) => {
        if (!open) closeCamera()
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Take Live Photo</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="relative aspect-video rounded-xl overflow-hidden bg-black border border-border/50">
              <video
                ref={videoRef}
                className="w-full h-full object-cover"
                playsInline
                muted
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button type="button" variant="outline" onClick={closeCamera}>
                Cancel
              </Button>
              <Button
                type="button"
                className="bg-violet-600 hover:bg-violet-700"
                onClick={handleCapture}
              >
                Capture Photo
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>



      {/* Change password dialog */}
      <ChangePasswordDialog
        open={changePasswordOpen}
        onOpenChange={setChangePasswordOpen}
        targetProfileId={selectedAgentForPassword?.profile_id}
        targetName={selectedAgentForPassword?.profile?.full_name ?? selectedAgentForPassword?.profile?.email}
      />

      {/* Independent Transfer Agent Data dialog */}
      <Dialog open={transferDialogOpen} onOpenChange={setTransferDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Transfer Agent Data</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2 text-sm">
            <p className="text-muted-foreground text-xs">
              Transfer all borrowers, loan applications, active loans, and collection records from 
              <span className="font-semibold text-foreground"> {agentToTransfer?.profile?.full_name}</span> to another agent.
            </p>
            
            <div className="space-y-2">
              <Label htmlFor="transferTarget">Target Agent</Label>
              <Select
                value={transferTargetId}
                onValueChange={setTransferTargetId}
              >
                <SelectTrigger id="transferTarget">
                  <SelectValue placeholder="Select target agent..." />
                </SelectTrigger>
                <SelectContent>
                  {agents
                    ?.filter(
                      (a) =>
                        a.id !== agentToTransfer?.id &&
                        a.profile?.status === 'ACTIVE'
                    )
                    .map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.profile?.full_name || a.employee_id}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t mt-4">
              <Button type="button" variant="outline" onClick={() => setTransferDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                className="bg-violet-600 hover:bg-violet-700"
                disabled={transferMutation.isPending || !transferTargetId}
                onClick={() => transferMutation.mutate()}
              >
                {transferMutation.isPending ? 'Transferring...' : 'Transfer Data'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Agent dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Transfer Agent Data & Delete</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2 text-sm">
            <div>
              <p className="font-semibold text-foreground">
                Agent: <span className="text-violet-400">{agentToDelete?.profile?.full_name ?? agentToDelete?.profile?.email}</span>
              </p>
            </div>

            <div className="border border-border/50 rounded-xl p-4 bg-muted/10 space-y-2.5">
              <p className="font-semibold text-xs text-muted-foreground uppercase tracking-wider">Records Found</p>
              {loadingCounts ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground animate-pulse">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Counting agent records...
                </div>
              ) : (
                <ul className="grid grid-cols-2 gap-2 text-xs font-medium">
                  <li className="flex justify-between border-b pb-1">
                    <span className="text-muted-foreground">Borrowers:</span>
                    <span className="text-foreground">{counts?.borrower_count ?? 0}</span>
                  </li>
                  <li className="flex justify-between border-b pb-1">
                    <span className="text-muted-foreground">Applications:</span>
                    <span className="text-foreground">{counts?.application_count ?? 0}</span>
                  </li>
                  <li className="flex justify-between border-b pb-1">
                    <span className="text-muted-foreground">Active Loans:</span>
                    <span className="text-foreground">{counts?.active_loan_count ?? 0}</span>
                  </li>
                  <li className="flex justify-between border-b pb-1">
                    <span className="text-muted-foreground">Collections:</span>
                    <span className="text-foreground">{counts?.collection_count ?? 0}</span>
                  </li>
                  <li className="flex justify-between col-span-2 pt-1">
                    <span className="text-muted-foreground font-semibold">Recovery Tasks:</span>
                    <span className="text-foreground font-semibold">{counts?.recovery_task_count ?? 0}</span>
                  </li>
                </ul>
              )}
            </div>

            <div className="space-y-3">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Options</Label>
              <div className="space-y-2">
                <label className="flex items-center gap-3 rounded-lg border p-3 cursor-pointer hover:bg-accent/30 transition-colors">
                  <input
                    type="radio"
                    name="deleteOption"
                    checked={deleteOption === 'transfer'}
                    onChange={() => setDeleteOption('transfer')}
                    className="h-4 w-4 text-violet-500 focus:ring-violet-500"
                  />
                  <div>
                    <p className="font-medium">Transfer all data to another agent</p>
                    <p className="text-xs text-muted-foreground">Re-assigns all borrowers, loans, collections, etc.</p>
                  </div>
                </label>

                <label className="flex items-center gap-3 rounded-lg border p-3 cursor-pointer hover:bg-accent/30 transition-colors">
                  <input
                    type="radio"
                    name="deleteOption"
                    checked={deleteOption === 'delete_if_empty'}
                    onChange={() => setDeleteOption('delete_if_empty')}
                    className="h-4 w-4 text-violet-500 focus:ring-violet-500"
                  />
                  <div>
                    <p className="font-medium">Delete only if no records exist</p>
                    <p className="text-xs text-muted-foreground">Safeguards records. Prevents deletion if records are found.</p>
                  </div>
                </label>
              </div>
            </div>

            {deleteOption === 'transfer' && (
              <div className="space-y-2">
                <Label htmlFor="deleteTransferTarget">Transfer To Agent</Label>
                <Select
                  value={transferTargetAgentId}
                  onValueChange={setTransferTargetAgentId}
                >
                  <SelectTrigger id="deleteTransferTarget">
                    <SelectValue placeholder="Select target agent..." />
                  </SelectTrigger>
                  <SelectContent>
                    {agents
                      ?.filter(
                        (a) =>
                          a.id !== agentToDelete?.id &&
                          a.profile?.status === 'ACTIVE'
                      )
                      .map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.profile?.full_name || a.employee_id}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {deleteOption === 'delete_if_empty' && counts && (
              (() => {
                const total = counts.borrower_count + counts.application_count + counts.active_loan_count + counts.collection_count + counts.recovery_task_count
                if (total > 0) {
                  return (
                    <p className="text-xs text-rose-400 font-medium">
                      ⚠️ Agent has {total} active records. You cannot delete this agent without transferring data first.
                    </p>
                  )
                }
                return null
              })()
            )}

            <div className="flex justify-end gap-2 pt-2 border-t mt-4">
              <Button type="button" variant="outline" onClick={() => setDeleteDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={
                  deleteMutation.isPending ||
                  loadingCounts ||
                  (deleteOption === 'transfer' && !transferTargetAgentId) ||
                  (deleteOption === 'delete_if_empty' &&
                    !!counts &&
                    counts.borrower_count +
                      counts.application_count +
                      counts.active_loan_count +
                      counts.collection_count +
                      counts.recovery_task_count >
                      0)
                }
                onClick={() => {
                  if (agentToDelete) {
                    deleteMutation.mutate({
                      agent: agentToDelete,
                      option: deleteOption,
                      targetAgentId: deleteOption === 'transfer' ? transferTargetAgentId : undefined,
                    })
                  }
                }}
              >
                {deleteMutation.isPending ? 'Processing...' : 'Confirm Action'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

       {/* Manage Locations Dialog */}
      <Dialog open={manageVillagesOpen} onOpenChange={(open) => {
        setManageVillagesOpen(open);
        if (!open) {
          setVillageForm({
            id: '',
            village_name: '',
            status: 'ACTIVE'
          });
        }
      }}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Location Management</DialogTitle>
          </DialogHeader>
          <div className="space-y-6 pt-2">
            
            {/* Create/Edit Location Form Section */}
            <Card className="border border-border/40 bg-muted/5">
              <CardContent className="pt-4 space-y-4">
                <h3 className="text-sm font-bold text-violet-400">
                  {villageForm.id ? 'Edit Operational Location' : 'Add Operational Location'}
                </h3>
                
                <div className="flex flex-col gap-4 text-xs">
                  <div className="space-y-1">
                    <Label htmlFor="v_name">Location Name *</Label>
                    <Input
                      id="v_name"
                      placeholder="e.g. Shivaji Nagar"
                      value={villageForm.village_name}
                      onChange={(e) => setVillageForm({ ...villageForm, village_name: e.target.value })}
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-border/10">
                    {villageForm.id && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setVillageForm({
                            id: '',
                            village_name: '',
                            status: 'ACTIVE'
                          });
                        }}
                      >
                        Cancel Edit
                      </Button>
                    )}
                    <Button
                      type="button"
                      className="bg-violet-600 hover:bg-violet-700 h-8 text-xs font-semibold px-4"
                      onClick={() => saveVillageMutation.mutate(villageForm)}
                      disabled={saveVillageMutation.isPending}
                    >
                      {saveVillageMutation.isPending ? 'Saving...' : villageForm.id ? 'Update Location' : 'Add Location'}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Location List Table Section */}
            <div className="space-y-2">
              <div className="flex justify-between items-center gap-4">
                <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Operational Locations List</h3>
                <Input
                  className="w-48 h-8 text-xs"
                  placeholder="Search location name..."
                  value={villageSearch}
                  onChange={(e) => setVillageSearch(e.target.value)}
                />
              </div>

              {isLoadingVillages ? (
                <div className="py-8 text-center text-xs text-muted-foreground animate-pulse">
                  <Loader2 className="h-4 w-4 animate-spin mx-auto mb-2 text-violet-500" /> Loading locations list...
                </div>
              ) : !villagesList?.length ? (
                <div className="text-center text-xs text-muted-foreground border border-dashed rounded-xl py-8">
                  No operational locations defined in this company branch.
                </div>
              ) : (
                <div className="overflow-x-auto border border-border/40 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-muted/30 border-b border-border/40 font-semibold text-muted-foreground">
                        <th className="p-3">Location Name</th>
                        <th className="p-3">Assigned Agent(s)</th>
                        <th className="p-3 text-center">Customers</th>
                        <th className="p-3 text-center">Active Loans</th>
                        <th className="p-3 text-right">Collections</th>
                        <th className="p-3 text-center">Status</th>
                        <th className="p-3 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {villagesList
                        .filter((v: any) => v.village_name.toLowerCase().includes(villageSearch.toLowerCase()))
                        .map((village: any) => (
                          <tr key={village.id} className="border-b border-border/10 last:border-0 hover:bg-muted/5 transition-colors">
                            <td className="p-3">
                              <span className="font-bold text-foreground">{village.village_name}</span>
                            </td>
                            <td className="p-3 text-muted-foreground max-w-[150px] truncate" title={village.assignedAgents}>
                              {village.assignedAgents}
                            </td>
                            <td className="p-3 text-center font-medium">{village.borrowersCount}</td>
                            <td className="p-3 text-center font-medium">{village.activeLoansCount}</td>
                            <td className="p-3 text-right font-bold text-emerald-400">
                              {formatCurrency(village.collectionAmount)}
                            </td>
                            <td className="p-3 text-center">
                              <Badge variant={village.status === 'ACTIVE' ? 'success' : 'destructive'} className="text-[10px]">
                                {village.status}
                              </Badge>
                            </td>
                            <td className="p-3 text-center">
                              <div className="flex items-center justify-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-violet-400 hover:text-violet-500 hover:bg-violet-500/10"
                                  title="Edit Location"
                                  onClick={() => {
                                    setVillageForm({
                                      id: village.id,
                                      village_name: village.village_name,
                                      status: village.status || 'ACTIVE'
                                    });
                                  }}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className={`h-7 w-7 ${village.status === 'ACTIVE' ? 'text-amber-500 hover:bg-amber-500/10' : 'text-emerald-500 hover:bg-emerald-500/10'}`}
                                  title={village.status === 'ACTIVE' ? 'Deactivate Location' : 'Activate Location'}
                                  onClick={() => toggleVillageStatusMutation.mutate(village)}
                                  disabled={toggleVillageStatusMutation.isPending}
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

          </div>
        </DialogContent>
      </Dialog>



      {/* Collect Cash Dialog */}
      <Dialog open={collectDialogOpen} onOpenChange={setCollectDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[#1565C0]">Collect Cash From Agent</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-bold text-[#64748B]">Agent Name</Label>
              <Input
                readOnly
                value={selectedAgentForCollection?.profile?.full_name || ''}
                className="bg-slate-50 border-[#DCEEFF] text-slate-500 font-semibold"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold text-[#64748B]">Current Wallet Balance</Label>
              <Input
                readOnly
                value={formatCurrency(selectedAgentForCollection?.available_balance ?? 0)}
                className="bg-slate-50 border-[#DCEEFF] text-slate-500 font-semibold font-mono"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="collect_amount" className="text-xs font-bold text-[#64748B]">Amount To Collect (₹) *</Label>
              <Input
                id="collect_amount"
                type="number"
                placeholder="e.g. 5000"
                value={collectAmount}
                onChange={(e) => setCollectAmount(e.target.value)}
                className="rounded-xl border-[#DCEEFF]"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="collect_reason" className="text-xs font-bold text-[#64748B]">Reason *</Label>
              <Input
                id="collect_reason"
                placeholder="e.g. End of day cash collection"
                value={collectReason}
                onChange={(e) => setCollectReason(e.target.value)}
                className="rounded-xl border-[#DCEEFF]"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="collect_notes" className="text-xs font-bold text-[#64748B]">Notes</Label>
              <Textarea
                id="collect_notes"
                placeholder="Additional notes..."
                value={collectNotes}
                onChange={(e) => setCollectNotes(e.target.value)}
                className="rounded-xl border-[#DCEEFF] resize-none"
                rows={3}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                className="rounded-xl border-[#DCEEFF]"
                onClick={() => setCollectDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className="bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl"
                onClick={() => {
                  const amt = Number(collectAmount)
                  if (!selectedAgentForCollection) return
                  if (isNaN(amt) || amt <= 0) {
                    toast.error('Please enter a valid amount to collect')
                    return
                  }
                  if (!collectReason.trim()) {
                    toast.error('Please enter a reason')
                    return
                  }
                  collectFundsMutation.mutate({
                    agent_id: selectedAgentForCollection.id,
                    amount: amt,
                    notes: `Reason: ${collectReason.trim()} | Notes: ${collectNotes.trim()}`
                  })
                }}
                disabled={collectFundsMutation.isPending}
              >
                {collectFundsMutation.isPending ? 'Collecting...' : 'Collect Cash'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
