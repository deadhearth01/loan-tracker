import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ScrollText, Search } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { formatDate } from '@/lib/utils'
import type { AuditLog } from '@/types/database'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { TableSkeleton } from '@/components/ui/loading'

type AuditLogWithProfile = AuditLog & {
  profile: { full_name: string | null; email: string } | null
}

interface AuditFilters {
  action: string
  entityType: string
  dateFrom: string
  dateTo: string
}

async function fetchAuditLogs(filters: AuditFilters): Promise<AuditLogWithProfile[]> {
  let query = supabase
    .from('audit_logs')
    .select(`
      *,
      profile:profiles(full_name, email)
    `)
    .order('created_at', { ascending: false })
    .limit(200)

  if (filters.action.trim()) {
    query = query.ilike('action', `%${filters.action.trim()}%`)
  }

  if (filters.entityType !== 'all') {
    query = query.eq('entity_type', filters.entityType)
  }

  if (filters.dateFrom) {
    query = query.gte('created_at', `${filters.dateFrom}T00:00:00`)
  }

  if (filters.dateTo) {
    query = query.lte('created_at', `${filters.dateTo}T23:59:59`)
  }

  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as AuditLogWithProfile[]
}

const ENTITY_TYPES = [
  'all',
  'branch',
  'admin',
  'village',
  'agent',
  'borrower',
  'loan',
  'loan_application',
  'emi_collection',
  'system_setting',
]

export default function AuditLogsPage() {
  const [filters, setFilters] = useState<AuditFilters>({
    action: '',
    entityType: 'all',
    dateFrom: '',
    dateTo: '',
  })
  const [appliedFilters, setAppliedFilters] = useState<AuditFilters>(filters)

  const { data: logs = [], isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['audit-logs', appliedFilters],
    queryFn: () => fetchAuditLogs(appliedFilters),
  })

  function applyFilters() {
    setAppliedFilters({ ...filters })
  }

  function resetFilters() {
    const empty: AuditFilters = {
      action: '',
      entityType: 'all',
      dateFrom: '',
      dateTo: '',
    }
    setFilters(empty)
    setAppliedFilters(empty)
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Audit Logs</h1>
        <p className="text-muted-foreground">Track platform activity and administrative actions</p>
      </div>

      <div className="rounded-2xl border border-border/50 bg-card/40 p-4">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor="action">Action</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="action"
                className="pl-9"
                placeholder="e.g. CREATE_BRANCH"
                value={filters.action}
                onChange={(e) => setFilters((f) => ({ ...f, action: e.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Entity Type</Label>
            <Select
              value={filters.entityType}
              onValueChange={(value) => setFilters((f) => ({ ...f, entityType: value }))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ENTITY_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type === 'all' ? 'All Types' : type.replace('_', ' ')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="dateFrom">From Date</Label>
            <Input
              id="dateFrom"
              type="date"
              value={filters.dateFrom}
              onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dateTo">To Date</Label>
            <Input
              id="dateTo"
              type="date"
              value={filters.dateTo}
              onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
            />
          </div>
        </div>
        <div className="mt-4 flex gap-2">
          <Button onClick={applyFilters} disabled={isFetching}>
            Apply Filters
          </Button>
          <Button variant="outline" onClick={resetFilters}>
            Reset
          </Button>
          <Button variant="ghost" onClick={() => refetch()}>
            Refresh
          </Button>
        </div>
      </div>

      {isLoading ? (
        <TableSkeleton rows={8} />
      ) : error ? (
        <p className="text-sm text-red-400">Failed to load audit logs</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border/50">
          <table className="w-full text-sm">
            <thead className="border-b border-border/50 bg-muted/30">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Timestamp</th>
                <th className="px-4 py-3 text-left font-medium">User</th>
                <th className="px-4 py-3 text-left font-medium">Action</th>
                <th className="px-4 py-3 text-left font-medium">Entity</th>
                <th className="px-4 py-3 text-left font-medium">Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">
                    No audit logs match your filters
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="border-b border-border/30 last:border-0">
                    <td className="px-4 py-3 text-muted-foreground">
                      {formatDate(log.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      {log.profile?.full_name ?? log.profile?.email ?? 'System'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <ScrollText className="h-4 w-4 text-muted-foreground" />
                        <Badge variant="outline">{log.action}</Badge>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {log.entity_type ? (
                        <span className="text-muted-foreground">
                          {log.entity_type}
                          {log.entity_id ? ` · ${log.entity_id.slice(0, 8)}…` : ''}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 text-muted-foreground">
                      {log.details ? JSON.stringify(log.details) : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
