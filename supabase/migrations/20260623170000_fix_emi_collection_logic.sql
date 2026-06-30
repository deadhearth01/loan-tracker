-- 1. Create collection_audit_logs table
CREATE TABLE IF NOT EXISTS public.collection_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id UUID NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  installment_id UUID NOT NULL REFERENCES public.emi_schedule(id) ON DELETE CASCADE,
  due_date DATE NOT NULL,
  collection_date DATE NOT NULL,
  amount DECIMAL(15,2) NOT NULL,
  agent_id UUID NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS on collection_audit_logs
ALTER TABLE public.collection_audit_logs ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any
DROP POLICY IF EXISTS coll_audit_super ON public.collection_audit_logs;
DROP POLICY IF EXISTS coll_audit_branch ON public.collection_audit_logs;
DROP POLICY IF EXISTS coll_audit_agent ON public.collection_audit_logs;

-- Add RLS policies for collection_audit_logs
CREATE POLICY coll_audit_super ON public.collection_audit_logs FOR ALL USING (is_super_admin());

CREATE POLICY coll_audit_branch ON public.collection_audit_logs FOR ALL USING (
  is_branch_admin() AND EXISTS (
    SELECT 1 FROM public.agents a 
    WHERE a.id = agent_id 
    AND a.branch_id = get_my_branch_id()
  )
);

CREATE POLICY coll_audit_agent ON public.collection_audit_logs FOR ALL USING (
  is_agent() AND agent_id = get_my_agent_id()
);

-- 2. Drop the old record_emi_collection function (need to specify signature)
DROP FUNCTION IF EXISTS public.record_emi_collection(UUID, UUID, UUID, DECIMAL, payment_method, TEXT, TEXT, DATE);

-- 3. Recreate record_emi_collection with p_auto_allocate parameter
CREATE OR REPLACE FUNCTION public.record_emi_collection(
  p_loan_id UUID,
  p_agent_id UUID,
  p_branch_id UUID,
  p_amount DECIMAL,
  p_payment_method payment_method,
  p_proof_url TEXT,
  p_notes TEXT,
  p_payment_date DATE,
  p_auto_allocate BOOLEAN DEFAULT FALSE
)
RETURNS UUID AS $$
DECLARE
  collection_id UUID;
  loan_rec RECORD;
  remaining DECIMAL;
  sched RECORD;
  v_matched_schedule_id UUID;
  v_total_paid DECIMAL;
BEGIN
  -- Lock the loan for update
  SELECT * INTO loan_rec FROM loans WHERE id = p_loan_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Loan not found'; END IF;

  IF p_auto_allocate THEN
    -- Old sequential allocation logic
    remaining := p_amount;
    FOR sched IN SELECT * FROM emi_schedule WHERE loan_id = p_loan_id AND status IN ('PENDING', 'OVERDUE', 'PARTIAL') ORDER BY installment_number LOOP
      EXIT WHEN remaining <= 0;
      IF sched.emi_amount - sched.paid_amount <= remaining THEN
        remaining := remaining - (sched.emi_amount - sched.paid_amount);
        UPDATE emi_schedule SET paid_amount = emi_amount, status = 'PAID', paid_at = p_payment_date WHERE id = sched.id;
      ELSE
        UPDATE emi_schedule SET paid_amount = paid_amount + remaining, status = 'PARTIAL' WHERE id = sched.id;
        remaining := 0;
      END IF;
    END LOOP;
    
    -- In auto allocate, associate the collection with the first unpaid/partial schedule (if any)
    SELECT id INTO v_matched_schedule_id FROM emi_schedule WHERE loan_id = p_loan_id AND status IN ('PENDING', 'OVERDUE', 'PARTIAL') ORDER BY installment_number LIMIT 1;
  ELSE
    -- New matching logic: find installment by due_date
    SELECT * INTO sched FROM emi_schedule WHERE loan_id = p_loan_id AND due_date = p_payment_date;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No installment found for selected date.';
    END IF;

    IF sched.status = 'PAID' THEN
      RAISE EXCEPTION 'Installment for this date is already paid.';
    END IF;

    -- Update that specific installment
    UPDATE emi_schedule 
    SET paid_amount = p_amount, 
        status = 'PAID', 
        paid_at = p_payment_date 
    WHERE id = sched.id;
    
    v_matched_schedule_id := sched.id;
  END IF;

  -- Insert collection record
  INSERT INTO emi_collections (loan_id, emi_schedule_id, agent_id, branch_id, amount, payment_method, proof_url, notes, payment_date, receipt_number)
  VALUES (p_loan_id, v_matched_schedule_id, p_agent_id, p_branch_id, p_amount, p_payment_method, p_proof_url, p_notes, p_payment_date, 'RCP-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || SUBSTR(gen_random_uuid()::TEXT, 1, 8))
  RETURNING id INTO collection_id;

  -- Recalculate remaining balance on loan
  SELECT COALESCE(SUM(paid_amount), 0) INTO v_total_paid FROM emi_schedule WHERE loan_id = p_loan_id;
  
  UPDATE loans SET
    amount_paid = v_total_paid,
    outstanding_balance = GREATEST(total_amount - v_total_paid, 0),
    status = CASE WHEN total_amount - v_total_paid <= 0 THEN 'COMPLETED'::loan_status ELSE 'ACTIVE'::loan_status END
  WHERE id = p_loan_id;

  RETURN collection_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permissions to authenticated users
GRANT EXECUTE ON FUNCTION public.record_emi_collection(UUID, UUID, UUID, DECIMAL, payment_method, TEXT, TEXT, DATE, BOOLEAN) TO authenticated;

-- 4. Create trigger function to log to collection_audit_logs automatically
CREATE OR REPLACE FUNCTION log_collection_audit()
RETURNS TRIGGER AS $$
DECLARE
  v_due_date DATE;
BEGIN
  -- Get due_date from emi_schedule if emi_schedule_id is set
  IF NEW.emi_schedule_id IS NOT NULL THEN
    SELECT due_date INTO v_due_date FROM public.emi_schedule WHERE id = NEW.emi_schedule_id;
  END IF;
  
  INSERT INTO public.collection_audit_logs (
    loan_id,
    installment_id,
    due_date,
    collection_date,
    amount,
    agent_id,
    created_at
  ) VALUES (
    NEW.loan_id,
    COALESCE(NEW.emi_schedule_id, '00000000-0000-0000-0000-000000000000'::uuid), -- use dummy UUID if null
    COALESCE(v_due_date, NEW.payment_date),
    NEW.payment_date,
    NEW.amount,
    NEW.agent_id,
    NEW.created_at
  );
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger on emi_collections
DROP TRIGGER IF EXISTS trigger_log_collection_audit ON emi_collections;
CREATE TRIGGER trigger_log_collection_audit
  AFTER INSERT ON emi_collections
  FOR EACH ROW EXECUTE FUNCTION log_collection_audit();
