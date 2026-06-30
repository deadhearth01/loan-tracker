import { supabase } from './supabase'

export async function logAudit(
  action: string,
  entityType?: string,
  entityId?: string,
  details?: Record<string, unknown> | object
) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, full_name, email, role')
    .eq('auth_user_id', user.id)
    .single()

  if (!profile) return

  const now = new Date()
  const dateStr = now.toISOString().split('T')[0]
  const timeStr = now.toTimeString().split(' ')[0]

  const enrichedDetails = {
    ...(details || {}),
    performer: {
      id: profile.id,
      name: profile.full_name || profile.email,
      role: profile.role,
    },
    date: dateStr,
    time: timeStr,
  }

  await supabase.from('audit_logs').insert({
    user_id: profile.id,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details: enrichedDetails,
  })
}
