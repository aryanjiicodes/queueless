-- 0003_queue_rpcs.sql
-- Hardened SECURITY DEFINER RPCs for standard queues, walk-ins, single-counter calls, and metrics.
-- Locking invariant: ALWAYS lock public.services FOR UPDATE before public.queue_tokens / public.service_counters.

CREATE OR REPLACE FUNCTION public._campus_today()
RETURNS date
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
$$;

REVOKE ALL ON FUNCTION public._campus_today() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public._assert_staff_service(p_service_id uuid)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND OR v_profile.role <> 'staff' THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.staff_service_assignments ssa
    WHERE ssa.staff_id = v_uid AND ssa.service_id = p_service_id
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN_SERVICE';
  END IF;

  RETURN v_profile;
END;
$$;

REVOKE ALL ON FUNCTION public._assert_staff_service(uuid) FROM PUBLIC;

-- Helper: median actual service duration (completed_at - called_at) once >= 5 samples exist
CREATE OR REPLACE FUNCTION public._effective_service_seconds(p_service_id uuid, p_default_seconds int)
RETURNS TABLE(effective_seconds int, sample_count int)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  WITH recent_samples AS (
    SELECT qe.service_duration_seconds
    FROM public.queue_events qe
    WHERE qe.service_id = p_service_id
      AND qe.event_type = 'completed'
      AND qe.service_duration_seconds IS NOT NULL
      AND qe.created_at >= pg_catalog.now() - interval '7 days'
    ORDER BY qe.created_at DESC
    LIMIT 30
  ),
  agg AS (
    SELECT
      pg_catalog.count(*)::int AS cnt,
      pg_catalog.percentile_cont(0.5) WITHIN GROUP (ORDER BY service_duration_seconds)::int AS med
    FROM recent_samples
  )
  SELECT
    CASE WHEN agg.cnt >= 5 AND agg.med IS NOT NULL THEN pg_catalog.greatest(agg.med, 30) ELSE p_default_seconds END,
    agg.cnt
  FROM agg;
$$;

REVOKE ALL ON FUNCTION public._effective_service_seconds(uuid, int) FROM PUBLIC;

-- Aggregate service overview for students (zero private student data exposed)
CREATE OR REPLACE FUNCTION public.get_student_queue_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Authentication required.');
  END IF;

  SELECT pg_catalog.jsonb_agg(
    jsonb_build_object(
      'id', s.id,
      'slug', s.slug,
      'name', s.name,
      'code_prefix', s.code_prefix,
      'queue_mode', s.queue_mode,
      'status', s.status,
      'status_reason', s.status_reason,
      'drain_mode', s.drain_mode,
      'max_capacity', s.max_capacity,
      'reasons', s.reasons,
      'waiting_count', (
        SELECT pg_catalog.count(*)::int FROM public.queue_tokens t
        WHERE t.service_id = s.id AND t.state = 'waiting'
      ),
      'eligible_waiting_count', (
        SELECT pg_catalog.count(*)::int FROM public.queue_tokens t
        WHERE t.service_id = s.id AND t.state = 'waiting'
          AND (
            s.queue_mode = 'standard'
            OR (t.checked_in_at IS NOT NULL AND t.checkin_expires_at > pg_catalog.now())
          )
      ),
      'on_the_way_count', (
        SELECT pg_catalog.count(*)::int FROM public.queue_tokens t
        WHERE t.service_id = s.id AND t.state = 'waiting'
          AND s.queue_mode = 'arrival_aware'
          AND (t.checked_in_at IS NULL OR t.checkin_expires_at <= pg_catalog.now())
      ),
      'current_called_code', (
        SELECT t.token_code FROM public.queue_tokens t
        WHERE t.service_id = s.id AND t.state = 'called'
        LIMIT 1
      ),
      'effective_service_seconds', eff.effective_seconds,
      'sample_count', eff.sample_count
    )
    ORDER BY CASE s.slug
      WHEN 'canteen' THEN 1
      WHEN 'library' THEN 2
      WHEN 'academic-block' THEN 3
      WHEN 'admin-block' THEN 4
      ELSE 5
    END
  )
  INTO v_rows
  FROM public.services s
  CROSS JOIN LATERAL public._effective_service_seconds(s.id, s.default_service_seconds) eff;

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', COALESCE(v_rows, '[]'::jsonb));
END;
$$;

REVOKE ALL ON FUNCTION public.get_student_queue_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_queue_overview() TO authenticated;

