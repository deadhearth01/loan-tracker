-- Migration: Rename BRANCH_ADMIN role to ADMIN
-- 1. Drop the check constraint on profiles checking roles
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS check_valid_role;

-- 2. Rename the enum value 'BRANCH_ADMIN' to 'ADMIN' in user_role
ALTER TYPE public.user_role RENAME VALUE 'BRANCH_ADMIN' TO 'ADMIN';

-- 3. Add the check constraint back with the updated role list
ALTER TABLE public.profiles ADD CONSTRAINT check_valid_role CHECK (role::text IN ('SUPER_ADMIN', 'ADMIN', 'AGENT'));

-- 4. Create is_admin helper function
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS(SELECT 1 FROM public.profiles WHERE auth_user_id = auth.uid() AND role = 'ADMIN' AND status = 'ACTIVE')
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- 5. Redefine is_branch_admin as a wrapper for is_admin for backward compatibility with RLS policies and storage policies
CREATE OR REPLACE FUNCTION public.is_branch_admin()
RETURNS BOOLEAN AS $$
  SELECT public.is_admin();
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- 6. Update handle_new_user trigger function to map both ADMIN and BRANCH_ADMIN raw metadata to ADMIN enum value
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (auth_user_id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    CASE 
      WHEN UPPER(NEW.raw_user_meta_data->>'role') = 'SUPER_ADMIN' THEN 'SUPER_ADMIN'::public.user_role
      WHEN UPPER(NEW.raw_user_meta_data->>'role') = 'ADMIN' THEN 'ADMIN'::public.user_role
      WHEN UPPER(NEW.raw_user_meta_data->>'role') = 'BRANCH_ADMIN' THEN 'ADMIN'::public.user_role
      WHEN UPPER(NEW.raw_user_meta_data->>'role') = 'AGENT' THEN 'AGENT'::public.user_role
      ELSE 'AGENT'::public.user_role
    END
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
