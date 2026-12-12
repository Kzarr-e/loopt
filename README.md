# Loopt — interview scheduling for recruiting coordinators

Loopt finds interview times that work for every interviewer (across time zones,
working hours, buffers and load limits), sends the candidate a private link to
pick one, and books it on everyone's calendar.

**Status: Phase 1 done** — the full flow works end to end on fake (seeded)
calendars. Google/Microsoft calendars come in Phase 3. See `CLAUDE.md` for the
full plan.

## Run it (first time)

You need Node.js 20+ installed.

```bash
npm install
npm run setup      # creates .env.local, the database and demo data
npm run dev        # → http://localhost:3000
```

Sign in with **coordinator@loopt.dev** (no password in local development).

To start over with fresh demo data at any time: `npm run db:seed`.

## Try the flow (5 minutes)

1. **New request** → choose *Ananya Rao* (Hyderabad) → stage *Onsite loop*.
   Loopt shows the 8 best times for a 3-interview loop, each interviewer with
   their own local time, plus an in-training shadow when one is free.
2. Click **Send to candidate**. Times are held for 24 hours.
3. On the request page click **Open as candidate ↗**. On a phone-sized screen,
   switch the time-zone dropdown, pick a time, **Confirm**.
4. Back on the **Dashboard** the interview shows as *Booked*.
   The **Outbox** shows the candidate's confirmation (with a calendar file) and
   one invite per interviewer — each in their own time zone.
5. Try *Wei Zhang* → *Leadership panel* (3 interviewers at the same time), open
   the candidate link and choose **None of these work** → it jumps to the top of
   the dashboard under *Needs attention*.

## Tests

```bash
npm test
```

- `src/lib/availability/engine.test.ts` — the availability engine: panel of 3 in
  order, true 3-person panel, buffers, New York ↔ Hyderabad, the daylight-saving
  week, daily/weekly load limits, fair load spreading, shadows, and "no options".
- `src/lib/scheduling/flow.test.ts` — the whole Phase 1 flow on a throwaway
  database: send → holds → book → calendar events → emails + .ics → expiry →
  "none of these work", and a check that private event titles never reach the
  candidate.

## Where things live

| Folder | What it is |
| --- | --- |
| `src/lib/availability/` | The availability engine (pure code, no database) + its tests |
| `src/lib/scheduling/service.ts` | Find times, send, holds, book, expire — glues DB + calendars + engine |
| `src/lib/calendar/` | Calendar adapters: `mock` (now), `google` and `microsoft` (Phase 3) |
| `src/lib/email/` | Outbox "sending", email text, `.ics` calendar files |
| `src/app/(app)/` | Coordinator screens (login required) |
| `src/app/c/[token]/` | Candidate page (public, opened by private link) |
| `prisma/schema.prisma` | Database tables · `prisma/seed.ts` demo data |
| `DECISIONS.md` | Judgment calls made along the way |

## Useful commands

| Command | Does |
| --- | --- |
| `npm run dev` | Start the app |
| `npm test` | Run all tests |
| `npm run db:seed` | Reset to fresh demo data |
| `npm run db:studio` | Browse the database in your browser |
| `npm run build` | Production build (catches errors) |
