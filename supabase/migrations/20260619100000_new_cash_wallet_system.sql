-- Create agent_cash_transactions table
CREATE TABLE IF NOT EXISTS public.agent_cash_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
    transaction_type TEXT NOT NULL CHECK (transaction_type IN ('FUND_ALLOCATED', 'LOAN_DISBURSED', 'EMI_COLLECTION', 'EXPENSE', 'ADMIN_COLLECTION', 'BALANCE_ADJUSTMENT')),
    amount DECIMAL(15,2) NOT NULL,
    description TEXT,
    reference_id UUID,
    collected_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Unique constraint on reference_id to prevent duplicates and support ON CONFLICT
ALTER TABLE public.agent_cash_transactions DROP CONSTRAINT IF EXISTS agent_cash_transactions_ref_unique;
ALTER TABLE public.agent_cash_transactions ADD CONSTRAINT agent_cash_transactions_ref_unique UNIQUE (reference_id);

-- Enable RLS
ALTER TABLE public.agent_cash_transactions ENABLE ROW LEVEL SECURITY;

-- Policies
DROP POLICY IF EXISTS cash_trans_super ON agent_cash_transactions;
CREATE POLICY cash_trans_super ON agent_cash_transactions FOR ALL USING (is_super_admin());

DROP POLICY IF EXISTS cash_trans_branch ON agent_cash_transactions;
CREATE POLICY cash_trans_branch ON agent_cash_transactions FOR ALL USING (
  is_branch_admin() AND EXISTS (
    SELECT 1 FROM agents a WHERE a.id = agent_cash_transactions.agent_id AND a.branch_id = get_my_branch_id()
  )
);

DROP POLICY IF EXISTS cash_trans_agent ON agent_cash_transactions;
CREATE POLICY cash_trans_agent ON agent_cash_transactions FOR SELECT USING (
  is_agent() AND agent_id = get_my_agent_id()
);

-- Drop the old agent triggers and functions from the previous migration
DROP TRIGGER IF EXISTS trigger_calculate_agent_available_balance ON agents;
DROP TRIGGER IF EXISTS trigger_collection_change ON emi_collections;
DROP TRIGGER IF EXISTS trigger_expense_change ON agent_expenses;
DROP TRIGGER IF EXISTS trigger_loan_change ON loans;

-- Function to calculate agent available balance based on ledger transaction sums
CREATE OR REPLACE FUNCTION calculate_agent_available_balance(agent_uuid UUID)
RETURNS DECIMAL(15,2) AS $$
DECLARE
  v_balance DECIMAL(15,2);
BEGIN
  SELECT COALESCE(
    SUM(
      CASE 
        WHEN transaction_type IN ('FUND_ALLOCATED', 'EMI_COLLECTION', 'BALANCE_ADJUSTMENT') THEN amount
        WHEN transaction_type IN ('LOAN_DISBURSED', 'EXPENSE', 'ADMIN_COLLECTION') THEN -amount
        ELSE 0
      END
    ), 0
  ) INTO v_balance
  FROM agent_cash_transactions
  WHERE agent_id = agent_uuid;
  
  RETURN v_balance;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger function on agent_cash_transactions to update agent's available_balance
CREATE OR REPLACE FUNCTION update_agent_available_balance_from_transaction()
RETURNS TRIGGER AS $$
DECLARE
  v_agent_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_agent_id := OLD.agent_id;
  ELSE
    v_agent_id := NEW.agent_id;
  END IF;
  
  UPDATE agents
  SET 
    available_balance = calculate_agent_available_balance(v_agent_id),
    updated_at = NOW()
  WHERE id = v_agent_id;
  
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create the trigger on agent_cash_transactions
DROP TRIGGER IF EXISTS trigger_update_agent_balance_on_transaction ON agent_cash_transactions;
CREATE TRIGGER trigger_update_agent_balance_on_transaction
AFTER INSERT OR UPDATE OR DELETE ON agent_cash_transactions
FOR EACH ROW
EXECUTE FUNCTION update_agent_available_balance_from_transaction();

