-- Create agent_balance_history table
CREATE TABLE IF NOT EXISTS public.agent_balance_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    opening_balance DECIMAL(15,2) NOT NULL DEFAULT 0,
    collections DECIMAL(15,2) NOT NULL DEFAULT 0,
    disbursements DECIMAL(15,2) NOT NULL DEFAULT 0,
    expenses DECIMAL(15,2) NOT NULL DEFAULT 0,
    submitted_to_admin DECIMAL(15,2) NOT NULL DEFAULT 0,
    allocations DECIMAL(15,2) NOT NULL DEFAULT 0,
    closing_balance DECIMAL(15,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT agent_balance_history_agent_date_unique UNIQUE (agent_id, date)
);

-- Enable RLS
ALTER TABLE public.agent_balance_history ENABLE ROW LEVEL SECURITY;

-- Add RLS Policies
DROP POLICY IF EXISTS balance_history_super ON public.agent_balance_history;
CREATE POLICY balance_history_super ON public.agent_balance_history FOR ALL USING (is_super_admin());

DROP POLICY IF EXISTS balance_history_branch ON public.agent_balance_history;
CREATE POLICY balance_history_branch ON public.agent_balance_history FOR ALL USING (
  is_branch_admin() AND EXISTS (
    SELECT 1 FROM public.agents a WHERE a.id = agent_balance_history.agent_id AND a.branch_id = get_my_branch_id()
  )
);

DROP POLICY IF EXISTS balance_history_agent ON public.agent_balance_history;
CREATE POLICY balance_history_agent ON public.agent_balance_history FOR SELECT USING (
  is_agent() AND agent_id = get_my_agent_id()
);

-- Function to recalculate daily balance history for an agent starting from a given date
CREATE OR REPLACE FUNCTION public.recalculate_agent_balance_history(p_agent_id UUID, p_start_date DATE)
RETURNS VOID AS $$
DECLARE
  v_date DATE := p_start_date;
  v_end_date DATE;
  v_opening DECIMAL(15,2);
  v_allocations DECIMAL(15,2);
  v_collections DECIMAL(15,2);
  v_disbursements DECIMAL(15,2);
  v_expenses DECIMAL(15,2);
  v_submitted DECIMAL(15,2);
  v_adjustments DECIMAL(15,2);
  v_closing DECIMAL(15,2);
