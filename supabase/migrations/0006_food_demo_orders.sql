-- 0006_food_demo_orders.sql
-- Incremental migration for Food preloaded demonstration menus and atomic demo food orders.
-- Preserves all 0001-0005 schema, RLS, and queue engine safeguards.

-- 1. Preloaded demonstration menu items per Food outlet
CREATE TABLE IF NOT EXISTS public.food_menu_items (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(pg_catalog.btrim(name)) BETWEEN 1 AND 60),
  price_inr int NOT NULL CHECK (price_inr BETWEEN 1 AND 5000),
  sort_order int NOT NULL DEFAULT 0,
  is_demo boolean NOT NULL DEFAULT true,
  is_available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (service_id, name)
);

-- 2. Food orders linked 1:1 with queue_tokens
CREATE TABLE IF NOT EXISTS public.food_orders (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  token_id uuid UNIQUE NOT NULL REFERENCES public.queue_tokens(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES public.services(id),
  student_id uuid NOT NULL REFERENCES public.profiles(id),
  order_ref text UNIQUE NOT NULL,
  items jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(items) = 'array' AND pg_catalog.jsonb_array_length(items) BETWEEN 1 AND 20),
  total_amount_inr int NOT NULL CHECK (total_amount_inr > 0),
  payment_status text NOT NULL DEFAULT 'demo_unpaid' CHECK (payment_status = 'demo_unpaid'),
  is_demo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_food_orders_service_created
  ON public.food_orders (service_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_food_orders_student_created
  ON public.food_orders (student_id, created_at DESC);

-- 3. Strict RLS & grants (all writes via SECURITY DEFINER RPCs only)
REVOKE ALL ON public.food_menu_items, public.food_orders FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.food_menu_items, public.food_orders TO authenticated;

ALTER TABLE public.food_menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS food_menu_items_select_authenticated ON public.food_menu_items;
CREATE POLICY food_menu_items_select_authenticated
  ON public.food_menu_items
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS food_orders_select_student_own ON public.food_orders;
CREATE POLICY food_orders_select_student_own
  ON public.food_orders
  FOR SELECT
  TO authenticated
  USING (student_id = auth.uid());

DROP POLICY IF EXISTS food_orders_select_staff_assigned ON public.food_orders;
CREATE POLICY food_orders_select_staff_assigned
  ON public.food_orders
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.staff_service_assignments ssa
      JOIN public.profiles p ON p.id = auth.uid()
      WHERE ssa.staff_id = auth.uid()
        AND ssa.service_id = food_orders.service_id
        AND p.role = 'staff'
    )
  );

-- 4. Seed fictional demonstration menus for all 4 Food outlets
INSERT INTO public.food_menu_items (service_id, name, price_inr, sort_order, is_demo)
SELECT s.id, m.name, m.price_inr, m.sort_order, true
FROM public.services s
JOIN (
  VALUES
    ('canteen', 'Veg Thali', 80, 1),
    ('canteen', 'Chole Bhature', 50, 2),
    ('canteen', 'Samosa', 15, 3),
    ('canteen', 'Veg Sandwich', 40, 4),
    ('canteen', 'Fried Rice', 60, 5),
    ('canteen', 'Paneer Roll', 50, 6),
    ('shakes-brother', 'Chocolate Shake', 80, 1),
    ('shakes-brother', 'Oreo Shake', 90, 2),
    ('shakes-brother', 'Strawberry Shake', 70, 3),
    ('shakes-brother', 'Cold Coffee', 60, 4),
    ('shakes-brother', 'Mango Shake', 70, 5),
    ('shakes-brother', 'Banana Shake', 50, 6),
    ('nescafe', 'Hot Coffee', 40, 1),
    ('nescafe', 'Cappuccino', 60, 2),
    ('nescafe', 'Cold Coffee', 70, 3),
    ('nescafe', 'Grilled Sandwich', 60, 4),
    ('nescafe', 'Brownie', 50, 5),
    ('nescafe', 'Hot Chocolate', 65, 6),
    ('tapri', 'Masala Chai', 15, 1),
    ('tapri', 'Plain Maggi', 35, 2),
    ('tapri', 'Masala Maggi', 45, 3),
    ('tapri', 'Bun Maska', 25, 4),
    ('tapri', 'Bread Pakora', 20, 5),
    ('tapri', 'Cheese Maggi', 55, 6)
) AS m(slug, name, price_inr, sort_order)
  ON s.slug = m.slug
ON CONFLICT (service_id, name) DO UPDATE SET
  price_inr = EXCLUDED.price_inr,
  sort_order = EXCLUDED.sort_order,
  is_demo = true;

