import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { Pencil, Plus, ShieldOff, UserCog, Key, Eye, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { ChangePasswordDialog } from '@/components/layout/ChangePasswordDialog'
import { supabase } from '@/lib/supabase'
import { logAudit } from '@/lib/audit'
import { formatDate } from '@/lib/utils'
import type { Admin, Branch, BranchSettings } from '@/types/database'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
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

const createAdminSchema = z.object({
  full_name: z.string().min(2, 'Full name is required'),
  email: z.string().email('Valid email is required'),
  password: z.string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number')
    .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character'),
  confirm_password: z.string().min(1, 'Confirm password is required'),
  phone: z.string().optional(),
  company_name: z.string().min(2, 'Company name is required'),
}).superRefine((data, ctx) => {
  if (data.password !== data.confirm_password) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Passwords do not match',
      path: ['confirm_password'],
    })
  }
})

const editAdminSchema = z.object({
  full_name: z.string().min(2, 'Full name is required'),
  phone: z.string().optional(),
  branch_id: z.string().min(1, 'Company is required'),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'INACTIVE']),
})

type CreateAdminFormValues = z.infer<typeof createAdminSchema>
type EditAdminFormValues = z.infer<typeof editAdminSchema>

type BranchWithSettings = Branch & {
  settings: BranchSettings | null
}

type AdminWithRelations = Admin & {
  profile: {
    id: string
    email: string
    full_name: string | null
    phone: string | null
    status: string
    created_at: string
  }
  branch: BranchWithSettings | null
}

async function fetchAdmins(): Promise<AdminWithRelations[]> {
  const { data, error } = await supabase
    .from('admins')
    .select(`
      *,
      profile:profiles(id, email, full_name, phone, status, created_at),
      branch:branches(
        *,
        settings:branch_settings(*)
      )
    `)
    .order('created_at', { ascending: false })

  if (error) throw error
  return (data ?? []) as AdminWithRelations[]
}

async function fetchBranches(): Promise<Branch[]> {
  const { data, error } = await supabase
    .from('branches')
    .select('*')
    .eq('status', 'ACTIVE')
    .order('name')
  if (error) throw error
  return data ?? []
}

