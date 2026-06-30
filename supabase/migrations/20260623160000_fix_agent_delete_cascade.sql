-- Fix: agent deletion fails because trigger_recalculate_agent_balance fires
-- during CASCADE delete of agent_wallet_transactions, and tries to INSERT
-- into agent_balance_history which has a FK reference to agents(id).
-- Since the agent is already deleted at that point, it causes a FK violation.

-- 1. Drop the old FK constraint on agent_balance_history.agent_id
ALTER TABLE public.agent_balance_history
  DROP CONSTRAINT IF EXISTS agent_balance_history_agent_id_fkey;

-- 2. Re-add it with ON DELETE CASCADE so balance history rows are cleaned up too
ALTER TABLE public.agent_balance_history
  ADD CONSTRAINT agent_balance_history_agent_id_fkey
  FOREIGN KEY (agent_id) REFERENCES public.agents(id) ON DELETE CASCADE;

-- 3. Patch the trigger function to skip recalculation if the agent no longer exists
CREATE OR REPLACE FUNCTION public.trigger_recalculate_agent_balance()
RETURNS TRIGGER AS $$
DECLARE
  v_agent_id UUID;
  v_date DATE;
  v_agent_exists BOOLEAN;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_agent_id := OLD.agent_id;
    v_date := OLD.created_at::date;
  ELSE
    v_agent_id := NEW.agent_id;
    v_date := NEW.created_at::date;

    -- If update changes agent or date, recalculate for the old one too
    IF TG_OP = 'UPDATE' AND (OLD.agent_id != NEW.agent_id OR OLD.created_at::date != NEW.created_at::date) THEN
      -- Only recalculate old agent if it still exists
      SELECT EXISTS(SELECT 1 FROM public.agents WHERE id = OLD.agent_id) INTO v_agent_exists;
      IF v_agent_exists THEN
        PERFORM public.recalculate_agent_balance_history(OLD.agent_id, OLD.created_at::date);
      END IF;
      IF OLD.created_at::date < v_date THEN
        v_date := OLD.created_at::date;
      END IF;
    END IF;
  END IF;

  -- Only recalculate if the agent still exists (skip during cascaded delete)
  SELECT EXISTS(SELECT 1 FROM public.agents WHERE id = v_agent_id) INTO v_agent_exists;
  IF v_agent_exists THEN
    PERFORM public.recalculate_agent_balance_history(v_agent_id, v_date);
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. Similarly patch update_agent_available_balance_from_transaction to skip if agent is gone
CREATE OR REPLACE FUNCTION update_agent_available_balance_from_transaction()
RETURNS TRIGGER AS $$
DECLARE
  v_agent_id UUID;
  v_agent_exists BOOLEAN;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_agent_id := OLD.agent_id;
  ELSE
    v_agent_id := NEW.agent_id;
  END IF;

  -- Only update if agent still exists (skip during cascaded delete)
  SELECT EXISTS(SELECT 1 FROM public.agents WHERE id = v_agent_id) INTO v_agent_exists;
  IF v_agent_exists THEN
    UPDATE agents
    SET
      available_balance = calculate_agent_available_balance(v_agent_id),
      updated_at = NOW()
    WHERE id = v_agent_id;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
