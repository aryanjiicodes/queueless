-- supabase/tests/queue_integration_tests.sql
-- Executable SQL integration test suite for Queueless (runs inside a single rolled-back transaction).
-- Requires PostgreSQL/Supabase with migrations 0001-0004 and seed.sql applied.
-- Uses explicit RAISE EXCEPTION assertions (cannot silently pass even if plpgsql.check_asserts = off).
-- Note: For true multi-session lock contention tests, see supabase/tests/concurrency_two_session.ps1 / .sh.

BEGIN;

-- Fail-loud assertion helper (independent of plpgsql.check_asserts GUC)
CREATE OR REPLACE FUNCTION pg_temp.assert_true(p_cond boolean, p_msg text)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT COALESCE(p_cond, false) THEN
    RAISE EXCEPTION 'TEST_ASSERTION_FAILED: %', p_msg;
  END IF;
END;
$$;

-- Helper for test context switching (simulating Supabase auth.uid())
CREATE OR REPLACE FUNCTION pg_temp.set_auth_user(p_uid uuid, p_role text DEFAULT 'authenticated')
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', COALESCE(p_uid::text, ''), true);
  PERFORM set_config(
    'request.jwt.claims',
    CASE WHEN p_uid IS NULL THEN '{}' ELSE jsonb_build_object('sub', p_uid::text, 'role', p_role)::text END,
    true
  );
  EXECUTE format('SET LOCAL ROLE %I', p_role);
END;
$$;

-- Helper to assert that executing a SQL statement raises insufficient_privilege (42501)
CREATE OR REPLACE FUNCTION pg_temp.assert_denied(p_sql text, p_msg text)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  EXECUTE p_sql;
  RAISE EXCEPTION 'TEST_ASSERTION_FAILED (expected insufficient_privilege): %', p_msg;
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END;
$$;

DO $$
DECLARE
  v_stu_a uuid := '11111111-1111-1111-1111-111111111111';
  v_stu_b uuid := '22222222-2222-2222-2222-222222222222';
  v_staff_lib uuid := '33333333-3333-3333-3333-333333333333';
  v_staff_can uuid := '44444444-4444-4444-4444-444444444444';
  v_lib_id uuid;
  v_can_id uuid;
  v_adm_id uuid;
  v_res jsonb;
  v_tok_a uuid;
  v_tok_b uuid;
  v_tok_w uuid;
  v_poster_1 text;
  v_poster_2 text;
  v_cnt int;
