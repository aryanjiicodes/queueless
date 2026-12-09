# Phased Implementation Checklist

## Slice 0 — Foundation & Design Extraction (Current)
- [x] Verify & clone private `aryanjiicodes/queueless` repository into `C:\Users\aryan\queueless`
- [x] Preserve Concept B HTML design references under `design-references/`
- [x] Scaffold React + Vite + TypeScript + Tailwind CSS + React Router + Supabase client
- [x] Extract Concept B design tokens into `tailwind.config.ts` & `src/index.css`
- [x] Author `README.md`, `AGENTS.md`, `DESIGN.md`, `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/TASKS.md`
- [x] Author versioned SQL migrations (`0001`–`0004`) and `supabase/seed.sql`
- [ ] Apply migrations to Supabase project (requires user approval & project credentials)

## Slice 1 — Library End-to-End Vertical Slice
- [ ] Build shared Concept B UI primitives (`StatusPill`, `TwoPartTicketCard`, `ServiceCard`, `ActionButton`, `ConfirmModal`, `BottomSheet`, `ProfileMenu`)
- [ ] Build `LoginPage`, `StudentHomePage` (Library active), `MyTokenPage`, `StaffDashboardPage` (minimal), `QueueManagerPage` (Standard Library: `CounterFree`, `CurrentlyCalled`, `Call next`, `Complete`, `Complete & call next`)
- [ ] Wire Realtime + focus/reconnect + bounded polling
- [ ] Two-browser verification & early Vercel HTTPS preview

## Slice 2 — All 4 Services & Operational Controls
- [ ] Enable `Academic Block`, `Admin Block`, and `Canteen` (queue controls)
- [ ] Add `WalkInModal`, `No-show & call next`, `reenter_missed_token`, per-row `Cancel`, `Pause/Resume`, `CloseQueueModal` (`drain` vs `cancel_remaining`), `ServiceSettingsDrawer`, multi-service `TokenSwitcher`, median ETA ranges
- [ ] Execute concurrency & race checks

## Slice 3 — Smart Canteen Fixed Printable QR & Arrival Lanes
- [ ] Build `CanteenQrPage` (real QR generation via `qrcode.react`, `Copy link`, `Download QR`, `Print A5 poster`, `Disable`, `Replace/Revoke`)
- [ ] Wire `?checkin=<poster_token>` deep link + safe post-login redirect on `LoginPage` / `MyTokenPage`
- [ ] Enable `On Site` / `On the Way` lanes, `Mark arrived` staff fallback, `order_receipt_ref`, 15-min freshness, and 2-min one-time recovery

## Slice 4 — Dashboard Metrics, Polish & Final QA
- [ ] Wire event-derived KPIs (`Waiting`, `Completed today`, `Median actual wait`, `Missed turns`)
- [ ] Execute full acceptance test suite across mobile and desktop viewports
