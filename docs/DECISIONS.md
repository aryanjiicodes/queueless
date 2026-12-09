# Decisions Log

| ID | Decision | Status | Summary |
| :-: | :--- | :--- | :--- |
| D-01 | Repository Root | Approved | Clone `aryanjiicodes/queueless` inside `C:\Users\aryan\queueless`; never touch parent `C:\Users\aryan\.git`. |
| D-02 | Campus Timezone | Approved | Pin `service_date` rollover to `(now() AT TIME ZONE 'Asia/Kolkata')::date`. |
| D-03 | Walk-In Identity | Approved | Anonymous labels (`Walk-in`) and token numbers only; `student_id` nullable; zero PII. |
| D-04 | Single Counter MVP | Approved | Fixed `active_counters = 1` per service; enforced by `uq_one_called_per_service`. |
| D-05 | Five-State Lifecycle | Approved | `waiting`, `called`, `completed`, `cancelled`, `missed` with `reentry_count` & `recovery_expires_at`. |
| D-06 | Fixed Printable QR | Approved | Replaced rotating 60s QR + numeric code with fixed printable counter poster QR (`canteen_qr_posters`) encoding deployed HTTPS URL + revocable `poster_token`. |
| D-07 | Optional Receipt Ref | Approved | Canteen-only optional `order_receipt_ref` (`<= 32` chars); unverified visual reference only; staff confirm handover before completion. |
| D-08 | Anti-Extension Check-In | Approved | Re-scanning an active QR poster while `checkin_expires_at > now()` is idempotent and does not extend freshness. |
| D-09 | Drain Mode | Approved | Closing with `drain` blocks new joins/walk-ins while allowing existing tokens to check in, recover, and complete. |
| D-10 | Duration vs. Wait | Approved | ETA uses median actual `service_duration_seconds` (`completed_at - called_at`, after `>= 5` samples); dashboard reports student `wait_seconds` (`called_at - created_at`). |
| D-11 | Demo Auth | Approved | Synthetic `is_demo = true` Supabase email/password accounts; no hardcoded passwords in production source code. |
