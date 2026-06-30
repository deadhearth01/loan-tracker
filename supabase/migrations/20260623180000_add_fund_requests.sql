-- Migration: Add Fund Request Workflow Support
-- 1. Create fund_requests table
CREATE TABLE IF NOT EXISTS public.fund_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
    amount DECIMAL(15,2) NOT NULL CHECK (amount > 0),
    reason TEXT NOT NULL,
    remarks TEXT, -- Agent remarks
    admin_remarks TEXT, -- Admin approval/rejection remarks
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    approved_at TIMESTAMPTZ,
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- 2. Add fund_request_id column to fund_allocations
ALTER TABLE public.fund_allocations ADD COLUMN IF NOT EXISTS fund_request_id UUID REFERENCES public.fund_requests(id) ON DELETE SET NULL;

-- 3. Enable RLS on fund_requests
ALTER TABLE public.fund_requests ENABLE ROW LEVEL SECURITY;

-- 4. Create RLS policies for fund_requests
DROP POLICY IF EXISTS fund_requests_super ON public.fund_requests;
CREATE POLICY fund_requests_super ON public.fund_requests FOR ALL USING (is_super_admin());

DROP POLICY IF EXISTS fund_requests_branch ON public.fund_requests;
CREATE POLICY fund_requests_branch ON public.fund_requests FOR ALL USING (
  is_branch_admin() AND agent_id IN (SELECT id FROM public.agents WHERE branch_id = get_my_branch_id())
);

DROP POLICY IF EXISTS fund_requests_agent_select ON public.fund_requests;
CREATE POLICY fund_requests_agent_select ON public.fund_requests FOR SELECT USING (
  is_agent() AND agent_id = get_my_agent_id()
);

DROP POLICY IF EXISTS fund_requests_agent_insert ON public.fund_requests;
CREATE POLICY fund_requests_agent_insert ON public.fund_requests FOR INSERT WITH CHECK (
  is_agent() AND agent_id = get_my_agent_id() AND status = 'PENDING'
);

-- 5. Create trigger to prevent direct fund allocations (non-handovers) without approved fund request
CREATE OR REPLACE FUNCTION public.check_fund_allocation_source()
RETURNS TRIGGER AS $$
BEGIN
  -- Handovers (cash collections) do not require a fund request
  IF NEW.notes IS NOT NULL AND NEW.notes LIKE '[HANDOVER]%' THEN
    RETURN NEW;
  END IF;

  -- Otherwise, every allocation must be linked to an approved fund request
  IF NEW.fund_request_id IS NULL THEN
    RAISE EXCEPTION 'Direct fund allocations without an approved fund request are not permitted.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.fund_requests
    WHERE id = NEW.fund_request_id AND status = 'APPROVED'
  ) THEN
    RAISE EXCEPTION 'Linked fund request must be in APPROVED status.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trigger_check_fund_allocation_source ON public.fund_allocations;
CREATE TRIGGER trigger_check_fund_allocation_source
BEFORE INSERT ON public.fund_allocations
FOR EACH ROW
EXECUTE FUNCTION public.check_fund_allocation_source();

-- 6. Create RPC functions for approvals and rejections
CREATE OR REPLACE FUNCTION public.approve_fund_request(
  p_request_id UUID,
  p_admin_id UUID,
  p_remarks TEXT
)
RETURNS UUID AS $$
DECLARE
  v_request RECORD;
  v_allocation_id UUID;
  v_branch_id UUID;
BEGIN
  -- Lock the pending request for update
  SELECT * INTO v_request 
  FROM public.fund_requests 
  WHERE id = p_request_id AND status = 'PENDING'
  FOR UPDATE;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fund request not found or not in PENDING status.';
  END IF;

  -- Get the agent's branch_id
  SELECT branch_id INTO v_branch_id 
  FROM public.agents 
  WHERE id = v_request.agent_id;

  -- Update request status to APPROVED
  UPDATE public.fund_requests
  SET status = 'APPROVED',
      approved_at = NOW(),
      approved_by = p_admin_id,
      admin_remarks = p_remarks
  WHERE id = p_request_id;

  -- Create fund allocation entry (will trigger sync_fund_allocations_to_cash_transactions)
  INSERT INTO public.fund_allocations (branch_id, agent_id, amount, allocated_by, notes, fund_request_id)
  VALUES (
    v_branch_id,
    v_request.agent_id,
    v_request.amount,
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
    'Your request for ' || v_request.amount || ' has been approved.',
    'FUND_REQUEST',
    'fund_requests',
    p_request_id
  FROM public.agents
  WHERE id = v_request.agent_id;

  RETURN v_allocation_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.reject_fund_request(
  p_request_id UUID,
  p_admin_id UUID,
  p_remarks TEXT
)
RETURNS VOID AS $$
DECLARE
  v_request RECORD;
BEGIN
  -- Lock request for update
  SELECT * INTO v_request 
  FROM public.fund_requests 
  WHERE id = p_request_id AND status = 'PENDING'
  FOR UPDATE;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fund request not found or not in PENDING status.';
  END IF;

  -- Update request status to REJECTED
  UPDATE public.fund_requests
  SET status = 'REJECTED',
      approved_at = NOW(),
      approved_by = p_admin_id,
      admin_remarks = p_remarks
  WHERE id = p_request_id;

  -- Send notification to the agent
  INSERT INTO public.notifications (user_id, title, message, type, entity_type, entity_id)
  SELECT 
    profile_id,
    'Fund Request Rejected',
    'Your request for ' || v_request.amount || ' has been rejected. Reason: ' || COALESCE(p_remarks, 'No reason provided.'),
    'FUND_REQUEST',
    'fund_requests',
    p_request_id
  FROM public.agents
  WHERE id = v_request.agent_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
