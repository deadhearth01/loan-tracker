import { supabase } from './supabase'

export async function createNotification(
  userId: string,
  title: string,
  message: string,
  type?: string,
  entityType?: string,
  entityId?: string
) {
  await supabase.from('notifications').insert({
    user_id: userId,
    title,
    message,
    type,
    entity_type: entityType,
    entity_id: entityId,
  })
}

export async function notifyBranchAdmins(
  branchId: string,
  title: string,
  message: string,
  type?: string,
  entityType?: string,
  entityId?: string
) {
  const { data: admins } = await supabase
    .from('admins')
    .select('profile_id')
    .eq('branch_id', branchId)

  if (!admins?.length) return

  const notifications = admins.map((admin) => ({
    user_id: admin.profile_id,
    title,
    message,
    type,
    entity_type: entityType,
    entity_id: entityId,
  }))

  await supabase.from('notifications').insert(notifications)
}

export async function markNotificationRead(id: string) {
  await supabase.from('notifications').update({ read_status: true }).eq('id', id)
}

export async function markAllNotificationsRead(userId: string) {
  await supabase
    .from('notifications')
    .update({ read_status: true })
    .eq('user_id', userId)
    .eq('read_status', false)
}
