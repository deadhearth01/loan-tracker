export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'AGENT' | 'BORROWER'
export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'INACTIVE'
export type LoanAppStatus = 'PENDING' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'CORRECTION_REQUIRED' | 'DRAFT' | 'SUBMITTED' | 'DISBURSED' | 'CLOSED'
export type LoanStatus = 'ACTIVE' | 'COMPLETED' | 'DEFAULTED' | 'CLOSED' | 'OVERDUE'
export type PaymentMethod = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE'
export type EmiStatus = 'PENDING' | 'PAID' | 'OVERDUE' | 'PARTIAL'

export interface Profile {
  id: string
  auth_user_id: string
  email: string
  full_name: string | null
  role: UserRole
  status: UserStatus
  phone: string | null
  avatar_url: string | null
  profile_photo_url?: string | null
  first_login?: boolean
  alternate_mobile?: string | null
  present_address?: string | null
  permanent_address?: string | null
  aadhaar_number?: string | null
  created_at: string
  updated_at: string
}

export interface Branch {
  id: string
  name: string
  code: string
  address: string | null
  city: string | null
  state: string | null
  pincode: string | null
  status: 'ACTIVE' | 'INACTIVE'
  created_at: string
}

export interface BranchSettings {
  id: string
  branch_id: string
  interest_rate: number
  min_duration_months: number
  max_duration_months: number
  created_at: string
  updated_at: string
}

export interface Admin {
  id: string
  profile_id: string
  branch_id: string | null
  profile?: Profile
  branch?: Branch
}

export interface Agent {
  id: string
  profile_id: string
  branch_id: string
  employee_id: string
  fund_limit: number
  fund_used: number
  available_balance: number
  profile_photo_url?: string | null
  profile?: Profile
  branch?: Branch
}

export interface Village {
  id: string
  branch_id: string
  village_name: string
  village_code: string
  mandal: string | null
  district: string | null
  state: string | null
  pincode: string | null
  latitude: number | null
  longitude: number | null
  status: 'ACTIVE' | 'INACTIVE'
  created_at?: string
  updated_at?: string
}

export interface Borrower {
  id: string
  branch_id: string
  agent_id: string
  profile_id: string | null
  name: string
  father_name: string | null
  gender: string | null
  dob: string | null
  mobile: string
  alternate_mobile: string | null
  aadhaar: string | null
  occupation: string | null
  monthly_income: number | null
  address: string | null
  village_id: string | null
  photo_url: string | null
  aadhaar_front_url: string | null
  aadhaar_back_url: string | null
  status: UserStatus
  created_at: string
  village?: Village
  agent?: Agent
}

export interface Guarantor {
  id: string
  borrower_id: string
  name: string
  mobile: string | null
  aadhaar: string | null
  photo_url: string | null
}

export interface LoanApplication {
  id: string
  borrower_id: string
  agent_id: string
  branch_id: string
  loan_amount: number
  interest_rate: number
  duration_months: number
  repayment_frequency?: string
  duration_value?: number
  duration_unit?: string
  installment_amount?: number
  number_of_installments?: number
  purpose: string | null
  remarks: string | null
  start_date?: string | null
  status: LoanAppStatus
  reviewed_by: string | null
  reviewed_at: string | null
  rejection_reason: string | null
  created_at: string
  borrower?: Borrower
  agent?: Agent
}

export interface Loan {
  id: string
  application_id: string
  borrower_id: string
  agent_id: string
  branch_id: string
  principal_amount: number
  interest_amount: number
  total_amount: number
  monthly_emi: number
  repayment_frequency?: string
  duration_value?: number
  duration_unit?: string
  installment_amount?: number
  number_of_installments?: number
  amount_paid: number
  outstanding_balance: number
  start_date: string
  end_date: string
  status: LoanStatus
  created_at: string
  borrower?: Borrower
  agent?: Agent
  application?: LoanApplication
}

export interface EmiSchedule {
  id: string
  loan_id: string
  installment_number: number
  due_date: string
  emi_amount: number
  paid_amount: number
  status: EmiStatus
  paid_at: string | null
}

export interface EmiCollection {
  id: string
  loan_id: string
  emi_schedule_id: string | null
  agent_id: string
  branch_id: string
  amount: number
  payment_method: PaymentMethod
  proof_url: string | null
  notes: string | null
  payment_date: string
  receipt_number: string | null
  created_at: string
  loan?: Loan
  agent?: Agent
}

export interface FundAllocation {
  id: string
  branch_id: string
  agent_id: string
  amount: number
  allocated_by: string
  notes: string | null
  created_at: string
  fund_request_id?: string | null
  agent?: Agent
}

