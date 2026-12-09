-- 0005_enable_standard_and_food.sql
-- Incremental non-destructive migration:
-- 1. Expands allowed service slugs for Food outlets (Canteen, Shakes Brother, Nescafe, Tapri).
-- 2. Opens Academic Block, Admin Block, and all 4 Food outlets using the standard queue engine.
-- 3. Assigns existing staff accounts to all services for single-staff hackathon operation.

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'campus';

ALTER TABLE public.services
  DROP CONSTRAINT IF EXISTS services_slug_check;

ALTER TABLE public.services
  ADD CONSTRAINT services_slug_check
  CHECK (slug IN ('canteen', 'shakes-brother', 'nescafe', 'tapri', 'library', 'academic-block', 'admin-block'));

-- Open Academic Block and Admin Block
UPDATE public.services
SET status = 'open',
    status_reason = NULL,
    drain_mode = false,
    category = 'campus',
    updated_at = pg_catalog.now()
WHERE slug IN ('library', 'academic-block', 'admin-block');

-- Update Canteen under Food category (standard queue mode for reliable demo; arrival QR deferred)
UPDATE public.services
SET category = 'food',
    queue_mode = 'standard',
    status = 'open',
    status_reason = NULL,
    drain_mode = false,
    updated_at = pg_catalog.now()
WHERE slug = 'canteen';

-- Add the remaining Food outlets with independent queues
INSERT INTO public.services (
  slug, name, code_prefix, category, queue_mode, status, max_capacity,
  default_service_seconds, reasons, checkin_freshness_seconds, missed_recovery_seconds,
  alert_ahead_threshold, alert_minutes_threshold
)
VALUES
  (
    'shakes-brother',
    'Shakes Brother',
    'SHK',
    'food',
    'standard',
    'open',
    120,
    120,
    '["Counter pickup", "Thick shakes & smoothies"]'::jsonb,
    900,
    120,
    3,
    5
  ),
  (
    'nescafe',
    'Nescafé',
    'NES',
    'food',
    'standard',
    'open',
    120,
    90,
    '["Coffee & beverages", "Quick snacks"]'::jsonb,
    900,
    120,
    3,
    5
  ),
  (
    'tapri',
    'Tapri',
    'TAP',
    'food',
    'standard',
    'open',
    120,
    90,
    '["Chai & hot drinks", "Snacks & counter pickup"]'::jsonb,
    900,
    120,
    3,
    5
  )
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  code_prefix = EXCLUDED.code_prefix,
  category = EXCLUDED.category,
  queue_mode = EXCLUDED.queue_mode,
  status = 'open',
  status_reason = NULL,
  drain_mode = false,
  reasons = EXCLUDED.reasons;

-- Assign existing staff accounts to all campus and food services
INSERT INTO public.staff_service_assignments (staff_id, service_id)
SELECT p.id, s.id
FROM public.profiles p
CROSS JOIN public.services s
WHERE p.role = 'staff'
ON CONFLICT (staff_id, service_id) DO NOTHING;
