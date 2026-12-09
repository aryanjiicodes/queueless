# Queueless — Product Requirements Document (v0.2 Final MVP Baseline)

## 1. Purpose & Scope
Queueless is a mobile-first campus virtual queue application with a responsive staff operations portal. It reduces physical crowding and wait uncertainty across four campus services:

| Service | Example Optional Reasons | Queue Mode |
| :--- | :--- | :--- |
| **Canteen** | Meal counter pickup, Pre-ordered counter pickup | `arrival_aware` |
| **Library** | Book issue, Book return, Course reserve pickup, Study room key, Enquiries | `standard` |
| **Academic Block** | Course enquiry, Exam documentation, Advisor consultation | `standard` |
| **Admin Block** | Fee enquiry, ID card, Certificates, General administration | `standard` |

Out of scope for MVP: food ordering, payments, menu/cart, inventory, kitchen readiness tracking, continuous GPS, campus Wi-Fi enforcement, Web Push, native apps, and real campus SSO.

## 2. Roles
- **Student:** View aggregate service availability/ETAs, join open queues, optionally provide a service reason (and optional Canteen existing order receipt reference), track live turn updates, cancel own `waiting` token, and self-check-in at Canteen via the printed counter QR link.
- **Staff:** Operate only assigned services (`staff_service_assignments`), add anonymous walk-in tokens, call next, complete, complete & call next, mark no-show & call next, recover eligible missed turns, mark Canteen arrival manually, cancel waiting tokens, pause/resume/close/configure queues, view event-derived metrics, and manage the Canteen printable QR poster.

## 3. Six Primary Screens
1. **Login (`/login`):** Campus email/password sign-in, role routing, and safe internal `redirect` preservation for Canteen QR check-in links.
2. **Student Home (`/student`):** Four service cards with status, aggregate waiting count, approximate ETA range, active token banner, and `JoinQueueSheet`.
3. **My Token (`/student/token`):** Live ticket card covering all server-controlled states (`waiting`, `turn approaching`, `arrival check-in required`, `checked in`, `check-in expired`, `your turn`, `missed + recovery`, `completed`, `cancelled`, `offline/reconnecting`), multi-service switcher when holding `>1` token, and Canteen check-in instructions.
4. **Staff Dashboard (`/staff`):** Event-derived KPIs (`Waiting`, `Completed today`, `Median actual wait`, `Missed turns`), assigned service cards, and Canteen QR shortcut.
5. **Queue Manager (`/staff/queue/:serviceSlug`):** Counter-free / currently-called two-part card, `Call next`, `Complete`, `Complete & call next`, `No-show & call next`, `Add walk-in`, `Pause/Resume`, `Close` (`drain` vs. `cancel_remaining`), `Settings`, individual waiting cancellation, and Canteen `On Site` / `On the Way` lanes + manual `Mark arrived`.
6. **Canteen QR Management (`/staff/qr`):** Fixed printable counter poster QR generator using the real deployed HTTPS origin, revocable poster identifier, `Print poster` (A5 portrait), `Download QR`, `Copy link`, and `Disable or replace QR`.

## 4. Shared Queue Engine & Single-Counter Rules
- **Five Primary Token States:** `waiting`, `called`, `completed`, `cancelled`, `missed`. `completed` and `cancelled` are strictly terminal (completed tickets are never reusable).
- **Single-Counter Occupancy:** One logical counter per service (`active_counters = 1`). At most one `called` token may exist per service at a time.
- **Walk-Ins:** Staff can add students without phones into the same daily sequence using anonymous labels (`Walk-in`) and token numbers only (zero PII).
- **Pause vs. Close:** Pausing stops new joins while serving existing tokens; closing requires an explicit `drain` (stop new joins, keep serving existing tokens) or `cancel_remaining` choice with an optional visible reason.

## 5. Smart Canteen Rules (Updated Final Baseline)
- **Fixed Printable Counter QR:** Placed at the canteen counter encoding `https://<deployed-origin>/student/token?checkin=<poster_token>`. No rotating kiosk timer or numeric fallback code is used.
- **Arrival Signal Limitation:** Scanning the printed QR is a self-reported arrival signal—not proof of physical presence, identity, payment, or order ownership.
- **15-Minute Freshness:** Valid check-in grants eligibility for 15 minutes (`On Site` lane). Re-scanning while already fresh is idempotent and **never extends** the 15-minute window. Expired check-ins move back to `On the Way` until re-scanned after expiry or marked arrived by staff.
- **Non-Blocking Order:** `On Site` eligible tokens are called by original `(service_date, sequence_no)`. Unchecked or expired tokens do not block `On Site` students.
- **Optional External Receipt Reference (`order_receipt_ref`):** Canteen only; unverified user-supplied reference displayed on the student ticket and staff handover card. Staff must visually confirm the collection ticket and actual handover before completing the token.
- **No-Show & Bounded One-Time Recovery:** Marking `missed` frees the counter immediately. A student may recover once (`reentry_count = 0`) within 2 minutes of `missed_at` via a fresh QR check-in or staff recovery, returning to `waiting` with original sequence behind any already-`called` token. Second miss or elapsed window ends priority recovery.

## 6. ETA & Live Updates
- **ETA Ranges:** Computed from **actual service duration** (`completed_at - called_at`) using the median once `>= 5` completed samples exist (otherwise `default_service_seconds`), displayed as an approximate range (`min–max min`).
- **Dashboard Wait Metric:** Reported separately as student waiting time (`called_at - created_at`).
- **Sync:** Supabase Realtime + focus/reconnect resync + bounded polling while visible.