export interface Notification {
  id: string
  user_id: string
  title: string
  message: string
  read_status: boolean
  type: string | null
  entity_type: string | null
  entity_id: string | null
  created_at: string
}

export interface AuditLog {
  id: string
  user_id: string | null
  action: string
  entity_type: string | null
  entity_id: string | null
  details: Record<string, unknown> | null
  created_at: string
  profile?: Profile
}

export interface DashboardStats {
  totalBranches: number
  totalAdmins: number
  totalAgents: number
  totalBorrowers: number
  totalLoans: number
  activeLoans: number
  totalCollections: number
  outstandingAmount: number
  recoveryRate: number
  pendingApprovals: number
  todayCollections: number
  overdueCount: number
  weeklyCollections?: number
  customersCollectedToday?: number
  loansApprovedToday?: number
  newCustomersAddedToday?: number
  weeklyLoanApprovals?: number
  weeklyNewCustomers?: number
  weeklyRecoveryRate?: number
  pendingDues?: number
  todayVisits?: number
  todayEmiCollectionsCount?: number
  weeklyVisits?: number
}

export interface AgentExpense {
  id: string
  agent_id: string
  branch_id: string
  expense_type: string
  amount: number
  description: string | null
  date: string
  created_at: string
  agent?: Agent
}

export interface AgentWalletTransaction {
  id: string
  agent_id: string
  transaction_type: 'FUND_ALLOCATED' | 'LOAN_DISBURSED' | 'EMI_COLLECTION' | 'EXPENSE' | 'ADMIN_COLLECTION' | 'BALANCE_ADJUSTMENT'
  amount: number
  notes: string | null
  reference_id: string | null
  collected_by: string | null
  created_at: string
  agent?: Agent
  collector?: Profile
}

export interface Database {
  public: {
    Tables: {
      profiles: { Row: Profile; Insert: Partial<Profile>; Update: Partial<Profile> }
      branches: { Row: Branch; Insert: Partial<Branch>; Update: Partial<Branch> }
      branch_settings: { Row: BranchSettings; Insert: Partial<BranchSettings>; Update: Partial<BranchSettings> }
      admins: { Row: Admin; Insert: Partial<Admin>; Update: Partial<Admin> }
      agents: { Row: Agent; Insert: Partial<Agent>; Update: Partial<Agent> }
      villages: { Row: Village; Insert: Partial<Village>; Update: Partial<Village> }
      agent_villages: { Row: { id: string; agent_id: string; village_id: string }; Insert: { agent_id: string; village_id: string }; Update: Partial<{ agent_id: string; village_id: string }> }
      borrowers: { Row: Borrower; Insert: Partial<Borrower>; Update: Partial<Borrower> }
      guarantors: { Row: Guarantor; Insert: Partial<Guarantor>; Update: Partial<Guarantor> }
      loan_applications: { Row: LoanApplication; Insert: Partial<LoanApplication>; Update: Partial<LoanApplication> }
      loans: { Row: Loan; Insert: Partial<Loan>; Update: Partial<Loan> }
      emi_schedule: { Row: EmiSchedule; Insert: Partial<EmiSchedule>; Update: Partial<EmiSchedule> }
      emi_collections: { Row: EmiCollection; Insert: Partial<EmiCollection>; Update: Partial<EmiCollection> }
      agent_expenses: { Row: AgentExpense; Insert: Partial<AgentExpense>; Update: Partial<AgentExpense> }
      agent_wallet_transactions: { Row: AgentWalletTransaction; Insert: Partial<AgentWalletTransaction>; Update: Partial<AgentWalletTransaction> }
      fund_allocations: { Row: FundAllocation; Insert: Partial<FundAllocation>; Update: Partial<FundAllocation> }
      notifications: { Row: Notification; Insert: Partial<Notification>; Update: Partial<Notification> }
      audit_logs: { Row: AuditLog; Insert: Partial<AuditLog>; Update: Partial<AuditLog> }
      system_settings: { Row: { id: string; key: string; value: unknown; updated_at: string }; Insert: { key: string; value: unknown }; Update: { value: unknown } }
    }
    Functions: {
      approve_loan_application: { Args: { app_id: string; reviewer_id: string }; Returns: string }
      record_emi_collection: {
        Args: {
          p_loan_id: string
          p_agent_id: string
          p_branch_id: string
          p_amount: number
          p_payment_method: PaymentMethod
          p_proof_url: string | null
          p_notes: string | null
          p_payment_date: string
        }
        Returns: string
      }
    }
  }
}
