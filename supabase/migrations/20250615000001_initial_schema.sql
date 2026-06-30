-- MicroFinance Loan Management Platform - Initial Schema
-- Enable extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Enums
CREATE TYPE user_role AS ENUM ('SUPER_ADMIN', 'BRANCH_ADMIN', 'AGENT', 'BORROWER');
CREATE TYPE user_status AS ENUM ('ACTIVE', 'SUSPENDED', 'INACTIVE');
CREATE TYPE branch_status AS ENUM ('ACTIVE', 'INACTIVE');
CREATE TYPE loan_app_status AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE loan_status AS ENUM ('ACTIVE', 'COMPLETED', 'DEFAULTED', 'CLOSED');
CREATE TYPE payment_method AS ENUM ('CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE');
CREATE TYPE emi_status AS ENUM ('PENDING', 'PAID', 'OVERDUE', 'PARTIAL');

-- Profiles (linked to auth.users)
CREATE TABLE profiles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  auth_user_id UUID UNIQUE NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  role user_role NOT NULL DEFAULT 'AGENT',
  status user_status NOT NULL DEFAULT 'ACTIVE',
  phone TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE branches (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  address TEXT,
  city TEXT,
  state TEXT,
  pincode TEXT,
  status branch_status NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admins (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  profile_id UUID UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agents (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  profile_id UUID UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  employee_id TEXT NOT NULL,
  fund_limit DECIMAL(15,2) NOT NULL DEFAULT 0,
  fund_used DECIMAL(15,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(branch_id, employee_id)
);

CREATE TABLE villages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  district TEXT,
  state TEXT,
  pincode TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(branch_id, name)
);

CREATE TABLE agent_villages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  village_id UUID NOT NULL REFERENCES villages(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(agent_id, village_id)
);

CREATE TABLE borrowers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  father_name TEXT,
  gender TEXT,
  dob DATE,
  mobile TEXT NOT NULL,
  alternate_mobile TEXT,
  aadhaar TEXT,
  occupation TEXT,
  monthly_income DECIMAL(15,2),
  address TEXT,
  village_id UUID REFERENCES villages(id) ON DELETE SET NULL,
  photo_url TEXT,
  aadhaar_front_url TEXT,
  aadhaar_back_url TEXT,
  status user_status NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE guarantors (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  borrower_id UUID NOT NULL REFERENCES borrowers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mobile TEXT,
  aadhaar TEXT,
  photo_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE loan_applications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  borrower_id UUID NOT NULL REFERENCES borrowers(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  loan_amount DECIMAL(15,2) NOT NULL,
  interest_rate DECIMAL(5,2) NOT NULL DEFAULT 20,
  duration_months INTEGER NOT NULL,
  purpose TEXT,
  remarks TEXT,
  status loan_app_status NOT NULL DEFAULT 'PENDING',
  reviewed_by UUID REFERENCES profiles(id),
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE loans (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  application_id UUID UNIQUE NOT NULL REFERENCES loan_applications(id) ON DELETE CASCADE,
  borrower_id UUID NOT NULL REFERENCES borrowers(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  principal_amount DECIMAL(15,2) NOT NULL,
  interest_amount DECIMAL(15,2) NOT NULL,
  total_amount DECIMAL(15,2) NOT NULL,
  monthly_emi DECIMAL(15,2) NOT NULL,
  amount_paid DECIMAL(15,2) NOT NULL DEFAULT 0,
  outstanding_balance DECIMAL(15,2) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status loan_status NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE emi_schedule (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  loan_id UUID NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  installment_number INTEGER NOT NULL,
  due_date DATE NOT NULL,
  emi_amount DECIMAL(15,2) NOT NULL,
  paid_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
  status emi_status NOT NULL DEFAULT 'PENDING',
  paid_at TIMESTAMPTZ,
  UNIQUE(loan_id, installment_number)
);

CREATE TABLE emi_collections (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  loan_id UUID NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  emi_schedule_id UUID REFERENCES emi_schedule(id),
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  amount DECIMAL(15,2) NOT NULL,
  payment_method payment_method NOT NULL DEFAULT 'CASH',
  proof_url TEXT,
  notes TEXT,
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  receipt_number TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE fund_allocations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  amount DECIMAL(15,2) NOT NULL,
  allocated_by UUID NOT NULL REFERENCES profiles(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  read_status BOOLEAN NOT NULL DEFAULT FALSE,
  type TEXT,
  entity_type TEXT,
  entity_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id UUID,
  details JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE system_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  key TEXT UNIQUE NOT NULL,
  value JSONB NOT NULL,
  updated_by UUID REFERENCES profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_profiles_auth_user ON profiles(auth_user_id);
CREATE INDEX idx_profiles_role ON profiles(role);
CREATE INDEX idx_agents_branch ON agents(branch_id);
CREATE INDEX idx_borrowers_branch ON borrowers(branch_id);
CREATE INDEX idx_borrowers_agent ON borrowers(agent_id);
CREATE INDEX idx_loans_branch ON loans(branch_id);
CREATE INDEX idx_loans_agent ON loans(agent_id);
CREATE INDEX idx_loans_status ON loans(status);
CREATE INDEX idx_loan_apps_status ON loan_applications(status);
CREATE INDEX idx_emi_collections_loan ON emi_collections(loan_id);
CREATE INDEX idx_emi_collections_date ON emi_collections(payment_date);
CREATE INDEX idx_notifications_user ON notifications(user_id, read_status);
CREATE INDEX idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_created ON audit_logs(created_at);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER branches_updated_at BEFORE UPDATE ON branches FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER agents_updated_at BEFORE UPDATE ON agents FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER borrowers_updated_at BEFORE UPDATE ON borrowers FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER loan_applications_updated_at BEFORE UPDATE ON loan_applications FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER loans_updated_at BEFORE UPDATE ON loans FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Helper functions for RLS
CREATE OR REPLACE FUNCTION get_my_profile_id()
RETURNS UUID AS $$
  SELECT id FROM profiles WHERE auth_user_id = auth.uid()
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION get_my_role()
RETURNS user_role AS $$
  SELECT role FROM profiles WHERE auth_user_id = auth.uid()
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION get_my_branch_id()
RETURNS UUID AS $$
  SELECT COALESCE(
    (SELECT branch_id FROM admins WHERE profile_id = get_my_profile_id()),
    (SELECT branch_id FROM agents WHERE profile_id = get_my_profile_id())
  )
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION get_my_agent_id()
RETURNS UUID AS $$
  SELECT id FROM agents WHERE profile_id = get_my_profile_id()
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION is_super_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS(SELECT 1 FROM profiles WHERE auth_user_id = auth.uid() AND role = 'SUPER_ADMIN' AND status = 'ACTIVE')
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION is_branch_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS(SELECT 1 FROM profiles WHERE auth_user_id = auth.uid() AND role = 'BRANCH_ADMIN' AND status = 'ACTIVE')
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION is_agent()
RETURNS BOOLEAN AS $$
  SELECT EXISTS(SELECT 1 FROM profiles WHERE auth_user_id = auth.uid() AND role = 'AGENT' AND status = 'ACTIVE')
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Loan approval function
CREATE OR REPLACE FUNCTION approve_loan_application(app_id UUID, reviewer_id UUID)
RETURNS UUID AS $$
DECLARE
  app RECORD;
  loan_id UUID;
  interest_amt DECIMAL(15,2);
  total_amt DECIMAL(15,2);
  emi_amt DECIMAL(15,2);
  start_dt DATE;
  end_dt DATE;
  i INTEGER;
BEGIN
  SELECT * INTO app FROM loan_applications WHERE id = app_id AND status = 'PENDING';
  IF NOT FOUND THEN RAISE EXCEPTION 'Application not found or not pending'; END IF;

  interest_amt := app.loan_amount * (app.interest_rate / 100);
  total_amt := app.loan_amount + interest_amt;
  emi_amt := ROUND(total_amt / app.duration_months, 2);
  start_dt := CURRENT_DATE;
  end_dt := start_dt + (app.duration_months || ' months')::INTERVAL;

  UPDATE loan_applications SET status = 'APPROVED', reviewed_by = reviewer_id, reviewed_at = NOW() WHERE id = app_id;

  INSERT INTO loans (application_id, borrower_id, agent_id, branch_id, principal_amount, interest_amount, total_amount, monthly_emi, outstanding_balance, start_date, end_date)
  VALUES (app_id, app.borrower_id, app.agent_id, app.branch_id, app.loan_amount, interest_amt, total_amt, emi_amt, total_amt, start_dt, end_dt)
  RETURNING id INTO loan_id;

  FOR i IN 1..app.duration_months LOOP
    INSERT INTO emi_schedule (loan_id, installment_number, due_date, emi_amount)
    VALUES (loan_id, i, start_dt + (i || ' months')::INTERVAL, emi_amt);
  END LOOP;

  UPDATE agents SET fund_used = fund_used + app.loan_amount WHERE id = app.agent_id;

  RETURN loan_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- EMI collection function
CREATE OR REPLACE FUNCTION record_emi_collection(
  p_loan_id UUID,
  p_agent_id UUID,
  p_branch_id UUID,
  p_amount DECIMAL,
  p_payment_method payment_method,
  p_proof_url TEXT,
  p_notes TEXT,
  p_payment_date DATE
)
RETURNS UUID AS $$
DECLARE
  collection_id UUID;
  loan_rec RECORD;
  remaining DECIMAL;
  sched RECORD;
BEGIN
  SELECT * INTO loan_rec FROM loans WHERE id = p_loan_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Loan not found'; END IF;

  remaining := p_amount;

  FOR sched IN SELECT * FROM emi_schedule WHERE loan_id = p_loan_id AND status IN ('PENDING', 'OVERDUE', 'PARTIAL') ORDER BY installment_number LOOP
    EXIT WHEN remaining <= 0;
    IF sched.emi_amount - sched.paid_amount <= remaining THEN
      remaining := remaining - (sched.emi_amount - sched.paid_amount);
      UPDATE emi_schedule SET paid_amount = emi_amount, status = 'PAID', paid_at = NOW() WHERE id = sched.id;
    ELSE
      UPDATE emi_schedule SET paid_amount = paid_amount + remaining, status = 'PARTIAL' WHERE id = sched.id;
      remaining := 0;
    END IF;
  END LOOP;

  INSERT INTO emi_collections (loan_id, agent_id, branch_id, amount, payment_method, proof_url, notes, payment_date, receipt_number)
  VALUES (p_loan_id, p_agent_id, p_branch_id, p_amount, p_payment_method, p_proof_url, p_notes, p_payment_date, 'RCP-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || SUBSTR(uuid_generate_v4()::TEXT, 1, 8))
  RETURNING id INTO collection_id;

  UPDATE loans SET
    amount_paid = amount_paid + p_amount,
    outstanding_balance = GREATEST(outstanding_balance - p_amount, 0),
    status = CASE WHEN outstanding_balance - p_amount <= 0 THEN 'COMPLETED'::loan_status ELSE status END
  WHERE id = p_loan_id;

  RETURN collection_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (auth_user_id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    COALESCE((NEW.raw_user_meta_data->>'role')::public.user_role, 'AGENT'::public.user_role)
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- Enable RLS on all tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE villages ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_villages ENABLE ROW LEVEL SECURITY;
ALTER TABLE borrowers ENABLE ROW LEVEL SECURITY;
ALTER TABLE guarantors ENABLE ROW LEVEL SECURITY;
ALTER TABLE loan_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE emi_schedule ENABLE ROW LEVEL SECURITY;
ALTER TABLE emi_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE fund_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE system_settings ENABLE ROW LEVEL SECURITY;

-- RLS Policies

-- Profiles
CREATE POLICY profiles_select ON profiles FOR SELECT USING (
  is_super_admin() OR auth_user_id = auth.uid() OR
  (is_branch_admin() AND (
    id IN (SELECT profile_id FROM agents WHERE branch_id = get_my_branch_id()) OR
    id IN (SELECT profile_id FROM admins WHERE branch_id = get_my_branch_id())
  ))
);
CREATE POLICY profiles_update ON profiles FOR UPDATE USING (is_super_admin() OR auth_user_id = auth.uid());
CREATE POLICY profiles_insert ON profiles FOR INSERT WITH CHECK (is_super_admin());

-- Branches
CREATE POLICY branches_all_super ON branches FOR ALL USING (is_super_admin());
CREATE POLICY branches_select_admin ON branches FOR SELECT USING (is_branch_admin() AND id = get_my_branch_id());
CREATE POLICY branches_select_agent ON branches FOR SELECT USING (is_agent() AND id = get_my_branch_id());

-- Admins
CREATE POLICY admins_all_super ON admins FOR ALL USING (is_super_admin());
CREATE POLICY admins_select_own ON admins FOR SELECT USING (profile_id = get_my_profile_id());

-- Agents
CREATE POLICY agents_all_super ON agents FOR ALL USING (is_super_admin());
CREATE POLICY agents_branch_admin ON agents FOR ALL USING (is_branch_admin() AND branch_id = get_my_branch_id());
CREATE POLICY agents_select_own ON agents FOR SELECT USING (profile_id = get_my_profile_id());
CREATE POLICY agents_update_own ON agents FOR UPDATE USING (profile_id = get_my_profile_id());

-- Villages
CREATE POLICY villages_all_super ON villages FOR ALL USING (is_super_admin());
CREATE POLICY villages_branch ON villages FOR ALL USING (is_branch_admin() AND branch_id = get_my_branch_id());
CREATE POLICY villages_agent_select ON villages FOR SELECT USING (
  is_agent() AND id IN (SELECT village_id FROM agent_villages WHERE agent_id = get_my_agent_id())
);

-- Agent Villages
CREATE POLICY agent_villages_super ON agent_villages FOR ALL USING (is_super_admin());
CREATE POLICY agent_villages_branch ON agent_villages FOR ALL USING (
  is_branch_admin() AND agent_id IN (SELECT id FROM agents WHERE branch_id = get_my_branch_id())
);
CREATE POLICY agent_villages_agent ON agent_villages FOR SELECT USING (agent_id = get_my_agent_id());

-- Borrowers
CREATE POLICY borrowers_super ON borrowers FOR ALL USING (is_super_admin());
CREATE POLICY borrowers_branch ON borrowers FOR ALL USING (is_branch_admin() AND branch_id = get_my_branch_id());
CREATE POLICY borrowers_agent ON borrowers FOR ALL USING (is_agent() AND agent_id = get_my_agent_id());

-- Guarantors
CREATE POLICY guarantors_super ON guarantors FOR ALL USING (is_super_admin());
CREATE POLICY guarantors_branch ON guarantors FOR ALL USING (
  is_branch_admin() AND borrower_id IN (SELECT id FROM borrowers WHERE branch_id = get_my_branch_id())
);
CREATE POLICY guarantors_agent ON guarantors FOR ALL USING (
  is_agent() AND borrower_id IN (SELECT id FROM borrowers WHERE agent_id = get_my_agent_id())
);

-- Loan Applications
CREATE POLICY loan_apps_super ON loan_applications FOR ALL USING (is_super_admin());
CREATE POLICY loan_apps_branch ON loan_applications FOR ALL USING (is_branch_admin() AND branch_id = get_my_branch_id());
CREATE POLICY loan_apps_agent ON loan_applications FOR ALL USING (is_agent() AND agent_id = get_my_agent_id());

-- Loans
CREATE POLICY loans_super ON loans FOR ALL USING (is_super_admin());
CREATE POLICY loans_branch ON loans FOR ALL USING (is_branch_admin() AND branch_id = get_my_branch_id());
CREATE POLICY loans_agent ON loans FOR SELECT USING (is_agent() AND agent_id = get_my_agent_id());

-- EMI Schedule
CREATE POLICY emi_schedule_super ON emi_schedule FOR ALL USING (is_super_admin());
CREATE POLICY emi_schedule_branch ON emi_schedule FOR SELECT USING (
  is_branch_admin() AND loan_id IN (SELECT id FROM loans WHERE branch_id = get_my_branch_id())
);
CREATE POLICY emi_schedule_agent ON emi_schedule FOR SELECT USING (
  is_agent() AND loan_id IN (SELECT id FROM loans WHERE agent_id = get_my_agent_id())
);

-- EMI Collections
CREATE POLICY emi_coll_super ON emi_collections FOR ALL USING (is_super_admin());
CREATE POLICY emi_coll_branch ON emi_collections FOR ALL USING (is_branch_admin() AND branch_id = get_my_branch_id());
CREATE POLICY emi_coll_agent ON emi_collections FOR ALL USING (is_agent() AND agent_id = get_my_agent_id());

-- Fund Allocations
CREATE POLICY fund_alloc_super ON fund_allocations FOR ALL USING (is_super_admin());
CREATE POLICY fund_alloc_branch ON fund_allocations FOR ALL USING (is_branch_admin() AND branch_id = get_my_branch_id());
CREATE POLICY fund_alloc_agent ON fund_allocations FOR SELECT USING (is_agent() AND agent_id = get_my_agent_id());

-- Notifications
CREATE POLICY notifications_own ON notifications FOR ALL USING (user_id = get_my_profile_id());

-- Audit Logs
CREATE POLICY audit_super ON audit_logs FOR ALL USING (is_super_admin());
CREATE POLICY audit_insert ON audit_logs FOR INSERT WITH CHECK (user_id = get_my_profile_id() OR is_super_admin() OR is_branch_admin() OR is_agent());
CREATE POLICY audit_branch ON audit_logs FOR SELECT USING (
  is_branch_admin() AND user_id IN (
    SELECT profile_id FROM agents WHERE branch_id = get_my_branch_id()
    UNION SELECT profile_id FROM admins WHERE branch_id = get_my_branch_id()
    UNION SELECT get_my_profile_id()
  )
);

-- System Settings
CREATE POLICY settings_super ON system_settings FOR ALL USING (is_super_admin());
CREATE POLICY settings_read ON system_settings FOR SELECT USING (is_branch_admin() OR is_agent());

-- Storage buckets (run via supabase storage)
INSERT INTO storage.buckets (id, name, public) VALUES
  ('borrower-photos', 'borrower-photos', false),
  ('aadhaar-documents', 'aadhaar-documents', false),
  ('guarantor-documents', 'guarantor-documents', false),
  ('loan-documents', 'loan-documents', false),
  ('payment-proofs', 'payment-proofs', false),
  ('signatures', 'signatures', false)
ON CONFLICT (id) DO NOTHING;

-- Storage policies
CREATE POLICY storage_borrower_photos ON storage.objects FOR ALL USING (
  bucket_id = 'borrower-photos' AND (is_super_admin() OR is_branch_admin() OR is_agent())
) WITH CHECK (bucket_id = 'borrower-photos' AND (is_super_admin() OR is_branch_admin() OR is_agent()));

CREATE POLICY storage_aadhaar ON storage.objects FOR ALL USING (
  bucket_id = 'aadhaar-documents' AND (is_super_admin() OR is_branch_admin() OR is_agent())
) WITH CHECK (bucket_id = 'aadhaar-documents' AND (is_super_admin() OR is_branch_admin() OR is_agent()));

CREATE POLICY storage_guarantor ON storage.objects FOR ALL USING (
  bucket_id = 'guarantor-documents' AND (is_super_admin() OR is_branch_admin() OR is_agent())
) WITH CHECK (bucket_id = 'guarantor-documents' AND (is_super_admin() OR is_branch_admin() OR is_agent()));

CREATE POLICY storage_loan ON storage.objects FOR ALL USING (
  bucket_id = 'loan-documents' AND (is_super_admin() OR is_branch_admin() OR is_agent())
) WITH CHECK (bucket_id = 'loan-documents' AND (is_super_admin() OR is_branch_admin() OR is_agent()));

CREATE POLICY storage_payment ON storage.objects FOR ALL USING (
  bucket_id = 'payment-proofs' AND (is_super_admin() OR is_branch_admin() OR is_agent())
) WITH CHECK (bucket_id = 'payment-proofs' AND (is_super_admin() OR is_branch_admin() OR is_agent()));

CREATE POLICY storage_signatures ON storage.objects FOR ALL USING (
  bucket_id = 'signatures' AND (is_super_admin() OR is_branch_admin() OR is_agent())
) WITH CHECK (bucket_id = 'signatures' AND (is_super_admin() OR is_branch_admin() OR is_agent()));

-- Default system settings
INSERT INTO system_settings (key, value) VALUES
  ('default_interest_rate', '20'),
  ('company_name', '"MicroFinance Pro"'),
  ('currency', '"INR"')
ON CONFLICT (key) DO NOTHING;

-- Validation for profiles role
ALTER TABLE public.profiles ADD CONSTRAINT check_valid_role CHECK (role::text IN ('SUPER_ADMIN', 'BRANCH_ADMIN', 'AGENT'));

