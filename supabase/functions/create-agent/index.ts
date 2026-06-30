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
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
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
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid user token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Initialize admin client to run privileged operations
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Check if the current user is active ADMIN or SUPER_ADMIN
    const { data: currentProfile, error: currentProfileError } = await supabaseAdmin
      .from('profiles')
      .select('id, role, status')
      .eq('auth_user_id', user.id)
      .single()

    if (currentProfileError || !currentProfile) {
      return new Response(JSON.stringify({ error: 'Forbidden: Profile not found' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (currentProfile.status !== 'ACTIVE') {
      return new Response(JSON.stringify({ error: 'Forbidden: Account status is suspended or inactive' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Determine the branch ID
    let branchId = null
    if (currentProfile.role === 'ADMIN') {
      // Find branch_id for the admin
      const { data: adminRecord, error: adminError } = await supabaseAdmin
        .from('admins')
        .select('branch_id')
        .eq('profile_id', currentProfile.id)
        .single()
      
      if (adminError || !adminRecord) {
        return new Response(JSON.stringify({ error: 'Forbidden: Branch not assigned to this admin' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      branchId = adminRecord.branch_id
    } else if (currentProfile.role === 'SUPER_ADMIN') {
      // Super Admin can create agents too, but they must pass target branch_id in body
    } else {
      return new Response(JSON.stringify({ error: 'Forbidden: Only admins can perform this action' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Parse request body
    const body = await req.json()
    const { email, full_name, phone, employee_id, fund_limit, password } = body

    if (!email || !full_name || !phone || !employee_id || !password) {
      return new Response(JSON.stringify({ error: 'Missing mandatory fields: email, full_name, phone, employee_id, password' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Password validation:
    // Minimum 8 characters, one uppercase, one lowercase, one number, one special character
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/
    if (!passwordRegex.test(password)) {
      return new Response(JSON.stringify({ error: 'Password does not meet complexity requirements' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Use target branch ID
    const targetBranchId = currentProfile.role === 'SUPER_ADMIN' ? body.branch_id : branchId
    if (!targetBranchId) {
      return new Response(JSON.stringify({ error: 'Missing target branch_id' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Check if the user already exists in auth.users
    let existingAuthUser = null
    try {
      const { data: userData } = await supabaseAdmin.auth.admin.getUserByEmail(email)
      if (userData?.user) {
        existingAuthUser = userData.user
      }
    } catch (err) {
      console.warn('getUserByEmail error, attempting user list fallback:', err)
      try {
        const { data: existingUsers } = await supabaseAdmin.auth.admin.listUsers()
        existingAuthUser = existingUsers?.users?.find((u: any) => u.email?.toLowerCase() === email.toLowerCase())
      } catch (listErr) {
        console.error('All user checks failed:', listErr)
      }
    }

    let authUserId
    if (!existingAuthUser) {
      // Create auth user
      const { data: createdAuthUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: password,
        email_confirm: true,
        user_metadata: { role: 'AGENT', full_name }
      })
      if (createError) throw createError
      authUserId = createdAuthUser.user.id
      console.log(`Created auth user ${email} with ID ${authUserId}`)
    } else {
      authUserId = existingAuthUser.id
      console.log(`Auth user ${email} already exists with ID ${authUserId}`)
    }

    // Verify/create profiles record
    let profileId
    const { data: existingProfile, error: profileCheckError } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('auth_user_id', authUserId)
      .maybeSingle()

    if (profileCheckError) throw profileCheckError

    if (!existingProfile) {
      const { data: newProfile, error: profileInsertError } = await supabaseAdmin
        .from('profiles')
        .insert({
          auth_user_id: authUserId,
          email: email.toLowerCase(),
          full_name,
          role: 'AGENT',
          phone,
          status: 'ACTIVE'
        })
        .select('id')
        .single()

      if (profileInsertError) throw profileInsertError
      profileId = newProfile.id
    } else {
      profileId = existingProfile.id
      // Update it
      const { error: profileUpdateError } = await supabaseAdmin
        .from('profiles')
        .update({
          role: 'AGENT',
          full_name,
          phone,
          status: 'ACTIVE'
        })
        .eq('id', profileId)

      if (profileUpdateError) throw profileUpdateError
    }

    // Check if agent record already exists for this profile
    const { data: existingAgent, error: agentCheckError } = await supabaseAdmin
      .from('agents')
      .select('id')
      .eq('profile_id', profileId)
      .maybeSingle()

    if (agentCheckError) throw agentCheckError

    let agentId
    if (!existingAgent) {
      // Create agent record
      const { data: newAgent, error: agentInsertError } = await supabaseAdmin
        .from('agents')
        .insert({
          profile_id: profileId,
          branch_id: targetBranchId,
          employee_id,
          fund_limit: Number(fund_limit) || 0
        })
        .select('id')
        .single()

      if (agentInsertError) throw agentInsertError
      agentId = newAgent.id
    } else {
      agentId = existingAgent.id
      // Update agent record
      const { error: agentUpdateError } = await supabaseAdmin
        .from('agents')
        .update({
          branch_id: targetBranchId,
          employee_id,
          fund_limit: Number(fund_limit) || 0
        })
        .eq('id', agentId)

      if (agentUpdateError) throw agentUpdateError
    }

    return new Response(JSON.stringify({
      success: true,
      agent_id: agentId,
      message: 'Agent created successfully'
    }), {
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