BEGIN
  -- Get the maximum date between current_date and the latest transaction date
  SELECT COALESCE(MAX(created_at::date), CURRENT_DATE) INTO v_end_date
  FROM public.agent_wallet_transactions
  WHERE agent_id = p_agent_id;

  IF v_end_date < CURRENT_DATE THEN
    v_end_date := CURRENT_DATE;
  END IF;

  WHILE v_date <= v_end_date LOOP
    -- 1. Calculate opening balance: sum of all transactions before v_date
    SELECT COALESCE(
      SUM(
        CASE 
          WHEN transaction_type IN ('FUND_ALLOCATED', 'EMI_COLLECTION', 'BALANCE_ADJUSTMENT') THEN amount
          WHEN transaction_type IN ('LOAN_DISBURSED', 'EXPENSE', 'ADMIN_COLLECTION') THEN -amount
          ELSE 0
        END
      ), 0
    ) INTO v_opening
    FROM public.agent_wallet_transactions
    WHERE agent_id = p_agent_id AND created_at::date < v_date;

    -- 2. Calculate daily values
    SELECT 
      COALESCE(SUM(CASE WHEN transaction_type = 'FUND_ALLOCATED' THEN amount ELSE 0 END), 0),
      COALESCE(SUM(CASE WHEN transaction_type = 'EMI_COLLECTION' THEN amount ELSE 0 END), 0),
      COALESCE(SUM(CASE WHEN transaction_type = 'LOAN_DISBURSED' THEN amount ELSE 0 END), 0),
      COALESCE(SUM(CASE WHEN transaction_type = 'EXPENSE' THEN amount ELSE 0 END), 0),
      COALESCE(SUM(CASE WHEN transaction_type = 'ADMIN_COLLECTION' THEN amount ELSE 0 END), 0),
      COALESCE(SUM(CASE WHEN transaction_type = 'BALANCE_ADJUSTMENT' THEN amount ELSE 0 END), 0)
    INTO 
      v_allocations, v_collections, v_disbursements, v_expenses, v_submitted, v_adjustments
    FROM public.agent_wallet_transactions
    WHERE agent_id = p_agent_id AND created_at::date = v_date;

    -- 3. Calculate closing balance
    v_closing := v_opening + v_allocations + v_collections + v_adjustments - v_disbursements - v_expenses - v_submitted;

    -- 4. Upsert into agent_balance_history
    INSERT INTO public.agent_balance_history (
      agent_id, date, opening_balance, collections, disbursements, expenses, submitted_to_admin, allocations, closing_balance, created_at
    )
    VALUES (
      p_agent_id, v_date, v_opening, v_collections + v_adjustments, v_disbursements, v_expenses, v_submitted, v_allocations, v_closing, NOW()
    )
    ON CONFLICT (agent_id, date) DO UPDATE
    SET 
      opening_balance = EXCLUDED.opening_balance,
      collections = EXCLUDED.collections,
      disbursements = EXCLUDED.disbursements,
      expenses = EXCLUDED.expenses,
      submitted_to_admin = EXCLUDED.submitted_to_admin,
      allocations = EXCLUDED.allocations,
      closing_balance = EXCLUDED.closing_balance;

    v_date := v_date + 1;
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger function on agent_wallet_transactions to automatically recalculate balance history
CREATE OR REPLACE FUNCTION public.trigger_recalculate_agent_balance()
RETURNS TRIGGER AS $$
DECLARE
  v_agent_id UUID;
  v_date DATE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_agent_id := OLD.agent_id;
    v_date := OLD.created_at::date;
  ELSE
    v_agent_id := NEW.agent_id;
    v_date := NEW.created_at::date;
    
    -- If update changes agent or date, recalculate for the old one too
    IF TG_OP = 'UPDATE' AND (OLD.agent_id != NEW.agent_id OR OLD.created_at::date != NEW.created_at::date) THEN
      PERFORM public.recalculate_agent_balance_history(OLD.agent_id, OLD.created_at::date);
      IF OLD.created_at::date < v_date THEN
        v_date := OLD.created_at::date;
      END IF;
    END IF;
  END IF;

  PERFORM public.recalculate_agent_balance_history(v_agent_id, v_date);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Attach recalculation trigger
DROP TRIGGER IF EXISTS trigger_run_recalculate_agent_balance ON public.agent_wallet_transactions;
CREATE TRIGGER trigger_run_recalculate_agent_balance
AFTER INSERT OR UPDATE OR DELETE ON public.agent_wallet_transactions
FOR EACH ROW EXECUTE FUNCTION public.trigger_recalculate_agent_balance();

-- Add cash_received column to admins table
ALTER TABLE public.admins ADD COLUMN IF NOT EXISTS cash_received DECIMAL(15,2) NOT NULL DEFAULT 0;

-- Function to update admin cash_received from fund_allocations records prefixed with [HANDOVER]
CREATE OR REPLACE FUNCTION public.update_admin_cash_received()
RETURNS TRIGGER AS $$
DECLARE
  v_profile_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_profile_id := OLD.allocated_by;
  ELSE
    v_profile_id := NEW.allocated_by;
  END IF;

  UPDATE public.admins
  SET cash_received = (
    SELECT COALESCE(SUM(amount), 0)
    FROM public.fund_allocations
    WHERE allocated_by = v_profile_id AND notes LIKE '[HANDOVER]%'
  )
  WHERE profile_id = v_profile_id;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Attach cash_received update trigger
DROP TRIGGER IF EXISTS trigger_update_admin_cash_received ON public.fund_allocations;
CREATE TRIGGER trigger_update_admin_cash_received
AFTER INSERT OR UPDATE OR DELETE ON public.fund_allocations
FOR EACH ROW EXECUTE FUNCTION public.update_admin_cash_received();

-- Backfill agent_balance_history for existing agents & transactions
DO $$
DECLARE
  v_agent RECORD;
  v_min_date DATE;
BEGIN
  FOR v_agent IN SELECT id FROM public.agents LOOP
    SELECT MIN(created_at::date) INTO v_min_date
    FROM public.agent_wallet_transactions
    WHERE agent_id = v_agent.id;
    
    IF v_min_date IS NOT NULL THEN
      PERFORM public.recalculate_agent_balance_history(v_agent.id, v_min_date);
    END IF;
  END LOOP;
END $$;