-- Authorized student token-status RPC returning live position, eligibility, and ETA inputs
CREATE OR REPLACE FUNCTION public.get_my_token_status(p_token_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Authentication required.');
  END IF;

  SELECT pg_catalog.jsonb_agg(
    jsonb_build_object(
      'token', to_jsonb(t),
      'service', jsonb_build_object(
        'id', s.id,
        'slug', s.slug,
        'name', s.name,
        'queue_mode', s.queue_mode,
        'status', s.status,
        'status_reason', s.status_reason,
        'drain_mode', s.drain_mode,
        'alert_ahead_threshold', s.alert_ahead_threshold,
        'alert_minutes_threshold', s.alert_minutes_threshold
      ),
      'current_called_code', (
        SELECT c.token_code FROM public.queue_tokens c
        WHERE c.service_id = s.id AND c.state = 'called'
        LIMIT 1
      ),
      'has_active_call', EXISTS (
        SELECT 1 FROM public.queue_tokens c
        WHERE c.service_id = s.id AND c.state = 'called'
      ),
      'people_ahead', CASE
        WHEN t.state <> 'waiting' THEN 0
        WHEN s.queue_mode = 'standard' THEN (
          SELECT pg_catalog.count(*)::int FROM public.queue_tokens w
          WHERE w.service_id = s.id AND w.state = 'waiting'
            AND (w.service_date, w.sequence_no) < (t.service_date, t.sequence_no)
        )
        ELSE (
          SELECT pg_catalog.count(*)::int FROM public.queue_tokens w
          WHERE w.service_id = s.id AND w.state = 'waiting'
            AND w.checked_in_at IS NOT NULL AND w.checkin_expires_at > pg_catalog.now()
            AND (w.service_date, w.sequence_no) < (t.service_date, t.sequence_no)
        )
      END,
      'eligible_ahead', CASE
        WHEN s.queue_mode = 'standard' THEN 0
        WHEN t.state <> 'waiting' THEN 0
        ELSE (
          SELECT pg_catalog.count(*)::int FROM public.queue_tokens w
          WHERE w.service_id = s.id AND w.state = 'waiting'
            AND w.checked_in_at IS NOT NULL AND w.checkin_expires_at > pg_catalog.now()
            AND (
              (t.checked_in_at IS NULL OR t.checkin_expires_at <= pg_catalog.now())
              OR (w.service_date, w.sequence_no) < (t.service_date, t.sequence_no)
            )
        )
      END,
      'on_the_way_ahead', CASE
        WHEN s.queue_mode = 'standard' OR t.state <> 'waiting' THEN 0
        ELSE (
          SELECT pg_catalog.count(*)::int FROM public.queue_tokens w
          WHERE w.service_id = s.id AND w.state = 'waiting'
            AND (w.checked_in_at IS NULL OR w.checkin_expires_at <= pg_catalog.now())
            AND (w.service_date, w.sequence_no) < (t.service_date, t.sequence_no)
        )
      END,
      'is_checkin_fresh', (
        s.queue_mode = 'standard'
        OR (t.checked_in_at IS NOT NULL AND t.checkin_expires_at > pg_catalog.now())
      ),
      'can_recover_missed', (
        t.state = 'missed'
        AND t.reentry_count = 0
        AND t.recovery_expires_at IS NOT NULL
        AND t.recovery_expires_at > pg_catalog.now()
      ),
      'effective_service_seconds', eff.effective_seconds,
      'sample_count', eff.sample_count
    )
    ORDER BY
      CASE WHEN t.state IN ('called', 'waiting', 'missed') THEN 0 ELSE 1 END,
      t.created_at DESC
  )
  INTO v_result
  FROM public.queue_tokens t
  JOIN public.services s ON s.id = t.service_id
  CROSS JOIN LATERAL public._effective_service_seconds(s.id, s.default_service_seconds) eff
  WHERE t.student_id = v_uid
    AND (p_token_id IS NULL OR t.id = p_token_id)
    AND (
      t.state IN ('waiting', 'called', 'missed')
      OR t.updated_at >= pg_catalog.now() - interval '24 hours'
    );

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', COALESCE(v_result, '[]'::jsonb));
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_token_status(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_token_status(uuid) TO authenticated;

-- Student joins an open service queue
CREATE OR REPLACE FUNCTION public.join_queue(
  p_service_slug text,
  p_reason text DEFAULT NULL,
  p_order_receipt_ref text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_service public.services;
  v_today date := public._campus_today();
  v_seq int;
  v_active_count int;
  v_existing public.queue_tokens;
  v_token public.queue_tokens;
  v_receipt text := NULLIF(pg_catalog.btrim(p_order_receipt_ref), '');
  v_reason text := NULLIF(pg_catalog.btrim(p_reason), '');
  v_other_services text[];
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Authentication required.');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND OR v_profile.role <> 'student' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Student account required.');
  END IF;

  -- Lock service row first (consistent lock order)
  SELECT * INTO v_service FROM public.services WHERE slug = p_service_slug FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Service not found.');
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_uid::text || ':' || v_service.id::text));

  IF v_receipt IS NOT NULL AND v_service.slug <> 'canteen' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Order receipt reference is only supported for Canteen.');
  END IF;
  IF v_receipt IS NOT NULL AND pg_catalog.char_length(v_receipt) > 32 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Order receipt reference must be 32 characters or fewer.');
  END IF;

  IF v_service.status = 'paused' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SERVICE_PAUSED', 'message', COALESCE(v_service.status_reason, 'Queue is currently paused.'));
  END IF;
  IF v_service.status = 'closed' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SERVICE_CLOSED', 'message', COALESCE(v_service.status_reason, 'Queue is currently closed.'));
  END IF;

  -- Check existing active or actively-recoverable token for this service
  SELECT * INTO v_existing
  FROM public.queue_tokens t
  WHERE t.student_id = v_uid
    AND t.service_id = v_service.id
    AND (
      t.state IN ('waiting', 'called')
      OR (
        t.state = 'missed'
        AND t.reentry_count = 0
        AND t.recovery_expires_at IS NOT NULL
        AND t.recovery_expires_at > pg_catalog.now()
      )
    )
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'ALREADY_IN_QUEUE',
      'message', 'You already have an active token for this service.',
      'data', to_jsonb(v_existing)
    );
  END IF;

  SELECT pg_catalog.count(*)::int INTO v_active_count
  FROM public.queue_tokens t
  WHERE t.service_id = v_service.id AND t.state IN ('waiting', 'called');

  IF v_active_count >= v_service.max_capacity THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SERVICE_FULL', 'message', 'This queue has reached capacity.');
  END IF;

  INSERT INTO public.service_counters (service_id, service_date, last_seq)
  VALUES (v_service.id, v_today, 1)
  ON CONFLICT (service_id, service_date)
  DO UPDATE SET last_seq = public.service_counters.last_seq + 1
  RETURNING last_seq INTO v_seq;

  INSERT INTO public.queue_tokens (
    service_id, student_id, created_by, is_walk_in, service_date,
    sequence_no, token_code, reason, order_receipt_ref, state, is_demo
  )
  VALUES (
    v_service.id,
    v_uid,
    v_uid,
    false,
    v_today,
    v_seq,
    v_service.code_prefix || '-' || pg_catalog.lpad(v_seq::text, 3, '0'),
    v_reason,
    v_receipt,
    'waiting',
    v_profile.is_demo
  )
  RETURNING * INTO v_token;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
  VALUES (
    v_token.id,
    v_service.id,
    v_uid,
    'joined',
    jsonb_build_object('reason', v_reason, 'has_receipt_ref', v_receipt IS NOT NULL)
  );

  SELECT COALESCE(pg_catalog.array_agg(DISTINCT s2.name), ARRAY[]::text[])
  INTO v_other_services
  FROM public.queue_tokens t2
  JOIN public.services s2 ON s2.id = t2.service_id
  WHERE t2.student_id = v_uid
    AND t2.service_id <> v_service.id
    AND t2.state IN ('waiting', 'called');

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'data', jsonb_build_object(
      'token', to_jsonb(v_token),
      'active_other_services', v_other_services
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_queue(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_queue(text, text, text) TO authenticated;

-- Staff adds an anonymous walk-in token (zero PII)
CREATE OR REPLACE FUNCTION public.add_walk_in(
  p_service_id uuid,
  p_walk_in_label text DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_order_receipt_ref text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_staff public.profiles;
  v_service public.services;
  v_today date := public._campus_today();
  v_seq int;
  v_active_count int;
  v_token public.queue_tokens;
  v_label text := COALESCE(NULLIF(pg_catalog.btrim(p_walk_in_label), ''), 'Walk-in');
  v_reason text := NULLIF(pg_catalog.btrim(p_reason), '');
  v_receipt text := NULLIF(pg_catalog.btrim(p_order_receipt_ref), '');
BEGIN
  v_staff := public._assert_staff_service(p_service_id);

  SELECT * INTO v_service FROM public.services WHERE id = p_service_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Service not found.');
  END IF;

  IF v_service.status <> 'open' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SERVICE_CLOSED', 'message', 'Reopen the queue before adding walk-ins.');
  END IF;

  IF v_receipt IS NOT NULL AND v_service.slug <> 'canteen' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Order receipt reference is only supported for Canteen.');
  END IF;

  SELECT pg_catalog.count(*)::int INTO v_active_count
  FROM public.queue_tokens t
  WHERE t.service_id = v_service.id AND t.state IN ('waiting', 'called');

  IF v_active_count >= v_service.max_capacity THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SERVICE_FULL', 'message', 'Queue has reached capacity.');
  END IF;

  INSERT INTO public.service_counters (service_id, service_date, last_seq)
  VALUES (v_service.id, v_today, 1)
  ON CONFLICT (service_id, service_date)
  DO UPDATE SET last_seq = public.service_counters.last_seq + 1
  RETURNING last_seq INTO v_seq;

  INSERT INTO public.queue_tokens (
    service_id, student_id, created_by, is_walk_in, walk_in_label,
    service_date, sequence_no, token_code, reason, order_receipt_ref,
    state, checked_in_at, checkin_expires_at, checkin_method, is_demo
  )
  VALUES (
    v_service.id,
    NULL,
    v_staff.id,
    true,
    pg_catalog.left(v_label, 40),
    v_today,
    v_seq,
    v_service.code_prefix || '-' || pg_catalog.lpad(v_seq::text, 3, '0'),
    v_reason,
    v_receipt,
    'waiting',
    CASE WHEN v_service.queue_mode = 'arrival_aware' THEN pg_catalog.now() ELSE NULL END,
    CASE WHEN v_service.queue_mode = 'arrival_aware'
      THEN pg_catalog.now() + (v_service.checkin_freshness_seconds * interval '1 second')
      ELSE NULL END,
    CASE WHEN v_service.queue_mode = 'arrival_aware' THEN 'walk_in' ELSE NULL END,
    v_staff.is_demo
  )
  RETURNING * INTO v_token;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
  VALUES (v_token.id, v_service.id, v_staff.id, 'walk_in_added', jsonb_build_object('label', v_token.walk_in_label));

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', jsonb_build_object('token', to_jsonb(v_token)));
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.add_walk_in(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_walk_in(uuid, text, text, text) TO authenticated;

-- Internal helper: call next eligible token assuming services row is already locked FOR UPDATE
CREATE OR REPLACE FUNCTION public._call_next_locked(
  p_service public.services,
  p_actor_id uuid
)
RETURNS public.queue_tokens
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_next public.queue_tokens;
  v_wait_sec int;
BEGIN
  SELECT t.* INTO v_next
  FROM public.queue_tokens t
  WHERE t.service_id = p_service.id
    AND t.state = 'waiting'
    AND (
      p_service.queue_mode = 'standard'
      OR (t.checked_in_at IS NOT NULL AND t.checkin_expires_at > pg_catalog.now())
    )
  ORDER BY t.service_date ASC, t.sequence_no ASC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_wait_sec := pg_catalog.greatest(0, pg_catalog.floor(EXTRACT(EPOCH FROM (pg_catalog.now() - v_next.created_at)))::int);

  UPDATE public.queue_tokens
  SET state = 'called',
      called_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE id = v_next.id
  RETURNING * INTO v_next;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, wait_seconds)
  VALUES (v_next.id, p_service.id, p_actor_id, 'called', v_wait_sec);

  RETURN v_next;
END;
$$;

REVOKE ALL ON FUNCTION public._call_next_locked(public.services, uuid) FROM PUBLIC;

-- Staff calls next eligible token (single-counter occupancy enforced)
CREATE OR REPLACE FUNCTION public.call_next_token(p_service_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_staff public.profiles;
  v_service public.services;
  v_called_count int;
  v_next public.queue_tokens;
BEGIN
  v_staff := public._assert_staff_service(p_service_id);

  SELECT * INTO v_service FROM public.services WHERE id = p_service_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Service not found.');
  END IF;

  SELECT pg_catalog.count(*)::int INTO v_called_count
  FROM public.queue_tokens
  WHERE service_id = v_service.id AND state = 'called';

  IF v_called_count >= v_service.active_counters THEN
    RETURN jsonb_build_object('ok', false, 'code', 'COUNTER_OCCUPIED', 'message', 'Complete or mark the active token as no-show before calling next.');
  END IF;

  v_next := public._call_next_locked(v_service, v_staff.id);
  IF v_next.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'No eligible waiting tokens to call.');
  END IF;

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', jsonb_build_object('token', to_jsonb(v_next)));
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.call_next_token(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.call_next_token(uuid) TO authenticated;

-- Staff completes a called token (idempotent)
CREATE OR REPLACE FUNCTION public.complete_token(p_token_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_service_id uuid;
  v_service public.services;
  v_staff public.profiles;
  v_token public.queue_tokens;
  v_dur int;
BEGIN
  SELECT service_id INTO v_service_id FROM public.queue_tokens WHERE id = p_token_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Token not found.');
  END IF;

  v_staff := public._assert_staff_service(v_service_id);

  -- Lock service before token
  SELECT * INTO v_service FROM public.services WHERE id = v_service_id FOR UPDATE;
  SELECT * INTO v_token FROM public.queue_tokens WHERE id = p_token_id FOR UPDATE;

  IF v_token.state = 'completed' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'code', 'OK',
      'data', jsonb_build_object('token', to_jsonb(v_token), 'already_completed', true)
    );
  END IF;

  IF v_token.state <> 'called' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_STATE_TRANSITION', 'message', 'Only a called token can be completed.');
  END IF;

  v_dur := pg_catalog.greatest(0, pg_catalog.floor(EXTRACT(EPOCH FROM (pg_catalog.now() - COALESCE(v_token.called_at, v_token.created_at))))::int);

  UPDATE public.queue_tokens
  SET state = 'completed',
      completed_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE id = v_token.id
  RETURNING * INTO v_token;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, service_duration_seconds)
  VALUES (v_token.id, v_service.id, v_staff.id, 'completed', v_dur);

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'data', jsonb_build_object('token', to_jsonb(v_token), 'already_completed', false)
  );
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.complete_token(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_token(uuid) TO authenticated;

-- Atomic Complete & Call Next
CREATE OR REPLACE FUNCTION public.complete_and_call_next(p_token_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_service_id uuid;
  v_service public.services;
  v_staff public.profiles;
  v_token public.queue_tokens;
  v_next public.queue_tokens;
  v_dur int;
BEGIN
  SELECT service_id INTO v_service_id FROM public.queue_tokens WHERE id = p_token_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Token not found.');
  END IF;

  v_staff := public._assert_staff_service(v_service_id);

  SELECT * INTO v_service FROM public.services WHERE id = v_service_id FOR UPDATE;
  SELECT * INTO v_token FROM public.queue_tokens WHERE id = p_token_id FOR UPDATE;

  IF v_token.state <> 'called' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_STATE_TRANSITION', 'message', 'Token is no longer actively called.');
  END IF;

  v_dur := pg_catalog.greatest(0, pg_catalog.floor(EXTRACT(EPOCH FROM (pg_catalog.now() - COALESCE(v_token.called_at, v_token.created_at))))::int);

  UPDATE public.queue_tokens
  SET state = 'completed',
      completed_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE id = v_token.id
  RETURNING * INTO v_token;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, service_duration_seconds)
  VALUES (v_token.id, v_service.id, v_staff.id, 'completed', v_dur);

  v_next := public._call_next_locked(v_service, v_staff.id);

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'data', jsonb_build_object(
      'completed_token', to_jsonb(v_token),
      'next_token', CASE WHEN v_next.id IS NULL THEN NULL ELSE to_jsonb(v_next) END
    )
  );
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.complete_and_call_next(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_and_call_next(uuid) TO authenticated;

-- Mark called token missed (frees counter immediately; sets 2-min recovery window on first miss)
CREATE OR REPLACE FUNCTION public.mark_missed(p_token_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_service_id uuid;
  v_service public.services;
  v_staff public.profiles;
  v_token public.queue_tokens;
  v_recovery_until timestamptz;
BEGIN
  SELECT service_id INTO v_service_id FROM public.queue_tokens WHERE id = p_token_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Token not found.');
  END IF;

  v_staff := public._assert_staff_service(v_service_id);

  SELECT * INTO v_service FROM public.services WHERE id = v_service_id FOR UPDATE;
  SELECT * INTO v_token FROM public.queue_tokens WHERE id = p_token_id FOR UPDATE;

  IF v_token.state <> 'called' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_STATE_TRANSITION', 'message', 'Only a called token can be marked missed.');
  END IF;

  v_recovery_until := CASE
    WHEN v_token.reentry_count = 0
      THEN pg_catalog.now() + (v_service.missed_recovery_seconds * interval '1 second')
    ELSE NULL
  END;

  UPDATE public.queue_tokens
  SET state = 'missed',
      missed_at = pg_catalog.now(),
      recovery_expires_at = v_recovery_until,
      updated_at = pg_catalog.now()
  WHERE id = v_token.id
  RETURNING * INTO v_token;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
  VALUES (
    v_token.id,
    v_service.id,
    v_staff.id,
    'missed',
    jsonb_build_object('reentry_count', v_token.reentry_count, 'recovery_expires_at', v_recovery_until)
  );

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', jsonb_build_object('token', to_jsonb(v_token)));
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.mark_missed(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_missed(uuid) TO authenticated;

-- Atomic No-show & Call Next
CREATE OR REPLACE FUNCTION public.mark_missed_and_call_next(p_token_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_service_id uuid;
  v_service public.services;
  v_staff public.profiles;
  v_token public.queue_tokens;
  v_next public.queue_tokens;
  v_recovery_until timestamptz;
BEGIN
  SELECT service_id INTO v_service_id FROM public.queue_tokens WHERE id = p_token_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Token not found.');
  END IF;

  v_staff := public._assert_staff_service(v_service_id);

  SELECT * INTO v_service FROM public.services WHERE id = v_service_id FOR UPDATE;
  SELECT * INTO v_token FROM public.queue_tokens WHERE id = p_token_id FOR UPDATE;

  IF v_token.state <> 'called' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_STATE_TRANSITION', 'message', 'Token is no longer actively called.');
  END IF;

  v_recovery_until := CASE
    WHEN v_token.reentry_count = 0
      THEN pg_catalog.now() + (v_service.missed_recovery_seconds * interval '1 second')
    ELSE NULL
  END;

  UPDATE public.queue_tokens
  SET state = 'missed',
      missed_at = pg_catalog.now(),
      recovery_expires_at = v_recovery_until,
      updated_at = pg_catalog.now()
  WHERE id = v_token.id
  RETURNING * INTO v_token;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
  VALUES (
    v_token.id,
    v_service.id,
    v_staff.id,
    'missed',
    jsonb_build_object('reentry_count', v_token.reentry_count, 'recovery_expires_at', v_recovery_until)
  );

  v_next := public._call_next_locked(v_service, v_staff.id);

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'data', jsonb_build_object(
      'missed_token', to_jsonb(v_token),
      'next_token', CASE WHEN v_next.id IS NULL THEN NULL ELSE to_jsonb(v_next) END
    )
  );
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.mark_missed_and_call_next(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_missed_and_call_next(uuid) TO authenticated;

-- Staff recovers a missed token once within the recovery window (never displaces a called token)
CREATE OR REPLACE FUNCTION public.reenter_missed_token(p_token_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_service_id uuid;
  v_service public.services;
  v_staff public.profiles;
  v_token public.queue_tokens;
BEGIN
  SELECT service_id INTO v_service_id FROM public.queue_tokens WHERE id = p_token_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Token not found.');
  END IF;

  v_staff := public._assert_staff_service(v_service_id);

  SELECT * INTO v_service FROM public.services WHERE id = v_service_id FOR UPDATE;
  SELECT * INTO v_token FROM public.queue_tokens WHERE id = p_token_id FOR UPDATE;

  IF v_token.state <> 'missed' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_STATE_TRANSITION', 'message', 'Only missed tokens can be recovered.');
  END IF;

  IF v_token.reentry_count >= 1 OR v_token.recovery_expires_at IS NULL OR pg_catalog.now() > v_token.recovery_expires_at THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RECOVERY_EXPIRED', 'message', 'One-time recovery window has elapsed.');
  END IF;

  UPDATE public.queue_tokens
  SET state = 'waiting',
      reentry_count = reentry_count + 1,
      recovery_expires_at = NULL,
      checked_in_at = CASE WHEN v_service.queue_mode = 'arrival_aware' THEN pg_catalog.now() ELSE checked_in_at END,
      checkin_expires_at = CASE WHEN v_service.queue_mode = 'arrival_aware'
        THEN pg_catalog.now() + (v_service.checkin_freshness_seconds * interval '1 second')
        ELSE checkin_expires_at END,
      checkin_method = CASE WHEN v_service.queue_mode = 'arrival_aware' THEN 'staff_manual' ELSE checkin_method END,
      updated_at = pg_catalog.now()
  WHERE id = v_token.id
  RETURNING * INTO v_token;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
  VALUES (v_token.id, v_service.id, v_staff.id, 'reentered', jsonb_build_object('via', 'staff'));

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', jsonb_build_object('token', to_jsonb(v_token)));
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.reenter_missed_token(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reenter_missed_token(uuid) TO authenticated;

-- Student cancels own waiting token
CREATE OR REPLACE FUNCTION public.cancel_my_token(p_token_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_service_id uuid;
  v_service public.services;
  v_token public.queue_tokens;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Authentication required.');
  END IF;

  SELECT service_id INTO v_service_id FROM public.queue_tokens WHERE id = p_token_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Token not found.');
  END IF;

  SELECT * INTO v_service FROM public.services WHERE id = v_service_id FOR UPDATE;
  SELECT * INTO v_token FROM public.queue_tokens WHERE id = p_token_id FOR UPDATE;

  IF v_token.student_id IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'You may only cancel your own token.');
  END IF;

  IF v_token.state <> 'waiting' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_STATE_TRANSITION', 'message', 'Only waiting tokens can be cancelled.');
  END IF;

  UPDATE public.queue_tokens
  SET state = 'cancelled',
      cancelled_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE id = v_token.id
  RETURNING * INTO v_token;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
  VALUES (v_token.id, v_service.id, v_uid, 'cancelled', jsonb_build_object('by', 'student'));

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', jsonb_build_object('token', to_jsonb(v_token)));
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_my_token(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_my_token(uuid) TO authenticated;

-- Staff cancels an individual waiting, called, or missed token
CREATE OR REPLACE FUNCTION public.cancel_token_by_staff(p_token_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_service_id uuid;
  v_service public.services;
  v_staff public.profiles;
  v_token public.queue_tokens;
BEGIN
  SELECT service_id INTO v_service_id FROM public.queue_tokens WHERE id = p_token_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Token not found.');
  END IF;

  v_staff := public._assert_staff_service(v_service_id);

  SELECT * INTO v_service FROM public.services WHERE id = v_service_id FOR UPDATE;
  SELECT * INTO v_token FROM public.queue_tokens WHERE id = p_token_id FOR UPDATE;

  IF v_token.state NOT IN ('waiting', 'called', 'missed') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_STATE_TRANSITION', 'message', 'Token is already terminal.');
  END IF;

  UPDATE public.queue_tokens
  SET state = 'cancelled',
      cancelled_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE id = v_token.id
  RETURNING * INTO v_token;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
  VALUES (v_token.id, v_service.id, v_staff.id, 'cancelled', jsonb_build_object('by', 'staff'));

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', jsonb_build_object('token', to_jsonb(v_token)));
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_token_by_staff(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_token_by_staff(uuid) TO authenticated;

-- Service status transitions: open, pause, close (explicit drain or cancel_remaining)
CREATE OR REPLACE FUNCTION public.open_service(p_service_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_staff public.profiles;
  v_service public.services;
BEGIN
  v_staff := public._assert_staff_service(p_service_id);
  SELECT * INTO v_service FROM public.services WHERE id = p_service_id FOR UPDATE;

  UPDATE public.services
  SET status = 'open',
      status_reason = NULL,
      drain_mode = false,
      updated_at = pg_catalog.now()
  WHERE id = p_service_id
  RETURNING * INTO v_service;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type)
  VALUES (NULL, v_service.id, v_staff.id, 'service_opened');

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', jsonb_build_object('service', to_jsonb(v_service)));
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.open_service(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.open_service(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.pause_service(p_service_id uuid, p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_staff public.profiles;
  v_service public.services;
  v_reason text := NULLIF(pg_catalog.btrim(p_reason), '');
BEGIN
  v_staff := public._assert_staff_service(p_service_id);
  SELECT * INTO v_service FROM public.services WHERE id = p_service_id FOR UPDATE;

  UPDATE public.services
  SET status = 'paused',
      status_reason = COALESCE(v_reason, 'Temporarily paused'),
      drain_mode = false,
      updated_at = pg_catalog.now()
  WHERE id = p_service_id
  RETURNING * INTO v_service;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
  VALUES (NULL, v_service.id, v_staff.id, 'service_paused', jsonb_build_object('reason', v_service.status_reason));

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', jsonb_build_object('service', to_jsonb(v_service)));
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.pause_service(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pause_service(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.close_service(
  p_service_id uuid,
  p_mode text,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_staff public.profiles;
  v_service public.services;
  v_reason text := COALESCE(NULLIF(pg_catalog.btrim(p_reason), ''), 'Service closed');
  v_cancelled_count int := 0;
  v_row public.queue_tokens;
BEGIN
  v_staff := public._assert_staff_service(p_service_id);

  IF p_mode NOT IN ('drain', 'cancel_remaining') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CLOSE_REQUIRES_MODE', 'message', 'Choose drain or cancel_remaining when closing.');
  END IF;

  SELECT * INTO v_service FROM public.services WHERE id = p_service_id FOR UPDATE;

  IF p_mode = 'cancel_remaining' THEN
    FOR v_row IN
      UPDATE public.queue_tokens
      SET state = 'cancelled',
          cancelled_at = pg_catalog.now(),
          updated_at = pg_catalog.now()
      WHERE service_id = v_service.id
        AND state = 'waiting'
      RETURNING *
    LOOP
      v_cancelled_count := v_cancelled_count + 1;
      INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
      VALUES (v_row.id, v_service.id, v_staff.id, 'cancelled', jsonb_build_object('by', 'service_close', 'reason', v_reason));
    END LOOP;
  END IF;

  UPDATE public.services
  SET status = 'closed',
      status_reason = v_reason,
      drain_mode = (p_mode = 'drain'),
      updated_at = pg_catalog.now()
  WHERE id = p_service_id
  RETURNING * INTO v_service;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
  VALUES (NULL, v_service.id, v_staff.id, 'service_closed', jsonb_build_object('mode', p_mode, 'reason', v_reason, 'cancelled_count', v_cancelled_count));

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'data', jsonb_build_object('service', to_jsonb(v_service), 'cancelled_count', v_cancelled_count)
  );
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.close_service(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.close_service(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_service_config(
  p_service_id uuid,
  p_max_capacity int,
  p_default_service_seconds int,
  p_alert_ahead_threshold int DEFAULT NULL,
  p_checkin_freshness_seconds int DEFAULT NULL,
  p_missed_recovery_seconds int DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_staff public.profiles;
  v_service public.services;
BEGIN
  v_staff := public._assert_staff_service(p_service_id);
  SELECT * INTO v_service FROM public.services WHERE id = p_service_id FOR UPDATE;

  UPDATE public.services
  SET max_capacity = p_max_capacity,
      default_service_seconds = p_default_service_seconds,
      alert_ahead_threshold = COALESCE(p_alert_ahead_threshold, alert_ahead_threshold),
      checkin_freshness_seconds = COALESCE(p_checkin_freshness_seconds, checkin_freshness_seconds),
      missed_recovery_seconds = COALESCE(p_missed_recovery_seconds, missed_recovery_seconds),
      updated_at = pg_catalog.now()
  WHERE id = p_service_id
  RETURNING * INTO v_service;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
  VALUES (NULL, v_service.id, v_staff.id, 'service_configured', jsonb_build_object('max_capacity', v_service.max_capacity, 'default_service_seconds', v_service.default_service_seconds));

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', jsonb_build_object('service', to_jsonb(v_service)));
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.update_service_config(uuid, int, int, int, int, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_service_config(uuid, int, int, int, int, int) TO authenticated;

-- Staff event-derived metrics (clearly separating actual student wait from counter service duration)
CREATE OR REPLACE FUNCTION public.get_staff_service_metrics(p_service_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_today date := public._campus_today();
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Authentication required.');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND OR v_profile.role <> 'staff' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Staff account required.');
  END IF;

  SELECT pg_catalog.jsonb_agg(
    jsonb_build_object(
      'service', to_jsonb(s),
      'waiting_count', (
        SELECT pg_catalog.count(*)::int FROM public.queue_tokens t
        WHERE t.service_id = s.id AND t.state = 'waiting'
      ),
      'on_site_count', (
        SELECT pg_catalog.count(*)::int FROM public.queue_tokens t
        WHERE t.service_id = s.id AND t.state = 'waiting'
          AND s.queue_mode = 'arrival_aware'
          AND t.checked_in_at IS NOT NULL AND t.checkin_expires_at > pg_catalog.now()
      ),
      'on_the_way_count', (
        SELECT pg_catalog.count(*)::int FROM public.queue_tokens t
        WHERE t.service_id = s.id AND t.state = 'waiting'
          AND s.queue_mode = 'arrival_aware'
          AND (t.checked_in_at IS NULL OR t.checkin_expires_at <= pg_catalog.now())
      ),
      'current_called_code', (
        SELECT t.token_code FROM public.queue_tokens t
        WHERE t.service_id = s.id AND t.state = 'called'
        LIMIT 1
      ),
      'completed_today', (
        SELECT pg_catalog.count(*)::int FROM public.queue_tokens t
        WHERE t.service_id = s.id AND t.service_date = v_today AND t.state = 'completed'
      ),
      'missed_today', (
        SELECT pg_catalog.count(*)::int FROM public.queue_tokens t
        WHERE t.service_id = s.id AND t.service_date = v_today AND t.state = 'missed'
      ),
      'median_student_wait_seconds', (
        SELECT pg_catalog.percentile_cont(0.5) WITHIN GROUP (ORDER BY qe.wait_seconds)::int
        FROM public.queue_events qe
        WHERE qe.service_id = s.id AND qe.event_type = 'called'
          AND qe.wait_seconds IS NOT NULL
          AND (qe.created_at AT TIME ZONE 'Asia/Kolkata')::date = v_today
      ),
      'effective_service_seconds', eff.effective_seconds,
      'service_duration_samples', eff.sample_count
    )
    ORDER BY s.name
  )
  INTO v_rows
  FROM public.staff_service_assignments ssa
  JOIN public.services s ON s.id = ssa.service_id
  CROSS JOIN LATERAL public._effective_service_seconds(s.id, s.default_service_seconds) eff
  WHERE ssa.staff_id = v_uid
    AND (p_service_id IS NULL OR s.id = p_service_id);

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', COALESCE(v_rows, '[]'::jsonb));
END;
$$;

REVOKE ALL ON FUNCTION public.get_staff_service_metrics(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_staff_service_metrics(uuid) TO authenticated;
