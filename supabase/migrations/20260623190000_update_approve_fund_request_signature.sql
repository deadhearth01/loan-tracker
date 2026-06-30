-- Migration: Update approve_fund_request RPC to support custom approved amount
CREATE OR REPLACE FUNCTION public.approve_fund_request(
  p_request_id UUID,
  p_admin_id UUID,
  p_remarks TEXT,
  p_approved_amount DECIMAL DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
  v_request RECORD;
  v_allocation_id UUID;
  v_branch_id UUID;
  v_final_amount DECIMAL;
BEGIN
  -- Lock the pending request for update
  SELECT * INTO v_request 
  FROM public.fund_requests 
  WHERE id = p_request_id AND status = 'PENDING'
  FOR UPDATE;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fund request not found or not in PENDING status.';
  END IF;

  v_final_amount := COALESCE(p_approved_amount, v_request.amount);
  IF v_final_amount <= 0 THEN
    RAISE EXCEPTION 'Approved amount must be greater than zero.';
  END IF;

  -- Get the agent's branch_id
  SELECT branch_id INTO v_branch_id 
  FROM public.agents 
  WHERE id = v_request.agent_id;

  -- Update request status to APPROVED and update the request amount if it is a partial/different amount
  UPDATE public.fund_requests
  SET status = 'APPROVED',
      amount = v_final_amount,
      approved_at = NOW(),
      approved_by = p_admin_id,
      admin_remarks = p_remarks
  WHERE id = p_request_id;

  -- Create fund allocation entry (will trigger sync_fund_allocations_to_cash_transactions)
  INSERT INTO public.fund_allocations (branch_id, agent_id, amount, allocated_by, notes, fund_request_id)
  VALUES (
    v_branch_id,
    v_request.agent_id,
    v_final_amount,
    p_admin_id,
    COALESCE(p_remarks, 'Approved request #' || p_request_id),
    p_request_id
  )
  RETURNING id INTO v_allocation_id;

  -- Send notification to the agent
  INSERT INTO public.notifications (user_id, title, message, type, entity_type, entity_id)
  SELECT 
    profile_id,
    'Fund Request Approved',
    'Your request for ' || v_final_amount || ' has been approved.',
    'FUND_REQUEST',
    'fund_requests',
    p_request_id
  FROM public.agents
  WHERE id = v_request.agent_id;

  RETURN v_allocation_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
