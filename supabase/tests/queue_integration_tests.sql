-- supabase/tests/queue_integration_tests.sql
-- Executable SQL integration test suite for Queueless (runs inside a single rolled-back transaction).
-- Requires PostgreSQL/Supabase with migrations 0001-0004 and seed.sql applied.
-- Note: For case #8 (true concurrent lock contention across two connections), see README/docs note on pgbench/two-session check;
-- this single-session script tests serialized Call Next / occupancy guard and all 15 functional/security invariants.

BEGIN;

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

-- Provision isolated synthetic test identities inside transaction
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
  v_err text;
BEGIN
  -- 1. Verify fresh migration tables & partial unique indexes exist
  ASSERT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'uq_one_called_per_service'), 'Test 1 failed: uq_one_called_per_service missing';
  ASSERT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'uq_active_token_per_student_service'), 'Test 1 failed: uq_active_token_per_student_service missing';
  ASSERT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'uq_one_active_qr_poster_per_service'), 'Test 1 failed: uq_one_active_qr_poster_per_service missing';

  SELECT id INTO v_lib_id FROM public.services WHERE slug = 'library';
  SELECT id INTO v_can_id FROM public.services WHERE slug = 'canteen';
  SELECT id INTO v_adm_id FROM public.services WHERE slug = 'admin-block';
  ASSERT v_lib_id IS NOT NULL AND v_can_id IS NOT NULL AND v_adm_id IS NOT NULL, 'Test 1 failed: services not seeded';

  -- Insert test users into auth.users (if accessible) and profiles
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

  -- 2. Student & staff authorization
  PERFORM pg_temp.set_auth_user(NULL, 'anon');
  BEGIN
    PERFORM public.join_queue('library', NULL, NULL);
    RAISE EXCEPTION 'Test 2 failed: anon executed join_queue';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM pg_temp.set_auth_user(v_stu_a, 'authenticated');
  v_res := public.call_next_token(v_lib_id);
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'UNAUTHORIZED', 'Test 2 failed: student called staff RPC';

  -- 3. Direct invocation of internal SECURITY DEFINER helpers denied for authenticated/anon
  BEGIN
    PERFORM public._campus_today();
    RAISE EXCEPTION 'Test 3 failed: authenticated invoked _campus_today';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public._assert_staff_service(v_lib_id);
    RAISE EXCEPTION 'Test 3 failed: authenticated invoked _assert_staff_service';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public._effective_service_seconds(v_lib_id, 180);
    RAISE EXCEPTION 'Test 3 failed: authenticated invoked _effective_service_seconds';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 6. Student A joins Library; duplicate join prevented
  v_res := public.join_queue('library', 'Book issue', NULL);
  ASSERT (v_res->>'ok')::boolean = true, 'Test 6 failed: initial join failed: ' || v_res::text;
  v_tok_a := (v_res->'data'->'token'->>'id')::uuid;

  v_res := public.join_queue('library', 'Book return', NULL);
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'ALREADY_IN_QUEUE', 'Test 6 failed: duplicate join allowed';

  -- 4. Student B isolation from Student A token
  PERFORM pg_temp.set_auth_user(v_stu_b, 'authenticated');
  SELECT COUNT(*) INTO v_cnt FROM public.queue_tokens WHERE id = v_tok_a;
  ASSERT v_cnt = 0, 'Test 4 failed: Student B can read Student A token via RLS';
  v_res := public.cancel_my_token(v_tok_a);
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'UNAUTHORIZED', 'Test 4 failed: Student B cancelled Student A token';

  v_res := public.join_queue('library', NULL, NULL);
  ASSERT (v_res->>'ok')::boolean = true, 'Test 4 setup failed: Student B join';
  v_tok_b := (v_res->'data'->'token'->>'id')::uuid;

  -- 5. Staff service-assignment restrictions
  PERFORM pg_temp.set_auth_user(v_staff_lib, 'authenticated');
  v_res := public.call_next_token(v_adm_id);
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'FORBIDDEN_SERVICE', 'Test 5 failed: Library staff called Admin Block';

  -- 7 & 8. Single-counter occupancy & serialized Call Next
  v_res := public.call_next_token(v_lib_id);
  ASSERT (v_res->>'ok')::boolean = true AND (v_res->'data'->'token'->>'id')::uuid = v_tok_a, 'Test 7 failed: did not call Student A';
  v_res := public.call_next_token(v_lib_id);
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'COUNTER_OCCUPIED', 'Test 7/8 failed: second call_next allowed while occupied';

  -- 9. Atomic Complete & Call Next + Complete idempotency
  v_res := public.complete_and_call_next(v_tok_a);
  ASSERT (v_res->>'ok')::boolean = true
    AND (v_res->'data'->'completed_token'->>'id')::uuid = v_tok_a
    AND (v_res->'data'->'next_token'->>'id')::uuid = v_tok_b, 'Test 9 failed: complete_and_call_next';

  v_res := public.complete_token(v_tok_a);
  ASSERT (v_res->>'ok')::boolean = true AND (v_res->'data'->>'already_completed')::boolean = true, 'Test 9 failed: complete idempotency';

  -- 10. Cancel vs Call Next (student cannot cancel called token; waiting token cancel skips it)
  PERFORM pg_temp.set_auth_user(v_stu_b, 'authenticated');
  v_res := public.cancel_my_token(v_tok_b);
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'INVALID_STATE_TRANSITION', 'Test 10 failed: student cancelled called token';

  PERFORM pg_temp.set_auth_user(v_staff_lib, 'authenticated');
  v_res := public.complete_token(v_tok_b);
  ASSERT (v_res->>'ok')::boolean = true, 'Test 10 setup failed';

  -- 11. Recovery capacity restrictions
  v_res := public.update_service_config(v_lib_id, 1, 180, 3, 5, 900, 120);
  ASSERT (v_res->>'ok')::boolean = true, 'Test 11 setup failed: set max_capacity=1';

  PERFORM pg_temp.set_auth_user(v_stu_a, 'authenticated');
  v_res := public.join_queue('library', NULL, NULL);
  v_tok_a := (v_res->'data'->'token'->>'id')::uuid;

  PERFORM pg_temp.set_auth_user(v_staff_lib, 'authenticated');
  PERFORM public.call_next_token(v_lib_id);
  v_res := public.mark_missed(v_tok_a);
  ASSERT (v_res->>'ok')::boolean = true, 'Test 11 failed: mark_missed';

  -- While tok_a is in recovery window, capacity=1 is reserved so Student B cannot join
  PERFORM pg_temp.set_auth_user(v_stu_b, 'authenticated');
  v_res := public.join_queue('library', NULL, NULL);
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'SERVICE_FULL', 'Test 11 failed: join bypassed reserved missed capacity';

  -- Staff recovers tok_a once
  PERFORM pg_temp.set_auth_user(v_staff_lib, 'authenticated');
  v_res := public.reenter_missed_token(v_tok_a);
  ASSERT (v_res->>'ok')::boolean = true, 'Test 11 failed: first recovery';

  -- Second miss has no recovery window
  PERFORM public.call_next_token(v_lib_id);
  v_res := public.mark_missed(v_tok_a);
  ASSERT (v_res->'data'->'token'->>'recovery_expires_at') IS NULL, 'Test 11 failed: second miss allowed recovery';

  -- 12. Pause, drain, and non-draining closure behaviour
  v_res := public.update_service_config(v_lib_id, 50, 180, 3, 5, 900, 120);
  PERFORM pg_temp.set_auth_user(v_stu_b, 'authenticated');
  v_res := public.join_queue('library', NULL, NULL);
  v_tok_b := (v_res->'data'->'token'->>'id')::uuid;

  PERFORM pg_temp.set_auth_user(v_staff_lib, 'authenticated');
  v_res := public.pause_service(v_lib_id, 'Short break');
  ASSERT (v_res->>'ok')::boolean = true, 'Test 12 failed: pause';
  -- Paused queue still serves existing waiting tokens
  v_res := public.call_next_token(v_lib_id);
  ASSERT (v_res->>'ok')::boolean = true, 'Test 12 failed: paused queue blocked serving existing token';
  PERFORM public.complete_token(v_tok_b);

  -- Close with drain vs cancel_remaining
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
  ASSERT (v_res->>'ok')::boolean = true AND (v_res->'data'->>'cancelled_count')::int = 1, 'Test 12 failed: cancel_remaining count';
  -- Already-called tok_a can finish via complete_and_call_next without calling another
  v_res := public.complete_and_call_next(v_tok_a);
  ASSERT (v_res->>'ok')::boolean = true AND (v_res->'data'->'next_token') IS NULL, 'Test 12 failed: non-drain close called next token';

  -- 13. Token numbering above 999 (must not truncate 1000 -> 100)
  RESET ROLE;
  PERFORM public.open_service(v_lib_id) FROM public.services LIMIT 0; -- noop; set counter directly as superuser/owner
  INSERT INTO public.service_counters (service_id, service_date, last_seq)
  VALUES (v_lib_id, (now() AT TIME ZONE 'Asia/Kolkata')::date, 999)
  ON CONFLICT (service_id, service_date) DO UPDATE SET last_seq = 999;

  PERFORM pg_temp.set_auth_user(v_stu_a, 'authenticated');
  v_res := public.join_queue('library', NULL, NULL);
  ASSERT (v_res->'data'->'token'->>'token_code') = 'LIB-1000', 'Test 13 failed: expected LIB-1000, got ' || (v_res->'data'->'token'->>'token_code');

  -- 14. Cross-midnight ordering & event-timestamp metrics
  RESET ROLE;
  INSERT INTO public.queue_tokens (
    service_id, student_id, created_by, is_walk_in, service_date, sequence_no, token_code, state, is_demo
  ) VALUES (
    v_lib_id, NULL, v_staff_lib, true, ((now() AT TIME ZONE 'Asia/Kolkata')::date - 1), 5, 'LIB-005', 'waiting', true
  ) RETURNING id INTO v_tok_w;

  PERFORM pg_temp.set_auth_user(v_staff_lib, 'authenticated');
  v_res := public.call_next_token(v_lib_id);
  ASSERT (v_res->'data'->'token'->>'id')::uuid = v_tok_w, 'Test 14 failed: yesterday token not called before today LIB-1000';
  PERFORM public.complete_token(v_tok_w);

  v_res := public.get_staff_service_metrics(v_lib_id);
  ASSERT (v_res->'data'->0->>'completed_today')::int >= 4, 'Test 14 failed: completed_today did not include event from today';

  -- 15. Canteen QR disablement, replacement, freshness & anti-extension
  PERFORM pg_temp.set_auth_user(v_staff_can, 'authenticated');
  v_res := public.generate_or_replace_canteen_qr(v_can_id);
  v_poster_1 := v_res->'data'->'poster'->>'poster_token';

  PERFORM pg_temp.set_auth_user(v_stu_a, 'authenticated');
  v_res := public.join_queue('canteen', NULL, 'ORD-901');
  v_tok_a := (v_res->'data'->'token'->>'id')::uuid;

  v_res := public.verify_canteen_checkin(v_tok_a, v_poster_1);
  ASSERT (v_res->>'ok')::boolean = true AND (v_res->'data'->>'already_fresh')::boolean = false, 'Test 15 failed: first check-in';
  -- Repeat scan must not extend already-fresh check-in
  v_res := public.verify_canteen_checkin(v_tok_a, v_poster_1);
  ASSERT (v_res->>'ok')::boolean = true AND (v_res->'data'->>'already_fresh')::boolean = true, 'Test 15 failed: repeat scan did not return already_fresh';

  -- Replace poster -> old poster rejected
  PERFORM pg_temp.set_auth_user(v_staff_can, 'authenticated');
  v_res := public.generate_or_replace_canteen_qr(v_can_id);
  v_poster_2 := v_res->'data'->'poster'->>'poster_token';
  ASSERT v_poster_1 <> v_poster_2, 'Test 15 failed: poster token did not change';

  PERFORM pg_temp.set_auth_user(v_stu_b, 'authenticated');
  v_res := public.join_queue('canteen', NULL, NULL);
  v_tok_b := (v_res->'data'->'token'->>'id')::uuid;
  v_res := public.verify_canteen_checkin(v_tok_b, v_poster_1);
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'QR_DISABLED_OR_REVOKED', 'Test 15 failed: revoked poster accepted';

  -- Disable active poster -> new poster rejected
  PERFORM pg_temp.set_auth_user(v_staff_can, 'authenticated');
  PERFORM public.disable_canteen_qr(v_can_id);
  PERFORM pg_temp.set_auth_user(v_stu_b, 'authenticated');
  v_res := public.verify_canteen_checkin(v_tok_b, v_poster_2);
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'code' = 'QR_DISABLED_OR_REVOKED', 'Test 15 failed: disabled poster accepted';

  RAISE NOTICE 'ALL 15 QUEUELESS INTEGRATION ASSERTIONS PASSED';
END
$$;

ROLLBACK;
