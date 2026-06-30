import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { logAudit } from '@/lib/audit'
import type { Branch, Village } from '@/types/database'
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
import { toast } from 'sonner'

const villageSchema = z.object({
  village_name: z.string().min(2, 'Village name is required'),
  village_code: z.string().min(2, 'Village code is required'),
  branch_id: z.string().min(1, 'Branch is required'),
  mandal: z.string().min(2, 'Mandal is required'),
  district: z.string().min(2, 'District is required'),
  state: z.string().min(2, 'State is required'),
  pincode: z.string().regex(/^\d{6}$/, 'Pincode must be exactly 6 digits'),
  latitude: z.string().optional().refine(val => !val || !isNaN(Number(val)), 'Must be a valid number'),
  longitude: z.string().optional().refine(val => !val || !isNaN(Number(val)), 'Must be a valid number'),
  status: z.enum(['ACTIVE', 'INACTIVE']),
})

type VillageFormValues = z.infer<typeof villageSchema>

type VillageWithBranch = Village & { branch: Branch | null }

async function fetchVillages(): Promise<VillageWithBranch[]> {
  const { data, error } = await supabase
    .from('villages')
    .select('*, branch:branches(*)')
    .order('village_name')

  if (error) throw error
  return (data ?? []) as VillageWithBranch[]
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

export default function VillagesPage() {
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingVillage, setEditingVillage] = useState<VillageWithBranch | null>(null)
  const [branchFilter, setBranchFilter] = useState<string>('all')

  const { data: villages = [], isLoading, error } = useQuery({
    queryKey: ['villages'],
    queryFn: fetchVillages,
  })

  const { data: branches = [] } = useQuery({
    queryKey: ['branches'],
    queryFn: fetchBranches,
  })

  const form = useForm<VillageFormValues>({
    resolver: zodResolver(villageSchema),
    defaultValues: {
      village_name: '',
      village_code: '',
      branch_id: '',
      mandal: '',
      district: '',
      state: 'Andhra Pradesh',
      pincode: '',
      latitude: '',
      longitude: '',
      status: 'ACTIVE',
    },
  })

  const saveMutation = useMutation({
    mutationFn: async (values: VillageFormValues) => {
      // Validate unique names in same branch
      const duplicateName = villages.find((v: any) => 
        v.branch_id === values.branch_id && 
        v.village_name.toLowerCase() === values.village_name.trim().toLowerCase() && 
        (!editingVillage || v.id !== editingVillage.id)
      )

      if (duplicateName) {
        throw new Error('A village with this name already exists in selected branch')
      }

      // Validate unique code
      const duplicateCode = villages.find((v: any) => 
        v.village_code.toLowerCase() === values.village_code.trim().toLowerCase() && 
        (!editingVillage || v.id !== editingVillage.id)
      )

      if (duplicateCode) {
        throw new Error('Village Code must be unique')
      }

      const payload = {
        branch_id: values.branch_id,
        village_name: values.village_name.trim(),
        village_code: values.village_code.trim().toUpperCase(),
        mandal: values.mandal.trim(),
        district: values.district.trim(),
        state: values.state.trim(),
        pincode: values.pincode.trim(),
        latitude: values.latitude ? Number(values.latitude) : null,
        longitude: values.longitude ? Number(values.longitude) : null,
        status: values.status,
      }

      if (editingVillage) {
        const { data, error: updateError } = await supabase
          .from('villages')
          .update(payload)
          .eq('id', editingVillage.id)
          .select()
          .single()
        
        if (updateError) {
          if (updateError.code === '23505') {
            throw new Error('Village Code already exists in the system')
          }
          throw updateError
        }
        await logAudit('UPDATE_VILLAGE', 'villages', editingVillage.id, payload)
        return data
      } else {
        const { data, error: insertError } = await supabase
          .from('villages')
          .insert(payload)
          .select()
          .single()
        
        if (insertError) {
          if (insertError.code === '23505') {
            throw new Error('Village Code already exists in the system')
          }
          throw insertError
        }
        await logAudit('CREATE_VILLAGE', 'villages', data.id, payload)
        return data
      }
    },
    onSuccess: () => {
      toast.success(editingVillage ? 'Village updated successfully' : 'Village created successfully')
      queryClient.invalidateQueries({ queryKey: ['villages'] })
      closeDialog()
    },
    onError: (err: Error) => {
      toast.error(err.message)
    }
  })

  const deleteMutation = useMutation({
    mutationFn: async (village: VillageWithBranch) => {
      const { error: deleteError } = await supabase
        .from('villages')
        .delete()
        .eq('id', village.id)
      if (deleteError) throw deleteError
      await logAudit('DELETE_VILLAGE', 'villages', village.id, { name: village.village_name })
    },
    onSuccess: () => {
      toast.success('Village deleted successfully')
      queryClient.invalidateQueries({ queryKey: ['villages'] })
    },
    onError: (err: Error) => {
      toast.error(err.message)
    }
  })

  const filteredVillages =
    branchFilter === 'all'
      ? villages
      : villages.filter((v) => v.branch_id === branchFilter)

  function openCreate() {
    setEditingVillage(null)
    form.reset({
      village_name: '',
      village_code: '',
      branch_id: branchFilter !== 'all' ? branchFilter : '',
      mandal: '',
      district: '',
      state: 'Andhra Pradesh',
      pincode: '',
      latitude: '',
      longitude: '',
      status: 'ACTIVE',
    })
    setDialogOpen(true)
  }

  function openEdit(village: VillageWithBranch) {
    setEditingVillage(village)
    form.reset({
      village_name: village.village_name,
      village_code: village.village_code ?? '',
      branch_id: village.branch_id,
      mandal: village.mandal ?? '',
      district: village.district ?? '',
      state: village.state ?? 'Andhra Pradesh',
      pincode: village.pincode ?? '',
      latitude: village.latitude ? String(village.latitude) : '',
      longitude: village.longitude ? String(village.longitude) : '',
      status: village.status ?? 'ACTIVE',
    })
    setDialogOpen(true)
  }

  function closeDialog() {
    setDialogOpen(false)
    setEditingVillage(null)
    form.reset()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Villages</h1>
          <p className="text-muted-foreground">Manage operational villages and assign them to branches</p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Add Village
        </Button>
      </div>

      <div className="flex items-center gap-3">
        <Label className="text-muted-foreground">Filter by branch</Label>
        <Select value={branchFilter} onValueChange={setBranchFilter}>
          <SelectTrigger className="w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Branches</SelectItem>
            {branches.map((branch) => (
              <SelectItem key={branch.id} value={branch.id}>
                {branch.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <TableSkeleton rows={6} />
      ) : error ? (
        <p className="text-sm text-red-400">Failed to load villages</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border/50">
          <table className="w-full text-sm">
            <thead className="border-b border-border/50 bg-muted/30">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Village & Code</th>
                <th className="px-4 py-3 text-left font-medium">Branch</th>
                <th className="px-4 py-3 text-left font-medium">Mandal</th>
                <th className="px-4 py-3 text-left font-medium">District</th>
                <th className="px-4 py-3 text-left font-medium">State</th>
                <th className="px-4 py-3 text-left font-medium">Pincode</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredVillages.map((village) => (
                <tr key={village.id} className="border-b border-border/30 last:border-0 hover:bg-muted/5 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-muted-foreground" />
                      <div>
                        <span className="font-semibold block">{village.village_name}</span>
                        <span className="text-xs text-muted-foreground font-mono">{village.village_code}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">{village.branch?.name ?? '—'}</td>
                  <td className="px-4 py-3 text-muted-foreground">{village.mandal ?? '—'}</td>
                  <td className="px-4 py-3 text-muted-foreground">{village.district ?? '—'}</td>
                  <td className="px-4 py-3 text-muted-foreground">{village.state ?? '—'}</td>
                  <td className="px-4 py-3 text-muted-foreground font-mono">{village.pincode ?? '—'}</td>
                  <td className="px-4 py-3">
                    <Badge variant={village.status === 'ACTIVE' ? 'success' : 'secondary'}>
                      {village.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => openEdit(village)}>
                        <Pencil className="h-4 w-4" />
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-500 hover:text-red-600 hover:bg-red-500/10"
                        onClick={() => {
                          if (confirm(`Are you sure you want to delete ${village.village_name}?`)) {
                            deleteMutation.mutate(village)
                          }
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
            <DialogTitle>{editingVillage ? 'Edit Village' : 'Create Village'}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="village_name">Village Name</Label>
                <Input id="village_name" {...form.register('village_name')} />
                {form.formState.errors.village_name && (
                  <p className="text-xs text-red-400">{form.formState.errors.village_name.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="village_code">Village Code</Label>
                <Input id="village_code" {...form.register('village_code')} placeholder="e.g. VIL100" className="uppercase" />
                {form.formState.errors.village_code && (
                  <p className="text-xs text-red-400">{form.formState.errors.village_code.message}</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Branch</Label>
              <Select
                value={form.watch('branch_id')}
                onValueChange={(value) => form.setValue('branch_id', value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select branch" />
                </SelectTrigger>
                <SelectContent>
                  {branches.map((branch) => (
                    <SelectItem key={branch.id} value={branch.id}>
                      {branch.name} ({branch.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {form.formState.errors.branch_id && (
                <p className="text-xs text-red-400">
                  {form.formState.errors.branch_id.message}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="mandal">Mandal</Label>
                <Input id="mandal" {...form.register('mandal')} />
                {form.formState.errors.mandal && (
                  <p className="text-xs text-red-400">{form.formState.errors.mandal.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="pincode">Pincode</Label>
                <Input id="pincode" {...form.register('pincode')} maxLength={6} />
                {form.formState.errors.pincode && (
                  <p className="text-xs text-red-400">{form.formState.errors.pincode.message}</p>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="district">District</Label>
                <Input id="district" {...form.register('district')} />
                {form.formState.errors.district && (
                  <p className="text-xs text-red-400">{form.formState.errors.district.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="state">State</Label>
                <Input id="state" {...form.register('state')} />
                {form.formState.errors.state && (
                  <p className="text-xs text-red-400">{form.formState.errors.state.message}</p>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="latitude">Latitude (Optional)</Label>
                <Input id="latitude" {...form.register('latitude')} placeholder="e.g. 19.1726" />
                {form.formState.errors.latitude && (
                  <p className="text-xs text-red-400">{form.formState.errors.latitude.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="longitude">Longitude (Optional)</Label>
                <Input id="longitude" {...form.register('longitude')} placeholder="e.g. 72.9563" />
                {form.formState.errors.longitude && (
                  <p className="text-xs text-red-400">{form.formState.errors.longitude.message}</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Status</Label>
              <Select
                value={form.watch('status')}
                onValueChange={(value) => form.setValue('status', value as 'ACTIVE' | 'INACTIVE')}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="INACTIVE">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={closeDialog}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving...' : editingVillage ? 'Update' : 'Create'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
