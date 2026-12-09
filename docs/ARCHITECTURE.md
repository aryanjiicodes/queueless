# Queueless — Technical Architecture

## 1. Overview
Single React + Vite + TypeScript + Tailwind CSS SPA hosted on Vercel, backed by Supabase Auth, PostgreSQL (`SECURITY DEFINER` RPCs + RLS), and Supabase Realtime.

```text
Browser SPA (Student & Staff Portals)
  ├── Authenticated Reads (RLS-scoped) ────► Supabase PostgREST
  ├── All Writes & Aggregates ─────────────► PostgreSQL SECURITY DEFINER RPCs
  └── Live Notifications ──────────────────► Supabase Realtime (+ focus/reconnect + bounded poll)
```

## 2. Database Schema (`supabase/migrations/`)
- `0001_core_schema.sql`: `profiles`, `services`, `staff_service_assignments`, `service_counters`, `queue_tokens`, `canteen_qr_posters`, `queue_events`.
- `0002_rls_policies.sql`: Direct `INSERT/UPDATE/DELETE` revoked from `anon`/`authenticated`; strict `SELECT` RLS policies.
- `0003_queue_rpcs.sql`: Core atomic queue RPCs (`get_student_queue_overview`, `get_my_token_status`, `join_queue`, `add_walk_in`, `call_next_token`, `complete_token`, `complete_and_call_next`, `mark_missed`, `mark_missed_and_call_next`, `reenter_missed_token`, `cancel_my_token`, `cancel_token_by_staff`, `open_service`, `pause_service`, `close_service`, `update_service_config`, `get_staff_service_metrics`).
- `0004_canteen_qr.sql`: Separate Canteen QR & arrival RPCs (`get_active_canteen_qr`, `generate_or_replace_canteen_qr`, `disable_canteen_qr`, `verify_canteen_checkin`, `staff_mark_checked_in`).

## 3. Critical Invariants & Concurrency Controls
1. **One `called` token per service:** Enforced by `uq_one_called_per_service` (`UNIQUE (service_id) WHERE state = 'called'`) and `FOR UPDATE` serialization.
2. **One active token per student per service:** Enforced by `uq_active_token_per_student_service` (`WHERE student_id IS NOT NULL AND state IN ('waiting', 'called')`) plus advisory transaction lock and recoverable-missed checks in `join_queue`.
3. **One active QR poster for Canteen:** Enforced by `uq_one_active_qr_poster_per_service` (`WHERE status = 'active'`).
4. **Deadlock-free locking order:** Every mutating RPC locks `public.services` (`FOR UPDATE`) first, then `public.queue_tokens` (`FOR UPDATE`) and `public.service_counters`.
5. **Cross-midnight ordering:** `service_date` uses `Asia/Kolkata`. Active queues order by `(service_date ASC, sequence_no ASC)` so undrained prior-day tokens remain ahead of today's `#001`.
6. **Drain mode (`status = 'closed' AND drain_mode = true`):** Blocks new joins/walk-ins while permitting existing `waiting` and recoverable `missed` tokens to check in, recover within window, and be called/completed.
7. **Idempotency & anti-extension:** `complete_token` is idempotent without duplicating `queue_events`. `verify_canteen_checkin` never extends `checkin_expires_at` if already fresh (`checkin_expires_at > now()`).
8. **Hardened `SECURITY DEFINER`:** All RPCs specify `SET search_path = pg_catalog, public`, schema-qualify all references, revoke `PUBLIC` execute, and grant `EXECUTE` only to `authenticated`.
9. **Service-level audit events:** `queue_events.token_id` is nullable for `service_opened`, `service_paused`, `service_closed`, `qr_poster_replaced`, and `qr_poster_disabled`, with a `CHECK` constraint requiring `token_id IS NOT NULL` for token events.
10. **Service duration vs. wait time:** `queue_events` stores `service_duration_seconds` (`completed_at - called_at`) for ETA calculation separately from `wait_seconds` (`called_at - created_at`) for staff analytics.
