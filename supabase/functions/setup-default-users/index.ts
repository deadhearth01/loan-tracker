// @ts-nocheck
// Supabase Edge Function: Setup default users and seed data
// Deploy with: supabase functions deploy setup-default-users

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const defaultUsers = [
      { email: 'superadmin@gmail.com', password: 'super123', role: 'SUPER_ADMIN', full_name: 'Super Admin' },
      { email: 'admin@gmail.com', password: 'admin123', role: 'ADMIN', full_name: 'Admin' },
      { email: 'test1@gmail.com', password: 'test1@2006', role: 'AGENT', full_name: 'Test Agent' },
    ]

    const branchId = 'a0000000-0000-0000-0000-000000000001'
    const results = []

    for (const user of defaultUsers) {
      const { data: existing } = await supabaseAdmin.auth.admin.listUsers()
      const found = existing?.users?.find((u) => u.email === user.email)

      let userId = found?.id

      if (!found) {
        const { data, error } = await supabaseAdmin.auth.admin.createUser({
          email: user.email,
          password: user.password,
          email_confirm: true,
          user_metadata: { role: user.role, full_name: user.full_name },
        })
        if (error) throw error
        userId = data.user.id
      }

      await supabaseAdmin
        .from('profiles')
        .update({ role: user.role, full_name: user.full_name, status: 'ACTIVE' })
        .eq('auth_user_id', userId)

      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('auth_user_id', userId)
        .single()

      if (user.role === 'ADMIN' && profile) {
        await supabaseAdmin.from('admins').upsert(
          { profile_id: profile.id, branch_id: branchId },
          { onConflict: 'profile_id' }
        )
      }

      if (user.role === 'AGENT' && profile) {
        await supabaseAdmin.from('agents').upsert(
          { profile_id: profile.id, branch_id: branchId, employee_id: 'EMP001', fund_limit: 500000 },
          { onConflict: 'profile_id' }
        )
      }

      results.push({ email: user.email, role: user.role, status: 'created' })
    }

    return new Response(JSON.stringify({ success: true, users: results }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    return new Response(JSON.stringify({ error: String(error) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
