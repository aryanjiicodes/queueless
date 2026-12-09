# Queueless

> **Your turn. Your time.** — Campus-wide virtual queue management system for Canteen, Library, Academic Block, and Admin Block.

## Overview

Queueless provides a mobile-first Student Portal (`Login`, `Student Home`, `My Token`) and a responsive Staff Portal (`Staff Dashboard`, `Queue Manager`, `Canteen QR Management`) built on a single React + Vite + TypeScript + Tailwind CSS codebase backed by Supabase Auth, PostgreSQL RPCs, and Supabase Realtime.

- **Library, Academic Block, Admin Block:** Standard FIFO virtual queues with walk-in support, single-counter occupancy, pause/close (drain or cancel), and missed-turn handling.
- **Canteen:** Arrival-aware, non-blocking queue using a **fixed printable counter QR poster** (`On Site` vs. `On the Way` lanes, 15-minute arrival freshness, optional external order receipt reference, staff-assisted check-in, and bounded one-time missed recovery).

## Tech Stack

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS (`@tailwindcss/forms`), React Router
- **Backend & Realtime:** Supabase Auth, PostgreSQL (`SECURITY DEFINER` RPCs + RLS), Supabase Realtime
- **Hosting:** Vercel (SPA routing configured in `vercel.json`)

## Local Setup (Slice 0)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and supply your Supabase project URL and public anon key (never commit `.env.local` or `service_role` keys):
   ```bash
   cp .env.example .env.local
   ```
3. Run development server:
   ```bash
   npm run dev
   ```
4. Verify checks:
   ```bash
   npm run typecheck
   npm run lint
   npm run build
   ```

## Documentation

- [AGENTS.md](./AGENTS.md) — Agent rules, scope boundaries, and source-of-truth pointers
- [DESIGN.md](./DESIGN.md) — Extracted Concept B design system and reference inventory
- [docs/PRD.md](./docs/PRD.md) — Authoritative product requirements (v0.2 + final fixed QR & receipt updates)
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Database schema, concurrency, security, and API contracts
- [docs/DECISIONS.md](./docs/DECISIONS.md) — Approved architectural and product decisions log
- [docs/TASKS.md](./docs/TASKS.md) — Phased vertical-slice implementation checklist
