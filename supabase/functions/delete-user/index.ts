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

  let callerProfile = null
  let targetProfile = null
  let targetAgentIdVal = null
  let targetAgentBranchId = null
  let delete_option = null
  let transfer_target_id = null
  let dbError = null
  let storageError = null

  const logState = (status: number, message: string) => {
    console.log(`[DELETE-USER STATE] Status: ${status} | Message: ${message}`)
    console.log(`- Caller Admin Profile ID (admin_id): ${callerProfile?.id ?? 'N/A'}`)
    console.log(`- Target Profile ID: ${targetProfile?.id ?? 'N/A'}`)
    console.log(`- Target Agent ID (agent_id): ${targetAgentIdVal ?? 'N/A'}`)
    console.log(`- Selected Delete Option: ${delete_option ?? 'N/A'}`)
    console.log(`- Transfer Target Agent: ${transfer_target_id ?? 'N/A'}`)
    if (dbError) {
      console.error(`- Database Error:`, dbError)
    }
    if (storageError) {
      console.error(`- Storage Error:`, storageError)
    }
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      logState(401, 'Missing Authorization header')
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
      logState(401, 'Unauthorized: Invalid token')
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
    const { data: caller, error: callerError } = await supabaseAdmin
      .from('profiles')
      .select('id, role, status, full_name, email')
      .eq('auth_user_id', user.id)
      .single()

    if (callerError || !caller) {
      dbError = callerError
      logState(403, 'Forbidden: Profile not found')
      return new Response(JSON.stringify({ error: 'Forbidden: Profile not found' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }
    callerProfile = caller

    if (callerProfile.status !== 'ACTIVE') {
      logState(403, 'Forbidden: Account is not active')
      return new Response(JSON.stringify({ error: 'Forbidden: Account is not active' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Parse body
    const body = await req.json()
    const { target_profile_id, target_auth_user_id } = body
    delete_option = body.delete_option || null
    transfer_target_id = body.transfer_target_id || null

    if (!target_profile_id && !target_auth_user_id) {
      logState(400, 'Missing target_profile_id or target_auth_user_id')
      return new Response(JSON.stringify({ error: 'Missing target_profile_id or target_auth_user_id' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    let targetAuthUserId = target_auth_user_id

    if (target_profile_id) {
      const { data: profile, error: targetProfError } = await supabaseAdmin
        .from('profiles')
        .select('id, auth_user_id, role, full_name, email, profile_photo_url, avatar_url')
        .eq('id', target_profile_id)
        .limit(1)
        .maybeSingle()
      if (targetProfError) {
        dbError = targetProfError
      }
      if (profile) {
        targetProfile = profile
        targetAuthUserId = profile.auth_user_id
      }
    } else if (target_auth_user_id) {
      const { data: profile, error: targetProfError } = await supabaseAdmin
        .from('profiles')
        .select('id, auth_user_id, role, full_name, email, profile_photo_url, avatar_url')
        .eq('auth_user_id', target_auth_user_id)
        .limit(1)
        .maybeSingle()
      if (targetProfError) {
        dbError = targetProfError
      }
      if (profile) {
        targetProfile = profile
      }
    }

    if (!targetAuthUserId) {
      logState(404, 'Target user not found')
      return new Response(JSON.stringify({ error: 'Target user not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    if (targetProfile && callerProfile.id === targetProfile.id) {
      logState(403, 'Forbidden: You cannot delete yourself')
      return new Response(JSON.stringify({ error: 'Forbidden: You cannot delete yourself' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Resolve target agent ID if the target is an Agent
    if (targetProfile && targetProfile.role === 'AGENT') {
      const { data: agentData, error: agErr } = await supabaseAdmin
        .from('agents')
        .select('id, branch_id')
        .eq('profile_id', targetProfile.id)
        .limit(1)
        .maybeSingle()
      if (agErr) {
        dbError = agErr
      } else if (agentData) {
        targetAgentIdVal = agentData.id
        targetAgentBranchId = agentData.branch_id
      }
    }

    // Check authorization rules
    let allowed = false

    if (callerProfile.role === 'SUPER_ADMIN') {
      // Super Admin can delete any user or roll back a failed user registration
      if (!targetProfile || targetProfile.role === 'ADMIN' || targetProfile.role === 'AGENT') {
        allowed = true
      }
    } else if (targetProfile && callerProfile.role === 'ADMIN') {
      // Branch Admin can delete Agents under their branch
      if (targetProfile.role === 'AGENT') {
        // Get caller's branch
        const { data: callerAdmin, error: caError } = await supabaseAdmin
          .from('admins')
          .select('branch_id')
          .eq('profile_id', callerProfile.id)
          .limit(1)
          .maybeSingle()

        if (caError) {
          dbError = caError
        }

        if (callerAdmin && targetAgentBranchId && callerAdmin.branch_id === targetAgentBranchId) {
          allowed = true
        }
      }
    }

    if (!allowed) {
      logState(403, 'Forbidden: You do not have permissions to delete this user')
      return new Response(JSON.stringify({ error: 'Forbidden: You do not have permissions to delete this user' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Agent-specific records and transfer verification
    if (targetProfile && targetProfile.role === 'AGENT') {
      if (!targetAgentIdVal) {
        logState(400, 'Target agent record not found')
        return new Response(JSON.stringify({ error: 'Target agent record not found' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      // Check counts
      const { data: countData, error: countError } = await supabaseAdmin.rpc('get_agent_record_counts', {
        p_agent_id: targetAgentIdVal
      })

      if (countError) {
        dbError = countError
        logState(500, 'Failed to fetch agent record counts')
        return new Response(JSON.stringify({ error: 'Could not verify record counts: ' + countError.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      const counts = countData?.[0] || {}
      const totalRecords = (Number(counts.borrower_count) || 0) + 
                           (Number(counts.application_count) || 0) + 
                           (Number(counts.active_loan_count) || 0) + 
                           (Number(counts.collection_count) || 0) + 
                           (Number(counts.recovery_task_count) || 0)

      if (totalRecords > 0) {
        if (delete_option === 'delete_if_empty') {
          logState(400, 'Cannot delete agent because active records exist')
          return new Response(JSON.stringify({ error: 'Cannot delete agent because active records exist.' }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          })
        } else if (delete_option === 'transfer') {
          if (!transfer_target_id) {
            logState(400, 'Please select a target agent for transfer')
            return new Response(JSON.stringify({ error: 'Please select a target agent for transfer.' }), {
              status: 400,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            })
          }

          // Validate target transfer agent
          const { data: transferAgent, error: taQueryError } = await supabaseAdmin
            .from('agents')
            .select('id, branch_id')
            .eq('id', transfer_target_id)
            .limit(1)
            .maybeSingle()

          if (taQueryError) {
            dbError = taQueryError
            logState(500, 'Failed to query transfer target agent')
            return new Response(JSON.stringify({ error: 'Failed to verify transfer target agent: ' + taQueryError.message }), {
              status: 500,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            })
          }

          if (!transferAgent) {
            logState(400, 'Selected transfer target agent not found')
            return new Response(JSON.stringify({ error: 'Selected transfer target agent not found.' }), {
              status: 400,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            })
          }

          if (transferAgent.branch_id !== targetAgentBranchId) {
            logState(400, 'Transfer target agent must belong to the same branch')
            return new Response(JSON.stringify({ error: 'Transfer target agent must belong to the same branch.' }), {
              status: 400,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            })
          }

          // Execute transfer
          console.log(`Executing transfer from agent ${targetAgentIdVal} to ${transfer_target_id}...`)
          const { error: transferError } = await supabaseUser.rpc('transfer_agent_data', {
            p_old_agent_id: targetAgentIdVal,
            p_new_agent_id: transfer_target_id
          })

          if (transferError) {
            dbError = transferError
            logState(500, 'Transfer RPC failed')
            return new Response(JSON.stringify({ error: 'Transfer failed: ' + transferError.message }), {
              status: 500,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            })
          }
          console.log('Transfer RPC completed successfully.')
        } else {
          // If option is missing/unrecognized but there are active records, block deletion
          logState(400, 'Blocked: agent has active records. Please select delete options.')
          return new Response(JSON.stringify({ error: 'Cannot delete agent because active records exist.' }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          })
        }
      }
    }

    // BEFORE DELETING: Resolve target's branch details for the audit log
    let branchId = targetAgentBranchId
    let branchName = 'N/A'

    if (!branchId && targetProfile) {
      if (targetProfile.role === 'ADMIN') {
        const { data: adminData, error: admError } = await supabaseAdmin
          .from('admins')
          .select('branch_id, branches(name)')
          .eq('profile_id', targetProfile.id)
          .limit(1)
          .maybeSingle()
        if (admError) {
          dbError = admError
        }
        if (adminData) {
          branchId = adminData.branch_id
          branchName = adminData.branches?.name || 'N/A'
        }
      }
    } else if (branchId) {
      // Agent branch name lookup
      const { data: branchData, error: brError } = await supabaseAdmin
        .from('branches')
        .select('name')
        .eq('id', branchId)
        .limit(1)
        .maybeSingle()
      if (brError) {
        dbError = brError
      }
      if (branchData) {
        branchName = branchData.name || 'N/A'
      }
    }

    // Try deleting profile photo from storage if it exists
    if (targetProfile && (targetProfile.profile_photo_url || targetProfile.avatar_url)) {
      try {
        const photoUrl = targetProfile.profile_photo_url || targetProfile.avatar_url
        if (photoUrl && photoUrl.includes('/borrower-photos/')) {
          const path = photoUrl.split('/borrower-photos/')[1]
          if (path) {
            console.log(`Attempting to remove profile photo: ${path}`)
            const { error: storeErr } = await supabaseAdmin.storage
              .from('borrower-photos')
              .remove([path])
            if (storeErr) {
              storageError = storeErr
            } else {
              console.log('Profile photo deleted from storage successfully.')
            }
          }
        }
      } catch (err: any) {
        storageError = err
      }
    }

    // Call auth admin API to delete user
    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(
      targetAuthUserId
    )

    if (deleteError) {
      dbError = deleteError
      logState(500, 'Supabase auth deleteUser API failed')
      return new Response(JSON.stringify({ error: deleteError.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Write audit log
    try {
      const actionName = targetProfile?.role === 'ADMIN' ? 'Admin Deleted' : 'Agent Deleted'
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
          id: targetProfile?.id || null,
          name: targetProfile?.full_name || targetProfile?.email || 'System',
          role: targetProfile?.role || 'ADMIN',
        },
        date: dateStr,
        time: timeStr,
        branch: {
          id: branchId,
          name: branchName,
        },
        delete_option: delete_option,
        transfer_target_id: transfer_target_id
      }

      await supabaseAdmin.from('audit_logs').insert({
        user_id: callerProfile.id,
        action: actionName,
        entity_type: targetProfile?.role === 'ADMIN' ? 'admin' : 'agent',
        entity_id: targetProfile?.id || null,
        details: auditDetails,
      })
    } catch (auditErr) {
      console.error('Failed to write audit log in delete-user function:', auditErr)
    }

    logState(200, 'User deleted successfully')
    return new Response(JSON.stringify({ success: true, message: 'User deleted successfully' }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })

  } catch (error: any) {
    console.error(`[DELETE-USER EXCEPTION]`, error)
    console.log(`- Caller Admin Profile ID: ${callerProfile?.id ?? 'N/A'}`)
    console.log(`- Target Profile ID: ${targetProfile?.id ?? 'N/A'}`)
    console.log(`- Target Agent ID: ${targetAgentIdVal ?? 'N/A'}`)
    console.log(`- Selected Delete Option: ${delete_option ?? 'N/A'}`)
    console.log(`- Transfer Target Agent: ${transfer_target_id ?? 'N/A'}`)
    return new Response(JSON.stringify({ error: error.message || String(error) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})
