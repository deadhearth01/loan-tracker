-- Migration: Remove late penalty from branch_settings and allow branch admins to manage settings
ALTER TABLE public.branch_settings DROP COLUMN IF EXISTS late_penalty_percent;

-- Drop select-only policy for branch admin
DROP POLICY IF EXISTS branch_settings_branch_select ON public.branch_settings;

-- Create policy for branch admin managing settings (FOR ALL)
CREATE POLICY branch_settings_branch_all ON public.branch_settings
  FOR ALL USING (public.is_branch_admin() AND branch_id = public.get_my_branch_id())
  WITH CHECK (public.is_branch_admin() AND branch_id = public.get_my_branch_id());
