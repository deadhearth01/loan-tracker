-- Seed data for MicroFinance Platform
-- Note: Run after creating auth users via Supabase Dashboard or CLI

-- Create default branch
INSERT INTO branches (id, name, code, address, city, state, pincode, status)
VALUES ('a0000000-0000-0000-0000-000000000001', 'Head Office', 'HO001', '123 Main Street', 'Mumbai', 'Maharashtra', '400001', 'ACTIVE')
ON CONFLICT (code) DO NOTHING;

-- Create villages
INSERT INTO villages (branch_id, name, district, state, pincode) VALUES
  ('a0000000-0000-0000-0000-000000000001', 'Shivaji Nagar', 'Mumbai Suburban', 'Maharashtra', '400001'),
  ('a0000000-0000-0000-0000-000000000001', 'Andheri East', 'Mumbai Suburban', 'Maharashtra', '400069'),
  ('a0000000-0000-0000-0000-000000000001', 'Borivali West', 'Mumbai Suburban', 'Maharashtra', '400092')
ON CONFLICT DO NOTHING;

-- Auth users must be created first. Use this SQL after users exist:
-- UPDATE profiles SET role = 'SUPER_ADMIN', full_name = 'Super Admin', status = 'ACTIVE' WHERE email = 'superadmin@gmail.com';
-- UPDATE profiles SET role = 'BRANCH_ADMIN', full_name = 'Branch Admin', status = 'ACTIVE' WHERE email = 'admin@gmail.com';
-- INSERT INTO admins (profile_id, branch_id) SELECT id, 'a0000000-0000-0000-0000-000000000001' FROM profiles WHERE email = 'admin@gmail.com';
-- UPDATE profiles SET role = 'AGENT', full_name = 'Test Agent', status = 'ACTIVE' WHERE email = 'test1@gmail.com';
-- INSERT INTO agents (profile_id, branch_id, employee_id, fund_limit) SELECT id, 'a0000000-0000-0000-0000-000000000001', 'EMP001', 500000 FROM profiles WHERE email = 'test1@gmail.com';
