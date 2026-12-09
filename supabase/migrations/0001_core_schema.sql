-- 0001_core_schema.sql
-- Core tables, constraints, and indexes for Queueless MVP (PRD v0.2 + fixed printable Canteen QR)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. User profiles (1:1 with auth.users; roles assigned strictly by trusted admin/migrations)
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 80),
  role text NOT NULL CHECK (role IN ('student', 'staff')),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

-- 2. Campus services (4 fixed MVP services, single logical counter per service)
CREATE TABLE public.services (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  slug text UNIQUE NOT NULL CHECK (slug IN ('canteen', 'library', 'academic-block', 'admin-block')),
  name text NOT NULL,
  code_prefix text NOT NULL CHECK (char_length(code_prefix) BETWEEN 2 AND 5),
  queue_mode text NOT NULL CHECK (queue_mode IN ('standard', 'arrival_aware')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paused', 'closed')),
  status_reason text NULL CHECK (status_reason IS NULL OR char_length(status_reason) <= 160),
  drain_mode boolean NOT NULL DEFAULT false,
  active_counters int NOT NULL DEFAULT 1 CHECK (active_counters = 1),
  max_capacity int NOT NULL DEFAULT 100 CHECK (max_capacity BETWEEN 1 AND 500),
  default_service_seconds int NOT NULL DEFAULT 180 CHECK (default_service_seconds BETWEEN 30 AND 3600),
  reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  checkin_freshness_seconds int NOT NULL DEFAULT 900 CHECK (checkin_freshness_seconds BETWEEN 60 AND 3600),
  missed_recovery_seconds int NOT NULL DEFAULT 120 CHECK (missed_recovery_seconds BETWEEN 30 AND 900),
  alert_ahead_threshold int NOT NULL DEFAULT 3 CHECK (alert_ahead_threshold BETWEEN 1 AND 20),
  alert_minutes_threshold int NOT NULL DEFAULT 5 CHECK (alert_minutes_threshold BETWEEN 1 AND 60),
  queue_version bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

-- 3. Staff-to-service access assignments (M:N)
CREATE TABLE public.staff_service_assignments (
  staff_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  assigned_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (staff_id, service_id)
);

-- 4. Daily sequence counters per service (campus timezone date)
CREATE TABLE public.service_counters (
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  service_date date NOT NULL,
  last_seq int NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  PRIMARY KEY (service_id, service_date)
);

-- 5. Fixed printable Canteen QR posters (revocable poster identifier)
CREATE TABLE public.canteen_qr_posters (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  poster_token text UNIQUE NOT NULL CHECK (char_length(poster_token) >= 24),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled', 'revoked')),
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  revoked_at timestamptz NULL,
  revoked_by uuid NULL REFERENCES public.profiles(id)
);

CREATE UNIQUE INDEX uq_one_active_qr_poster_per_service
  ON public.canteen_qr_posters (service_id)
  WHERE status = 'active';

-- 6. Queue tokens (5 primary states; walk-ins supported with nullable student_id)
CREATE TABLE public.queue_tokens (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.services(id),
  student_id uuid NULL REFERENCES public.profiles(id),
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  is_walk_in boolean NOT NULL DEFAULT false,
  walk_in_label text NULL CHECK (walk_in_label IS NULL OR char_length(trim(walk_in_label)) BETWEEN 1 AND 40),
  service_date date NOT NULL,
  sequence_no int NOT NULL CHECK (sequence_no > 0),
  token_code text NOT NULL,
  reason text NULL CHECK (reason IS NULL OR char_length(reason) <= 100),
  order_receipt_ref text NULL CHECK (order_receipt_ref IS NULL OR char_length(trim(order_receipt_ref)) BETWEEN 1 AND 32),
  state text NOT NULL CHECK (state IN ('waiting', 'called', 'completed', 'cancelled', 'missed')),
  checked_in_at timestamptz NULL,
  checkin_expires_at timestamptz NULL,
  checkin_method text NULL CHECK (checkin_method IN ('qr_poster', 'staff_manual', 'walk_in')),
  last_poster_id uuid NULL REFERENCES public.canteen_qr_posters(id),
  called_at timestamptz NULL,
  missed_at timestamptz NULL,
  recovery_expires_at timestamptz NULL,
  reentry_count int NOT NULL DEFAULT 0 CHECK (reentry_count >= 0),
  completed_at timestamptz NULL,
  cancelled_at timestamptz NULL,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_walk_in_identity CHECK (
    (is_walk_in = true AND student_id IS NULL) OR
    (is_walk_in = false AND student_id IS NOT NULL)
  ),
  CONSTRAINT uq_service_date_sequence UNIQUE (service_id, service_date, sequence_no)
);

-- Enforce one active waiting/called token per student per service
CREATE UNIQUE INDEX uq_active_token_per_student_service
  ON public.queue_tokens (student_id, service_id)
  WHERE student_id IS NOT NULL AND state IN ('waiting', 'called');

-- Enforce single-counter occupancy at the database level (one called token per service)
CREATE UNIQUE INDEX uq_one_called_per_service
  ON public.queue_tokens (service_id)
  WHERE state = 'called';

-- Cross-midnight queue ordering index
CREATE INDEX idx_queue_tokens_service_order
  ON public.queue_tokens (service_id, state, service_date ASC, sequence_no ASC);

CREATE INDEX idx_queue_tokens_student
  ON public.queue_tokens (student_id, created_at DESC)
  WHERE student_id IS NOT NULL;

-- 7. Append-only audit events (supports both token-level and service-level events)
CREATE TABLE public.queue_events (
  id bigserial PRIMARY KEY,
  token_id uuid NULL REFERENCES public.queue_tokens(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES public.profiles(id),
  event_type text NOT NULL CHECK (
    event_type IN (
      'joined',
      'walk_in_added',
      'checked_in',
      'called',
      'completed',
      'missed',
      'reentered',
      'cancelled',
      'service_opened',
      'service_paused',
      'service_closed',
      'service_configured',
      'qr_poster_replaced',
      'qr_poster_disabled'
    )
  ),
  wait_seconds int NULL CHECK (wait_seconds IS NULL OR wait_seconds >= 0),
  service_duration_seconds int NULL CHECK (service_duration_seconds IS NULL OR service_duration_seconds >= 0),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_event_token_presence CHECK (
    (
      event_type IN (
        'service_opened',
        'service_paused',
        'service_closed',
        'service_configured',
        'qr_poster_replaced',
        'qr_poster_disabled'
      ) AND token_id IS NULL
    )
    OR
    (
      event_type NOT IN (
        'service_opened',
        'service_paused',
        'service_closed',
        'service_configured',
        'qr_poster_replaced',
        'qr_poster_disabled'
      ) AND token_id IS NOT NULL
    )
  )
);

CREATE INDEX idx_queue_events_service_created
  ON public.queue_events (service_id, created_at DESC);

-- Enable Supabase Realtime on services and queue_tokens when publication exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.services;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.queue_tokens;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END
$$;
