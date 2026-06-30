-- Reset script to delete all transactional data and reset agent wallet/financial values

-- Delete dependent transactional data
DELETE FROM public.emi_collections;
DELETE FROM public.emi_schedule;
DELETE FROM public.loans;
DELETE FROM public.loan_applications;
DELETE FROM public.agent_wallet_transactions;
DELETE FROM public.agent_expenses;
DELETE FROM public.fund_allocations;
DELETE FROM public.notifications;
DELETE FROM public.audit_logs;

-- Reset financial metrics on Agents
UPDATE public.agents
SET fund_limit = 0,
    fund_used = 0,
    available_balance = 0,
    updated_at = NOW();
