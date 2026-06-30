-- Migration: Add start_date to loan_applications and update approval function

-- 1. Add start_date column to loan_applications (nullable to support existing rows)
ALTER TABLE loan_applications
  ADD COLUMN IF NOT EXISTS start_date DATE;

-- 2. Backfill existing rows with created_at date as default
UPDATE loan_applications
  SET start_date = created_at::DATE
  WHERE start_date IS NULL;

-- 3. Update approve_loan_application to use application's start_date if provided
CREATE OR REPLACE FUNCTION approve_loan_application(app_id UUID, reviewer_id UUID)
RETURNS UUID AS $$
DECLARE
  app RECORD;
  loan_id UUID;
  interest_amt DECIMAL(15,2);
  total_amt DECIMAL(15,2);
  inst_amt DECIMAL(15,2);
  num_inst INTEGER;
  start_dt DATE;
  end_dt DATE;
  i INTEGER;
  interval_unit TEXT;
BEGIN
  SELECT * INTO app FROM loan_applications WHERE id = app_id AND status = 'PENDING';
  IF NOT FOUND THEN RAISE EXCEPTION 'Application not found or not pending'; END IF;

  interest_amt := app.loan_amount * (app.interest_rate / 100);
  total_amt    := app.loan_amount + interest_amt;

  -- Use stored installment values or fall back to duration_months defaults
  IF app.installment_amount IS NOT NULL THEN
    inst_amt := app.installment_amount;
  ELSE
    inst_amt := ROUND(total_amt / NULLIF(app.duration_months, 0), 2);
  END IF;

  IF app.number_of_installments IS NOT NULL THEN
    num_inst := app.number_of_installments;
  ELSE
    num_inst := app.duration_months;
  END IF;

  -- Determine interval unit based on repayment frequency
  IF app.repayment_frequency = 'DAILY' THEN
    interval_unit := ' days';
  ELSIF app.repayment_frequency = 'WEEKLY' THEN
    interval_unit := ' weeks';
  ELSE
    interval_unit := ' months';
  END IF;

  -- Use the application's start_date if set, otherwise default to today
  IF app.start_date IS NOT NULL THEN
    start_dt := app.start_date;
  ELSE
    start_dt := CURRENT_DATE;
  END IF;

  end_dt := start_dt + (num_inst || interval_unit)::INTERVAL;

  UPDATE loan_applications
    SET status = 'APPROVED', reviewed_by = reviewer_id, reviewed_at = NOW()
    WHERE id = app_id;

  INSERT INTO loans (
    application_id, borrower_id, agent_id, branch_id,
    principal_amount, interest_amount, total_amount, monthly_emi,
    outstanding_balance, start_date, end_date,
    repayment_frequency, duration_value, duration_unit,
    installment_amount, number_of_installments
  )
  VALUES (
    app_id, app.borrower_id, app.agent_id, app.branch_id,
    app.loan_amount, interest_amt, total_amt, inst_amt,
    total_amt, start_dt, end_dt,
    app.repayment_frequency, app.duration_value, app.duration_unit,
    inst_amt, num_inst
  )
  RETURNING id INTO loan_id;

  -- Generate EMI schedule from start_date
  FOR i IN 1..num_inst LOOP
    INSERT INTO emi_schedule (loan_id, installment_number, due_date, emi_amount)
    VALUES (loan_id, i, start_dt + (i || interval_unit)::INTERVAL, inst_amt);
  END LOOP;

  -- Deduct from agent wallet
  UPDATE agents SET fund_used = fund_used + app.loan_amount WHERE id = app.agent_id;

  RETURN loan_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