-- 5. Atomic Food Order + Queue Token RPC
-- Validates catalog prices server-side, marks custom items as unverified demo items,
-- and prevents duplicate active tokens, capacity overflow, or orphaned orders.
CREATE OR REPLACE FUNCTION public.submit_food_order_and_join(
  p_service_slug text,
  p_items jsonb,
  p_reason text DEFAULT NULL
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
  v_code text;
  v_order_ref text;
  v_reserved_count int;
  v_existing public.queue_tokens;
  v_token public.queue_tokens;
  v_order public.food_orders;
  v_reason text := NULLIF(pg_catalog.btrim(p_reason), '');
  v_elem jsonb;
  v_menu_row public.food_menu_items;
  v_item_name text;
  v_qty int;
  v_unit_price int;
  v_line_total int;
  v_is_custom boolean;
  v_snapshot jsonb := '[]'::jsonb;
  v_total int := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Authentication required.');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND OR v_profile.role <> 'student' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Student account required.');
  END IF;

  IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Order items must be a list.');
  END IF;
  IF pg_catalog.jsonb_array_length(p_items) < 1 OR pg_catalog.jsonb_array_length(p_items) > 20 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Select between 1 and 20 items to place a demo order.');
  END IF;

  -- Lock service row first (consistent lock order)
  SELECT * INTO v_service FROM public.services WHERE slug = p_service_slug FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Food outlet not found.');
  END IF;

  IF v_service.slug NOT IN ('canteen', 'shakes-brother', 'nescafe', 'tapri') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Food ordering applies only to Food outlets.');
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_uid::text || ':' || v_service.id::text));

  IF v_reason IS NOT NULL AND NOT (v_service.reasons ? v_reason) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Selected reason is not valid for this outlet.');
  END IF;

  IF v_service.status = 'paused' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SERVICE_PAUSED', 'message', COALESCE(v_service.status_reason, 'Queue is currently paused.'));
  END IF;
  IF v_service.status = 'closed' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SERVICE_CLOSED', 'message', COALESCE(v_service.status_reason, 'Queue is currently closed.'));
  END IF;

  -- Duplicate active-token safeguard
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
      'message', 'You already have an active token for this outlet.',
      'data', to_jsonb(v_existing)
    );
  END IF;

  v_reserved_count := public._reserved_capacity_count(v_service.id, NULL);
  IF v_reserved_count >= v_service.max_capacity THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SERVICE_FULL', 'message', 'This outlet queue has reached capacity.');
  END IF;

  -- Validate & price each item strictly server-side
  FOR v_elem IN SELECT value FROM pg_catalog.jsonb_array_elements(p_items)
  LOOP
    v_is_custom := COALESCE((v_elem->>'is_custom')::boolean, false);
    v_qty := (v_elem->>'quantity')::int;

    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 20 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Item quantity must be between 1 and 20.');
    END IF;

    IF v_is_custom THEN
      v_item_name := NULLIF(pg_catalog.btrim(v_elem->>'name'), '');
      v_unit_price := (v_elem->>'unit_price_inr')::int;

      IF v_item_name IS NULL OR pg_catalog.char_length(v_item_name) > 50 THEN
        RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Custom item name must be 1 to 50 characters.');
      END IF;
      IF v_unit_price IS NULL OR v_unit_price < 1 OR v_unit_price > 5000 THEN
        RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Custom item price must be between ₹1 and ₹5000.');
      END IF;
    ELSE
      v_item_name := NULLIF(pg_catalog.btrim(v_elem->>'name'), '');
      SELECT * INTO v_menu_row
      FROM public.food_menu_items fmi
      WHERE fmi.service_id = v_service.id
        AND fmi.is_available = true
        AND (
          CASE
            WHEN NULLIF(v_elem->>'menu_item_id', '') IS NOT NULL
              THEN fmi.id = (v_elem->>'menu_item_id')::uuid
            ELSE fmi.name = v_item_name
          END
        )
      LIMIT 1;

      IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Selected menu item does not belong to this outlet.');
      END IF;

      v_item_name := v_menu_row.name;
      v_unit_price := v_menu_row.price_inr;
    END IF;

    v_line_total := v_unit_price * v_qty;
    v_total := v_total + v_line_total;
    v_snapshot := v_snapshot || jsonb_build_array(
      jsonb_build_object(
        'name', v_item_name,
        'quantity', v_qty,
        'unit_price_inr', v_unit_price,
        'line_total_inr', v_line_total,
        'is_custom', v_is_custom
      )
    );
  END LOOP;

  -- Allocate sequence number & order reference atomically
  INSERT INTO public.service_counters (service_id, service_date, last_seq)
  VALUES (v_service.id, v_today, 1)
  ON CONFLICT (service_id, service_date)
  DO UPDATE SET last_seq = public.service_counters.last_seq + 1
  RETURNING last_seq INTO v_seq;

  v_code := v_service.code_prefix || '-' || CASE
    WHEN v_seq < 1000 THEN pg_catalog.lpad(v_seq::text, 3, '0')
    ELSE v_seq::text
  END;

  v_order_ref := 'DEMO-' || pg_catalog.to_char(v_today::timestamp, 'YYMMDD') || '-' || v_code;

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
    v_code,
    COALESCE(v_reason, 'Food counter pickup'),
    v_order_ref,
    'waiting',
    true
  )
  RETURNING * INTO v_token;

  INSERT INTO public.food_orders (
    token_id, service_id, student_id, order_ref, items, total_amount_inr, payment_status, is_demo
  )
  VALUES (
    v_token.id,
    v_service.id,
    v_uid,
    v_order_ref,
    v_snapshot,
    v_total,
    'demo_unpaid',
    true
  )
  RETURNING * INTO v_order;

  INSERT INTO public.queue_events (token_id, service_id, actor_id, event_type, metadata)
  VALUES (
    v_token.id,
    v_service.id,
    v_uid,
    'joined',
    jsonb_build_object(
      'order_ref', v_order_ref,
      'total_amount_inr', v_total,
      'item_count', pg_catalog.jsonb_array_length(v_snapshot),
      'payment_status', 'demo_unpaid'
    )
  );

  PERFORM public._bump_service_version(v_service.id);

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'data', jsonb_build_object(
      'token', to_jsonb(v_token),
      'order', to_jsonb(v_order)
    )
  );
