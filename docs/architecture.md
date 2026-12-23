# Architecture

How Dagsverket is put together, and why. The rules themselves are in
[STANDARDS.md](../STANDARDS.md); setup and deployment are in
[README.md](../README.md); the change workflow is in
[CONTRIBUTING.md](../CONTRIBUTING.md).

## The big picture

```text
iPads / browsers (wall screen, parents, kids)
   │  HTTP on the LAN (HTTPS if a reverse proxy sits in front)
   │  pages + JSON API + one SSE stream per open dashboard
   ▼
Next.js 16 server (one Node process, Docker on the NAS)
   ├─ app/[locale]/…        pages: dashboard, /pair, /admin/*  (next-intl, sv default)
   ├─ app/api/**/route.ts   JSON API, every handler wrapped by lib/http handler()
   ├─ lib/bus               in-process pub/sub → /api/stream (Server-Sent Events)
   └─ instrumentation.ts    node-cron: ICS feed sync every hour + shortly after start
   │
   ▼
SQLite via Prisma 6          one file on the Docker volume (/data/dagsverket.db)

ICS feeds (Proton Calendar share links, …)  ◄── fetched by the hourly sync
```

One process owns everything: the database file, the event bus and the cron
job. That is deliberate — a family NAS runs one container, and a single process
means no message broker, no cache invalidation across nodes and no lock
contention beyond SQLite's own. It is also the main scaling limit: running two
replicas would split the event bus and double the cron sync.

| Module                                        | Knows about                                          | Does not know about        |
| --------------------------------------------- | ---------------------------------------------------- | -------------------------- |
| `app/[locale]/*` pages                        | `lib/device`, `lib/widgets`, components              | Prisma queries beyond load |
| `app/api/**/route.ts`                         | Zod, `lib/db`, `lib/http`, `lib/bus`, domain helpers | React, components          |
| `lib/http`                                    | `handler()`, JSON errors, the admin gate             | Prisma models              |
| `lib/auth` + `lib/signing`                    | cookies, HMAC, bcrypt PIN                            | pages, widgets             |
| `lib/loginLimiter`                            | counting PIN attempts, lock-outs                     | Next, the database         |
| `lib/device`                                  | pairing codes, device ↔ profile                      | widgets, UI                |
| `lib/dates`, `lib/recurrence`                 | `"YYYY-MM-DD"` keys, ISO weeks, chore rules          | time zones beyond `TZ`     |
| `lib/ics` + `lib/calendar`                    | fetching and expanding ICS, writing events           | HTTP requests from clients |
| `lib/bus`                                     | which data key changed                               | who is listening           |
| `lib/useLiveData`                             | SWR + the SSE stream, client side                    | the database               |
| `lib/weekNav`                                 | the day/week the dashboard shows, client side        | the API                    |
| `components/widgets/*`                        | one widget each, its own data fetch                  | other widgets              |
| `components/admin/*`                          | admin forms                                          | the dashboard              |
| `lib/calendarLayout`, `lib/format`, `widgets` | pure helpers, unit-tested                            | everything else            |

## Data model

`prisma/schema.prisma` is the source of truth; every change ships with a
migration and CI fails on drift.

| Model                            | What it is                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------- |
| `Person`                         | a family member: name, colour, emoji, child flag. Chores and profiles point at people.      |
| `Profile`                        | a widget layout (`widgetsJson`), theme, language and type (`admin` / `family` / `child`).   |
| `Device`                         | one screen. Identified by a signed cookie; unpaired until an admin links it to a profile.   |
| `Chore` + `ChoreCompletion`      | recurring chores (`daily` / `weekdays` / `weekly` / `custom` mask) and per-day completions. |
| `CalendarFeed` + `CalendarEvent` | subscribed ICS feeds and their expanded event instances (`source` already allows `local`).  |
| `ShoppingItem`, `MealPlan`       | the shared shopping list and the dinner plan per date key.                                  |
| `Setting`                        | key/value, e.g. the bcrypt hash of the admin PIN.                                           |

