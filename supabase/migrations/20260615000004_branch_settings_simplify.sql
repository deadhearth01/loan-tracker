-- Migration: Simplify branch_settings table schema
-- Drop columns not needed, rename existing columns, and add defaults

ALTER TABLE public.branch_settings 
  RENAME COLUMN default_interest_rate TO interest_rate;

ALTER TABLE public.branch_settings 
  RENAME COLUMN min_loan_months TO min_duration_months;

ALTER TABLE public.branch_settings 
  RENAME COLUMN max_loan_months TO max_duration_months;

ALTER TABLE public.branch_settings 
  RENAME COLUMN penalty_percent TO late_penalty_percent;

-- Drop obsolete columns
ALTER TABLE public.branch_settings 
  DROP COLUMN IF EXISTS min_interest_rate,
  DROP COLUMN IF EXISTS max_interest_rate,
  DROP COLUMN IF EXISTS default_loan_months,
  DROP COLUMN IF EXISTS max_loan_amount,
  DROP COLUMN IF EXISTS processing_fee_percent,
  DROP COLUMN IF EXISTS admin_id;

-- Set new defaults
ALTER TABLE public.branch_settings 
  ALTER COLUMN interest_rate SET DEFAULT 20.00,
  ALTER COLUMN min_duration_months SET DEFAULT 3,
  ALTER COLUMN max_duration_months SET DEFAULT 24,
  ALTER COLUMN late_penalty_percent SET DEFAULT 2.00;
