# Decisions Log

| ID | Decision | Status | Summary |
| :-: | :--- | :--- | :--- |
| D-01 | Repository Root | Approved | Clone `aryanjiicodes/queueless` inside `C:\Users\aryan\queueless`; never touch parent `C:\Users\aryan\.git`. |
| D-02 | Campus Timezone | Approved | Pin `service_date` rollover and daily metric date boundaries to `(now() AT TIME ZONE 'Asia/Kolkata')::date`. |
| D-03 | Walk-In Identity | Approved | Anonymous labels (`Walk-in`) and token numbers only; `student_id` nullable; zero PII. |
| D-04 | Single Counter MVP | Approved | Fixed `active_counters = 1` per service; enforced by `uq_one_called_per_service`. |
| D-05 | Five-State Lifecycle | Approved | `waiting`, `called`, `completed`, `cancelled`, `missed` with `reentry_count` & `recovery_expires_at`. |
| D-06 | Fixed Printable QR | Approved | Replaced rotating 60s QR + numeric code with fixed printable counter poster QR (`canteen_qr_posters`) encoding a stable HTTPS origin + revocable `poster_token`. |
| D-07 | Optional Receipt Ref | Approved | Canteen-only optional `order_receipt_ref` (`<= 32` chars); unverified visual reference only; staff confirm handover before completion. |
| D-08 | Anti-Extension Check-In | Approved | Re-scanning an active QR poster while `checkin_expires_at > now()` is idempotent and does not extend freshness. |
| D-09 | Drain Mode & Closure | Approved | Closing with `drain` blocks new joins/walk-ins while allowing existing tokens to serve/check-in/recover; `cancel_remaining` cancels waiting tokens, invalidates recoverable missed tokens, and lets any already-`called` token finish without calling another. |
| D-10 | Duration vs. Wait | Approved | ETA uses median actual `service_duration_seconds` (`completed_at - called_at`, after `>= 5` samples); dashboard reports student `wait_seconds` (`called_at - created_at`) and event-timestamped `completed_today` / `missed_events_today`. |
| D-11 | Demo Auth | Approved | Synthetic `is_demo = true` Supabase email/password accounts; no hardcoded passwords in production source code. |
| D-12 | Recovery Capacity Policy | Approved | Actively recoverable `missed` tokens (`reentry_count = 0 AND recovery_expires_at > now()`) reserve capacity against `max_capacity` across `join_queue`, `add_walk_in`, and all recovery paths (`reenter_missed_token`, `verify_canteen_checkin`, `staff_mark_checked_in`). |
| D-13 | RLS-Safe Realtime Sync | Approved | Mutating RPCs increment `services.queue_version` so student clients receive Realtime invalidation signals and re-fetch aggregate overview/status even when other students' `queue_tokens` rows are hidden by RLS. |