export default function AdminsPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingAdmin, setEditingAdmin] = useState<AdminWithRelations | null>(null)
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)
  const [selectedAdminForPassword, setSelectedAdminForPassword] = useState<AdminWithRelations | null>(null)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [adminToDelete, setAdminToDelete] = useState<AdminWithRelations | null>(null)

  function openChangePassword(admin: AdminWithRelations) {
    setSelectedAdminForPassword(admin)
    setChangePasswordOpen(true)
  }

  const { data: admins = [], isLoading, error } = useQuery({
    queryKey: ['admins'],
    queryFn: fetchAdmins,
  })

  const { data: branches = [] } = useQuery({
    queryKey: ['branches'],
    queryFn: fetchBranches,
  })

  const createForm = useForm<CreateAdminFormValues>({
    resolver: zodResolver(createAdminSchema),
    defaultValues: {
      full_name: '',
      email: '',
      password: '',
      confirm_password: '',
      phone: '',
      company_name: '',
    },
  })

  const editForm = useForm<EditAdminFormValues>({
    resolver: zodResolver(editAdminSchema),
    defaultValues: {
      full_name: '',
      phone: '',
      branch_id: '',
      status: 'ACTIVE',
    },
  })

  const createMutation = useMutation({
    mutationFn: async (values: CreateAdminFormValues) => {
      console.log('Create Admin & Company Started')

      // 1. Create the branch (company) record first
      const codePrefix = values.company_name
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .substring(0, 5) || 'COMP';
      const uniqueCode = `${codePrefix}_${Math.floor(1000 + Math.random() * 9000)}`;

      const { data: branchData, error: branchError } = await supabase
        .from('branches')
        .insert({
          name: values.company_name,
          code: uniqueCode,
          status: 'ACTIVE'
        })
        .select('id')
        .single()

      if (branchError) {
        console.error('Failed to create company record:', branchError)
        throw new Error(`Failed to create company: ${branchError.message}`)
      }

      const branch_id = branchData.id;

      try {
        console.log('STEP 1: Create Auth User')
        console.log('STEP 2: Create Profile')
        console.log('STEP 3: Create Admin Record')
        console.log('STEP 4: Assign Company')

        const { data, error } = await supabase.functions.invoke('create-admin', {
          body: {
            email: values.email,
            full_name: values.full_name,
            phone: values.phone || null,
            password: values.password,
            branch_id: branch_id,
          }
        })

        if (error) {
          let errMsg = error.message;
          let details = null;
          try {
            if (error.context) {
              const bodyText = await error.context.text();
              const bodyObj = JSON.parse(bodyText);
              if (bodyObj && bodyObj.error) {
                errMsg = bodyObj.error;
                details = bodyObj;
              }
            }
          } catch (parseErr) {}

          console.error('PROFILE CREATION FAILED', {
            authError: error,
            profileError: details?.error || null,
            branchError: details?.error || null,
            payload: values
          });
          throw new Error(errMsg || 'Failed to create admin');
        }

        if (data && !data.success) {
          const errMsg = data.error || 'Failed to create admin';
          console.error('PROFILE CREATION FAILED', {
            authError: null,
            profileError: data.error || null,
            branchError: data.error || null,
            payload: values
          });
          throw new Error(errMsg);
        }

        return data
      } catch (invokeErr) {
        // Rollback created company record on error
        console.log('Rolling back company record:', branch_id)
        await supabase.from('branches').delete().eq('id', branch_id)
        throw invokeErr
      }
    },
    onSuccess: () => {
      toast.success('Admin and Company Created Successfully')
      queryClient.invalidateQueries({ queryKey: ['admins'] })
      queryClient.invalidateQueries({ queryKey: ['branches'] })
      closeDialog()
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to create admin')
    },
  })

  const updateMutation = useMutation({
    mutationFn: async (values: EditAdminFormValues) => {
      if (!editingAdmin) throw new Error('No admin selected')

      const { error: profileError } = await supabase
        .from('profiles')
        .update({
          full_name: values.full_name,
          phone: values.phone || null,
          status: values.status,
        })
        .eq('id', editingAdmin.profile_id)

      if (profileError) throw profileError

      const { error: adminError } = await supabase
        .from('admins')
        .update({ branch_id: values.branch_id })
        .eq('id', editingAdmin.id)

      if (adminError) throw adminError

      await logAudit('UPDATE_ADMIN', 'admin', editingAdmin.id, values)
    },
    onSuccess: () => {
      toast.success('Admin updated successfully')
      queryClient.invalidateQueries({ queryKey: ['admins'] })
      closeDialog()
    },
    onError: (err: Error) => {
      toast.error(err.message)
    },
  })

  const suspendMutation = useMutation({
    mutationFn: async (admin: AdminWithRelations) => {
      const newStatus = admin.profile.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED'
      const { error } = await supabase
        .from('profiles')
        .update({ status: newStatus })
        .eq('id', admin.profile_id)

      if (error) throw error

      // Get branch details safely
      const { data: branchData, error: branchError } = await supabase
        .from('branches')
        .select('name')
        .eq('id', admin.branch_id)
        .limit(1)
        .maybeSingle()

      if (branchError) {
        console.error('Suspend/Activate Admin Failed', branchError, 'getBranchDetails')
      }

      await logAudit(
        newStatus === 'SUSPENDED' ? 'Admin Suspended' : 'Admin Activated',
        'admin',
        admin.id,
        {
          target: {
            id: admin.profile_id,
            name: admin.profile.full_name || admin.profile.email,
            email: admin.profile.email,
            role: 'ADMIN',
          },
          branch: {
            id: admin.branch_id,
            name: branchData?.name || 'N/A',
          },
        }
      )
    },
    onSuccess: (_, admin) => {
      const currentStatus = admin.profile.status === 'SUSPENDED' ? 'activated' : 'suspended'
      toast.success(`Admin successfully ${currentStatus}`)
      queryClient.invalidateQueries({ queryKey: ['admins'] })
    },
    onError: (err: Error) => {
      toast.error(err.message)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (admin: AdminWithRelations) => {
      const { data, error } = await supabase.functions.invoke('delete-user', {
        body: { target_profile_id: admin.profile_id },
      })
      if (error) {
        let errorMessage = 'Failed to delete admin'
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
      if (data && !data.success) throw new Error(data.error || 'Failed to delete admin')
    },
    onSuccess: () => {
      toast.success('Admin deleted successfully')
      setDeleteDialogOpen(false)
      setAdminToDelete(null)
      queryClient.invalidateQueries({ queryKey: ['admins'] })
    },
    onError: (err: Error) => {
      toast.error(err.message)
    },
  })

  function openCreate() {
    setEditingAdmin(null)
    createForm.reset({
      full_name: '',
      email: '',
      password: '',
      confirm_password: '',
      phone: '',
      company_name: '',
    })
    setDialogOpen(true)
  }

  function openEdit(admin: AdminWithRelations) {
    setEditingAdmin(admin)
    editForm.reset({
      full_name: admin.profile.full_name ?? '',
      phone: admin.profile.phone ?? '',
      branch_id: admin.branch_id ?? '',
      status: admin.profile.status as EditAdminFormValues['status'],
    })
    setDialogOpen(true)
  }

  function closeDialog() {
    setDialogOpen(false)
    setEditingAdmin(null)
    createForm.reset()
    editForm.reset()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Admins</h1>
          <p className="text-muted-foreground">Create and manage administrator accounts</p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Add Admin
        </Button>
      </div>

      {isLoading ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <p className="text-sm text-red-400">Failed to load admins</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border/50">
          <table className="w-full text-sm">
            <thead className="border-b border-border/50 bg-muted/30">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Admin</th>
                <th className="px-4 py-3 text-left font-medium">Email</th>
                <th className="px-4 py-3 text-left font-medium">Company</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-left font-medium">Created</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {admins.map((admin) => (
                <tr key={admin.id} className="border-b border-border/30 last:border-0">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <UserCog className="h-4 w-4 text-muted-foreground" />
                      <button
                        type="button"
                        className="hover:underline text-violet-500 font-semibold text-left"
                        onClick={() => navigate(`/super-admin/admins/${admin.id}`)}
                      >
                        {admin.profile.full_name ?? admin.profile.email}
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{admin.profile.email}</td>
                  <td className="px-4 py-3">{admin.branch?.name ?? 'Unassigned'}</td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        admin.profile.status === 'ACTIVE'
                          ? 'success'
                          : admin.profile.status === 'SUSPENDED'
                            ? 'destructive'
                            : 'secondary'
                      }
                    >
                      {admin.profile.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {formatDate(admin.profile.created_at)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => navigate(`/super-admin/admins/${admin.id}`)}>
                        <Eye className="h-4 w-4" />
                        View
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openEdit(admin)}>
                        <Pencil className="h-4 w-4" />
                        Edit
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openChangePassword(admin)}>
                        <Key className="h-4 w-4" />
                        Password
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => suspendMutation.mutate(admin)}
                        disabled={suspendMutation.isPending}
                      >
                        <ShieldOff className="h-4 w-4" />
                        {admin.profile.status === 'SUSPENDED' ? 'Activate' : 'Suspend'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-500 hover:text-red-600 hover:bg-red-500/10"
                        onClick={() => {
                          setAdminToDelete(admin)
                          setDeleteDialogOpen(true)
                        }}
                        disabled={deleteMutation.isPending}
                      >
                        <Trash2 className="h-4 w-4" />
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingAdmin ? 'Edit Admin' : 'Create Admin'}
            </DialogTitle>
          </DialogHeader>

          {editingAdmin ? (
            <form
              className="space-y-4"
              onSubmit={editForm.handleSubmit((values) => updateMutation.mutate(values))}
            >
              <div className="max-h-[60vh] overflow-y-auto pr-2 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="edit_full_name">Full Name</Label>
                  <Input id="edit_full_name" {...editForm.register('full_name')} />
                  {editForm.formState.errors.full_name && (
                    <p className="text-xs text-red-400">
                      {editForm.formState.errors.full_name.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit_phone">Phone</Label>
                  <Input id="edit_phone" {...editForm.register('phone')} />
                </div>
                <div className="space-y-2">
                  <Label>Company</Label>
                  <Select
                    value={editForm.watch('branch_id')}
                    onValueChange={(value) => editForm.setValue('branch_id', value)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select company" />
                    </SelectTrigger>
                    <SelectContent>
                      {branches.map((branch) => (
                        <SelectItem key={branch.id} value={branch.id}>
                          {branch.name} ({branch.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {editForm.formState.errors.branch_id && (
                    <p className="text-xs text-red-400">
                      {editForm.formState.errors.branch_id.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label>Status</Label>
                  <Select
                    value={editForm.watch('status')}
                    onValueChange={(value) =>
                      editForm.setValue('status', value as EditAdminFormValues['status'])
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ACTIVE">Active</SelectItem>
                      <SelectItem value="SUSPENDED">Suspended</SelectItem>
                      <SelectItem value="INACTIVE">Inactive</SelectItem>
                    </SelectContent>
                  </Select>
                </div>


              </div>

              {updateMutation.error && (
                <p className="text-sm text-red-400">
                  {(updateMutation.error as Error).message}
                </p>
              )}
              <div className="flex justify-end gap-2 border-t pt-3">
                <Button type="button" variant="outline" onClick={closeDialog}>
                  Cancel
                </Button>
                <Button type="submit" disabled={updateMutation.isPending}>
                  {updateMutation.isPending ? 'Saving...' : 'Update'}
                </Button>
              </div>
            </form>
          ) : (
            <form
              className="space-y-4"
              onSubmit={createForm.handleSubmit((values) => createMutation.mutate(values))}
            >
              <div className="max-h-[60vh] overflow-y-auto pr-2 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="full_name">Full Name</Label>
                  <Input id="full_name" {...createForm.register('full_name')} />
                  {createForm.formState.errors.full_name && (
                    <p className="text-xs text-red-400">
                      {createForm.formState.errors.full_name.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" {...createForm.register('email')} />
                  {createForm.formState.errors.email && (
                    <p className="text-xs text-red-400">
                      {createForm.formState.errors.email.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input id="password" type="password" {...createForm.register('password')} />
                  {createForm.formState.errors.password && (
                    <p className="text-xs text-red-400">
                      {createForm.formState.errors.password.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm_password">Confirm Password</Label>
                  <Input id="confirm_password" type="password" {...createForm.register('confirm_password')} />
                  {createForm.formState.errors.confirm_password && (
                    <p className="text-xs text-red-400">
                      {createForm.formState.errors.confirm_password.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone</Label>
                  <Input id="phone" {...createForm.register('phone')} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="company_name">Company Name</Label>
                  <Input id="company_name" {...createForm.register('company_name')} placeholder="Enter company name" />
                  {createForm.formState.errors.company_name && (
                    <p className="text-xs text-red-400">
                      {createForm.formState.errors.company_name.message}
                    </p>
                  )}
                </div>


              </div>

              {createMutation.error && (
                <p className="text-sm text-red-400">
                  {(createMutation.error as Error).message}
                </p>
              )}
              <div className="flex justify-end gap-2 border-t pt-3">
                <Button type="button" variant="outline" onClick={closeDialog}>
                  Cancel
                </Button>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? 'Creating...' : 'Create Admin'}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ChangePasswordDialog
        open={changePasswordOpen}
        onOpenChange={setChangePasswordOpen}
        targetProfileId={selectedAdminForPassword?.profile_id}
        targetName={selectedAdminForPassword?.profile.full_name ?? selectedAdminForPassword?.profile.email}
      />


      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Admin</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              Are you sure you want to delete admin <span className="font-semibold text-foreground">{adminToDelete?.profile.full_name || adminToDelete?.profile.email}</span>? This action is permanent and cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setDeleteDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  if (adminToDelete) {
                    deleteMutation.mutate(adminToDelete)
                  }
                }}
                disabled={deleteMutation.isPending}
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Delete'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
