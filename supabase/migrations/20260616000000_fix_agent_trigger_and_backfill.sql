-- Migration: Make auto-profile trigger case-insensitive and robust + backfill missing profiles

-- 1. Fix handle_new_user trigger function to be robust and case-insensitive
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
      WHEN UPPER(NEW.raw_user_meta_data->>'role') = 'BRANCH_ADMIN' THEN 'BRANCH_ADMIN'::public.user_role
      WHEN UPPER(NEW.raw_user_meta_data->>'role') = 'AGENT' THEN 'AGENT'::public.user_role
      ELSE 'AGENT'::public.user_role
    END
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 2. Backfill missing profiles and agents for existing auth users
DO $$
DECLARE
  r RECORD;
  new_profile_id UUID;
  default_branch_id UUID := 'a0000000-0000-0000-0000-000000000001';
  emp_id_seq INT := 1000;
  v_role TEXT;
  v_role_enum public.user_role;
BEGIN
  FOR r IN 
    SELECT id, email, raw_user_meta_data 
    FROM auth.users au
    WHERE NOT EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.auth_user_id = au.id
    )
  LOOP
    v_role := COALESCE(r.raw_user_meta_data->>'role', 'AGENT');
    
    -- Cast role safely
    IF UPPER(v_role) = 'SUPER_ADMIN' THEN
      v_role_enum := 'SUPER_ADMIN'::public.user_role;
    ELSIF UPPER(v_role) = 'BRANCH_ADMIN' THEN
      v_role_enum := 'BRANCH_ADMIN'::public.user_role;
    ELSE
      v_role_enum := 'AGENT'::public.user_role;
    END IF;

    -- Insert profile
    INSERT INTO public.profiles (auth_user_id, email, full_name, role, status)
    VALUES (
      r.id,
      r.email,
      COALESCE(r.raw_user_meta_data->>'full_name', split_part(r.email, '@', 1)),
      v_role_enum,
      'ACTIVE'
    )
    RETURNING id INTO new_profile_id;

    -- If the role is AGENT, we must also insert a record in public.agents
    IF v_role_enum = 'AGENT'::public.user_role THEN
      -- Generate a unique employee ID
      WHILE EXISTS (SELECT 1 FROM public.agents WHERE employee_id = 'EMP' || emp_id_seq) LOOP
        emp_id_seq := emp_id_seq + 1;
      END LOOP;

      INSERT INTO public.agents (profile_id, branch_id, employee_id, fund_limit)
      VALUES (
        new_profile_id,
        default_branch_id,
        'EMP' || emp_id_seq,
        500000
      );
      
      emp_id_seq := emp_id_seq + 1;
    END IF;
  END LOOP;
END;
$$;
