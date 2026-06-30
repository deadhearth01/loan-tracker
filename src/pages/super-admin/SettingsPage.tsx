import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { Settings } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { logAudit } from '@/lib/audit'
import { formatDate } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { TableSkeleton } from '@/components/ui/loading'

interface SystemSetting {
  id: string
  key: string
  value: unknown
  updated_at: string
}

const settingsSchema = z.object({
  company_name: z.string().min(1, 'Company name is required'),
  currency: z.string().min(3, 'Currency code is required'),
})

type SettingsFormValues = z.infer<typeof settingsSchema>

async function fetchSettings(): Promise<SystemSetting[]> {
  const { data, error } = await supabase
    .from('system_settings')
    .select('*')
    .order('key')

  if (error) throw error
  return data ?? []
}

function parseSettingValue(value: unknown): string {
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      return typeof parsed === 'string' ? parsed : String(parsed)
    } catch {
      return value
    }
  }
  if (typeof value === 'number') return String(value)
  return String(value ?? '')
}

function toDbValue(_key: string, value: string | number): unknown {
  return JSON.stringify(String(value))
}

export default function SettingsPage() {
  const queryClient = useQueryClient()

  const { data: settings = [], isLoading, error } = useQuery({
    queryKey: ['system-settings'],
    queryFn: fetchSettings,
  })

  const settingsMap = Object.fromEntries(settings.map((s) => [s.key, s]))

  const form = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsSchema),
    values: {
      company_name: parseSettingValue(settingsMap.company_name?.value ?? '"MicroFinance Pro"'),
      currency: parseSettingValue(settingsMap.currency?.value ?? '"INR"'),
    },
  })

  const saveMutation = useMutation({
    mutationFn: async (values: SettingsFormValues) => {
      const updates: { key: string; value: unknown }[] = [
        { key: 'company_name', value: toDbValue('company_name', values.company_name) },
        { key: 'currency', value: toDbValue('currency', values.currency) },
      ]

      for (const item of updates) {
        const existing = settingsMap[item.key]
        if (existing) {
          const { error: updateError } = await supabase
            .from('system_settings')
            .update({ value: item.value })
            .eq('id', existing.id)
          if (updateError) throw updateError
          await logAudit('UPDATE_SYSTEM_SETTING', 'system_setting', existing.id, {
            key: item.key,
            value: item.value,
          })
        } else {
          const { data, error: insertError } = await supabase
            .from('system_settings')
            .insert({ key: item.key, value: item.value })
            .select()
            .single()
          if (insertError) throw insertError
          await logAudit('CREATE_SYSTEM_SETTING', 'system_setting', data.id, {
            key: item.key,
            value: item.value,
          })
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['system-settings'] })
    },
  })

  const lastUpdated = settings.reduce<string | null>((latest, setting) => {
    if (!latest || setting.updated_at > latest) return setting.updated_at
    return latest
  }, null)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">System Settings</h1>
        <p className="text-muted-foreground">Configure platform-wide defaults and branding</p>
      </div>

      {isLoading ? (
        <TableSkeleton rows={4} />
      ) : error ? (
        <p className="text-sm text-red-400">Failed to load settings</p>
      ) : (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-primary/10 p-3">
                <Settings className="h-5 w-5 text-primary" />
              </div>
              <div>
                <CardTitle>General Configuration</CardTitle>
                <CardDescription>
                  {lastUpdated
                    ? `Last updated ${formatDate(lastUpdated)}`
                    : 'Default platform settings'}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <form
              className="max-w-xl space-y-5"
              onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
            >
              <div className="space-y-2">
                <Label htmlFor="company_name">Company Name</Label>
                <Input id="company_name" {...form.register('company_name')} />
                {form.formState.errors.company_name && (
                  <p className="text-xs text-red-400">
                    {form.formState.errors.company_name.message}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="currency">Currency Code</Label>
                <Input id="currency" {...form.register('currency')} />
                {form.formState.errors.currency && (
                  <p className="text-xs text-red-400">
                    {form.formState.errors.currency.message}
                  </p>
                )}
              </div>

              {saveMutation.isSuccess && (
                <p className="text-sm text-emerald-400">Settings saved successfully</p>
              )}
              {saveMutation.error && (
                <p className="text-sm text-red-400">
                  {(saveMutation.error as Error).message}
                </p>
              )}

              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {settings.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>All Settings</CardTitle>
            <CardDescription>Raw key-value pairs stored in the database</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-hidden rounded-xl border border-border/50">
              <table className="w-full text-sm">
                <thead className="border-b border-border/50 bg-muted/30">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Key</th>
                    <th className="px-4 py-3 text-left font-medium">Value</th>
                    <th className="px-4 py-3 text-left font-medium">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {settings.map((setting) => (
                    <tr key={setting.id} className="border-b border-border/30 last:border-0">
                      <td className="px-4 py-3 font-medium">{setting.key}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {JSON.stringify(setting.value)}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {formatDate(setting.updated_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
