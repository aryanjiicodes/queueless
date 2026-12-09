# Queueless Database Tests

## 1. Single-Transaction SQL Integration Suite (`queue_integration_tests.sql`)
Covers all 15 functional, RLS, permission, closure, capacity, numbering (`> 999`), cross-midnight, and Canteen QR invariants inside a single rolled-back transaction (`BEGIN; ... ROLLBACK;`).
- **Run in Supabase SQL Editor** or via `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/queue_integration_tests.sql` after applying migrations `0001`–`0004` and `seed.sql`.

## 2. Genuine Two-Session Concurrency Test (`concurrency_two_session.ps1`)
Tests real PostgreSQL lock contention across two concurrent sessions (`psql` background jobs):
1. Simultaneous `join_queue` by the same student
2. Simultaneous `call_next_token` by two staff sessions
3. `cancel_my_token` vs. `call_next_token` race

Run against a **disposable** PostgreSQL/Supabase instance:
```powershell
$env:DATABASE_URL="postgresql://postgres:<password>@<host>:5432/postgres"
pwsh ./supabase/tests/concurrency_two_session.ps1
```
