import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Eye, Clock, CheckCircle, Ban, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth-store'
import { logAudit } from '@/lib/audit'
import { createNotification } from '@/lib/notifications'
import { formatCurrency, formatDate } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { TableSkeleton } from '@/components/ui/loading'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { LoanApplication } from '@/types/database'

const getDeviceInfo = () => {
  const ua = navigator.userAgent
  if (/Android/i.test(ua)) return 'Android App'
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS App'
  return 'Web Browser (' + navigator.platform + ')'
}

export default function AdminApprovalsPage() {
  const { admin, profile } = useAuthStore()
  const branchId = admin?.branch_id
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const filterAgentId = searchParams.get('agent_id')
  const queryClient = useQueryClient()

  // State for quick reject dialog
  const [rejectOpen, setRejectOpen] = useState(false)
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null)
  const [selectedAgentProfileId, setSelectedAgentProfileId] = useState<string | null>(null)
  const [selectedBorrowerName, setSelectedBorrowerName] = useState<string>('')
  const [rejectionReason, setRejectionReason] = useState('')
  const [clientIp, setClientIp] = useState('—')

  useEffect(() => {
    fetch('https://api.ipify.org?format=json')
      .then(res => res.json())
      .then(data => setClientIp(data.ip || '—'))
      .catch(() => setClientIp('127.0.0.1'))
  }, [])

  // Fetch all applications in relevant states (Pending, Approved, Rejected)
  const { data: applications, isLoading } = useQuery({
    queryKey: ['branch-applications', branchId, filterAgentId],
    queryFn: async () => {
      let query = supabase
        .from('loan_applications')
        .select(`
          *,
          borrower:borrowers(name, mobile, village:villages(village_name)),
          agent:agents(id, profile_id, employee_id, profile:profiles(full_name))
        `)
        .eq('branch_id', branchId!)

      if (filterAgentId) {
        query = query.eq('agent_id', filterAgentId)
      }

      const { data, error } = await query
        .in('status', ['PENDING', 'PENDING_APPROVAL', 'CORRECTION_REQUIRED', 'APPROVED', 'REJECTED'])
        .order('created_at', { ascending: false })

      if (error) throw error
      return data as LoanApplication[]
    },
    enabled: !!branchId,
  })

  // Mutate: Approve Loan
  const approveMutation = useMutation({
    mutationFn: async (app: LoanApplication) => {
      if (!profile) throw new Error('Not authenticated')
      setSelectedAppId(app.id)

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
      queryClient.invalidateQueries({ queryKey: ['admin-stats', branchId] })
      setSelectedAppId(null)
    },
    onError: (err: Error) => {
      toast.error('Approval failed: ' + err.message)
      setSelectedAppId(null)
    }
  })

  // Mutate: Reject Loan
  const rejectMutation = useMutation({
    mutationFn: async (reason: string) => {
      if (!selectedAppId || !profile) return

      const { error } = await supabase
        .from('loan_applications')
        .update({
          status: 'REJECTED',
          reviewed_by: profile.id,
          reviewed_at: new Date().toISOString(),
          rejection_reason: reason
        })
        .eq('id', selectedAppId)

      if (error) throw error

      // Audit Log
      await logAudit('REJECT_LOAN', 'loan_applications', selectedAppId, {
        reason,
        ip_address: clientIp,
        device: getDeviceInfo()
      })

      // Notify Agent
      if (selectedAgentProfileId) {
        await createNotification(
          selectedAgentProfileId,
          'Loan Application Rejected',
          `Loan application for ${selectedBorrowerName} was rejected: ${reason}`,
          'LOAN_REJECTED',
          'loan_applications',
          selectedAppId
        )
      }
    },
    onSuccess: () => {
      toast.success('Loan application rejected.')
      queryClient.invalidateQueries({ queryKey: ['branch-applications'] })
      queryClient.invalidateQueries({ queryKey: ['admin-stats', branchId] })
      setRejectOpen(false)
      setSelectedAppId(null)
      setSelectedAgentProfileId(null)
      setSelectedBorrowerName('')
      setRejectionReason('')
    },
    onError: (err: Error) => {
      toast.error('Rejection failed: ' + err.message)
    }
  })

  if (!branchId) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <p className="text-muted-foreground">No company assigned.</p>
      </div>
    )
  }



  // Segment applications locally
  const pendingApps = applications?.filter(app => app.status === 'PENDING' || app.status === 'PENDING_APPROVAL' || app.status === 'CORRECTION_REQUIRED') || []
  const approvedApps = applications?.filter(app => app.status === 'APPROVED') || []
  const rejectedApps = applications?.filter(app => app.status === 'REJECTED') || []

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Application Management</h1>
        <p className="text-sm text-muted-foreground">Review, approve, and track borrower loan applications</p>
      </div>

      <Tabs defaultValue="pending" className="space-y-6">
        <TabsList className="bg-card/40 border border-border/50 p-1 rounded-xl w-full sm:w-auto justify-start overflow-x-auto h-auto flex gap-1">
          <TabsTrigger value="pending" className="rounded-lg text-xs py-2 px-4 flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" /> Pending Applications ({pendingApps.length})
          </TabsTrigger>
          <TabsTrigger value="approved" className="rounded-lg text-xs py-2 px-4 flex items-center gap-1.5">
            <CheckCircle className="h-3.5 w-3.5" /> Approved Applications ({approvedApps.length})
          </TabsTrigger>
          <TabsTrigger value="rejected" className="rounded-lg text-xs py-2 px-4 flex items-center gap-1.5">
            <Ban className="h-3.5 w-3.5" /> Rejected Applications ({rejectedApps.length})
          </TabsTrigger>
        </TabsList>

        {/* Pending Applications Tab */}
        <TabsContent value="pending" className="space-y-4">
          <Card className="border border-border/50 bg-card/40 backdrop-blur-xl">
            <CardContent className="pt-6">
              {isLoading ? (
                <TableSkeleton />
              ) : !pendingApps.length ? (
                <div className="py-16 text-center space-y-2">
                  <Clock className="h-8 w-8 text-muted-foreground mx-auto animate-pulse" />
                  <p className="text-sm text-muted-foreground">No applications currently awaiting review.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border/50 text-left text-muted-foreground font-semibold">
                        <th className="pb-3 pr-4">Borrower Name</th>
                        <th className="pb-3 pr-4">Mobile Number</th>
                        <th className="pb-3 pr-4">Location</th>
                        <th className="pb-3 pr-4">Agent Name</th>
                        <th className="pb-3 pr-4">Loan Amount</th>
                        <th className="pb-3 pr-4">Interest Rate</th>
                        <th className="pb-3 pr-4">Loan Type</th>
                        <th className="pb-3 pr-4">Application Date</th>
                        <th className="pb-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendingApps.map((app) => {
                        const borrower = app.borrower as any
                        const agent = app.agent as any
                        const isThisAppApproving = approveMutation.isPending && selectedAppId === app.id
                        return (
                          <tr
                            key={app.id}
                            className="border-b border-border/30 hover:bg-muted/10 transition-colors cursor-pointer"
                            onClick={() => navigate(`/admin/applications/${app.id}`)}
                          >
                            <td className="py-3.5 pr-4 font-semibold text-foreground flex items-center gap-2">
                              {borrower?.name || '—'}
                              {app.status === 'CORRECTION_REQUIRED' && (
                                <Badge variant="warning" className="text-[10px] px-1.5 py-0 font-medium">Correction Required</Badge>
                              )}
                            </td>
                            <td className="py-3.5 pr-4 text-muted-foreground">{borrower?.mobile || '—'}</td>
                            <td className="py-3.5 pr-4 text-muted-foreground">{borrower?.village?.village_name ?? '—'}</td>
                            <td className="py-3.5 pr-4 text-muted-foreground">{agent?.profile?.full_name || agent?.employee_id || '—'}</td>
                            <td className="py-3.5 pr-4 font-bold text-violet-400">{formatCurrency(Number(app.loan_amount))}</td>
                            <td className="py-3.5 pr-4 text-muted-foreground">{app.interest_rate}%</td>
                            <td className="py-3.5 pr-4 text-muted-foreground capitalize">{app.repayment_frequency?.toLowerCase() || '—'}</td>
                            <td className="py-3.5 pr-4 text-muted-foreground">{formatDate(app.created_at)}</td>
                            <td className="py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                              <div className="flex gap-2 justify-end">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 text-xs font-semibold"
                                  onClick={() => navigate(`/admin/applications/${app.id}`)}
                                >
                                  <Eye className="h-3.5 w-3.5 mr-1" /> View Details
                                </Button>
                                <Button
                                  size="sm"
                                  className="h-8 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                                  onClick={() => approveMutation.mutate(app)}
                                  disabled={approveMutation.isPending}
                                >
                                  {isThisAppApproving ? (
                                    <RefreshCw className="h-3.5 w-3.5 mr-1 animate-spin" />
                                  ) : (
                                    <CheckCircle className="h-3.5 w-3.5 mr-1" />
                                  )}
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 text-xs font-semibold border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                                  onClick={() => {
                                    setSelectedAppId(app.id)
                                    setSelectedAgentProfileId(agent?.profile?.id || null)
                                    setSelectedBorrowerName(borrower?.name || '')
                                    setRejectionReason('')
                                    setRejectOpen(true)
                                  }}
                                >
                                  <Ban className="h-3.5 w-3.5 mr-1" /> Reject
                                </Button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Approved Applications Tab */}
        <TabsContent value="approved" className="space-y-4">
          <Card className="border border-border/50 bg-card/40 backdrop-blur-xl">
            <CardContent className="pt-6">
              {isLoading ? (
                <TableSkeleton />
              ) : !approvedApps.length ? (
                <div className="py-16 text-center space-y-2">
                  <CheckCircle className="h-8 w-8 text-muted-foreground mx-auto" />
                  <p className="text-sm text-muted-foreground">No approved applications found.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border/50 text-left text-muted-foreground font-semibold">
                        <th className="pb-3 pr-4">Customer Name</th>
                        <th className="pb-3 pr-4">Agent Name</th>
                        <th className="pb-3 pr-4">Loan Amount</th>
                        <th className="pb-3 pr-4">Repayment Type</th>
                        <th className="pb-3 pr-4">Approved Date</th>
                        <th className="pb-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {approvedApps.map((app) => {
                        const borrower = app.borrower as any
                        const agent = app.agent as any
                        return (
                          <tr
                            key={app.id}
                            className="border-b border-border/30 hover:bg-muted/10 transition-colors cursor-pointer"
                            onClick={() => navigate(`/admin/applications/${app.id}`)}
                          >
                            <td className="py-3.5 pr-4 font-semibold text-foreground">{borrower?.name || '—'}</td>
                            <td className="py-3.5 pr-4 text-muted-foreground">{agent?.profile?.full_name || agent?.employee_id || '—'}</td>
                            <td className="py-3.5 pr-4 font-bold text-emerald-400">{formatCurrency(Number(app.loan_amount))}</td>
                            <td className="py-3.5 pr-4 text-muted-foreground capitalize">{app.repayment_frequency?.toLowerCase() || '—'}</td>
                            <td className="py-3.5 pr-4 text-muted-foreground">{app.reviewed_at ? formatDate(app.reviewed_at) : '—'}</td>
                            <td className="py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 text-xs font-semibold"
                                onClick={() => navigate(`/admin/applications/${app.id}`)}
                              >
                                <Eye className="h-3.5 w-3.5 mr-1" /> View Details
                              </Button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Rejected Applications Tab */}
        <TabsContent value="rejected" className="space-y-4">
          <Card className="border border-border/50 bg-card/40 backdrop-blur-xl">
            <CardContent className="pt-6">
              {isLoading ? (
                <TableSkeleton />
              ) : !rejectedApps.length ? (
                <div className="py-16 text-center space-y-2">
                  <Ban className="h-8 w-8 text-muted-foreground mx-auto" />
                  <p className="text-sm text-muted-foreground">No rejected applications found.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border/50 text-left text-muted-foreground font-semibold">
                        <th className="pb-3 pr-4">Customer Name</th>
                        <th className="pb-3 pr-4">Agent Name</th>
                        <th className="pb-3 pr-4">Loan Amount</th>
                        <th className="pb-3 pr-4">Rejection Reason</th>
                        <th className="pb-3 pr-4">Rejected Date</th>
                        <th className="pb-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rejectedApps.map((app) => {
                        const borrower = app.borrower as any
                        const agent = app.agent as any
                        return (
                          <tr
                            key={app.id}
                            className="border-b border-border/30 hover:bg-muted/10 transition-colors cursor-pointer"
                            onClick={() => navigate(`/admin/applications/${app.id}`)}
                          >
                            <td className="py-3.5 pr-4 font-semibold text-foreground">{borrower?.name || '—'}</td>
                            <td className="py-3.5 pr-4 text-muted-foreground">{agent?.profile?.full_name || agent?.employee_id || '—'}</td>
                            <td className="py-3.5 pr-4 font-bold text-rose-400">{formatCurrency(Number(app.loan_amount))}</td>
                            <td className="py-3.5 pr-4 text-rose-400 max-w-xs truncate" title={app.rejection_reason || ''}>
                              {app.rejection_reason || '—'}
                            </td>
                            <td className="py-3.5 pr-4 text-muted-foreground">{app.reviewed_at ? formatDate(app.reviewed_at) : '—'}</td>
                            <td className="py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 text-xs font-semibold"
                                onClick={() => navigate(`/admin/applications/${app.id}`)}
                              >
                                <Eye className="h-3.5 w-3.5 mr-1" /> View Details
                              </Button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Rejection reason Modal */}
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject Loan Application</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <p className="text-xs text-muted-foreground">
              Select a standard rejection reason or enter specific comments. This action is final and marks the application for <strong>{selectedBorrowerName}</strong> as <strong>REJECTED</strong>.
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
                  onClick={() => setRejectionReason(r)}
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
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Provide details about why the loan is being rejected..."
                rows={4}
              />
            </div>

            <Button
              className="w-full bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl text-xs"
              onClick={() => rejectMutation.mutate(rejectionReason)}
              disabled={!rejectionReason.trim() || rejectMutation.isPending}
            >
              Confirm Rejection
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
