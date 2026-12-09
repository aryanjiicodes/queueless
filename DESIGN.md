# DESIGN.md — Concept B (Modern Campus Utility)

This document records the extracted visual system from the authoritative HTML design references preserved in `design-references/`. Do not reinterpret or redesign these tokens.

## 1. Color Tokens (`tailwind.config.ts`)

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `primary` | `#174A38` | Forest green brand headers, primary CTAs, active ticket stub |
| `on-primary` | `#FFFFFF` | Text/icons on `primary` |
| `accent` | `#BCE6C9` | Mint ticket border/container, `Your turn` badge, collection stub |
| `on-accent` | `#174A38` | Text/icons on `accent` |
| `primary-tint` | `#E8F3EC` | Soft mint ticket detail panel, active nav item, icon wells |
| `on-primary-tint` | `#174A38` | Text/icons on `primary-tint` |
| `surface` | `#F7F8F4` | Page background canvas |
| `on-surface` | `#18221D` | Primary text |
| `surface-card` | `#FFFFFF` | Cards, modals, sidebars, inputs |
| `surface-container` | `#EFF2EC` | Inset neutral containers, disabled buttons, segmented track |
| `on-surface-muted` | `#5A6860` | Secondary labels and helper text |
| `border-subtle` | `#E2E7E1` | Hairline borders (`1px`) |
| `warning` / `warning-container` / `on-warning-container` | `#AC5E05` / `#FEF3C7` / `#92400E` | Paused, approaching turn, expired check-in, missed recovery |
| `error` / `error-container` / `on-error-container` | `#BA1A1A` / `#FFEDEA` / `#93000A` | Closed, cancelled, offline, destructive confirmation actions |

## 2. Typography & Icons

- **Fonts (Google Fonts in `index.html`):**
  - `Manrope` (`600`, `700`): `display`, `headline`, `title`, `metric`
  - `Inter` (`400`, `500`, `600`): `body`, `label`
  - `Source Code Pro` (`600`): `mono` (`token-mono` for token codes, receipt references, URLs)
- **Tabular numbers:** Use `tabular-nums` on all token numbers, counts, wait ranges, and countdowns.
- **Icons:** `Material Symbols Outlined` (`wght 350, FILL 0`).
- **Brand Mark:** `QueuelessLogo` (`src/components/brand/QueuelessLogo.tsx`) preserves the 3-bar diagonal-staggered SVG queue icon inside a `rounded-sm` container paired with lowercase `queueless.`.

## 3. Spacing, Radii & Motion

- **Radii:** `xs` (`6px`), `sm` (`8px`), `DEFAULT` (`10px`), `md` (`12px`), `lg` (`16px`), `xl` (`20px`), `full` (`9999px`).
- **Spacing:** `gutter-xs` (`4px`), `gutter-sm` (`8px`), `gutter-md` (`12px`), `gutter-lg` (`16px`), `gutter-xl` (`24px`), `page-x` (`20px`), `section-gap` (`20px`).
- **Transitions:** `state-change` (`120ms ease-out`), `sheet-enter` (`240ms cubic-bezier(0.2,0,0,1)`), `sheet-exit` (`160ms cubic-bezier(0.3,0,1,1)`).
- **Touch targets:** Minimum `44px` (`min-h-[44px]`, `w-[44px] h-[44px]`) on all interactive controls.

## 4. Core Component Patterns

- **Two-Part Ticket (`TwoPartTicketCard`):** Forest-green top/left stub (`bg-primary text-on-primary`) separated by a dashed seam (`border-dashed border-accent/40`) from a soft-mint detail panel (`bg-primary-tint` or `bg-accent` when `Your turn`).
- **Utility Service Cards:** `rounded-md bg-surface-card border border-border-subtle` with icon well, status pill (icon/dot + text, never color alone), inset metric row (`bg-surface border border-border-subtle rounded-sm`), and full-width `min-h-[44px]` CTA.
- **Student Bottom Nav:** Fixed bottom 2-tab bar (`Home`, `My Token`) inside mobile-first student layout.
- **Staff Responsive Nav:** `240px` left sidebar (`Overview`, `Live Queues`, `Canteen QR`, profile + `Sign out`) on desktop; compact top bar with 3-tab horizontal grid + profile menu on mobile.

## 5. Design Reference Inventory (`design-references/`)

The uploaded archive (`stitch_queueless_campus_queue_system.zip`) contains **16 HTML files**:
- **Primary frames (11):** `login_desktop`, `login_mobile`, `my_token_mobile`, `staff_dashboard_desktop`, `staff_dashboard_mobile`, `standard_queue_manager_desktop`, `standard_queue_manager_mobile`, `smart_canteen_queue_manager_desktop`, `smart_canteen_queue_manager_mobile`, `canteen_qr_management_desktop`, `canteen_qr_management_mobile`.
- **Concept B Student Home references (2):** `queueless_concept_b_1cfecf.html`, `concept_b_ec8b42.html`.
- **Additional component references (3):** `shared_component_state_reference`, `my_token_component_states`, `join_queue_bottom_sheet`.

**Missing compared to 18-item inventory:**
1. Separate `student_home_mobile/code.html` folder (represented by `queueless_concept_b_1cfecf.html` / `concept_b_ec8b42.html`).
2. Standalone printable A5 QR poster HTML reference (will be recreated in Slice 3 using `canteen_qr_management_desktop/code.html` and `@page { size: A5 portrait; }` in `src/index.css`).

## 6. Audit Fixes Required During Implementation

1. Add counter-free card with prominent `Call next` button to all Queue Manager views.
2. Disable `Call next` whenever a token is actively `called`.
3. Add `Add walk-in`, `Pause / Resume`, `Close queue`, `Settings`, and status pill to mobile Canteen Queue Manager.
4. Build `WalkInModal` (anonymous label + optional reason + Canteen-only optional receipt ref).
5. Share `ServiceSettingsDrawer` and `CloseQueueModal` across desktop and mobile.
6. Add per-row `Cancel` confirmation for waiting tokens in Queue Manager.
7. Wire functional `ProfileMenu` with `Sign out` across Student and Staff headers.
8. Replace hardcoded demo tabs in `My Token` with a real multi-service `TokenSwitcher`.
9. Filter optional reasons by selected service; show `order_receipt_ref` only for Canteen.
10. Drive all 11 token states strictly from server state; strip hardcoded credentials, metrics, and `campus.edu` URLs.
11. Render exact `waitingTokens` arrays so badges and counts always match records.
12. Wire `ConfirmModal` for QR disable/replace on mobile `CanteenQrPage`.
