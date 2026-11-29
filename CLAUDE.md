@AGENTS.md

# Dagsverket — project notes

Family dashboard. One backend on a NAS (Docker), many iPads, each device paired
to a **profile** that decides which widgets it shows. See `README.md` for setup.

**Before coding:** [`CONTRIBUTING.md`](CONTRIBUTING.md) (workflow + commit format)
and [`STANDARDS.md`](STANDARDS.md) (code rules, incl. **Security guardrails**);
architecture and design decisions in [`docs/architecture.md`](docs/architecture.md). Commits are
[Conventional Commits](https://www.conventionalcommits.org/) — Release Please
parses them for `CHANGELOG.md` + version bump; always end with `Closes #N`. Full
ceremony: the `/commit-workflow` skill.

## Stack facts worth remembering

- **Next.js 16** (App Router, Turbopack). Read `node_modules/next/dist/docs/` — APIs differ from older Next.
- **Prisma 6** (`prisma@6.19.3`) with **SQLite**. Prisma 7 was tried and reverted (mandatory driver adapters + no `.env` autoload). Keep on 6.x.
- `next-intl` v4, `[locale]` segment, `sv` default (no prefix), `en` at `/en`. Middleware still `middleware.ts` (Next 16 warns "use proxy"; next-intl doesn't support `proxy.ts` yet — the warning is expected).
- npm 11.19 defers package install scripts ("not yet covered by allowScripts"). If Prisma/native deps look half-installed, run plain `npm install` again.

## Layout

- `app/[locale]/` — `page.tsx` (dashboard), `pair/`, `admin/*`
- `app/api/**/route.ts` — all handlers use `handler()` from `lib/http.ts` (JSON errors + `{ admin: true }` gate)
- `lib/` — `db`, `auth` (cookie session + PIN) + `signing` (HMAC, no Next imports) + `loginLimiter` (PIN attempt back-off), `device` (pairing), `dates` (UTC date-key math, Monday-first, ISO week), `recurrence`, `ics` + `calendar` (feed sync), `calendarLayout` (week-view lane packing), `weekNav` (dashboard day/week navigation context), `bus` (SSE), `widgets` (config schema + defaults), `profileChecks` (profile warnings, new-tile defaults, tile moves), `useLiveData` (SWR + SSE), `format`, `http` (`handler()` wrapper)
- `components/widgets/` — Clock, Calendar, Chores, Shopping, Meals; registered in `DashboardGrid.tsx`
- `components/admin/` — console; profiles: overview at `admin/profiles`, one page per profile at `admin/profiles/[id]` (`ProfileEditor.tsx`: dnd-kit + arrow tile editor, autosaves), miniature + type picker in `profileParts.tsx`

## Conventions

- Mutations `publish(...keys)` on `lib/bus`; clients revalidate matching SWR keys via `/api/stream`.
- The dashboard header owns one day/week navigator (`lib/weekNav`); timetable widgets read the shown day/week from `useWeekNav()` instead of `todayKey()`. It drifts back to today after 2 min idle. Calendar day view = one column per visible feed; tapping a day header in week view calls `showDay(day)`.
- Dates are `"YYYY-MM-DD"` keys everywhere chores/meals are involved; helpers in `lib/dates.ts` (all UTC-based, no DST traps).
- Chore recurrence: `daily | weekdays | weekly | custom`; `weekdaysMask` bit 0 = Monday.
- Admin-only APIs gated by `isAdmin()`; shopping + chore-toggle are intentionally open (kids' devices have no login).
- Admin pages are for non-technical users: build them from `components/admin/parts.tsx` (`PageTitle intro`, `Section`, wrapping `ListRow`, `EmptyRow`, `AddForm`, `DeleteButton name`), label every field, and check them at phone width. Every mutating `apiFetch` fires `SAVE_EVENT`; `AdminShell` shows it as a "Saved"/error notice.

## Checks

`npm run format:check` · `npm run lint` · `npm run typecheck` · `npm test` · `npm run build`
(CI `verify` runs all of these + Prisma validate/migration drift + blocking `npm audit --omit=dev --audit-level=high`; `image` builds/pushes the Docker image; `commits.yml` checks Conventional Commits on PR title + commits; `codeql.yml` scans. Local hooks: `npx lefthook install`. Lint is `--max-warnings 0`.)
