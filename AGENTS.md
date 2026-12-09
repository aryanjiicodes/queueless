# AGENTS.md — Queueless Engineering Guidelines

## Authoritative Specifications
Before making changes, read:
1. [docs/PRD.md](./docs/PRD.md) — Product scope and rules.
2. [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Database schema, locking rules, RLS, and RPC contracts.
3. [DESIGN.md](./DESIGN.md) — Concept B visual tokens, component patterns, and design reference inventory (`design-references/`).
4. [docs/DECISIONS.md](./docs/DECISIONS.md) — Locked decisions (do not re-litigate approved rules).
5. [docs/TASKS.md](./docs/TASKS.md) — Current slice and acceptance gates.

## Non-Negotiable Rules
1. **Single-slice discipline:** Build and verify one vertical slice at a time (Library first). Do not generate the entire application in one pass.
2. **Server-side authority:** All queue state transitions (`waiting`, `called`, `completed`, `cancelled`, `missed`), sequence numbers, capacity checks, and QR poster validations must run inside PostgreSQL `SECURITY DEFINER` RPCs—never trust client-side writes or client timestamps.
3. **Single-counter occupancy:** Keep `active_counters = 1` per service for the MVP. Enforce one `called` token per service in both SQL (`uq_one_called_per_service`) and UI (`Call next` disabled while a token is actively called).
4. **Locking order:** Always lock `public.services` (`FOR UPDATE`) before locking `public.queue_tokens` or `public.service_counters`.
5. **Privacy & secrets:** Never commit `.env*` secrets or `service_role` keys. Use synthetic demo identities only; never expose other students' private tokens or walk-in PII.
6. **Preserve Concept B:** Use the consolidated Tailwind tokens in `tailwind.config.ts`. Do not reinterpret the visual design or leave placeholder `campus.edu` URLs, hardcoded passwords, or fake demo metrics in production components.
7. **Git safety:** Operate strictly inside `C:\Users\aryan\queueless`. Never stage or modify files in the parent user directory, and never push commits or apply external migrations without explicit user approval.
8. **Honest verification:** Only report tests or builds as passing after executing them on the current code.
