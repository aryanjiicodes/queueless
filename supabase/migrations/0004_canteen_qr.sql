-- 0004_canteen_qr.sql
-- Separate migration for Smart Canteen fixed printable QR poster lifecycle & arrival verification.
-- Library vertical slice (0001-0003) does not depend on this file.

CREATE OR REPLACE FUNCTION public.get_active_canteen_qr()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_service public.services;
  v_staff public.profiles;
  v_poster public.canteen_qr_posters;
BEGIN
  SELECT * INTO v_service FROM public.services WHERE slug = 'canteen';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Canteen service not found.');
  END IF;

  v_staff := public._assert_staff_service(v_service.id);

  SELECT * INTO v_poster
  FROM public.canteen_qr_posters
  WHERE service_id = v_service.id AND status = 'active'
  LIMIT 1;

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'data', CASE WHEN FOUND THEN to_jsonb(v_poster) ELSE NULL END
  );
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.get_active_canteen_qr() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_active_canteen_qr() TO authenticated;

CREATE OR REPLACE FUNCTION public.generate_or_replace_canteen_qr(p_service_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_staff public.profiles;
  v_service public.services;
  v_new_token text;
  v_poster public.canteen_qr_posters;
BEGIN
  v_staff := public._assert_staff_service(p_service_id);

  SELECT * INTO v_service FROM public.services WHERE id = p_service_id FOR UPDATE;
  IF NOT FOUND OR v_service.slug <> 'canteen' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'QR posters are only supported for Canteen.');
  END IF;

  UPDATE public.canteen_qr_posters
  SET status = 'revoked',
      revoked_at = pg_catalog.now(),
      revoked_by = v_staff.id
  WHERE service_id = v_service.id AND status = 'active';

  v_new_token := 'cqp_' || pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '')
                        || pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '');

  INSERT INTO public.canteen_qr_posters (service_id, poster_token, status, created_by)
  VALUES (v_service.id, v_new_token, 'active', v_staff.id)
  RETURNING * INTO v_poster;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
  VALUES (NULL, v_service.id, v_staff.id, 'qr_poster_replaced', jsonb_build_object('poster_id', v_poster.id));

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', jsonb_build_object('poster', to_jsonb(v_poster)));
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.generate_or_replace_canteen_qr(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_or_replace_canteen_qr(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.disable_canteen_qr(p_service_id uuid)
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
  IF NOT FOUND OR v_service.slug <> 'canteen' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'QR posters are only supported for Canteen.');
  END IF;

  UPDATE public.canteen_qr_posters
  SET status = 'disabled',
      revoked_at = pg_catalog.now(),
      revoked_by = v_staff.id
  WHERE service_id = v_service.id AND status = 'active';

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type)
  VALUES (NULL, v_service.id, v_staff.id, 'qr_poster_disabled');

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', jsonb_build_object('disabled', true));
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.disable_canteen_qr(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.disable_canteen_qr(uuid) TO authenticated;

-- Student checks in using printed Canteen QR link (?checkin=<poster_token>)
-- Works during paused and drain_mode; rejects closed without drain; enforces capacity on recovery; never extends already-fresh check-in.
CREATE OR REPLACE FUNCTION public.verify_canteen_checkin(
  p_token_id uuid,
  p_poster_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_service public.services;
  v_poster public.canteen_qr_posters;
  v_token public.queue_tokens;
  v_recovered boolean := false;
  v_reserved_other int;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Authentication required.');
  END IF;

  SELECT * INTO v_service FROM public.services WHERE slug = 'canteen' FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Canteen service not found.');
  END IF;

  IF v_service.status = 'closed' AND v_service.drain_mode = false THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SERVICE_CLOSED', 'message', 'Canteen queue is closed.');
  END IF;

  SELECT * INTO v_token
  FROM public.queue_tokens
  WHERE id = p_token_id
  FOR UPDATE;

  IF NOT FOUND OR v_token.service_id <> v_service.id THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Active Canteen token not found.');
  END IF;

  IF v_token.student_id IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'You may only check in your own token.');
  END IF;

  SELECT * INTO v_poster
  FROM public.canteen_qr_posters
  WHERE service_id = v_service.id
    AND poster_token = pg_catalog.btrim(p_poster_token)
    AND status = 'active'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'QR_DISABLED_OR_REVOKED', 'message', 'This QR poster is disabled or replaced. Ask canteen staff for assistance.');
  END IF;

  IF v_token.state = 'missed' THEN
    IF v_token.reentry_count >= 1 OR v_token.recovery_expires_at IS NULL OR pg_catalog.now() > v_token.recovery_expires_at THEN
      RETURN jsonb_build_object('ok', false, 'code', 'RECOVERY_EXPIRED', 'message', 'Missed-turn recovery window has expired.');
    END IF;
    v_reserved_other := public._reserved_capacity_count(v_service.id, v_token.id);
    IF v_reserved_other >= v_service.max_capacity THEN
      RETURN jsonb_build_object('ok', false, 'code', 'SERVICE_FULL', 'message', 'Queue capacity is currently full.');
    END IF;
    v_recovered := true;
  ELSIF v_token.state <> 'waiting' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_STATE_TRANSITION', 'message', 'Only waiting or recoverable missed tokens can check in.');
  END IF;

  -- Do NOT extend an already-fresh check-in via repeat scans
  IF v_token.state = 'waiting'
     AND v_token.checked_in_at IS NOT NULL
     AND v_token.checkin_expires_at IS NOT NULL
     AND v_token.checkin_expires_at > pg_catalog.now() THEN
    RETURN jsonb_build_object(
      'ok', true,
      'code', 'OK',
      'data', jsonb_build_object('token', to_jsonb(v_token), 'already_fresh', true, 'recovered_from_missed', false)
    );
  END IF;

  UPDATE public.queue_tokens
  SET state = 'waiting',
      reentry_count = CASE WHEN v_recovered THEN reentry_count + 1 ELSE reentry_count END,
      recovery_expires_at = CASE WHEN v_recovered THEN NULL ELSE recovery_expires_at END,
      checked_in_at = pg_catalog.now(),
      checkin_expires_at = pg_catalog.now() + (v_service.checkin_freshness_seconds * interval '1 second'),
      checkin_method = 'qr_poster',
      last_poster_id = v_poster.id,
      updated_at = pg_catalog.now()
  WHERE id = v_token.id
  RETURNING * INTO v_token;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
  VALUES (
    v_token.id,
    v_service.id,
    v_uid,
    CASE WHEN v_recovered THEN 'reentered' ELSE 'checked_in' END,
    jsonb_build_object('method', 'qr_poster', 'poster_id', v_poster.id)
  );

  PERFORM public._bump_service_version(v_service.id);

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'data', jsonb_build_object('token', to_jsonb(v_token), 'already_fresh', false, 'recovered_from_missed', v_recovered)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_canteen_checkin(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_canteen_checkin(uuid, text) TO authenticated;

-- Staff-assisted arrival check-in fallback
-- Works during paused and drain_mode; rejects closed without drain; enforces capacity on recovery.
CREATE OR REPLACE FUNCTION public.staff_mark_checked_in(p_token_id uuid)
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
  v_recovered boolean := false;
  v_reserved_other int;
BEGIN
  SELECT service_id INTO v_service_id FROM public.queue_tokens WHERE id = p_token_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Token not found.');
  END IF;

  v_staff := public._assert_staff_service(v_service_id);

  SELECT * INTO v_service FROM public.services WHERE id = v_service_id FOR UPDATE;
  IF v_service.queue_mode <> 'arrival_aware' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Arrival check-in applies only to Canteen.');
  END IF;

  IF v_service.status = 'closed' AND v_service.drain_mode = false THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SERVICE_CLOSED', 'message', 'Canteen queue is closed without drain mode.');
  END IF;

  SELECT * INTO v_token FROM public.queue_tokens WHERE id = p_token_id FOR UPDATE;

  IF v_token.state = 'missed' THEN
    IF v_token.reentry_count >= 1 OR v_token.recovery_expires_at IS NULL OR pg_catalog.now() > v_token.recovery_expires_at THEN
      RETURN jsonb_build_object('ok', false, 'code', 'RECOVERY_EXPIRED', 'message', 'Missed-turn recovery window has expired.');
    END IF;
    v_reserved_other := public._reserved_capacity_count(v_service.id, v_token.id);
    IF v_reserved_other >= v_service.max_capacity THEN
      RETURN jsonb_build_object('ok', false, 'code', 'SERVICE_FULL', 'message', 'Queue capacity is currently full.');
    END IF;
    v_recovered := true;
  ELSIF v_token.state <> 'waiting' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_STATE_TRANSITION', 'message', 'Only waiting or recoverable missed tokens can be checked in.');
  END IF;

  IF v_token.state = 'waiting'
     AND v_token.checked_in_at IS NOT NULL
     AND v_token.checkin_expires_at IS NOT NULL
     AND v_token.checkin_expires_at > pg_catalog.now() THEN
    RETURN jsonb_build_object(
      'ok', true,
      'code', 'OK',
      'data', jsonb_build_object('token', to_jsonb(v_token), 'already_fresh', true)
    );
  END IF;

  UPDATE public.queue_tokens
  SET state = 'waiting',
      reentry_count = CASE WHEN v_recovered THEN reentry_count + 1 ELSE reentry_count END,
      recovery_expires_at = CASE WHEN v_recovered THEN NULL ELSE recovery_expires_at END,
      checked_in_at = pg_catalog.now(),
      checkin_expires_at = pg_catalog.now() + (v_service.checkin_freshness_seconds * interval '1 second'),
      checkin_method = 'staff_manual',
      updated_at = pg_catalog.now()
  WHERE id = v_token.id
  RETURNING * INTO v_token;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
  VALUES (
    v_token.id,
    v_service.id,
    v_staff.id,
    CASE WHEN v_recovered THEN 'reentered' ELSE 'checked_in' END,
    jsonb_build_object('method', 'staff_manual')
  );

  PERFORM public._bump_service_version(v_service.id);

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'data', jsonb_build_object('token', to_jsonb(v_token), 'already_fresh', false)
  );
EXCEPTION
  WHEN SQLSTATE 'P0001' THEN
    RETURN jsonb_build_object('ok', false, 'code', SQLERRM, 'message', 'Authorization failed.');
END;
$$;

REVOKE ALL ON FUNCTION public.staff_mark_checked_in(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_mark_checked_in(uuid) TO authenticated;
