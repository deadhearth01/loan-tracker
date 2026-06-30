-- Migration: Create branch_settings table and configure RLS policies

CREATE TABLE IF NOT EXISTS public.branch_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  branch_id UUID UNIQUE NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  admin_id UUID REFERENCES public.admins(id) ON DELETE SET NULL,
  default_interest_rate DECIMAL(5,2) NOT NULL DEFAULT 20.00,
  min_interest_rate DECIMAL(5,2) NOT NULL DEFAULT 18.00,
  max_interest_rate DECIMAL(5,2) NOT NULL DEFAULT 24.00,
  default_loan_months INTEGER NOT NULL DEFAULT 12,
  min_loan_months INTEGER NOT NULL DEFAULT 3,
  max_loan_months INTEGER NOT NULL DEFAULT 36,
  max_loan_amount DECIMAL(15,2) NOT NULL DEFAULT 500000.00,
  processing_fee_percent DECIMAL(5,2) NOT NULL DEFAULT 2.00,
  penalty_percent DECIMAL(5,2) NOT NULL DEFAULT 1.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Register update trigger for branch_settings
DROP TRIGGER IF EXISTS branch_settings_updated_at ON public.branch_settings;
CREATE TRIGGER branch_settings_updated_at 
  BEFORE UPDATE ON public.branch_settings 
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- Enable Row Level Security (RLS)
ALTER TABLE public.branch_settings ENABLE ROW LEVEL SECURITY;

-- Drop policies if they already exist
DROP POLICY IF EXISTS branch_settings_super ON public.branch_settings;
DROP POLICY IF EXISTS branch_settings_branch_select ON public.branch_settings;
DROP POLICY IF EXISTS branch_settings_agent_select ON public.branch_settings;

-- RLS Policies
CREATE POLICY branch_settings_super ON public.branch_settings 
  FOR ALL USING (public.is_super_admin());

CREATE POLICY branch_settings_branch_select ON public.branch_settings 
  FOR SELECT USING (public.is_branch_admin() AND branch_id = public.get_my_branch_id());

CREATE POLICY branch_settings_agent_select ON public.branch_settings 
  FOR SELECT USING (public.is_agent() AND branch_id = public.get_my_branch_id());

-- Backfill settings for any existing branches
INSERT INTO public.branch_settings (branch_id, admin_id)
SELECT id, (SELECT id FROM public.admins WHERE branch_id = public.branches.id LIMIT 1)
FROM public.branches
ON CONFLICT (branch_id) DO NOTHING;
