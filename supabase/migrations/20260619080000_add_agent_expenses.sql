-- Add Agent Expenses Table
CREATE TABLE public.agent_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
    expense_type TEXT NOT NULL,
    amount DECIMAL(15,2) NOT NULL,
    description TEXT,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.agent_expenses ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY expenses_super ON agent_expenses FOR ALL USING (is_super_admin());
CREATE POLICY expenses_branch ON agent_expenses FOR ALL USING (is_branch_admin() AND branch_id = get_my_branch_id());
CREATE POLICY expenses_agent ON agent_expenses FOR ALL USING (is_agent() AND agent_id = get_my_agent_id());
