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





  let authUserId = null
  let profileId = null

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

    // Check if the current user is active SUPER_ADMIN
    const { data: currentProfile, error: currentProfileError } = await supabaseAdmin
      .from('profiles')
      .select('id, role, status')
      .eq('auth_user_id', user.id)
      .limit(1)
      .maybeSingle()

    if (currentProfileError || !currentProfile) {
      return new Response(JSON.stringify({ error: 'Forbidden: Profile not found' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (currentProfile.status !== 'ACTIVE' || currentProfile.role !== 'SUPER_ADMIN') {
      return new Response(JSON.stringify({ error: 'Forbidden: Only active Super Admins can create Admins' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Parse request body
    const body = await req.json()
    const {
      email,
      full_name,
      phone,
      password,
      branch_id,
      interest_rate,
      min_duration_months,
      max_duration_months
    } = body

    if (!email || !full_name || !password || !branch_id) {
      return new Response(JSON.stringify({ error: 'Missing mandatory fields: email, full_name, password, branch_id' }), {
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

    // 1. Verify selected branch exists (CHECK BRANCH ID)
    const { data: branchRecord, error: branchLookupError } = await supabaseAdmin
      .from('branches')
      .select('name')
      .eq('id', branch_id)
      .limit(1)
      .maybeSingle()

    if (branchLookupError || !branchRecord) {
      console.error('PROFILE CREATION FAILED', { branchError: branchLookupError || 'Branch not found', payload: body })
      return new Response(JSON.stringify({ error: 'Selected branch not found' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // 2. Verify if branch is already assigned
    const { data: existingBranchAdmin, error: branchAdminCheckError } = await supabaseAdmin
      .from('admins')
      .select('id')
      .eq('branch_id', branch_id)
      .limit(1)
      .maybeSingle()

    if (branchAdminCheckError) throw branchAdminCheckError
    if (existingBranchAdmin) {
      return new Response(JSON.stringify({ error: 'Branch already assigned' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // 3. Verify duplicate email (CHECK DUPLICATE EMAIL)
    // Check profiles
    const { data: existingProfileByEmail, error: emailCheckError } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('email', email.toLowerCase())
      .limit(1)
      .maybeSingle()

    if (emailCheckError) throw emailCheckError
    if (existingProfileByEmail) {
      return new Response(JSON.stringify({ error: 'Email already registered' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Check auth users list
    const { data: existingUsers, error: listError } = await supabaseAdmin.auth.admin.listUsers()
    if (listError) throw listError
    const existingAuthUser = existingUsers?.users?.find((u: any) => u.email?.toLowerCase() === email.toLowerCase())

    if (existingAuthUser) {
      return new Response(JSON.stringify({ error: 'Email already registered' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // 4. Verify duplicate phone (CHECK DUPLICATE PHONE)
    if (phone) {
      const { data: existingProfileByPhone, error: phoneCheckError } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('phone', phone)
        .limit(1)
        .maybeSingle()

      if (phoneCheckError) throw phoneCheckError
      if (existingProfileByPhone) {
        return new Response(JSON.stringify({ error: 'Phone number already exists' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }
    }

    // ====================================================
    // STEP 1: Create Auth User
    // ====================================================
    console.log('STEP 1: Create Auth User')
    const { data: createdAuthUser, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { role: 'ADMIN', full_name }
    })

    if (authError || !createdAuthUser?.user) {
      console.error('PROFILE CREATION FAILED', { authError, payload: body })
      return new Response(JSON.stringify({ error: authError?.message || 'Failed to create auth user' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    authUserId = createdAuthUser.user.id
    console.log('Auth User Created successfully, authUserId:', authUserId)

    // ====================================================
    // STEP 2: Create Profile
    // ====================================================
    console.log('STEP 2: Create Profile')
    // Check if trigger automatically created it
    let profile = null
    for (let i = 0; i < 5; i++) {
      const res = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('auth_user_id', authUserId)
        .limit(1)
        .maybeSingle()
      if (res.data) {
        profile = res.data
        break
      }
      await new Promise(resolve => setTimeout(resolve, 200))
    }

    if (!profile) {
      // Trigger did not create it (or failed). Insert manually.
      const { data: newProfile, error: profileInsertError } = await supabaseAdmin
        .from('profiles')
        .insert({
          auth_user_id: authUserId,
          email: email.toLowerCase(),
          full_name,
          role: 'ADMIN', // Exact role name
          phone: phone || null,
          status: 'ACTIVE'
        })
        .select('id')
        .limit(1)
        .maybeSingle()

      if (profileInsertError || !newProfile) {
        console.error('PROFILE CREATION FAILED', { profileError: profileInsertError || 'Profile insert returned null', payload: body })
        // Rollback Auth user
        await supabaseAdmin.auth.admin.deleteUser(authUserId)
        return new Response(JSON.stringify({ error: profileInsertError?.message || 'RLS policy blocked insert or role value invalid' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }
      profileId = newProfile.id
    } else {
      profileId = profile.id
      // Update fields
      const { error: profileUpdateError } = await supabaseAdmin
        .from('profiles')
        .update({
          full_name,
          phone: phone || null,
          role: 'ADMIN',
          status: 'ACTIVE'
        })
        .eq('id', profileId)

      if (profileUpdateError) {
        console.error('PROFILE CREATION FAILED', { profileError: profileUpdateError, payload: body })
        // Rollback Auth user
        await supabaseAdmin.auth.admin.deleteUser(authUserId)
        return new Response(JSON.stringify({ error: profileUpdateError.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }
    }

    console.log('Profile Created successfully, profileId:', profileId)

    // ====================================================
    // STEP 3: Create Branch Admin Record
    // ====================================================
    console.log('STEP 3: Create Branch Admin Record')
    // ====================================================
    // STEP 4: Assign Branch
    // ====================================================
    console.log('STEP 4: Assign Branch')
    const { data: adminRecord, error: adminInsertError } = await supabaseAdmin
      .from('admins')
      .insert({
        profile_id: profileId,
        branch_id: branch_id
      })
      .select('id')
      .limit(1)
      .maybeSingle()

    if (adminInsertError || !adminRecord) {
      console.error('PROFILE CREATION FAILED', { adminError: adminInsertError || 'Admin insert returned null', payload: body })
      // Rollback Auth user
      await supabaseAdmin.auth.admin.deleteUser(authUserId)
      return new Response(JSON.stringify({ error: adminInsertError?.message || 'Failed to create branch admin record' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    console.log('Admin Created & Assigned successfully, adminId:', adminRecord.id)

    // ====================================================
    // STEP 5: Create/Update Branch Settings
    // ====================================================
    console.log('STEP 5: Create/Update Branch Settings')
    const { error: settingsError } = await supabaseAdmin
      .from('branch_settings')
      .upsert({
        branch_id: branch_id,
        interest_rate: interest_rate !== undefined ? Number(interest_rate) : 20.00,
        min_duration_months: min_duration_months !== undefined ? Number(min_duration_months) : 3,
        max_duration_months: max_duration_months !== undefined ? Number(max_duration_months) : 24,
        updated_at: new Date().toISOString()
      }, { onConflict: 'branch_id' })

    if (settingsError) {
      console.error('PROFILE CREATION FAILED', { settingsError, payload: body })
      // Rollback Auth user
      await supabaseAdmin.auth.admin.deleteUser(authUserId)
      return new Response(JSON.stringify({ error: settingsError.message || 'Failed to create branch settings' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    console.log('Branch Settings Saved successfully')

    return new Response(JSON.stringify({
      success: true,
      admin_id: adminRecord.id,
      message: 'Admin Created Successfully'
    }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })

  } catch (error: any) {
    console.error('PROFILE CREATION FAILED', { error: error.message || String(error), payload: req.body })
    
    // Attempt rollback if authUserId is set
    if (authUserId) {
      try {
        const supabaseAdmin = createClient(
          Deno.env.get('SUPABASE_URL') ?? '',
          Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
        )
        await supabaseAdmin.auth.admin.deleteUser(authUserId)
      } catch (rollbackErr) {
        console.error('Rollback failed during catch block:', rollbackErr)
      }
    }

    return new Response(JSON.stringify({ error: error.message || String(error) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})
