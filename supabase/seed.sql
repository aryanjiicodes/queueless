-- seed.sql — Synthetic campus services & setup guide for fictional demo accounts.
-- Slice 1 seeds Library as 'open' and the other three services as 'closed' until their slices unlock.
-- Never store real student PII or production credentials in this file.

INSERT INTO public.services (
  slug, name, code_prefix, queue_mode, status, status_reason, drain_mode, max_capacity,
  default_service_seconds, reasons, checkin_freshness_seconds, missed_recovery_seconds,
  alert_ahead_threshold, alert_minutes_threshold
)
VALUES
  (
    'canteen',
    'Canteen',
    'CAN',
    'arrival_aware',
    'closed',
    'Available in upcoming slice',
    false,
    120,
    120,
    '["Meal counter pickup", "Pre-ordered counter pickup"]'::jsonb,
    900,
    120,
    3,
    5
  ),
  (
    'library',
    'Library',
    'LIB',
    'standard',
    'open',
    NULL,
    false,
    80,
    180,
    '["Book issue", "Book return", "Course reserve pickup", "Study room key", "General enquiry"]'::jsonb,
    900,
    120,
    3,
    5
  ),
  (
    'academic-block',
    'Academic Block',
    'ACA',
    'standard',
    'closed',
    'Available in upcoming slice',
    false,
    60,
    240,
    '["Course enquiry", "Exam documentation", "Advisor consultation"]'::jsonb,
    900,
    120,
    3,
    5
  ),
  (
    'admin-block',
    'Admin Block',
    'ADM',
    'standard',
    'closed',
    'Available in upcoming slice',
    false,
    60,
    240,
    '["Fee enquiry", "ID card", "Certificates", "General administration"]'::jsonb,
    900,
    120,
    3,
    5
  )
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  code_prefix = EXCLUDED.code_prefix,
  queue_mode = EXCLUDED.queue_mode,
  status = EXCLUDED.status,
  status_reason = EXCLUDED.status_reason,
  drain_mode = EXCLUDED.drain_mode,
  reasons = EXCLUDED.reasons;

-- NOTE ON DEMO ACCOUNTS:
-- Create synthetic users via Supabase Auth Dashboard (Auth -> Users -> Add user) using
-- fictional demo emails (e.g., student1@demo.queueless.local, staff.library@demo.queueless.local),
-- then insert matching rows into public.profiles (is_demo = true) and public.staff_service_assignments.
-- Do NOT commit demo passwords into source control.