-- Define sync triggers
CREATE OR REPLACE FUNCTION sync_fund_allocations_to_cash_transactions()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.notes IS NOT NULL AND NEW.notes LIKE '[HANDOVER]%' THEN
      INSERT INTO agent_cash_transactions (agent_id, transaction_type, amount, description, reference_id, created_at)
      VALUES (NEW.agent_id, 'ADMIN_COLLECTION', NEW.amount, SUBSTRING(NEW.notes FROM 12), NEW.id, NEW.created_at)
      ON CONFLICT (reference_id) DO NOTHING;
    ELSE
      INSERT INTO agent_cash_transactions (agent_id, transaction_type, amount, description, reference_id, created_at)
      VALUES (NEW.agent_id, 'FUND_ALLOCATED', NEW.amount, NEW.notes, NEW.id, NEW.created_at)
      ON CONFLICT (reference_id) DO NOTHING;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.notes IS NOT NULL AND NEW.notes LIKE '[HANDOVER]%' THEN
      INSERT INTO agent_cash_transactions (agent_id, transaction_type, amount, description, reference_id, created_at)
      VALUES (NEW.agent_id, 'ADMIN_COLLECTION', NEW.amount, SUBSTRING(NEW.notes FROM 12), NEW.id, NEW.created_at)
      ON CONFLICT (reference_id) DO UPDATE
      SET agent_id = EXCLUDED.agent_id,
          transaction_type = 'ADMIN_COLLECTION',
          amount = EXCLUDED.amount,
          description = EXCLUDED.description,
          created_at = EXCLUDED.created_at;
    ELSE
      INSERT INTO agent_cash_transactions (agent_id, transaction_type, amount, description, reference_id, created_at)
      VALUES (NEW.agent_id, 'FUND_ALLOCATED', NEW.amount, NEW.notes, NEW.id, NEW.created_at)
      ON CONFLICT (reference_id) DO UPDATE
      SET agent_id = EXCLUDED.agent_id,
          transaction_type = 'FUND_ALLOCATED',
          amount = EXCLUDED.amount,
          description = EXCLUDED.description,
          created_at = EXCLUDED.created_at;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    DELETE FROM agent_cash_transactions WHERE reference_id = OLD.id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION sync_loans_to_cash_transactions()
RETURNS TRIGGER AS $$
DECLARE
  v_borrower_name TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT name INTO v_borrower_name FROM borrowers WHERE id = NEW.borrower_id;
    INSERT INTO agent_cash_transactions (agent_id, transaction_type, amount, description, reference_id, created_at)
    VALUES (NEW.agent_id, 'LOAN_DISBURSED', NEW.principal_amount, 'Loan disbursed to ' || COALESCE(v_borrower_name, 'Borrower'), NEW.id, NEW.created_at)
    ON CONFLICT (reference_id) DO NOTHING;
  ELSIF TG_OP = 'UPDATE' THEN
    SELECT name INTO v_borrower_name FROM borrowers WHERE id = NEW.borrower_id;
    INSERT INTO agent_cash_transactions (agent_id, transaction_type, amount, description, reference_id, created_at)
    VALUES (NEW.agent_id, 'LOAN_DISBURSED', NEW.principal_amount, 'Loan disbursed to ' || COALESCE(v_borrower_name, 'Borrower'), NEW.id, NEW.created_at)
    ON CONFLICT (reference_id) DO UPDATE
    SET agent_id = EXCLUDED.agent_id,
        amount = EXCLUDED.amount,
        description = EXCLUDED.description,
        created_at = EXCLUDED.created_at;
  ELSIF TG_OP = 'DELETE' THEN
    DELETE FROM agent_cash_transactions WHERE reference_id = OLD.id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION sync_emi_collections_to_cash_transactions()
RETURNS TRIGGER AS $$
DECLARE
  v_borrower_name TEXT;
  v_inst_num INTEGER;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT b.name, s.installment_number INTO v_borrower_name, v_inst_num
    FROM loans l
    JOIN borrowers b ON l.borrower_id = b.id
    LEFT JOIN emi_schedule s ON NEW.emi_schedule_id = s.id
    WHERE l.id = NEW.loan_id;
    
    INSERT INTO agent_cash_transactions (agent_id, transaction_type, amount, description, reference_id, created_at)
    VALUES (
      NEW.agent_id, 
      'EMI_COLLECTION', 
      NEW.amount, 
      'EMI collection from ' || COALESCE(v_borrower_name, 'Borrower') || COALESCE(' (Installment #' || v_inst_num || ')', ''), 
      NEW.id, 
      NEW.created_at
    )
    ON CONFLICT (reference_id) DO NOTHING;
  ELSIF TG_OP = 'UPDATE' THEN
    SELECT b.name, s.installment_number INTO v_borrower_name, v_inst_num
    FROM loans l
    JOIN borrowers b ON l.borrower_id = b.id
    LEFT JOIN emi_schedule s ON NEW.emi_schedule_id = s.id
    WHERE l.id = NEW.loan_id;
    
    INSERT INTO agent_cash_transactions (agent_id, transaction_type, amount, description, reference_id, created_at)
    VALUES (
      NEW.agent_id, 
      'EMI_COLLECTION', 
      NEW.amount, 
      'EMI collection from ' || COALESCE(v_borrower_name, 'Borrower') || COALESCE(' (Installment #' || v_inst_num || ')', ''), 
      NEW.id, 
      NEW.created_at
    )
    ON CONFLICT (reference_id) DO UPDATE
    SET agent_id = EXCLUDED.agent_id,
        amount = EXCLUDED.amount,
        description = EXCLUDED.description,
        created_at = EXCLUDED.created_at;
  ELSIF TG_OP = 'DELETE' THEN
    DELETE FROM agent_cash_transactions WHERE reference_id = OLD.id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION sync_agent_expenses_to_cash_transactions()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO agent_cash_transactions (agent_id, transaction_type, amount, description, reference_id, created_at)
    VALUES (
      NEW.agent_id, 
      'EXPENSE', 
      NEW.amount, 
      NEW.expense_type || COALESCE(': ' || NEW.description, ''), 
      NEW.id, 
      NEW.created_at
    )
    ON CONFLICT (reference_id) DO NOTHING;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO agent_cash_transactions (agent_id, transaction_type, amount, description, reference_id, created_at)
    VALUES (
      NEW.agent_id, 
      'EXPENSE', 
      NEW.amount, 
      NEW.expense_type || COALESCE(': ' || NEW.description, ''), 
      NEW.id, 
      NEW.created_at
    )
    ON CONFLICT (reference_id) DO UPDATE
    SET agent_id = EXCLUDED.agent_id,
        amount = EXCLUDED.amount,
        description = EXCLUDED.description,
        created_at = EXCLUDED.created_at;
  ELSIF TG_OP = 'DELETE' THEN
    DELETE FROM agent_cash_transactions WHERE reference_id = OLD.id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Attach Triggers
