-- Migration: Add support for silent historical CSV imports
-- 1. Add imported column to loans and emi_collections
ALTER TABLE public.loans ADD COLUMN IF NOT EXISTS imported BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.emi_collections ADD COLUMN IF NOT EXISTS imported BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Update sync_loans_to_cash_transactions trigger function
CREATE OR REPLACE FUNCTION sync_loans_to_cash_transactions()
RETURNS TRIGGER AS $$
DECLARE
  v_borrower_name TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.imported = TRUE THEN
      RETURN OLD;
    END IF;
    DELETE FROM agent_wallet_transactions WHERE reference_id = OLD.id;
    RETURN OLD;
  END IF;

  IF NEW.imported = TRUE THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT name INTO v_borrower_name FROM borrowers WHERE id = NEW.borrower_id;
    INSERT INTO agent_wallet_transactions (agent_id, transaction_type, amount, notes, reference_id, created_at)
    VALUES (NEW.agent_id, 'LOAN_DISBURSED', NEW.principal_amount, 'Loan disbursed to ' || COALESCE(v_borrower_name, 'Borrower'), NEW.id, NEW.created_at)
    ON CONFLICT (reference_id) DO NOTHING;
  ELSIF TG_OP = 'UPDATE' THEN
    SELECT name INTO v_borrower_name FROM borrowers WHERE id = NEW.borrower_id;
    INSERT INTO agent_wallet_transactions (agent_id, transaction_type, amount, notes, reference_id, created_at)
    VALUES (NEW.agent_id, 'LOAN_DISBURSED', NEW.principal_amount, 'Loan disbursed to ' || COALESCE(v_borrower_name, 'Borrower'), NEW.id, NEW.created_at)
    ON CONFLICT (reference_id) DO UPDATE
    SET agent_id = EXCLUDED.agent_id,
        amount = EXCLUDED.amount,
        notes = EXCLUDED.notes,
        created_at = EXCLUDED.created_at;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Update sync_emi_collections_to_cash_transactions trigger function
CREATE OR REPLACE FUNCTION sync_emi_collections_to_cash_transactions()
RETURNS TRIGGER AS $$
DECLARE
  v_borrower_name TEXT;
  v_inst_num INTEGER;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.imported = TRUE THEN
      RETURN OLD;
    END IF;
    DELETE FROM agent_wallet_transactions WHERE reference_id = OLD.id;
    RETURN OLD;
  END IF;

  IF NEW.imported = TRUE THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT b.name, s.installment_number INTO v_borrower_name, v_inst_num
    FROM loans l
    JOIN borrowers b ON l.borrower_id = b.id
    LEFT JOIN emi_schedule s ON NEW.emi_schedule_id = s.id
    WHERE l.id = NEW.loan_id;
    
    INSERT INTO agent_wallet_transactions (agent_id, transaction_type, amount, notes, reference_id, created_at)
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
    
    INSERT INTO agent_wallet_transactions (agent_id, transaction_type, amount, notes, reference_id, created_at)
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
        notes = EXCLUDED.notes,
        created_at = EXCLUDED.created_at;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. Update emi_schedule RLS policies to allow branch admins write access
DROP POLICY IF EXISTS emi_schedule_branch ON emi_schedule;
CREATE POLICY emi_schedule_branch ON emi_schedule FOR ALL USING (
  is_branch_admin() AND loan_id IN (SELECT id FROM loans WHERE branch_id = get_my_branch_id())
) WITH CHECK (
  is_branch_admin() AND loan_id IN (SELECT id FROM loans WHERE branch_id = get_my_branch_id())
);
