// @ts-nocheck
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req: Request) => {
  // Handle CORS Preflight request
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Initialize user client to verify token
    const supabaseUser = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    )

    const { data: { user }, error: userError } = await supabaseUser.auth.getUser()
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Initialize admin client to run privileged operations
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Check caller profile
    const { data: callerProfile, error: callerError } = await supabaseAdmin
      .from('profiles')
      .select('id, role, status, full_name, email')
      .eq('auth_user_id', user.id)
      .single()

    if (callerError || !callerProfile) {
      return new Response(JSON.stringify({ error: 'Forbidden: Profile not found' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    if (callerProfile.status !== 'ACTIVE') {
      return new Response(JSON.stringify({ error: 'Forbidden: Account is not active' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Parse body
    const body = await req.json()
    const { target_user_id, new_password, current_password, first_login } = body

    if (!target_user_id || !new_password) {
      return new Response(JSON.stringify({ error: 'Missing target_user_id or new_password' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Validate password complexity:
    // Minimum 8 characters, one uppercase, one lowercase, one number, one special character
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/
    if (!passwordRegex.test(new_password)) {
      return new Response(JSON.stringify({ error: 'Password does not meet complexity requirements' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Check target profile
    const { data: targetProfile, error: targetError } = await supabaseAdmin
      .from('profiles')
      .select('id, auth_user_id, role, full_name, email')
      .eq('id', target_user_id)
      .single()

    if (targetError || !targetProfile) {
      return new Response(JSON.stringify({ error: 'Target user profile not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Check authorization rules
    let allowed = false
    let isSelfChange = false

    if (callerProfile.id === targetProfile.id) {
      isSelfChange = true
      if (!current_password) {
        return new Response(JSON.stringify({ error: 'Current password is required to change your own password' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      // Verify current password by signing in
      const tempClient = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_ANON_KEY') ?? ''
      )
      const { error: verifyError } = await tempClient.auth.signInWithPassword({
        email: callerProfile.email,
        password: current_password
      })
      if (verifyError) {
        return new Response(JSON.stringify({ error: 'Incorrect current password' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }
      allowed = true
    } else if (callerProfile.role === 'SUPER_ADMIN') {
      // Super Admin can change any Branch Admin or Agent
      if (targetProfile.role === 'ADMIN' || targetProfile.role === 'AGENT') {
        allowed = true
      }
    } else if (callerProfile.role === 'ADMIN') {
      // Branch Admin can change Agents under their branch
      if (targetProfile.role === 'AGENT') {
        // Get caller's branch
        const { data: callerAdmin } = await supabaseAdmin
          .from('admins')
          .select('branch_id')
          .eq('profile_id', callerProfile.id)
          .single()

        // Get target's branch
        const { data: targetAgent } = await supabaseAdmin
          .from('agents')
          .select('branch_id')
          .eq('profile_id', targetProfile.id)
          .single()

        if (callerAdmin && targetAgent && callerAdmin.branch_id === targetAgent.branch_id) {
          allowed = true
        }
      }
    }

    if (!allowed) {
      return new Response(JSON.stringify({ error: 'Forbidden: You do not have permissions to change this password' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Update password in Auth using service role key
    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
      targetProfile.auth_user_id,
      { password: new_password }
    )

    if (updateError) {
      return new Response(JSON.stringify({ error: updateError.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Update first_login field in profiles table
    const targetFirstLogin = isSelfChange ? false : (first_login === true)
    const { error: profileUpdateError } = await supabaseAdmin
      .from('profiles')
      .update({ first_login: targetFirstLogin })
      .eq('id', targetProfile.id)

    if (profileUpdateError) {
      console.error('Failed to update first_login in profiles:', profileUpdateError)
    }

    // Write audit log
    try {
      let actionName = 'Password Reset'
      if (isSelfChange) {
        actionName = `Password Changed By ${callerProfile.role === 'AGENT' ? 'Agent' : callerProfile.role === 'ADMIN' ? 'Admin' : 'Super Admin'}`
      } else {
        actionName = `Password Reset By ${callerProfile.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin'}`
      }

      let branchId = null
      let branchName = 'N/A'

      if (targetProfile.role === 'AGENT') {
        const { data: agentData } = await supabaseAdmin
          .from('agents')
          .select('branch_id, branches(name)')
          .eq('profile_id', targetProfile.id)
          .maybeSingle()
        if (agentData) {
          branchId = agentData.branch_id
          branchName = agentData.branches?.name || 'N/A'
        }
      } else if (targetProfile.role === 'ADMIN') {
        const { data: adminData } = await supabaseAdmin
          .from('admins')
          .select('branch_id, branches(name)')
          .eq('profile_id', targetProfile.id)
          .limit(1)
          .maybeSingle()
        if (adminData) {
          branchId = adminData.branch_id
          branchName = adminData.branches?.name || 'N/A'
        }
      }

      const now = new Date()
      const dateStr = now.toISOString().split('T')[0]
      const timeStr = now.toTimeString().split(' ')[0]

      const auditDetails = {
        performer: {
          id: callerProfile.id,
          name: callerProfile.full_name || callerProfile.email || 'System',
          role: callerProfile.role,
        },
        target: {
          id: targetProfile.id,
          name: targetProfile.full_name || targetProfile.email || 'System',
          role: targetProfile.role,
        },
        date: dateStr,
        time: timeStr,
        branch: {
          id: branchId,
          name: branchName,
        },
      }

      await supabaseAdmin.from('audit_logs').insert({
        user_id: callerProfile.id,
        action: actionName,
        entity_type: targetProfile.role === 'ADMIN' ? 'admin' : 'agent',
        entity_id: targetProfile.id,
        details: auditDetails,
      })
    } catch (auditErr) {
      console.error('Failed to write audit log in change-password function:', auditErr)
    }

    return new Response(JSON.stringify({ success: true, message: 'Password updated successfully' }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })

  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message || String(error) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})
