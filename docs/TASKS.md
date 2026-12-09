# Phased Implementation Checklist

## Slice 0 — Foundation & Design Extraction
- [x] Verify & clone private `aryanjiicodes/queueless` repository into `C:\Users\aryan\queueless`
- [x] Preserve Concept B HTML design references under `design-references/`
- [x] Scaffold React + Vite + TypeScript + Tailwind CSS + React Router + Supabase client
- [x] Extract Concept B design tokens into `tailwind.config.ts` & `src/index.css`
- [x] Author `README.md`, `AGENTS.md`, `DESIGN.md`, `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/TASKS.md`
- [x] Author versioned SQL migrations (`0001`–`0004`) and `supabase/seed.sql`
- [x] Apply Phase A SQL compatibility, permission, closure, capacity, numbering (`>999`), and metric fixes
- [x] Author 15-case SQL integration test suite (`supabase/tests/queue_integration_tests.sql`)

## Slice 1 — Library End-to-End Vertical Slice (Implemented — Pending Live DB Execution)
- [x] Build shared Concept B UI primitives (`StudentShell`, `StaffShell`, `ProfileMenu`, `StatusPill`, `TwoPartTicketCard`, `ServiceCard`, `InsetMetricBox`, `ActionButton`, `ConfirmModal`, `BottomSheet`, `EmptyState`, `ErrorAlert`, `SkeletonCard`)
- [x] Build Supabase Auth (`AuthContext`, `ProtectedRoute`, `LoginPage` with safe redirects and missing-profile handling)
- [x] Build Student Portal (`StudentHomePage` with Library active & other 3 services unavailable, `JoinQueue` bottom sheet, `MyTokenPage` with live position, ETA range, `called`/`completed`/`cancelled` states, and `waiting` cancel)
- [x] Build Staff Portal (`StaffDashboardPage`, Library `QueueManagerPage` with `CounterFree`, `Call next`, `CurrentlyCalled`, `Complete`, `Complete & call next`, exact waiting list)
- [x] Wire Supabase Realtime (`services.queue_version` + `queue_tokens`), authoritative RPC refetch, focus/reconnect sync, bounded polling fallback, offline states, and loading locks
- [ ] Apply SQL migrations (`0001`–`0004` + `seed.sql`) & execute `supabase/tests/queue_integration_tests.sql` against disposable PostgreSQL / Supabase (requires user approval & DB credentials)
- [ ] Verify two-browser live Library flow (`join -> call -> complete`) against live Supabase

## Slice 2 — All 4 Services & Operational Controls
- [ ] Enable `Academic Block`, `Admin Block`, and `Canteen` (standard controls)
- [ ] Add `WalkInModal`, `No-show & call next`, `reenter_missed_token`, per-row `Cancel`, `Pause/Resume`, `CloseQueueModal` (`drain` vs `cancel_remaining`), `ServiceSettingsDrawer`, multi-service `TokenSwitcher`

## Slice 3 — Smart Canteen Fixed Printable QR & Arrival Lanes
- [ ] Build `CanteenQrPage` (real QR generation via `qrcode.react`, `Copy link`, `Download QR`, `Print A5 poster`, `Disable`, `Replace/Revoke`)
- [ ] Wire `?checkin=<poster_token>` deep link + safe post-login redirect on `LoginPage` / `MyTokenPage`
- [ ] Enable `On Site` / `On the Way` lanes, `Mark arrived` staff fallback, `order_receipt_ref`, 15-min freshness, and 2-min one-time recovery

## Slice 4 — Dashboard Metrics, Polish & Final QA
- [ ] Full cross-service acceptance tests and mobile/desktop QA
