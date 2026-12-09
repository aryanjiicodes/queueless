-- 0002_rls_policies.sql
-- Strict Row-Level Security and write revocation (all writes go through SECURITY DEFINER RPCs)

REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.services FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.staff_service_assignments FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.service_counters FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.canteen_qr_posters FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.queue_tokens FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.queue_events FROM anon, authenticated;

REVOKE SELECT ON public.service_counters FROM anon, authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_service_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canteen_qr_posters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.queue_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.queue_events ENABLE ROW LEVEL SECURITY;

-- Profiles: users read only their own profile
CREATE POLICY profiles_select_own
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid());

-- Services: authenticated users can read service metadata/status
CREATE POLICY services_select_authenticated
  ON public.services
  FOR SELECT
  TO authenticated
  USING (true);

-- Staff assignments: staff read only their own assignments
CREATE POLICY staff_assignments_select_own
  ON public.staff_service_assignments
  FOR SELECT
  TO authenticated
  USING (staff_id = auth.uid());

-- Queue tokens: students read ONLY their own tokens (aggregates via get_student_queue_overview)
CREATE POLICY tokens_select_student_own
  ON public.queue_tokens
  FOR SELECT
  TO authenticated
  USING (student_id = auth.uid());

-- Queue tokens: staff read ONLY tokens for assigned services
CREATE POLICY tokens_select_staff_assigned
  ON public.queue_tokens
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.staff_service_assignments ssa
      JOIN public.profiles p ON p.id = auth.uid()
      WHERE ssa.staff_id = auth.uid()
        AND ssa.service_id = queue_tokens.service_id
        AND p.role = 'staff'
    )
  );

-- Canteen QR posters: readable only by staff assigned to canteen
CREATE POLICY canteen_qr_select_staff
  ON public.canteen_qr_posters
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.staff_service_assignments ssa
      JOIN public.profiles p ON p.id = auth.uid()
      WHERE ssa.staff_id = auth.uid()
        AND ssa.service_id = canteen_qr_posters.service_id
        AND p.role = 'staff'
    )
  );

-- Queue events: readable only by staff assigned to the service
CREATE POLICY queue_events_select_staff
  ON public.queue_events
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.staff_service_assignments ssa
      JOIN public.profiles p ON p.id = auth.uid()
      WHERE ssa.staff_id = auth.uid()
        AND ssa.service_id = queue_events.service_id
        AND p.role = 'staff'
    )
  );
