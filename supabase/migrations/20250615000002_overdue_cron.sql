-- Mark overdue EMIs daily (run via pg_cron or edge function scheduler)
CREATE OR REPLACE FUNCTION mark_overdue_emis()
RETURNS void AS $$
BEGIN
  UPDATE emi_schedule
  SET status = 'OVERDUE'
  WHERE status IN ('PENDING', 'PARTIAL')
    AND due_date < CURRENT_DATE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute to authenticated users (called from edge function with service role)
GRANT EXECUTE ON FUNCTION mark_overdue_emis() TO authenticated;
GRANT EXECUTE ON FUNCTION approve_loan_application(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION record_emi_collection(UUID, UUID, UUID, DECIMAL, payment_method, TEXT, TEXT, DATE) TO authenticated;
