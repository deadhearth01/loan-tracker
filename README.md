# MicroFinance Pro — Loan Management Platform

Enterprise-grade microfinance loan management system with multi-branch support, role-based access, EMI collection, reports, and Android app via Capacitor.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, TanStack Query, Zustand, React Hook Form, Zod
- **UI:** TailwindCSS, ShadCN-style components, Framer Motion, Recharts, Lucide Icons
- **Backend:** Supabase (PostgreSQL, Auth, Storage, Edge Functions)
- **Mobile:** Capacitor Android

## Quick Start

### 1. Supabase Setup

```bash
# Install Supabase CLI
npm install -g supabase

# Login and link project
supabase login
supabase link --project-ref YOUR_PROJECT_REF

# Run migrations
supabase db push

# Seed branch and villages
supabase db seed
```

### 2. Environment Variables

Copy `.env.example` to `.env` and fill in your Supabase credentials:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

### 3. Create Default Users

Deploy and invoke the setup edge function:

```bash
supabase functions deploy setup-default-users
curl -X POST https://YOUR_PROJECT.supabase.co/functions/v1/setup-default-users \
  -H "Authorization: Bearer YOUR_ANON_KEY"
```

Or create users manually in Supabase Dashboard and run:

```sql
UPDATE profiles SET role = 'SUPER_ADMIN', full_name = 'Super Admin', status = 'ACTIVE' WHERE email = 'superadmin@gmail.com';
UPDATE profiles SET role = 'BRANCH_ADMIN', full_name = 'Branch Admin', status = 'ACTIVE' WHERE email = 'admin@gmail.com';
INSERT INTO admins (profile_id, branch_id) SELECT id, 'a0000000-0000-0000-0000-000000000001' FROM profiles WHERE email = 'admin@gmail.com';
UPDATE profiles SET role = 'AGENT', full_name = 'Test Agent', status = 'ACTIVE' WHERE email = 'test1@gmail.com';
INSERT INTO agents (profile_id, branch_id, employee_id, fund_limit) SELECT id, 'a0000000-0000-0000-0000-000000000001', 'EMP001', 500000 FROM profiles WHERE email = 'test1@gmail.com';
```

### 4. Run Web App

```bash
npm install
npm run dev
```

Open http://localhost:5173

### 5. Build Android APK

```bash
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

Build APK from Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)**

## Default Login Credentials

| Role | Email | Password |
|------|-------|----------|
| Super Admin | superadmin@gmail.com | super123 |
| Branch Admin | admin@gmail.com | admin123 |
| Agent | test1@gmail.com | test1@2006 |

## Role Hierarchy

```
SUPER_ADMIN → BRANCH_ADMIN → AGENT → BORROWER
```

## Features

- Multi-branch management with data isolation (RLS)
- Borrower onboarding with document upload
- Loan application workflow (submit → approve/reject → disburse)
- Simple interest calculation (default 20%)
- EMI schedule generation and collection
- Fund allocation to agents
- Real-time notifications
- Audit logging
- Reports: daily/weekly/monthly collections, agent/branch performance, recovery, outstanding
- Dark/light theme
- Android: camera capture, document upload, offline detection, push notifications

## Storage Buckets

- `borrower-photos`
- `aadhaar-documents`
- `guarantor-documents`
- `loan-documents`
- `payment-proofs`
- `signatures`

## Project Structure

```
src/
├── components/     # UI components and layout
├── pages/          # Role-based pages
├── services/       # API and dashboard queries
├── stores/         # Zustand stores
├── lib/            # Supabase, utils, calculations
├── hooks/          # Capacitor and network hooks
└── types/          # TypeScript types

supabase/
├── migrations/     # Database schema + RLS
├── functions/      # Edge functions
└── seed.sql        # Seed data
```

## License

Proprietary — MicroFinance Pro
