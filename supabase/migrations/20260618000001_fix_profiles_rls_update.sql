-- Migration: Allow branch admins (role = 'ADMIN') to update profile status of agents in their branch
DROP POLICY IF EXISTS profiles_update ON public.profiles;

CREATE POLICY profiles_update ON public.profiles FOR UPDATE USING (
  is_super_admin() OR auth_user_id = auth.uid() OR
  (is_branch_admin() AND id IN (SELECT profile_id FROM public.agents WHERE branch_id = get_my_branch_id()))
);