Widget layouts are JSON in `Profile.widgetsJson`, validated by the Zod schema in
`lib/widgets.ts` on every read. An invalid layout falls back to the profile
type's defaults rather than breaking the screen.

## A screen, end to end

1. **First visit.** The dashboard page (a Server Component) calls
   `resolveDevice()`. No cookie, or a device without a profile → redirect to
   `/pair`.
2. **Pairing.** `/pair` polls `GET /api/device/me` every 4 seconds, which registers the device
   (`ensureDevice`) and sets the signed `dv_device` cookie, renewed on the first
   poll of each day so an always-on screen never loses its pairing. The screen shows a
   six-character code from an alphabet without look-alikes (no `I`/`O`/`0`/`1`).
3. **Admin links it.** In **Admin → Enheter** an admin enters the code and picks
   a profile (`POST /api/devices/pair`, admin-only). The handler calls
   `publish("devices")`.
4. **Picked up.** The next poll sees the profile and the pairing screen
   navigates to the dashboard.
5. **Dashboard.** The page loads the profile and widget list server-side and
   hands it to the client `Dashboard`. Each widget fetches its own data with
   `useLiveData(url)` (SWR).
6. **Changes.** Any mutation calls `publish(...keys)`. Every open dashboard holds
   one `/api/stream` SSE connection; on `invalidate` it revalidates the SWR keys
   for those data keys. A kid ticking off a chore shows up on the kitchen screen
   within a second, without waiting for
   the 60-second fallback refresh. The stream reconnects after 3 seconds if it
   drops.
7. **Profile changed or device un-paired.** `/api/device/me` is not under a
   bus key prefix, so the dashboard picks this up on SWR's 60-second fallback
   refresh (or on focus) and re-renders with the new layout, or bounces back to
   `/pair`.

## Design decisions

### Devices, not users

There are no user accounts. A screen is a `Device` with a signed cookie, and
what it shows is decided by its `Profile`. Kids' iPads never log in. This keeps
a wall screen working for months without anyone typing a password on it.

### One shared admin PIN

Admin access is a PIN, hashed with bcrypt in `Setting`, bootstrapped from
`ADMIN_PIN` on first start and changeable in the console. A correct PIN gives a
signed `dv_admin` cookie for 30 days. Per-person PINs are on the roadmap (v2).

Attempts are rate-limited in memory (`lib/loginLimiter.ts`): per client (the
last `X-Forwarded-For` entry) five free failures, then a lock doubling from 30 s
to 1 h; globally at most 20 failures per 15 minutes. The client key can be
forged by anyone talking to Next directly, so the global cap is what bounds a
brute force, at the price of locking the real admin out while it lasts. A
restart clears the limiter.

### Cookies are signed, and `Secure` only over HTTPS

`lib/signing.ts` HMACs cookie values with `AUTH_SECRET` and compares in
constant time. Cookies are `httpOnly`, `sameSite=lax`, and `Secure` only when the
request arrived over HTTPS (`x-forwarded-proto` honoured). A NAS on plain HTTP
would otherwise silently drop a `Secure` cookie, and every `/pair` poll would
mint a new device.

### Open endpoints on purpose