BEGIN
  -- 1. Verify fresh migration tables, indexes & initial Slice 1 seed states
  PERFORM pg_temp.assert_true(EXISTS (SELECT 1 FROM pg_class WHERE relname = 'uq_one_called_per_service'), 'Test 1: uq_one_called_per_service missing');
  PERFORM pg_temp.assert_true(EXISTS (SELECT 1 FROM pg_class WHERE relname = 'uq_active_token_per_student_service'), 'Test 1: uq_active_token_per_student_service missing');
  PERFORM pg_temp.assert_true(EXISTS (SELECT 1 FROM pg_class WHERE relname = 'uq_one_active_qr_poster_per_service'), 'Test 1: uq_one_active_qr_poster_per_service missing');

  SELECT id INTO v_lib_id FROM public.services WHERE slug = 'library';
  SELECT id INTO v_can_id FROM public.services WHERE slug = 'canteen';
  SELECT id INTO v_adm_id FROM public.services WHERE slug = 'admin-block';
  PERFORM pg_temp.assert_true(v_lib_id IS NOT NULL AND v_can_id IS NOT NULL AND v_adm_id IS NOT NULL, 'Test 1: services not seeded');
  PERFORM pg_temp.assert_true((SELECT status FROM public.services WHERE id = v_lib_id) = 'open', 'Test 1: library must be seeded open');
  PERFORM pg_temp.assert_true((SELECT status FROM public.services WHERE id = v_can_id) = 'closed', 'Test 1: canteen must be seeded closed in Slice 1');

  -- Insert test users into auth.users and profiles
  INSERT INTO auth.users (id, email) VALUES
    (v_stu_a, 'test.student.a@demo.queueless.local'),
    (v_stu_b, 'test.student.b@demo.queueless.local'),
    (v_staff_lib, 'test.staff.lib@demo.queueless.local'),
    (v_staff_can, 'test.staff.can@demo.queueless.local')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (id, display_name, role, is_demo) VALUES
    (v_stu_a, 'Demo Student A', 'student', true),
    (v_stu_b, 'Demo Student B', 'student', true),
    (v_staff_lib, 'Demo Library Staff', 'staff', true),
    (v_staff_can, 'Demo Canteen Staff', 'staff', true)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.staff_service_assignments (staff_id, service_id) VALUES
    (v_staff_lib, v_lib_id),
    (v_staff_can, v_can_id)
  ON CONFLICT DO NOTHING;

  -- 2 & 3. Student/anon authorization & denial of ALL internal SECURITY DEFINER helpers + service_counters
  PERFORM pg_temp.set_auth_user(NULL, 'anon');
  PERFORM pg_temp.assert_denied('SELECT public.join_queue(''library'', NULL, NULL)', 'Test 2: anon executed join_queue');
  PERFORM pg_temp.assert_denied('SELECT public._campus_today()', 'Test 3: anon invoked _campus_today');
  PERFORM pg_temp.assert_denied(format('SELECT public._assert_staff_service(%L::uuid)', v_lib_id), 'Test 3: anon invoked _assert_staff_service');
  PERFORM pg_temp.assert_denied(format('SELECT public._reserved_capacity_count(%L::uuid, NULL)', v_lib_id), 'Test 3: anon invoked _reserved_capacity_count');
  PERFORM pg_temp.assert_denied(format('SELECT public._bump_service_version(%L::uuid)', v_lib_id), 'Test 3: anon invoked _bump_service_version');
  PERFORM pg_temp.assert_denied(format('SELECT * FROM public._effective_service_seconds(%L::uuid, 180)', v_lib_id), 'Test 3: anon invoked _effective_service_seconds');
  PERFORM pg_temp.assert_denied(format('SELECT public._call_next_locked((SELECT s FROM public.services s WHERE id = %L::uuid), %L::uuid)', v_lib_id, v_staff_lib), 'Test 3: anon invoked _call_next_locked');
  PERFORM pg_temp.assert_denied('SELECT COUNT(*) FROM public.service_counters', 'Test 3: anon read service_counters');

  PERFORM pg_temp.set_auth_user(v_stu_a, 'authenticated');
  v_res := public.call_next_token(v_lib_id);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = false AND v_res->>'code' = 'UNAUTHORIZED', 'Test 2: student called staff RPC');

  PERFORM pg_temp.assert_denied('SELECT public._campus_today()', 'Test 3: authenticated invoked _campus_today');
  PERFORM pg_temp.assert_denied(format('SELECT public._assert_staff_service(%L::uuid)', v_lib_id), 'Test 3: authenticated invoked _assert_staff_service');
  PERFORM pg_temp.assert_denied(format('SELECT public._reserved_capacity_count(%L::uuid, NULL)', v_lib_id), 'Test 3: authenticated invoked _reserved_capacity_count');
  PERFORM pg_temp.assert_denied(format('SELECT public._bump_service_version(%L::uuid)', v_lib_id), 'Test 3: authenticated invoked _bump_service_version');
  PERFORM pg_temp.assert_denied(format('SELECT * FROM public._effective_service_seconds(%L::uuid, 180)', v_lib_id), 'Test 3: authenticated invoked _effective_service_seconds');
  PERFORM pg_temp.assert_denied(format('SELECT public._call_next_locked((SELECT s FROM public.services s WHERE id = %L::uuid), %L::uuid)', v_lib_id, v_stu_a), 'Test 3: authenticated invoked _call_next_locked');
  PERFORM pg_temp.assert_denied('SELECT COUNT(*) FROM public.service_counters', 'Test 3: authenticated read service_counters');

  -- 6. Student A joins Library; duplicate join prevented; invalid reason rejected
  v_res := public.join_queue('library', 'Invalid reason xyz', NULL);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = false AND v_res->>'code' = 'VALIDATION_ERROR', 'Test 6: invalid reason accepted');

  v_res := public.join_queue('library', 'Book issue', NULL);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true, 'Test 6: initial join failed: ' || v_res::text);
  v_tok_a := (v_res->'data'->'token'->>'id')::uuid;

  v_res := public.join_queue('library', 'Book return', NULL);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = false AND v_res->>'code' = 'ALREADY_IN_QUEUE', 'Test 6: duplicate join allowed');

  -- 4. Student B isolation from Student A token
  PERFORM pg_temp.set_auth_user(v_stu_b, 'authenticated');
  SELECT COUNT(*) INTO v_cnt FROM public.queue_tokens WHERE id = v_tok_a;
  PERFORM pg_temp.assert_true(v_cnt = 0, 'Test 4: Student B can read Student A token via RLS');
  v_res := public.cancel_my_token(v_tok_a);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = false AND v_res->>'code' = 'UNAUTHORIZED', 'Test 4: Student B cancelled Student A token');

  v_res := public.join_queue('library', NULL, NULL);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true, 'Test 4: Student B join');
  v_tok_b := (v_res->'data'->'token'->>'id')::uuid;

  -- 5. Staff service-assignment restrictions
  PERFORM pg_temp.set_auth_user(v_staff_lib, 'authenticated');
  v_res := public.call_next_token(v_adm_id);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = false AND v_res->>'code' = 'FORBIDDEN_SERVICE', 'Test 5: Library staff called Admin Block');

  -- 7 & 8. Single-counter occupancy & serialized Call Next
  v_res := public.call_next_token(v_lib_id);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true AND (v_res->'data'->'token'->>'id')::uuid = v_tok_a, 'Test 7: did not call Student A');
  v_res := public.call_next_token(v_lib_id);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = false AND v_res->>'code' = 'COUNTER_OCCUPIED', 'Test 7/8: second call_next allowed while occupied');

  -- 9. Atomic Complete & Call Next + Complete idempotency
  v_res := public.complete_and_call_next(v_tok_a);
  PERFORM pg_temp.assert_true(
    (v_res->>'ok')::boolean = true
    AND (v_res->'data'->'completed_token'->>'id')::uuid = v_tok_a
    AND (v_res->'data'->'next_token'->>'id')::uuid = v_tok_b,
    'Test 9: complete_and_call_next'
  );

  v_res := public.complete_token(v_tok_a);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true AND (v_res->'data'->>'already_completed')::boolean = true, 'Test 9: complete idempotency');

  -- 10. Cancel vs Call Next
  PERFORM pg_temp.set_auth_user(v_stu_b, 'authenticated');
  v_res := public.cancel_my_token(v_tok_b);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = false AND v_res->>'code' = 'INVALID_STATE_TRANSITION', 'Test 10: student cancelled called token');

  PERFORM pg_temp.set_auth_user(v_staff_lib, 'authenticated');
  v_res := public.complete_token(v_tok_b);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true, 'Test 10: complete tok_b');

  -- 11. Recovery capacity restrictions
  v_res := public.update_service_config(v_lib_id, 1, 180, 3, 5, 900, 120);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true, 'Test 11: set max_capacity=1');

  PERFORM pg_temp.set_auth_user(v_stu_a, 'authenticated');
  v_res := public.join_queue('library', NULL, NULL);
  v_tok_a := (v_res->'data'->'token'->>'id')::uuid;

  PERFORM pg_temp.set_auth_user(v_staff_lib, 'authenticated');
  PERFORM public.call_next_token(v_lib_id);
  v_res := public.mark_missed(v_tok_a);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true, 'Test 11: mark_missed');

  PERFORM pg_temp.set_auth_user(v_stu_b, 'authenticated');
  v_res := public.join_queue('library', NULL, NULL);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = false AND v_res->>'code' = 'SERVICE_FULL', 'Test 11: join bypassed reserved missed capacity');

  PERFORM pg_temp.set_auth_user(v_staff_lib, 'authenticated');
  v_res := public.reenter_missed_token(v_tok_a);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true, 'Test 11: first recovery');

  PERFORM public.call_next_token(v_lib_id);
  v_res := public.mark_missed(v_tok_a);
  PERFORM pg_temp.assert_true(
    jsonb_typeof(v_res->'data'->'token'->'recovery_expires_at') = 'null'
    AND (v_res->'data'->'token'->>'recovery_expires_at') IS NULL,
    'Test 11: second miss allowed recovery'
  );

  -- 12. Pause, drain, and non-draining closure behaviour
  v_res := public.update_service_config(v_lib_id, 50, 180, 3, 5, 900, 120);
  PERFORM pg_temp.set_auth_user(v_stu_b, 'authenticated');
  v_res := public.join_queue('library', NULL, NULL);
  v_tok_b := (v_res->'data'->'token'->>'id')::uuid;

  PERFORM pg_temp.set_auth_user(v_staff_lib, 'authenticated');
  v_res := public.pause_service(v_lib_id, 'Short break');
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true, 'Test 12: pause');
  v_res := public.call_next_token(v_lib_id);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true, 'Test 12: paused queue blocked serving existing token');
  PERFORM public.complete_token(v_tok_b);

  PERFORM public.open_service(v_lib_id);
  PERFORM pg_temp.set_auth_user(v_stu_a, 'authenticated');
  v_res := public.join_queue('library', NULL, NULL);
  v_tok_a := (v_res->'data'->'token'->>'id')::uuid;
  PERFORM pg_temp.set_auth_user(v_stu_b, 'authenticated');
  v_res := public.join_queue('library', NULL, NULL);
  v_tok_b := (v_res->'data'->'token'->>'id')::uuid;

  PERFORM pg_temp.set_auth_user(v_staff_lib, 'authenticated');
  PERFORM public.call_next_token(v_lib_id); -- tok_a is called; tok_b is waiting
  v_res := public.close_service(v_lib_id, 'cancel_remaining', 'End of day');
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true AND (v_res->'data'->>'cancelled_count')::int = 1, 'Test 12: cancel_remaining count');

  -- Already-called tok_a finishes via complete_and_call_next without calling another (JSON null check)
  v_res := public.complete_and_call_next(v_tok_a);
  PERFORM pg_temp.assert_true(
    (v_res->>'ok')::boolean = true
    AND jsonb_typeof(v_res->'data'->'next_token') = 'null'
    AND (v_res->'data'->>'next_token') IS NULL,
    'Test 12: non-drain close called next token'
  );

  -- 13. Token numbering above 999 (reopen Library properly as staff before seeding counter=999)
  PERFORM pg_temp.set_auth_user(v_staff_lib, 'authenticated');
  v_res := public.open_service(v_lib_id);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true, 'Test 13: reopen Library failed');

  RESET ROLE;
  INSERT INTO public.service_counters (service_id, service_date, last_seq)
  VALUES (v_lib_id, (now() AT TIME ZONE 'Asia/Kolkata')::date, 999)
  ON CONFLICT (service_id, service_date) DO UPDATE SET last_seq = 999;

  PERFORM pg_temp.set_auth_user(v_stu_a, 'authenticated');
  v_res := public.join_queue('library', NULL, NULL);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true, 'Test 13: join after reopening Library failed: ' || v_res::text);
  PERFORM pg_temp.assert_true((v_res->'data'->'token'->>'token_code') = 'LIB-1000', 'Test 13: expected LIB-1000, got ' || COALESCE(v_res->'data'->'token'->>'token_code', 'NULL'));

  -- 14. Cross-midnight ordering & event-timestamp metrics
  RESET ROLE;
  INSERT INTO public.queue_tokens (
    service_id, student_id, created_by, is_walk_in, service_date, sequence_no, token_code, state, is_demo
  ) VALUES (
    v_lib_id, NULL, v_staff_lib, true, ((now() AT TIME ZONE 'Asia/Kolkata')::date - 1), 5, 'LIB-005', 'waiting', true
  ) RETURNING id INTO v_tok_w;

  PERFORM pg_temp.set_auth_user(v_staff_lib, 'authenticated');
  v_res := public.call_next_token(v_lib_id);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true AND (v_res->'data'->'token'->>'id')::uuid = v_tok_w, 'Test 14: yesterday token not called before today LIB-1000');
  PERFORM public.complete_token(v_tok_w);

  v_res := public.get_staff_service_metrics(v_lib_id);
  PERFORM pg_temp.assert_true((v_res->'data'->0->>'completed_today')::int >= 4, 'Test 14: completed_today did not include event from today');

  -- 15. Canteen QR disablement, replacement, freshness & anti-extension (open Canteen inside rolled-back test)
  PERFORM pg_temp.set_auth_user(v_staff_can, 'authenticated');
  v_res := public.open_service(v_can_id);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true, 'Test 15: open canteen failed: ' || v_res::text);

  v_res := public.generate_or_replace_canteen_qr(v_can_id);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true, 'Test 15: generate_or_replace_canteen_qr failed');
  v_poster_1 := v_res->'data'->'poster'->>'poster_token';

  PERFORM pg_temp.set_auth_user(v_stu_a, 'authenticated');
  v_res := public.join_queue('canteen', NULL, 'ORD-901');
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true, 'Test 15: canteen join failed: ' || v_res::text);
  v_tok_a := (v_res->'data'->'token'->>'id')::uuid;

  v_res := public.verify_canteen_checkin(v_tok_a, v_poster_1);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true AND (v_res->'data'->>'already_fresh')::boolean = false, 'Test 15: first check-in');
  v_res := public.verify_canteen_checkin(v_tok_a, v_poster_1);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = true AND (v_res->'data'->>'already_fresh')::boolean = true, 'Test 15: repeat scan did not return already_fresh');

  PERFORM pg_temp.set_auth_user(v_staff_can, 'authenticated');
  v_res := public.generate_or_replace_canteen_qr(v_can_id);
  v_poster_2 := v_res->'data'->'poster'->>'poster_token';
  PERFORM pg_temp.assert_true(v_poster_1 <> v_poster_2, 'Test 15: poster token did not change');

  PERFORM pg_temp.set_auth_user(v_stu_b, 'authenticated');
  v_res := public.join_queue('canteen', NULL, NULL);
  v_tok_b := (v_res->'data'->'token'->>'id')::uuid;
  v_res := public.verify_canteen_checkin(v_tok_b, v_poster_1);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = false AND v_res->>'code' = 'QR_DISABLED_OR_REVOKED', 'Test 15: revoked poster accepted');

  PERFORM pg_temp.set_auth_user(v_staff_can, 'authenticated');
  PERFORM public.disable_canteen_qr(v_can_id);
  PERFORM pg_temp.set_auth_user(v_stu_b, 'authenticated');
  v_res := public.verify_canteen_checkin(v_tok_b, v_poster_2);
  PERFORM pg_temp.assert_true((v_res->>'ok')::boolean = false AND v_res->>'code' = 'QR_DISABLED_OR_REVOKED', 'Test 15: disabled poster accepted');

  RAISE NOTICE 'ALL 15 QUEUELESS INTEGRATION ASSERTIONS PASSED';
END
$$;

ROLLBACK;
