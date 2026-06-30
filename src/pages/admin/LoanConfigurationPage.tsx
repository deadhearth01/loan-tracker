import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { Settings, Save, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { logAudit } from '@/lib/audit'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { TableSkeleton } from '@/components/ui/loading'
import { useAuthStore } from '@/stores/auth-store'

const loanConfigSchema = z.object({
  interest_rate: z.number().min(0, 'Interest rate must be 0 or more').max(100, 'Interest rate cannot exceed 100%'),
})

type FormValues = z.infer<typeof loanConfigSchema>

export default function LoanConfigurationPage() {
  const { admin } = useAuthStore()
  const branchId = admin?.branch_id
  const queryClient = useQueryClient()

  const { data: branchSettings, isLoading, error } = useQuery({
    queryKey: ['branch-settings', branchId],
    queryFn: async () => {
      if (!branchId) return null
      const { data, error } = await supabase
        .from('branch_settings')
        .select('*')
        .eq('branch_id', branchId)
        .maybeSingle()

      if (error) throw error
      return data
    },
    enabled: !!branchId,
  })

  const form = useForm<FormValues>({
    resolver: zodResolver(loanConfigSchema),
    values: {
      interest_rate: branchSettings?.interest_rate ?? 20,
    },
  })

  const saveMutation = useMutation({
    mutationFn: async (values: FormValues) => {
      if (!branchId) throw new Error('No company assigned')
      
      const { error } = await supabase
        .from('branch_settings')
        .upsert({
          branch_id: branchId,
          interest_rate: values.interest_rate,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'branch_id' })

      if (error) throw error

      await logAudit('UPDATE_SETTINGS', 'branch_settings', branchId, values)
    },
    onSuccess: () => {
      toast.success('Loan configuration saved successfully')
      queryClient.invalidateQueries({ queryKey: ['branch-settings', branchId] })
    },
    onError: (err: Error) => {
      toast.error('Failed to save settings: ' + err.message)
    },
  })

  if (!branchId) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <p className="text-muted-foreground">No company assigned to your admin account.</p>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Loan Configuration</h1>
        <p className="text-sm text-muted-foreground">
          Manage loan settings and limits for {admin?.branch?.name ?? 'your company'}
        </p>
      </div>

      {isLoading ? (
        <TableSkeleton rows={3} />
      ) : error ? (
        <p className="text-sm text-red-400">Failed to load settings</p>
      ) : (
        <Card className="border border-border/50 bg-card/40 backdrop-blur-xl">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-violet-600/10 p-3">
                <Settings className="h-5 w-5 text-violet-500 dark:text-violet-400" />
              </div>
              <div>
                <CardTitle>Company Configuration</CardTitle>
                <CardDescription>
                  Configure the default interest rate for agents creating loans.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-5"
              onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
            >
              <div className="space-y-2">
                <Label htmlFor="interest_rate">Interest Rate (%)</Label>
                <Input
                  id="interest_rate"
                  type="number"
                  step="0.01"
                  {...form.register('interest_rate', { valueAsNumber: true })}
                />
                {form.formState.errors.interest_rate && (
                  <p className="text-xs text-red-400">
                    {form.formState.errors.interest_rate.message}
                  </p>
                )}
              </div>

              {saveMutation.isSuccess && (
                <p className="text-sm text-emerald-400">Loan settings updated successfully</p>
              )}
              {saveMutation.error && (
                <p className="text-sm text-red-400">
                  {(saveMutation.error as Error).message}
                </p>
              )}

              <Button type="submit" disabled={saveMutation.isPending} className="w-full sm:w-auto">
                {saveMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4 mr-2" />
                    Save Configuration
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