DROP TRIGGER IF EXISTS trigger_sync_fund_allocations ON fund_allocations;
CREATE TRIGGER trigger_sync_fund_allocations
AFTER INSERT OR UPDATE OR DELETE ON fund_allocations
FOR EACH ROW EXECUTE FUNCTION sync_fund_allocations_to_cash_transactions();

DROP TRIGGER IF EXISTS trigger_sync_loans ON loans;
CREATE TRIGGER trigger_sync_loans
AFTER INSERT OR UPDATE OR DELETE ON loans
FOR EACH ROW EXECUTE FUNCTION sync_loans_to_cash_transactions();

DROP TRIGGER IF EXISTS trigger_sync_emi_collections ON emi_collections;
CREATE TRIGGER trigger_sync_emi_collections
AFTER INSERT OR UPDATE OR DELETE ON emi_collections
FOR EACH ROW EXECUTE FUNCTION sync_emi_collections_to_cash_transactions();

DROP TRIGGER IF EXISTS trigger_sync_agent_expenses ON agent_expenses;
CREATE TRIGGER trigger_sync_agent_expenses
AFTER INSERT OR UPDATE OR DELETE ON agent_expenses
FOR EACH ROW EXECUTE FUNCTION sync_agent_expenses_to_cash_transactions();

-- Backfill existing fund_allocations
INSERT INTO agent_cash_transactions (agent_id, transaction_type, amount, description, reference_id, created_at)
SELECT 
  agent_id,
  CASE WHEN notes IS NOT NULL AND notes LIKE '[HANDOVER]%' THEN 'ADMIN_COLLECTION'::text ELSE 'FUND_ALLOCATED'::text END,
  amount,
  CASE WHEN notes IS NOT NULL AND notes LIKE '[HANDOVER]%' THEN SUBSTRING(notes FROM 12) ELSE notes END,
  id,
  created_at
FROM fund_allocations
ON CONFLICT (reference_id) DO NOTHING;

-- Backfill existing loans
INSERT INTO agent_cash_transactions (agent_id, transaction_type, amount, description, reference_id, created_at)
SELECT 
  l.agent_id,
  'LOAN_DISBURSED',
  l.principal_amount,
  'Loan disbursed to ' || b.name,
  l.id,
  l.created_at
FROM loans l
JOIN borrowers b ON l.borrower_id = b.id
ON CONFLICT (reference_id) DO NOTHING;

-- Backfill existing emi_collections
INSERT INTO agent_cash_transactions (agent_id, transaction_type, amount, description, reference_id, created_at)
SELECT 
  c.agent_id,
  'EMI_COLLECTION',
  c.amount,
  'EMI collection from ' || b.name || COALESCE(' (Installment #' || s.installment_number || ')', ''),
  c.id,
  c.created_at
FROM emi_collections c
JOIN loans l ON c.loan_id = l.id
JOIN borrowers b ON l.borrower_id = b.id
LEFT JOIN emi_schedule s ON c.emi_schedule_id = s.id
ON CONFLICT (reference_id) DO NOTHING;

-- Backfill existing agent_expenses
INSERT INTO agent_cash_transactions (agent_id, transaction_type, amount, description, reference_id, created_at)
SELECT 
  agent_id,
  'EXPENSE',
  amount,
  expense_type || COALESCE(': ' || description, ''),
  id,
  created_at
FROM agent_expenses
ON CONFLICT (reference_id) DO NOTHING;

-- Recalculate agent balance column for existing records
UPDATE agents a SET available_balance = calculate_agent_available_balance(a.id);
