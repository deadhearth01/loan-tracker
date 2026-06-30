-- Add available_balance column to agents
ALTER TABLE agents ADD COLUMN IF NOT EXISTS available_balance DECIMAL(15,2) NOT NULL DEFAULT 0;

-- Trigger to calculate available_balance on agents BEFORE INSERT OR UPDATE
CREATE OR REPLACE FUNCTION calculate_agent_available_balance_trigger()
RETURNS TRIGGER AS $$
BEGIN
  NEW.available_balance := NEW.fund_limit - COALESCE(
    (SELECT SUM(l.principal_amount) FROM loans l WHERE l.agent_id = NEW.id AND l.status = 'ACTIVE'), 0
  ) + COALESCE(
    (SELECT SUM(c.amount) FROM emi_collections c WHERE c.agent_id = NEW.id), 0
  ) - COALESCE(
    (SELECT SUM(e.amount) FROM agent_expenses e WHERE e.agent_id = NEW.id), 0
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_calculate_agent_available_balance ON agents;
CREATE TRIGGER trigger_calculate_agent_available_balance
BEFORE INSERT OR UPDATE ON agents
FOR EACH ROW
EXECUTE FUNCTION calculate_agent_available_balance_trigger();

-- Trigger function to update agent on collection change
CREATE OR REPLACE FUNCTION trigger_on_emi_collection_change()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE agents SET updated_at = NOW() WHERE id = OLD.agent_id;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    UPDATE agents SET updated_at = NOW() WHERE id = NEW.agent_id;
    IF NEW.agent_id <> OLD.agent_id THEN
      UPDATE agents SET updated_at = NOW() WHERE id = OLD.agent_id;
    END IF;
    RETURN NEW;
  ELSE
    UPDATE agents SET updated_at = NOW() WHERE id = NEW.agent_id;
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_collection_change ON emi_collections;
CREATE TRIGGER trigger_collection_change
AFTER INSERT OR UPDATE OR DELETE ON emi_collections
FOR EACH ROW
EXECUTE FUNCTION trigger_on_emi_collection_change();

-- Trigger function to update agent on expense change
CREATE OR REPLACE FUNCTION trigger_on_expense_change()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE agents SET updated_at = NOW() WHERE id = OLD.agent_id;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    UPDATE agents SET updated_at = NOW() WHERE id = NEW.agent_id;
    IF NEW.agent_id <> OLD.agent_id THEN
      UPDATE agents SET updated_at = NOW() WHERE id = OLD.agent_id;
    END IF;
    RETURN NEW;
  ELSE
    UPDATE agents SET updated_at = NOW() WHERE id = NEW.agent_id;
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_expense_change ON agent_expenses;
CREATE TRIGGER trigger_expense_change
AFTER INSERT OR UPDATE OR DELETE ON agent_expenses
FOR EACH ROW
EXECUTE FUNCTION trigger_on_expense_change();

-- Trigger function to update agent on loan change
CREATE OR REPLACE FUNCTION trigger_on_loan_change()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE agents SET updated_at = NOW() WHERE id = OLD.agent_id;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    UPDATE agents SET updated_at = NOW() WHERE id = NEW.agent_id;
    IF NEW.agent_id <> OLD.agent_id THEN
      UPDATE agents SET updated_at = NOW() WHERE id = OLD.agent_id;
    END IF;
    RETURN NEW;
  ELSE
    UPDATE agents SET updated_at = NOW() WHERE id = NEW.agent_id;
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_loan_change ON loans;
CREATE TRIGGER trigger_loan_change
AFTER INSERT OR UPDATE OR DELETE ON loans
FOR EACH ROW
EXECUTE FUNCTION trigger_on_loan_change();

-- Backfill available_balance for all existing agents
UPDATE agents SET updated_at = NOW();