EXCEPTION
  WHEN invalid_text_representation THEN
    RETURN jsonb_build_object('ok', false, 'code', 'VALIDATION_ERROR', 'message', 'Invalid order item format.');
END;
$$;

REVOKE ALL ON FUNCTION public.submit_food_order_and_join(text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_food_order_and_join(text, jsonb, text) TO authenticated;

-- 6. Extend get_my_token_status to include linked food_order snapshot
CREATE OR REPLACE FUNCTION public.get_my_token_status(p_token_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := public._campus_today();
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Authentication required.');
  END IF;

  SELECT pg_catalog.jsonb_agg(
    jsonb_build_object(
      'token', to_jsonb(t),
      'food_order', (
        SELECT to_jsonb(fo) FROM public.food_orders fo
        WHERE fo.token_id = t.id
        LIMIT 1
      ),
      'is_active', (
        t.state IN ('waiting', 'called')
        OR (
          t.state = 'missed'
          AND t.reentry_count = 0
          AND t.recovery_expires_at IS NOT NULL
          AND t.recovery_expires_at > pg_catalog.now()
        )
      ),
      'is_prior_day', (t.service_date < v_today),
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
          SELECT COUNT(*)::int FROM public.queue_tokens w
          WHERE w.service_id = s.id AND w.state = 'waiting'
            AND (w.service_date, w.sequence_no) < (t.service_date, t.sequence_no)
        )
        ELSE (
          SELECT COUNT(*)::int FROM public.queue_tokens w
          WHERE w.service_id = s.id AND w.state = 'waiting'
            AND w.checked_in_at IS NOT NULL AND w.checkin_expires_at > pg_catalog.now()
            AND (w.service_date, w.sequence_no) < (t.service_date, t.sequence_no)
        )
      END,
      'eligible_ahead', CASE
        WHEN s.queue_mode = 'standard' OR t.state <> 'waiting' THEN 0
        ELSE (
          SELECT COUNT(*)::int FROM public.queue_tokens w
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
          SELECT COUNT(*)::int FROM public.queue_tokens w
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
      CASE
        WHEN t.state IN ('called', 'waiting') THEN 0
        WHEN t.state = 'missed' AND t.reentry_count = 0 AND t.recovery_expires_at > pg_catalog.now() THEN 1
        ELSE 2
      END,
      t.updated_at DESC
  )
  INTO v_result
  FROM public.queue_tokens t
  JOIN public.services s ON s.id = t.service_id
  CROSS JOIN LATERAL public._effective_service_seconds(s.id, s.default_service_seconds) eff
  WHERE t.student_id = v_uid
    AND (p_token_id IS NULL OR t.id = p_token_id)
    AND (
      t.state IN ('waiting', 'called')
      OR (
        t.state = 'missed'
        AND t.reentry_count = 0
        AND t.recovery_expires_at IS NOT NULL
        AND t.recovery_expires_at > pg_catalog.now()
      )
      OR t.updated_at >= pg_catalog.now() - interval '24 hours'
    );

  RETURN jsonb_build_object('ok', true, 'code', 'OK', 'data', COALESCE(v_result, '[]'::jsonb));
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_token_status(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_token_status(uuid) TO authenticated;

-- Reload PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