Reading data, adding to the shopping list and ticking off chores work without
admin — that is the point of a kids' screen. Everything that changes structure
(people, profiles, devices, feeds, chores, settings) goes through
`handler(fn, { admin: true })`. See
[STANDARDS.md — Security guardrails](../STANDARDS.md#security-guardrails).

### Dates are keys, not `Date`s

Chores, meals and the dashboard navigator work with `"YYYY-MM-DD"` strings and
the UTC-based helpers in `lib/dates.ts` (Monday-first, ISO weeks). There is no
daylight-saving arithmetic anywhere: adding a day to a key is always one day.
Calendar events keep real timestamps, because they come from ICS with time
zones.

### Calendar feeds are read-only, synced hourly

`instrumentation.ts` starts a `node-cron` job (minute 7 of every hour, and
once eight seconds after start). `lib/calendar.ts` fetches each enabled feed,
expands recurrences inside a rolling window — 14 days back, 120 ahead
(`lib/ics.ts`: RRULE, EXDATE, RECURRENCE-ID) — and replaces that feed's events
in one transaction. An admin can trigger a sync per
feed. A failing feed records `lastError` and does not stop the others.

### The dashboard navigator lives in the header

`lib/weekNav.tsx` is a React context owned by `Dashboard`: Day/Week mode and a
day offset from today. Timetable widgets read the shown day or week from
`useWeekNav()` instead of `todayKey()`. The offset, not a fixed date, is stored,
so the view follows midnight. A wall screen drifts back to today after two
minutes without a touch.

### Strings in two languages, checked

Every user-facing string is a `next-intl` key in `messages/sv.json` (default,
no URL prefix) and `messages/en.json` (`/en`). `tests/messages.test.ts` fails
when the key sets differ. A profile's language setting redirects its screens.

### Deployment: one image, migrations at start

The Docker image (`node:24-bookworm-slim`, runs as `node`) applies
`prisma migrate deploy` and an idempotent seed on every start
(`docker/entrypoint.sh`), then runs `next start`. CI publishes `:main` on every
push to `main` and semver tags plus `:latest` on releases.

## Error model

- **API.** `handler()` turns a `ZodError` into `422 { error: "validation", issues }`,
  a failed admin gate into `401 { error: "unauthorized" }`, and anything else into
  `500 { error: "internal" }` with the detail logged server-side only. Known
  failures return `bad("some-code", status)`, a stable machine-readable code the
  UI translates.
- **Client.** `apiFetch` throws `ApiError(code, status)`. Widgets show their last
  good data while revalidating; the dashboard shows a "no contact since HH:MM"
  banner once `/api/device/me` has failed for more than 2 minutes.
- **Sync.** Per-feed errors are stored on the feed and shown in admin; the cron
  job logs and carries on.

## Security boundaries

| Boundary             | Trust                                                                          |
| -------------------- | ------------------------------------------------------------------------------ |
| Browser → API        | Untrusted. Every body is Zod-validated; structure changes need the admin gate. |
| Device cookie        | Trusted only after the HMAC verifies.                                          |
| Admin cookie         | Trusted only after the HMAC verifies and the embedded expiry is in the future. |
| ICS feed content     | Untrusted text: parsed, never rendered as HTML, never executed.                |
| `.env` / environment | Trusted. `AUTH_SECRET` and `ADMIN_PIN` never leave the server.                 |

Feed fetches are limited to `http:`/`https:` (`webcal:` is mapped to
`https:`), time out after 15 s and stop reading at 5 MB; a failure is stored in
`CalendarFeed.lastError` without the URL.

## Tests, in short

Vitest specs in `tests/` cover the pure logic: date keys, recurrence, ICS
parsing, cookie signing, calendar lane layout, widget schema, i18n key parity,
the dashboard navigator and the commit-message check. Logic is pulled out of
components into `lib/` so it can be tested without a DOM. Route-handler and
end-to-end tests are planned (#1, #2). Behaviour is verified in `npm run dev`
before every commit.

## Adding a widget

1. Add the type to `WIDGET_TYPES` and any options to the Zod schema in
   `lib/widgets.ts`; add defaults where a profile type should get it.
2. Write `components/widgets/<Name>Widget.tsx`, wrapped in `WidgetFrame`,
   fetching with `useLiveData`.
3. Register it in `REGISTRY` in `components/DashboardGrid.tsx`.
4. Add its options to `components/admin/ProfileEditor.tsx`.
5. Strings in both `messages/*.json`; if it has an API route, `publish()` its
   data key after mutations and add the key to `DataKey` in `lib/bus.ts`.
6. Update `CLAUDE.md` (Layout), this file's module table, and `ROADMAP.md`.
