-- Migration: Agent Data Transfer and Record Count Functions

-- 1. Function to get record counts associated with an agent
CREATE OR REPLACE FUNCTION public.get_agent_record_counts(p_agent_id UUID)
RETURNS TABLE (
  borrower_count BIGINT,
  application_count BIGINT,
  active_loan_count BIGINT,
  collection_count BIGINT,
  recovery_task_count BIGINT
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    (SELECT COALESCE(COUNT(*), 0) FROM public.borrowers WHERE agent_id = p_agent_id),
    (SELECT COALESCE(COUNT(*), 0) FROM public.loan_applications WHERE agent_id = p_agent_id),
    (SELECT COALESCE(COUNT(*), 0) FROM public.loans WHERE agent_id = p_agent_id AND status = 'ACTIVE'),
    (SELECT COALESCE(COUNT(*), 0) FROM public.emi_collections WHERE agent_id = p_agent_id),
    (SELECT COALESCE(COUNT(DISTINCT l.id), 0)
     FROM public.loans l
     JOIN public.emi_schedule e ON l.id = e.loan_id
     WHERE l.agent_id = p_agent_id AND l.status = 'ACTIVE' AND e.status = 'OVERDUE');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. Function to execute atomic agent data transfer
CREATE OR REPLACE FUNCTION public.transfer_agent_data(p_old_agent_id UUID, p_new_agent_id UUID)
RETURNS void AS $$
DECLARE
  v_old_profile_id UUID;
  v_new_profile_id UUID;
BEGIN
  -- Ensure caller is super admin or branch admin
  IF NOT (public.is_super_admin() OR public.is_branch_admin()) THEN
    RAISE EXCEPTION 'Unauthorized: Only administrators can transfer agent data';
  END IF;

  -- Get profiles
  SELECT profile_id INTO v_old_profile_id FROM public.agents WHERE id = p_old_agent_id;
  SELECT profile_id INTO v_new_profile_id FROM public.agents WHERE id = p_new_agent_id;

  IF v_old_profile_id IS NULL OR v_new_profile_id IS NULL THEN
    RAISE EXCEPTION 'Invalid agent IDs: Profile not found';
  END IF;

  -- 1. Transfer borrowers
  UPDATE public.borrowers SET agent_id = p_new_agent_id WHERE agent_id = p_old_agent_id;

  -- 2. Transfer loan applications
  UPDATE public.loan_applications SET agent_id = p_new_agent_id WHERE agent_id = p_old_agent_id;

  -- 3. Transfer loans
  UPDATE public.loans SET agent_id = p_new_agent_id WHERE agent_id = p_old_agent_id;

  -- 4. Transfer collections
  UPDATE public.emi_collections SET agent_id = p_new_agent_id WHERE agent_id = p_old_agent_id;

  -- 5. Transfer fund allocations
  UPDATE public.fund_allocations SET agent_id = p_new_agent_id WHERE agent_id = p_old_agent_id;

  -- 6. Transfer notifications
  UPDATE public.notifications SET user_id = v_new_profile_id WHERE user_id = v_old_profile_id;

  -- 7. Transfer assigned villages (deduping unique mappings)
  DELETE FROM public.agent_villages
  WHERE agent_id = p_old_agent_id
    AND village_id IN (SELECT village_id FROM public.agent_villages WHERE agent_id = p_new_agent_id);

  UPDATE public.agent_villages SET agent_id = p_new_agent_id WHERE agent_id = p_old_agent_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant EXECUTE permissions to authenticated users
GRANT EXECUTE ON FUNCTION public.get_agent_record_counts(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_agent_data(UUID, UUID) TO authenticated;
