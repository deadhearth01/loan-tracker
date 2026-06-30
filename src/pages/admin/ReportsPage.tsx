import { useAuthStore } from '@/stores/auth-store'
import SharedReportsPage from '@/pages/shared/ReportsPage'

export default function AdminReportsPage() {
  const { admin } = useAuthStore()
  const branchId = admin?.branch_id

  if (!branchId) {
    return <p className="text-muted-foreground">No company assigned.</p>
  }

  return <SharedReportsPage branchId={branchId} title="Company Reports" />
}
